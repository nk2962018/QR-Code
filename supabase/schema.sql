-- PackSight Supabase Schema with Moves & Locations

create extension if not exists pgcrypto;

-- Locations Table
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  city text not null,
  state text default '',
  country text default 'India',
  code text not null,
  created_at timestamptz not null default now()
);

-- Moves Table
create table if not exists public.moves (
  id uuid primary key default gen_random_uuid(),
  move_id_code text not null unique,
  customer_name text not null,
  customer_ref text default '',
  origin_location_id uuid references public.locations(id) on delete set null,
  destination_location_id uuid references public.locations(id) on delete set null,
  packing_date date,
  notes text default '',
  status text not null default 'In Progress',
  created_at timestamptz not null default now()
);

-- Boxes Table (linked to Moves and Locations)
create table if not exists public.boxes (
  id uuid primary key default gen_random_uuid(),
  move_id uuid references public.moves(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  code text not null unique,
  name text not null,
  description text default '',
  status text not null default 'In Progress', -- 'In Progress' or 'Packed'
  created_at timestamptz not null default now()
);

-- Box Items Table
create table if not exists public.box_items (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references public.boxes(id) on delete cascade,
  name text not null,
  notes text default '',
  photo_url text,
  created_at timestamptz not null default now()
);

-- Enable RLS
alter table public.locations enable row level security;
alter table public.moves enable row level security;
alter table public.boxes enable row level security;
alter table public.box_items enable row level security;

-- Public Policies (Permissive for demo/app use)
create policy "public locations select" on public.locations for select using (true);
create policy "public locations insert" on public.locations for insert with check (true);
create policy "public locations update" on public.locations for update using (true) with check (true);

create policy "public moves select" on public.moves for select using (true);
create policy "public moves insert" on public.moves for insert with check (true);
create policy "public moves update" on public.moves for update using (true) with check (true);
create policy "public moves delete" on public.moves for delete using (true);

create policy "public boxes select" on public.boxes for select using (true);
create policy "public boxes insert" on public.boxes for insert with check (true);
create policy "public boxes update" on public.boxes for update using (true) with check (true);
create policy "public boxes delete" on public.boxes for delete using (true);

create policy "public box items select" on public.box_items for select using (true);
create policy "public box items insert" on public.box_items for insert with check (true);
create policy "public box items update" on public.box_items for update using (true) with check (true);
create policy "public box items delete" on public.box_items for delete using (true);

-- Storage Bucket for Photos
insert into storage.buckets (id, name, public)
values ('box-item-photos', 'box-item-photos', true)
on conflict (id) do update set public = true;

create policy "public photo select" on storage.objects for select using (bucket_id = 'box-item-photos');
create policy "public photo insert" on storage.objects for insert with check (bucket_id = 'box-item-photos');
create policy "public photo update" on storage.objects for update using (bucket_id = 'box-item-photos') with check (bucket_id = 'box-item-photos');
create policy "public photo delete" on storage.objects for delete using (bucket_id = 'box-item-photos');
