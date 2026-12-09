-- ============================================================
-- אינדקס העסקים — טירת כרמל
-- Supabase schema: tables, row-level security, storage, functions.
-- Applied as migration "business_index_schema".
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- admins ----------
create table public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  username   text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------- categories ----------
create table public.categories (
  id    text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  label text not null check (char_length(label) between 2 and 60),
  track text not null check (track in ('shops', 'biz', 'space')),
  sort  int  not null default 100
);

-- ---------- businesses ----------
create table public.businesses (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]{2,80}$'),
  name        text not null check (char_length(name) between 2 and 120),
  category_id text references public.categories(id) on update cascade on delete set null,
  area        text,
  description text check (char_length(description) <= 600),
  address     text,
  phone       text,
  whatsapp    text,           -- international format without +, e.g. 972501234567
  email       text,
  website     text,
  facebook    text,
  instagram   text,
  tiktok      text,
  hours       jsonb not null default '[null,null,null,null,null,null,null]'::jsonb, -- 0=Sunday … 6=Saturday, each [["08:00","13:00"],…] or null
  tags        text[] not null default '{}',
  logo_url    text,
  featured    boolean not null default false,
  published   boolean not null default true,
  is_sample   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index businesses_category_idx on public.businesses(category_id);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end; $$;
create trigger businesses_touch before update on public.businesses
  for each row execute function public.touch_updated_at();

-- ---------- join requests (form on the public site) ----------
create table public.join_requests (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 2 and 120),
  contact_name text check (char_length(contact_name) <= 80),
  category     text check (char_length(category) <= 80),
  address      text check (char_length(address) <= 200),
  phone        text check (char_length(phone) <= 40),
  whatsapp     text check (char_length(whatsapp) <= 40),
  email        text check (char_length(email) <= 120),
  social       text check (char_length(social) <= 300),
  hours        text check (char_length(hours) <= 500),
  notes        text check (char_length(notes) <= 1000),
  status       text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  created_at   timestamptz not null default now()
);

-- ---------- site settings (contact details, hero copy, notice) ----------
create table public.settings (
  key   text primary key check (key ~ '^[a-z_]{2,40}$'),
  value text check (char_length(value) <= 2000)
);

-- ---------- click statistics ----------
create table public.business_clicks (
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind        text not null check (kind in ('view','call','whatsapp','maps','waze','email','website','social','share','vcard')),
  day         date not null default current_date,
  count       int  not null default 0,
  primary key (business_id, kind, day)
);

create or replace function public.track_click(p_slug text, p_kind text)
returns void language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  if p_kind not in ('view','call','whatsapp','maps','waze','email','website','social','share','vcard') then return; end if;
  select id into b from public.businesses where slug = p_slug and published;
  if b is null then return; end if;
  insert into public.business_clicks (business_id, kind, day, count) values (b, p_kind, current_date, 1)
  on conflict (business_id, kind, day) do update set count = public.business_clicks.count + 1;
end; $$;

-- ---------- row-level security ----------
alter table public.admins          enable row level security;
alter table public.categories      enable row level security;
alter table public.businesses      enable row level security;
alter table public.join_requests   enable row level security;
alter table public.settings        enable row level security;
alter table public.business_clicks enable row level security;

create policy admins_read on public.admins for select to authenticated using (public.is_admin());

create policy categories_read  on public.categories for select to anon, authenticated using (true);
create policy categories_write on public.categories for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy businesses_read  on public.businesses for select to anon, authenticated using (published or public.is_admin());
create policy businesses_write on public.businesses for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy join_insert on public.join_requests for insert to anon, authenticated with check (status = 'new');
create policy join_admin  on public.join_requests for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy settings_read  on public.settings for select to anon, authenticated using (true);
create policy settings_write on public.settings for all    to authenticated using (public.is_admin()) with check (public.is_admin());

create policy clicks_admin on public.business_clicks for select to authenticated using (public.is_admin());

grant select on public.categories, public.businesses, public.settings to anon, authenticated;
grant insert on public.join_requests to anon, authenticated;
grant select, insert, update, delete on public.categories, public.businesses, public.settings, public.join_requests to authenticated;
grant select on public.admins, public.business_clicks to authenticated;
grant execute on function public.track_click(text, text) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- admin user management (callable only by admins) ----------
create or replace function public.admin_create_user(p_username text, p_password text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := gen_random_uuid(); em text;
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_username !~ '^[a-z0-9._-]{3,40}$' then raise exception 'שם משתמש: 3–40 תווים באנגלית, ספרות, נקודה, מקף'; end if;
  if char_length(p_password) < 8 then raise exception 'הסיסמה חייבת להכיל לפחות 8 תווים'; end if;
  em := p_username || '@tc-index.local';
  if exists (select 1 from auth.users where email = em) then raise exception 'שם המשתמש כבר קיים'; end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('username', p_username), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
  insert into public.admins (user_id, username) values (uid, p_username);
  return uid;
end; $$;

create or replace function public.admin_delete_user(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not allowed'; end if;
  if p_user = auth.uid() then raise exception 'אי אפשר למחוק את המשתמש שמחובר כעת'; end if;
  delete from auth.users where id = p_user;
end; $$;

revoke execute on function public.admin_create_user(text, text) from public, anon;
revoke execute on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_create_user(text, text) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- ---------- storage: business logos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 2097152, array['image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do nothing;

create policy logos_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and public.is_admin());
create policy logos_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and public.is_admin());
create policy logos_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and public.is_admin());
