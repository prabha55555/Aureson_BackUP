-- 015: recreate the five storage buckets and their rules.
-- Run this in the Supabase SQL Editor if the buckets were deleted (the site then shows "Bucket not found" for uploads of customer
-- designs, review photos and 3D models). Safe to run more than once: it only creates what is missing and resets the rules.
-- It brings back the buckets, NOT the files that were inside them (deleted files cannot be restored).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-images', 'product-images', true,  5242880,  array['image/jpeg','image/png','image/webp','image/avif']),
  ('review-media',   'review-media',   true,  52428800, array['image/jpeg','image/png','image/webp','video/mp4','video/webm']),
  ('site-media',     'site-media',     true,  104857600, array['image/jpeg','image/png','image/webp','image/avif','video/mp4','video/webm']),
  ('product-media',  'product-media',  true,  26214400, array['image/jpeg','image/png','image/webp','image/avif','model/gltf-binary','application/octet-stream']),
  ('enquiry-uploads','enquiry-uploads', false, 5242880,  array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Public buckets: anyone can read; only admins can write.
drop policy if exists "product_images_admin_write" on storage.objects;
create policy "product_images_admin_write" on storage.objects for all to authenticated
  using (bucket_id = 'product-images' and public.is_admin()) with check (bucket_id = 'product-images' and public.is_admin());
drop policy if exists "review_media_admin_write" on storage.objects;
create policy "review_media_admin_write" on storage.objects for all to authenticated
  using (bucket_id = 'review-media' and public.is_admin()) with check (bucket_id = 'review-media' and public.is_admin());
drop policy if exists "site_media_admin_write" on storage.objects;
create policy "site_media_admin_write" on storage.objects for all to authenticated
  using (bucket_id = 'site-media' and public.is_admin()) with check (bucket_id = 'site-media' and public.is_admin());
drop policy if exists "product-media public read" on storage.objects;
create policy "product-media public read" on storage.objects for select using (bucket_id = 'product-media');
drop policy if exists "product-media admin write" on storage.objects;
create policy "product-media admin write" on storage.objects for all
  using (bucket_id = 'product-media' and public.is_admin()) with check (bucket_id = 'product-media' and public.is_admin());

-- Enquiry uploads: anyone can upload (insert only) into the incoming/ folder; only admins can read or delete.
drop policy if exists "enquiry_uploads_insert" on storage.objects;
create policy "enquiry_uploads_insert" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'enquiry-uploads' and (storage.foldername(name))[1] = 'incoming');
drop policy if exists "enquiry_uploads_admin_read" on storage.objects;
create policy "enquiry_uploads_admin_read" on storage.objects for select to authenticated
  using (bucket_id = 'enquiry-uploads' and public.is_admin());
drop policy if exists "enquiry_uploads_admin_delete" on storage.objects;
create policy "enquiry_uploads_admin_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'enquiry-uploads' and public.is_admin());

-- OPTIONAL, run separately only after you decide: reviews whose photo or video was inside the deleted review-media bucket now point
-- at files that no longer exist. This clears just those two links (the review text and rating stay), so no broken picture shows:
--   update public.reviews set photo_url = null where photo_url like '%/storage/v1/object/public/review-media/%';
--   update public.reviews set video_url = null where video_url like '%/storage/v1/object/public/review-media/%';
