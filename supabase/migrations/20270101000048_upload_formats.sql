-- Expand the private `studio` bucket MIME allow-list to match the formats accepted by
-- /api/files (DOCX, GIF, CSV, JSON, GLB/glTF, OBJ) while keeping the existing 25 MB cap
-- and owner-scoped storage policies unchanged.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'studio', 'studio', false, 26214400,
  array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/plain', 'text/markdown', 'text/csv', 'application/json',
    'model/gltf+json', 'model/gltf-binary', 'model/obj'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
