-- ReLoved private listing, checkout, shipping, and escrow records.
-- Run after seller-submissions.sql. Public pages must use Edge Functions;
-- token hashes, buyer details, and seller bank details are never public.

create extension if not exists pgcrypto;

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_name text not null check (length(btrim(seller_name)) between 1 and 100),
  seller_email text not null check (length(btrim(seller_email)) between 3 and 254),
  seller_phone text not null check (length(btrim(seller_phone)) between 1 and 30),
  bank_name text not null check (length(btrim(bank_name)) between 1 and 100),
  bank_account_holder text not null check (length(btrim(bank_account_holder)) between 1 and 150),
  bank_account_number text not null check (length(btrim(bank_account_number)) between 4 and 40),
  seller_token_hash text not null unique,
  category text not null,
  condition text not null,
  seller_state text not null,
  pickup_address text not null,
  pickup_city text not null,
  seller_postcode text not null check (seller_postcode ~ '^[0-9]{5}$'),
  brand text not null,
  model text not null default '',
  title text not null,
  estimated_age text not null default '',
  price numeric(10,2) not null check (price between 100 and 1000),
  original_retail_price numeric(10,2) not null default 0 check (original_retail_price >= 0),
  original_box text not null default 'No',
  receipt_available text not null default 'No',
  flaw_disclosure text not null default 'No visible flaws reported',
  listing jsonb not null default '{}'::jsonb check (jsonb_typeof(listing) = 'object'),
  image_paths text[] not null default '{}' check (cardinality(image_paths) between 1 and 10),
  weight_tier text not null check (weight_tier in ('small', 'medium', 'large', 'extra_large')),
  preferred_courier text not null check (
    preferred_courier in ('auto', 'J&T Express', 'Pos Laju', 'Ninja Van', 'DHL eCommerce')
  ),
  shipping_payer text not null default 'buyer'
    check (shipping_payer in ('buyer', 'seller')),
  east_malaysia_surcharge boolean not null default false,
  shipping_weight_agreed boolean not null default false check (shipping_weight_agreed),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'listed', 'rejected', 'sold')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_ref text not null unique,
  listing_id uuid not null references public.listings(id),
  buyer_token_hash text not null unique,
  buyer_name text not null check (length(btrim(buyer_name)) between 1 and 150),
  buyer_email text not null check (length(btrim(buyer_email)) between 3 and 254),
  buyer_phone text not null check (length(btrim(buyer_phone)) between 1 and 30),
  address_line_1 text not null,
  address_line_2 text not null default '',
  delivery_city text not null,
  delivery_postcode text not null check (delivery_postcode ~ '^[0-9]{5}$'),
  delivery_state text not null,
  item_price numeric(10,2) not null check (item_price between 100 and 1000),
  commission_rate numeric(5,4) not null check (commission_rate in (0.15, 0.12, 0.10)),
  commission_fee numeric(10,2) not null check (commission_fee >= 0),
  shipping_payer text not null check (shipping_payer in ('buyer', 'seller')),
  weight_tier text not null check (weight_tier in ('small', 'medium', 'large', 'extra_large')),
  courier_service_id text,
  courier_name text,
  dropoff_point_id text,
  dropoff_point_name text,
  dropoff_point_address text,
  shipping_fee numeric(10,2) not null default 0 check (shipping_fee >= 0),
  total_paid numeric(10,2) not null check (total_paid >= 0),
  payment_provider text not null,
  payment_reference text,
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'held', 'failed', 'refunded')),
  status text not null
    check (status in (
      'pending_review', 'listed', 'paid_held', 'shipped',
      'delivered', 'completed', 'payout_released'
    )),
  tracking_number text,
  tracking_url text,
  tracking_status text,
  last_tracking_check_at timestamptz,
  awb_pdf_url text,
  easyparcel_order_id text,
  shipped_at timestamptz,
  actual_postage numeric(10,2) check (actual_postage is null or actual_postage >= 0),
  courier_weight_adjustment numeric(10,2) not null default 0
    check (courier_weight_adjustment >= 0),
  final_payout numeric(10,2) check (final_payout is null or final_payout >= 0),
  payout_transfer_reference text,
  delivered_at timestamptz,
  completed_at timestamptz,
  payout_released_at timestamptz,
  dispute_flag boolean not null default false,
  dispute_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'shipped' or tracking_number is not null),
  check (status not in ('delivered', 'completed', 'payout_released') or delivered_at is not null),
  check (status not in ('completed', 'payout_released') or completed_at is not null),
  check (status <> 'payout_released' or (
    payout_released_at is not null
    and final_payout is not null
    and payout_transfer_reference is not null
  )),
  check (status not in ('paid_held', 'shipped', 'delivered', 'completed', 'payout_released') or payment_status = 'held'),
  check (commission_fee = round(item_price * commission_rate, 2)),
  check (commission_rate = case
    when item_price < 300 then 0.15::numeric
    when item_price < 600 then 0.12::numeric
    else 0.10::numeric
  end),
  check (total_paid = item_price + shipping_fee)
);

alter table public.orders
  add column if not exists dropoff_point_id text,
  add column if not exists dropoff_point_name text,
  add column if not exists dropoff_point_address text;

create index if not exists listings_status_created_at_idx
  on public.listings (status, created_at);
create index if not exists orders_status_created_at_idx
  on public.orders (status, created_at);
create index if not exists orders_listing_id_idx on public.orders (listing_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists listings_set_updated_at on public.listings;
create trigger listings_set_updated_at
  before update on public.listings
  for each row execute function public.set_updated_at();

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

create or replace function public.complete_expired_deliveries()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  completed_count integer;
begin
  update public.orders
  set status = 'completed',
      completed_at = now()
  where status = 'delivered'
    and delivered_at <= now() - interval '48 hours'
    and dispute_flag = false;
  get diagnostics completed_count = row_count;
  return completed_count;
end;
$$;

revoke all on function public.complete_expired_deliveries() from public, anon, authenticated;
grant execute on function public.complete_expired_deliveries() to service_role;

alter table public.listings enable row level security;
alter table public.orders enable row level security;

revoke all on public.listings, public.orders from anon, authenticated;
grant select, update on public.listings, public.orders to authenticated;

drop policy if exists listings_admin_access on public.listings;
create policy listings_admin_access
  on public.listings
  for all
  to authenticated
  using ((auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com');

drop policy if exists orders_admin_access on public.orders;
create policy orders_admin_access
  on public.orders
  for all
  to authenticated
  using ((auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com');
