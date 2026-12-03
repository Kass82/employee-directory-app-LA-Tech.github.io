-- Private photo downloads must re-check membership, even with an unexpired JWT.
-- Direct authenticated Storage downloads can otherwise reuse CDN authorization.
drop policy "Company members download private photos" on storage.objects;
create policy "Company editors select photos only for deletion" on storage.objects
for select to authenticated using (
 bucket_id='workspace-photos' and storage.allow_only_operation('object.delete')
 and directory_private.workspace_photo_allowed(name,true)
);

-- Only the photo Edge Function may ask about a verified user/session pair.
create function public.workspace_photo_access(p_user uuid,p_session uuid,p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.workspace_people p
  join public.workspace_members m on m.workspace_id=p.workspace_id
  join auth.users u on u.id=m.user_id
  join auth.sessions s on s.user_id=u.id
  where m.user_id=p_user and m.active and s.id=p_session
  and (s.not_after is null or s.not_after>now())
  and (u.banned_until is null or u.banned_until<now())
  and p.photo_path=p_path and p_path<>''
 );
$$;
revoke all on function public.workspace_photo_access(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.workspace_photo_access(uuid,uuid,text) to service_role;
