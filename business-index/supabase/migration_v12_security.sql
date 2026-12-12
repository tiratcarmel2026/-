-- v12 security hardening (applied to production 2026-12-12)

-- 1. Least-privilege table grants (RLS stays the main guard; this is defense in depth)
revoke all on all tables in schema public from anon;
grant select on public.businesses, public.categories, public.deals, public.settings to anon;
grant insert (name, contact_name, category, address, phone, whatsapp, email, social, hours, notes) on public.join_requests to anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke insert, update, delete on public.admins from authenticated;          -- only via admin_create_user / admin_delete_user
revoke insert, update, delete on public.business_clicks from authenticated; -- only via track_click
alter default privileges in schema public revoke all on tables from anon;

-- 2. Admin functions: never callable by anonymous visitors
revoke execute on function public.admin_create_user(text, text) from public, anon;
revoke execute on function public.admin_delete_user(uuid) from public, anon;

-- 3. Join form: field limits + anti-spam throttle
alter table public.join_requests
  add constraint jr_name_len check (char_length(name) between 2 and 120),
  add constraint jr_contact_len check (contact_name is null or char_length(contact_name) <= 80),
  add constraint jr_cat_len check (category is null or char_length(category) <= 60),
  add constraint jr_addr_len check (address is null or char_length(address) <= 200),
  add constraint jr_phone_len check (phone is null or char_length(phone) <= 40),
  add constraint jr_wa_len check (whatsapp is null or char_length(whatsapp) <= 40),
  add constraint jr_email_len check (email is null or char_length(email) <= 120),
  add constraint jr_social_len check (social is null or char_length(social) <= 300),
  add constraint jr_hours_len check (hours is null or char_length(hours) <= 500),
  add constraint jr_notes_len check (notes is null or char_length(notes) <= 1000),
  add constraint jr_has_contact check (coalesce(phone, whatsapp, email) is not null);

create or replace function public.join_requests_throttle()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  new.status := 'new';
  new.created_at := now();
  if (select count(*) from public.join_requests where created_at > now() - interval '10 minutes') >= 15 then
    raise exception 'too many requests, try again later' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.join_requests
             where created_at > now() - interval '1 day'
               and lower(name) = lower(new.name)
               and coalesce(phone, whatsapp, email, '') = coalesce(new.phone, new.whatsapp, new.email, '')) then
    raise exception 'duplicate request' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.join_requests_throttle() from public, anon, authenticated;
drop trigger if exists trg_join_requests_throttle on public.join_requests;
create trigger trg_join_requests_throttle before insert on public.join_requests
  for each row execute function public.join_requests_throttle();

-- 4. Storage: no SVG logos (SVG can carry scripts); restrict site bucket types and size
update storage.buckets set allowed_mime_types = array['image/png','image/jpeg','image/webp'] where id = 'logos';
update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['text/css','application/javascript','text/javascript','image/png','image/jpeg','image/webp','image/x-icon','image/svg+xml','application/json','text/plain'] where id = 'site';
