-- Storage remove([...]) uses the bulk-delete operation even for one object.
alter policy "Company editors select photos only for deletion" on storage.objects
using (bucket_id='workspace-photos'
 and storage.allow_any_operation(array['object.delete','object.delete_many'])
 and directory_private.workspace_photo_allowed(name,true));
