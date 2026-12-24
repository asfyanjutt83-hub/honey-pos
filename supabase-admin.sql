-- Run this SQL in your Supabase Dashboard -> SQL Editor
-- It enables the Admin Dashboard: Staff/Profile management & Shop/Receipt settings.

-- 1. Profiles table synced with auth.users
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'staff' check (role in ('owner', 'staff')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_read_own_or_owner" on public.profiles;
create policy "profiles_read_own_or_owner" on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'owner'
  );

-- Backfill existing auth.users into profiles
insert into public.profiles (id, email, full_name, role, active)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(u.raw_user_meta_data ->> 'full_name', split_part(coalesce(u.email, ''), '@', 1)),
  case when coalesce(u.raw_app_meta_data ->> 'role', '') = 'owner' then 'owner' else 'staff' end,
  (u.banned_until is null or u.banned_until <= now())
from auth.users u
on conflict (id) do nothing;

-- Auto-create profile when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into public.profiles (id, email, full_name, role, active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    case when coalesce(new.raw_app_meta_data ->> 'role', '') = 'owner' then 'owner' else 'staff' end,
    true
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Shop & Receipt Settings (singleton row id = 1)
create table if not exists public.shop_settings (
  id int primary key default 1 check (id = 1),
  name text not null default 'SHAKORIA DAWAKHANA POS',
  tag text not null default 'Pure Golden Honey & Herbal Products',
  tag_ur text not null default 'خالص شہد اور قدرتی جڑی بوٹیاں',
  address text not null default 'Canal Road, Tahta Pull, Street No. 19, Farooqabad, Faisalabad',
  phone text not null default '+92 323 7284877',
  thanks_en text not null default 'Shukriya! Phir tashreef laye.',
  thanks_ur text not null default 'شکریہ ! پھر تشریف لائیے۔',
  qr_url text not null default 'https://pure-golden-honey.ai.studio/',
  qr_label_en text not null default 'Scan to visit our online store',
  qr_label_ur text not null default 'آن لائن اسٹور کے لیے اسکین کریں',
  footer text not null default 'Cash on delivery available all over Pakistan',
  public_url text not null default '',
  delivery_fee int not null default 250,
  tcs_slip boolean not null default true,
  paper_mm int not null default 80 check (paper_mm in (58, 80)),
  updated_at timestamptz not null default now()
);

alter table public.shop_settings add column if not exists tag_ur text not null default 'خالص شہد اور قدرتی جڑی بوٹیاں';
alter table public.shop_settings add column if not exists thanks_en text not null default 'Shukriya! Phir tashreef laye.';
alter table public.shop_settings add column if not exists thanks_ur text not null default 'شکریہ ! پھر تشریف لائیے۔';
alter table public.shop_settings add column if not exists qr_label_en text not null default 'Scan to visit our online store';
alter table public.shop_settings add column if not exists qr_label_ur text not null default 'آن لائن اسٹور کے لیے اسکین کریں';
alter table public.shop_settings add column if not exists public_url text not null default '';
alter table public.shop_settings add column if not exists delivery_fee int not null default 250;
alter table public.shop_settings add column if not exists tcs_slip boolean not null default true;

insert into public.shop_settings (id) values (1) on conflict (id) do nothing;

alter table public.shop_settings enable row level security;

drop policy if exists "shop_settings_read_all" on public.shop_settings;
create policy "shop_settings_read_all" on public.shop_settings
  for select to authenticated
  using (true);

drop policy if exists "shop_settings_owner_write" on public.shop_settings;
create policy "shop_settings_owner_write" on public.shop_settings
  for all to authenticated
  using (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'owner')
  with check (coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'owner');

-- 3. Admin-only RPCs for managing profiles & roles
create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  full_name text,
  role text,
  active boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'owner' then
    raise exception 'Admin access required';
  end if;

  return query
  select
    u.id,
    coalesce(u.email, '')::text as email,
    coalesce(p.full_name, split_part(coalesce(u.email, ''), '@', 1))::text as full_name,
    (case when coalesce(u.raw_app_meta_data ->> 'role', '') = 'owner' then 'owner' else 'staff' end)::text as role,
    (u.banned_until is null or u.banned_until <= now()) as active,
    u.created_at,
    u.last_sign_in_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  order by u.created_at asc;
end;
$$;

create or replace function public.admin_set_user_role(target_user_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'owner' then
    raise exception 'Admin access required';
  end if;
  if new_role not in ('owner', 'staff') then
    raise exception 'Invalid role: %', new_role;
  end if;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new_role)
  where id = target_user_id;

  update public.profiles
  set role = new_role
  where id = target_user_id;
end;
$$;

create or replace function public.admin_toggle_user_active(target_user_id uuid, is_active boolean)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'owner' then
    raise exception 'Admin access required';
  end if;
  if target_user_id = auth.uid() and not is_active then
    raise exception 'You cannot deactivate your own account';
  end if;

  update auth.users
  set banned_until = case when is_active then null else '2099-12-31T23:59:59Z'::timestamptz end
  where id = target_user_id;

  update public.profiles
  set active = is_active
  where id = target_user_id;
end;
$$;

create or replace function public.admin_update_profile(target_user_id uuid, p_full_name text)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'owner' then
    raise exception 'Admin access required';
  end if;

  insert into public.profiles (id, email, full_name)
  select id, coalesce(email, ''), trim(p_full_name)
  from auth.users where id = target_user_id
  on conflict (id) do update set full_name = trim(p_full_name);
end;
$$;

grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_user_role(uuid, text) to authenticated;
grant execute on function public.admin_toggle_user_active(uuid, boolean) to authenticated;
grant execute on function public.admin_update_profile(uuid, text) to authenticated;
