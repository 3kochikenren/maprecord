-- 1) グループ情報
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- 2) 事前登録ユーザーと所属グループ
create table if not exists public.user_group_members (
  email text primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  group_name text not null,
  created_at timestamptz not null default now()
);

-- 3) 地図記録
create table if not exists public.map_records (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups(id) on delete cascade,
  type text not null check (type in ('point', 'polygon')),
  title text not null default '無題',
  note text,
  lat double precision,
  lng double precision,
  polygon_geojson jsonb,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint map_records_shape_chk check (
    (type = 'point' and lat is not null and lng is not null and polygon_geojson is null)
    or
    (type = 'polygon' and polygon_geojson is not null)
  )
);

create index if not exists idx_map_records_group_created
  on public.map_records(group_id, created_at desc);

alter table public.groups enable row level security;
alter table public.user_group_members enable row level security;
alter table public.map_records enable row level security;

-- ログインユーザー自身のメールのみ user_group_members から参照できる
create policy if not exists user_group_members_select_own
on public.user_group_members
for select
using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- groups は自身が所属する group_id のみ参照可
create policy if not exists groups_select_member_only
on public.groups
for select
using (
  exists (
    select 1
    from public.user_group_members m
    where m.group_id = groups.id
      and lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

-- map_records: 所属グループの行のみ閲覧可
create policy if not exists map_records_select_member_only
on public.map_records
for select
using (
  exists (
    select 1
    from public.user_group_members m
    where m.group_id = map_records.group_id
      and lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);

-- map_records: 所属グループへの追加のみ許可
create policy if not exists map_records_insert_member_only
on public.map_records
for insert
with check (
  exists (
    select 1
    from public.user_group_members m
    where m.group_id = map_records.group_id
      and lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);
