-- ============================================================
-- v2: map coordinates, photo gallery, deals, owner self-service,
-- owner edit requests, weekly backups, realtime for the admin.
-- ============================================================

create extension if not exists pg_cron;

-- ---------- businesses: coordinates + gallery ----------
alter table public.businesses
  add column if not exists lat double precision check (lat between 29 and 34),
  add column if not exists lng double precision check (lng between 34 and 36),
  add column if not exists gallery text[] not null default '{}';

-- ---------- deals / benefits for residents ----------
create table if not exists public.deals (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title       text not null check (char_length(title) between 2 and 80),
  details     text check (char_length(details) <= 300),
  valid_until date,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  source      text not null default 'admin' check (source in ('admin', 'owner')),
  created_at  timestamptz not null default now()
);
create index if not exists deals_business_idx on public.deals(business_id);
alter table public.deals enable row level security;
create policy deals_read on public.deals for select to anon, authenticated using (
  (status = 'approved' and (valid_until is null or valid_until >= current_date)
   and exists (select 1 from public.businesses b where b.id = business_id and b.published))
  or public.is_admin());
create policy deals_admin on public.deals for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- owner access links (one secret per business) ----------
create table if not exists public.owner_tokens (
  business_id  uuid primary key references public.businesses(id) on delete cascade,
  token        text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.owner_tokens enable row level security;
create policy owner_tokens_admin on public.owner_tokens for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- change requests sent by owners ----------
create table if not exists public.business_edits (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  changes     jsonb not null default '{}'::jsonb,
  photos      text[] not null default '{}',   -- object paths in the private "pending" bucket
  note        text check (char_length(note) <= 500),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at  timestamptz not null default now()
);
create index if not exists business_edits_business_idx on public.business_edits(business_id);
alter table public.business_edits enable row level security;
create policy edits_admin on public.business_edits for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- ---------- owner RPCs (anonymous, authorised by the secret token) ----------
create or replace function public.owner_business(p_token text)
returns uuid language sql stable security definer set search_path = public as $$
  select business_id from public.owner_tokens where token = p_token and char_length(p_token) >= 24;
$$;

create or replace function public.owner_token_ok(p_token text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.owner_tokens where token = p_token and char_length(p_token) >= 24);
$$;
grant execute on function public.owner_token_ok(text) to anon, authenticated;

create or replace function public.owner_get(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b uuid; r jsonb;
begin
  b := public.owner_business(p_token);
  if b is null then raise exception 'invalid token' using errcode = '28000'; end if;
  update public.owner_tokens set last_used_at = now() where business_id = b;
  select jsonb_build_object(
    'business', to_jsonb(x) - 'is_sample',
    'category', (select label from public.categories c where c.id = x.category_id),
    'stats30', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, sum(count) n from public.business_clicks
        where business_id = b and day > current_date - 30 group by kind) s), '{}'::jsonb),
    'statsPrev', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, sum(count) n from public.business_clicks
        where business_id = b and day > current_date - 60 and day <= current_date - 30 group by kind) s), '{}'::jsonb),
    'deals', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'details', details, 'valid_until', valid_until, 'status', status) order by created_at desc)
        from public.deals where business_id = b), '[]'::jsonb),
    'pending', (select count(*) from public.business_edits where business_id = b and status = 'pending')
  ) into r from public.businesses x where x.id = b;
  return r;
end; $$;

create or replace function public.owner_submit(p_token text, p_changes jsonb, p_photos text[], p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare b uuid; clean jsonb := '{}'::jsonb; k text;
begin
  b := public.owner_business(p_token);
  if b is null then raise exception 'invalid token' using errcode = '28000'; end if;
  if (select count(*) from public.business_edits where business_id = b and status = 'pending') >= 5 then
    raise exception 'too many pending requests';
  end if;
  foreach k in array array['description','address','phone','whatsapp','email','website','facebook','instagram','tiktok','hours','tags'] loop
    if p_changes ? k then clean := clean || jsonb_build_object(k, p_changes -> k); end if;
  end loop;
  if length(clean::text) > 6000 then raise exception 'too large'; end if;
  insert into public.business_edits (business_id, changes, photos, note)
  values (b, clean,
          coalesce((select array_agg(p) from unnest(coalesce(p_photos, '{}')) p where p like p_token || '/%' limit 8), '{}'),
          left(p_note, 500));
end; $$;

create or replace function public.owner_add_deal(p_token text, p_title text, p_details text, p_until date)
returns void language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  b := public.owner_business(p_token);
  if b is null then raise exception 'invalid token' using errcode = '28000'; end if;
  if (select count(*) from public.deals where business_id = b and status = 'pending') >= 3 then
    raise exception 'too many pending deals';
  end if;
  insert into public.deals (business_id, title, details, valid_until, status, source)
  values (b, left(p_title, 80), left(p_details, 300), p_until, 'pending', 'owner');
end; $$;

revoke all on function public.owner_business(text) from public, anon, authenticated;
grant execute on function public.owner_get(text) to anon, authenticated;
grant execute on function public.owner_submit(text, jsonb, text[], text) to anon, authenticated;
grant execute on function public.owner_add_deal(text, text, text, date) to anon, authenticated;

-- ---------- storage: public gallery + private pending uploads ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', true, 3145728, array['image/png','image/jpeg','image/webp']),
       ('pending', 'pending', false, 3145728, array['image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

create policy gallery_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'gallery' and public.is_admin());
create policy gallery_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'gallery' and public.is_admin());
create policy gallery_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'gallery' and public.is_admin());
create policy gallery_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'gallery' and public.is_admin());
-- owners upload into pending/<token>/… ; only admins can read or delete
create policy pending_owner_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'pending' and public.owner_token_ok((storage.foldername(name))[1]));
create policy pending_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'pending' and public.is_admin());
create policy pending_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'pending' and public.is_admin());

-- ---------- weekly backups (kept 12 weeks) ----------
create table if not exists public.backups (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  data       jsonb not null
);
alter table public.backups enable row level security;
create policy backups_admin on public.backups for select to authenticated using (public.is_admin());

create or replace function public.make_backup()
returns bigint language plpgsql security definer set search_path = public as $$
declare new_id bigint;
begin
  if auth.role() in ('anon', 'authenticated') and not public.is_admin() then raise exception 'not allowed'; end if;
  insert into public.backups (data) values (jsonb_build_object(
    'businesses', (select coalesce(jsonb_agg(to_jsonb(b) order by b.name), '[]') from public.businesses b),
    'categories', (select coalesce(jsonb_agg(to_jsonb(c) order by c.sort), '[]') from public.categories c),
    'settings',   (select coalesce(jsonb_object_agg(key, value), '{}') from public.settings),
    'deals',      (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from public.deals d)
  )) returning id into new_id;
  delete from public.backups where id not in (select id from public.backups order by created_at desc limit 12);
  return new_id;
end; $$;
revoke all on function public.make_backup() from public, anon;
grant execute on function public.make_backup() to authenticated;

select cron.schedule('tc-weekly-backup', '17 2 * * 0', 'select public.make_backup()');

-- ---------- realtime for admin notifications ----------
alter publication supabase_realtime add table public.join_requests, public.business_edits, public.deals;
