-- Generated run assets (images, videos) persisted by the worker.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'run-assets',
  'run-assets',
  true,
  104857600,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
)
on conflict (id) do nothing;

-- Public read for canvas previews; writes use service role from the worker.
create policy "Public read run assets"
on storage.objects for select
using (bucket_id = 'run-assets');
