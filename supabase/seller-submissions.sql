-- Run this in the Supabase SQL Editor before publishing the seller workflow
-- and again after changing the owner email below.
-- Admin data policies require the owner to complete password + TOTP MFA (aal2).

create table if not exists public.seller_submissions (
  id uuid primary key default gen_random_uuid(),
  seller_name text not null check (length(btrim(seller_name)) between 1 and 100),
  seller_email text not null check (length(btrim(seller_email)) between 3 and 254),
  seller_phone text not null check (length(btrim(seller_phone)) between 1 and 30),
  listing jsonb not null check (jsonb_typeof(listing) = 'object'),
  image_paths text[] not null default '{}'
    check (cardinality(image_paths) between 1 and 10),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

alter table public.seller_submissions enable row level security;
revoke all on public.seller_submissions from anon, authenticated;
grant insert on public.seller_submissions to anon, authenticated;
grant select, update on public.seller_submissions to authenticated;

drop policy if exists seller_submissions_public_insert on public.seller_submissions;
create policy seller_submissions_public_insert
  on public.seller_submissions
  for insert
  to anon, authenticated
  with check (status = 'pending_review');

drop policy if exists seller_submissions_owner_read on public.seller_submissions;
create policy seller_submissions_owner_read
  on public.seller_submissions
  for select
  to authenticated
  using (
    (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

drop policy if exists seller_submissions_owner_review on public.seller_submissions;
create policy seller_submissions_owner_review
  on public.seller_submissions
  for update
  to authenticated
  using (
    (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('seller-submissions', 'seller-submissions', false, 10485760, array['image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists seller_photos_public_upload on storage.objects;
create policy seller_photos_public_upload
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'seller-submissions'
    and (storage.foldername(name))[1] = 'incoming'
  );

drop policy if exists seller_photos_owner_read on storage.objects;
create policy seller_photos_owner_read
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'seller-submissions'
    and (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

drop policy if exists product_images_owner_read on storage.objects;
create policy product_images_owner_read
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'product-images'
    and (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

drop policy if exists product_images_owner_insert on storage.objects;
create policy product_images_owner_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

drop policy if exists product_images_owner_update on storage.objects;
create policy product_images_owner_update
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    bucket_id = 'product-images'
    and (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );

drop policy if exists items_owner_manage on public.items;
create policy items_owner_manage
  on public.items
  for all
  to authenticated
  using (
    (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  )
  with check (
    (auth.jwt() ->> 'email') = 'justcuties.jc@gmail.com'
    and (auth.jwt() ->> 'aal') = 'aal2'
  );
