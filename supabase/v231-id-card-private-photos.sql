-- One-Line v231: private ID Card photos, no per-order card-count limit.
-- Run once in the Supabase SQL editor before deploying the two Edge Functions.
begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('id-card-photos','id-card-photos',false,260000,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists "ID card photos admin read" on storage.objects;
create policy "ID card photos admin read" on storage.objects for select to authenticated
using (bucket_id='id-card-photos' and public.has_role(array['admin']));
-- Guard this bucket even if a project already has a broad storage read/write policy.
drop policy if exists "ID card photos prevent broad access" on storage.objects;
create policy "ID card photos prevent broad access" on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'id-card-photos' or public.has_role(array['admin']))
with check (bucket_id <> 'id-card-photos');
-- Customer upload/read uses the verified customer-account Edge Function's
-- service role, not anonymous storage policy or public image URLs.
commit;
