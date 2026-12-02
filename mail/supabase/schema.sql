-- Tirat Carmel mailing system: database schema for Supabase.
-- Run once in the SQL editor (or as a migration). Safe to run again.
--
-- Who can do what:
--   * The public (anon key) can only call mail_subscribe() and mail_unsubscribe(). It cannot read any list.
--   * Staff = signed-in users listed in mail_staff. They manage subscribers, campaigns and settings.
--   * Sending runs in the send-campaign Edge Function with the service role.

create extension if not exists pgcrypto;

create table if not exists public.mail_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);

create table if not exists public.mail_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'),
  name text,
  phone text,
  neighbourhood text,
  topics text[] not null default '{}',
  status text not null default 'active' check (status in ('active','unsubscribed','bounced')),
  source text,
  consent_at timestamptz,            -- when the person agreed to receive mail (anti-spam law)
  unsub_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);
create unique index if not exists mail_subscribers_email_key on public.mail_subscribers (email);
create unique index if not exists mail_subscribers_token_key on public.mail_subscribers (unsub_token);
create index if not exists mail_subscribers_topics_idx on public.mail_subscribers using gin (topics);

create table if not exists public.mail_campaigns (
  id uuid primary key default gen_random_uuid(),
  subject text not null default '',
  preheader text,
  kicker text,
  greeting boolean not null default true,
  blocks jsonb not null default '[]',
  audience jsonb not null default '{}',
  html text,                          -- rendered email, with {{פתיח}} {{שם}} {{הסרה}} {{עדכון}} tokens
  text text,                          -- plain-text version
  status text not null default 'draft' check (status in ('draft','sending','sent','failed')),
  recipients int,
  sent_count int,
  failed_count int,
  sent_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mail_sends (
  id bigserial primary key,
  campaign_id uuid not null references public.mail_campaigns(id) on delete cascade,
  subscriber_id uuid references public.mail_subscribers(id) on delete set null,
  email text not null,
  status text not null,               -- sent | failed | test
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists mail_sends_campaign_idx on public.mail_sends (campaign_id);

create table if not exists public.mail_settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'
);

-- keep updated_at fresh
create or replace function public.mail_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists mail_subscribers_touch on public.mail_subscribers;
create trigger mail_subscribers_touch before update on public.mail_subscribers for each row execute function public.mail_touch();
drop trigger if exists mail_campaigns_touch on public.mail_campaigns;
create trigger mail_campaigns_touch before update on public.mail_campaigns for each row execute function public.mail_touch();

create or replace function public.is_mail_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mail_staff where user_id = auth.uid());
$$;

-- Row level security: nothing is readable without being staff.
alter table public.mail_staff       enable row level security;
alter table public.mail_subscribers enable row level security;
alter table public.mail_campaigns   enable row level security;
alter table public.mail_sends       enable row level security;
alter table public.mail_settings    enable row level security;

drop policy if exists staff_read_self on public.mail_staff;
create policy staff_read_self on public.mail_staff for select to authenticated using (user_id = auth.uid());

drop policy if exists staff_all on public.mail_subscribers;
create policy staff_all on public.mail_subscribers for all to authenticated using (public.is_mail_staff()) with check (public.is_mail_staff());
drop policy if exists staff_all on public.mail_campaigns;
create policy staff_all on public.mail_campaigns for all to authenticated using (public.is_mail_staff()) with check (public.is_mail_staff());
drop policy if exists staff_read on public.mail_sends;
create policy staff_read on public.mail_sends for select to authenticated using (public.is_mail_staff());
drop policy if exists staff_all on public.mail_settings;
create policy staff_all on public.mail_settings for all to authenticated using (public.is_mail_staff()) with check (public.is_mail_staff());

-- Public sign-up. Re-subscribing an address that unsubscribed turns it back on (the person asked again).
create or replace function public.mail_subscribe(
  p_email text, p_name text default null, p_phone text default null,
  p_neighbourhood text default null, p_topics text[] default '{}'
) returns void language plpgsql security definer set search_path = public as $$
declare v_email text := lower(btrim(p_email));
begin
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$' or length(v_email) > 254 then
    raise exception 'invalid email';
  end if;
  insert into public.mail_subscribers (email, name, phone, neighbourhood, topics, status, source, consent_at)
  values (v_email, left(p_name, 120), left(p_phone, 30), left(p_neighbourhood, 60),
          coalesce(p_topics[1:20], '{}'), 'active', 'טופס הרשמה', now())
  on conflict (email) do update set
    name = coalesce(excluded.name, mail_subscribers.name),
    phone = coalesce(excluded.phone, mail_subscribers.phone),
    neighbourhood = coalesce(excluded.neighbourhood, mail_subscribers.neighbourhood),
    topics = excluded.topics,
    status = 'active', consent_at = now(), unsubscribed_at = null;
end $$;

-- Public one-click unsubscribe with the token from the email footer. Returns the address (masked).
create or replace function public.mail_unsubscribe(p_token uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  update public.mail_subscribers set status = 'unsubscribed', unsubscribed_at = now()
   where unsub_token = p_token returning email into v_email;
  if v_email is null then raise exception 'not found'; end if;
  return regexp_replace(v_email, '^(.).*(@.*)$', '\1***\2');
end $$;

-- Bulk import for staff (from the dashboard): adds new addresses, fills blanks and merges topics on existing ones.
create or replace function public.mail_import(p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare r jsonb; v_added int := 0; v_updated int := 0; v_email text; v_new boolean;
begin
  if not public.is_mail_staff() then raise exception 'not allowed'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_email := lower(btrim(r->>'email'));
    continue when v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$';
    insert into public.mail_subscribers (email, name, phone, neighbourhood, topics, source, consent_at)
    values (v_email, r->>'name', r->>'phone', r->>'neighbourhood',
            coalesce(array(select jsonb_array_elements_text(r->'topics')), '{}'), 'ייבוא',
            nullif(r->>'consent_at','')::timestamptz)
    on conflict (email) do update set
      name = coalesce(mail_subscribers.name, excluded.name),
      phone = coalesce(mail_subscribers.phone, excluded.phone),
      neighbourhood = coalesce(mail_subscribers.neighbourhood, excluded.neighbourhood),
      topics = array(select distinct unnest(mail_subscribers.topics || excluded.topics))
    returning (xmax = 0) into v_new;
    if v_new then v_added := v_added + 1; else v_updated := v_updated + 1; end if;
  end loop;
  return jsonb_build_object('added', v_added, 'updated', v_updated);
end $$;

revoke all on function public.mail_import(jsonb) from anon;
grant execute on function public.mail_subscribe(text, text, text, text, text[]) to anon, authenticated;
grant execute on function public.mail_unsubscribe(uuid) to anon, authenticated;

-- After creating a staff user in Authentication → Users, give them access:
--   insert into public.mail_staff (user_id) select id from auth.users where email = 'name@example.com';
