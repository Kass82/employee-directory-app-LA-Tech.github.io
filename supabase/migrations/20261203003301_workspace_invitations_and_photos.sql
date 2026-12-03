-- Application invitations are replaceable, single use, and grant only one workspace.
alter table public.workspace_members add column joined_at timestamptz;
update public.workspace_members set joined_at=created_at where role='owner';
create table public.workspace_invitations (
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 employee_id uuid not null,
 email text not null,
 role text not null check(role in ('employee','admin')),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 invited_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '7 days',
 accepted_at timestamptz,
 revoked_at timestamptz,
 primary key(workspace_id,employee_id),
 foreign key(workspace_id,employee_id) references public.workspace_people(workspace_id,id) on delete cascade
);
alter table public.workspace_invitations enable row level security;
revoke all on public.workspace_invitations from public,anon,authenticated;
grant select(workspace_id,employee_id,email,role,invited_by,created_at,expires_at,accepted_at,revoked_at)
 on public.workspace_invitations to authenticated;
grant all on public.workspace_invitations to service_role;
create policy "Company managers read invitation status" on public.workspace_invitations for select to authenticated
 using(directory_private.workspace_role(workspace_id) in ('owner','admin'));

create function directory_private.workspace_mark_joined(p_workspace uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if directory_private.workspace_role(p_workspace) is null then raise exception 'Workspace access required.' using errcode='42501'; end if;
 update public.workspace_members set joined_at=coalesce(joined_at,clock_timestamp())
 where workspace_id=p_workspace and user_id=auth.uid() and active;
end;
$$;
create function public.workspace_mark_joined(p_workspace uuid) returns void
language sql security invoker set search_path='' as $$ select directory_private.workspace_mark_joined(p_workspace); $$;
revoke all on function directory_private.workspace_mark_joined(uuid),public.workspace_mark_joined(uuid) from public,anon;
grant execute on function directory_private.workspace_mark_joined(uuid),public.workspace_mark_joined(uuid) to authenticated;

-- Only the invitation server receives the token hash. Raw tokens are never stored.
create function directory_private.workspace_issue_invite(p_inviter uuid,p_workspace uuid,p_person uuid,p_role text,p_hash text)
returns void language plpgsql security definer set search_path='' as $$
declare r text; target_role text; person_email text;
begin
 select m.role into r from public.workspace_members m join auth.users u on u.id=m.user_id
 where m.workspace_id=p_workspace and m.user_id=p_inviter and m.active and (u.banned_until is null or u.banned_until<now());
 if coalesce(r,'') not in ('owner','admin') or (p_role='admin' and r<>'owner') then raise exception 'Company owner or admin access required.' using errcode='42501'; end if;
 if p_role is null or p_role not in ('employee','admin') then raise exception 'Invalid invitation role.'; end if;
 select email into person_email from public.workspace_people where workspace_id=p_workspace and id=p_person for update;
 if person_email is null then raise exception 'Company profile unavailable.'; end if;
 select role into target_role from public.workspace_members where workspace_id=p_workspace and employee_id=p_person and active;
 if target_role is null then select role into target_role from public.workspace_invitations where workspace_id=p_workspace and employee_id=p_person and accepted_at is null and revoked_at is null; end if;
 if target_role='owner' or (target_role='admin' and r<>'owner') then raise exception 'This member cannot be invited by this account.' using errcode='42501'; end if;
 if r<>'owner' and exists(select 1 from public.workspace_invitations where workspace_id=p_workspace and employee_id=p_person and role='admin' and accepted_at is null and revoked_at is null) then raise exception 'Only the owner can replace administrator invitations.' using errcode='42501'; end if;
 insert into public.workspace_invitations(workspace_id,employee_id,email,role,token_hash,invited_by)
 values(p_workspace,p_person,lower(person_email),p_role,p_hash,p_inviter)
 on conflict(workspace_id,employee_id) do update set email=excluded.email,role=excluded.role,token_hash=excluded.token_hash,
 invited_by=excluded.invited_by,created_at=clock_timestamp(),expires_at=clock_timestamp()+interval '7 days',accepted_at=null,revoked_at=null;
end;
$$;
create function public.workspace_issue_invite(p_inviter uuid,p_workspace uuid,p_person uuid,p_role text,p_hash text)
returns void language sql security invoker set search_path='' as $$ select directory_private.workspace_issue_invite(p_inviter,p_workspace,p_person,p_role,p_hash); $$;

create function directory_private.workspace_invite_details(p_hash text)
returns table(workspace_id uuid,employee_id uuid,email text,role text,company_name text)
language sql stable security definer set search_path='' as $$
 select i.workspace_id,i.employee_id,i.email,i.role,w.name from public.workspace_invitations i
 join public.workspaces w on w.id=i.workspace_id
 join public.workspace_people p on p.id=i.employee_id and p.workspace_id=i.workspace_id
 join public.workspace_members m on m.workspace_id=i.workspace_id and m.user_id=i.invited_by
 join auth.users u on u.id=m.user_id
 where i.token_hash=p_hash and i.expires_at>now() and i.accepted_at is null and i.revoked_at is null
 and lower(p.email)=i.email and m.active and (m.role='owner' or (m.role='admin' and i.role='employee'))
 and (u.banned_until is null or u.banned_until<now());
$$;
create function public.workspace_invite_details(p_hash text)
returns table(workspace_id uuid,employee_id uuid,email text,role text,company_name text)
language sql stable security invoker set search_path='' as $$ select * from directory_private.workspace_invite_details(p_hash); $$;

create function directory_private.workspace_accept_invite(p_hash text,p_user uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare i public.workspace_invitations; email_address text;
begin
 select * into i from public.workspace_invitations where token_hash=p_hash for update;
 if not found or not exists(select 1 from directory_private.workspace_invite_details(p_hash)) then raise exception 'Invitation expired, replaced, cancelled, or already used.' using errcode='42501'; end if;
 select lower(email) into email_address from auth.users where id=p_user and (banned_until is null or banned_until<now());
 if email_address is null or email_address<>i.email then raise exception 'Sign in with the invited email.' using errcode='42501'; end if;
 perform directory_private.workspace_attach_member(i.invited_by,i.workspace_id,i.employee_id,p_user,i.role);
 update public.workspace_members set joined_at=clock_timestamp() where workspace_id=i.workspace_id and user_id=p_user;
 update public.workspace_invitations set accepted_at=clock_timestamp() where workspace_id=i.workspace_id and employee_id=i.employee_id;
 return i.workspace_id;
end;
$$;
create function public.workspace_accept_invite(p_hash text,p_user uuid) returns uuid
language sql security invoker set search_path='' as $$ select directory_private.workspace_accept_invite(p_hash,p_user); $$;

create function directory_private.workspace_cancel_invite(p_workspace uuid,p_person uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r text; target text;
begin
 r:=directory_private.workspace_role(p_workspace);
 select role into target from public.workspace_invitations where workspace_id=p_workspace and employee_id=p_person for update;
 if coalesce(r,'') not in ('owner','admin') or (target='admin' and r<>'owner') then raise exception 'Company admin access required.' using errcode='42501'; end if;
 update public.workspace_invitations set revoked_at=clock_timestamp() where workspace_id=p_workspace and employee_id=p_person and accepted_at is null;
end;
$$;
create function public.workspace_cancel_invite(p_workspace uuid,p_person uuid) returns void
language sql security invoker set search_path='' as $$ select directory_private.workspace_cancel_invite(p_workspace,p_person); $$;
revoke all on function directory_private.workspace_cancel_invite(uuid,uuid),public.workspace_cancel_invite(uuid,uuid) from public,anon;
grant execute on function directory_private.workspace_cancel_invite(uuid,uuid),public.workspace_cancel_invite(uuid,uuid) to authenticated;

-- Revocation cancels pending grants too, so an old invitation cannot restore access.
create or replace function directory_private.workspace_set_member(p_workspace uuid,p_user uuid,p_role text,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare r text; target_role text; person uuid;
begin
 r:=directory_private.workspace_role(p_workspace);
 if coalesce(r,'') not in ('owner','admin') then raise exception 'Company admin access required.' using errcode='42501'; end if;
 select role,employee_id into target_role,person from public.workspace_members where workspace_id=p_workspace and user_id=p_user for update;
 if not found or target_role='owner' or p_user=auth.uid() then raise exception 'This membership cannot be changed here.'; end if;
 if r<>'owner' and (target_role<>'employee' or p_role<>'employee') then raise exception 'Only the owner can manage administrators.' using errcode='42501'; end if;
 if p_role not in ('admin','employee') or p_active is distinct from false then raise exception 'Use Invite to grant or restore access.'; end if;
 update public.workspace_members set role=p_role,active=false where workspace_id=p_workspace and user_id=p_user;
 update public.workspace_invitations set revoked_at=clock_timestamp() where workspace_id=p_workspace and employee_id=person and accepted_at is null;
end;
$$;

revoke all on function directory_private.workspace_issue_invite(uuid,uuid,uuid,text,text),public.workspace_issue_invite(uuid,uuid,uuid,text,text),
 directory_private.workspace_invite_details(text),public.workspace_invite_details(text),
 directory_private.workspace_accept_invite(text,uuid),public.workspace_accept_invite(text,uuid) from public,anon,authenticated;
grant execute on function directory_private.workspace_issue_invite(uuid,uuid,uuid,text,text),public.workspace_issue_invite(uuid,uuid,uuid,text,text),
 directory_private.workspace_invite_details(text),public.workspace_invite_details(text),
 directory_private.workspace_accept_invite(text,uuid),public.workspace_accept_invite(text,uuid) to service_role;

-- Photo bytes remain in a private bucket. Authenticated downloads enforce membership.
alter table public.workspace_people add column photo_path text not null default '';
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('workspace-photos','workspace-photos',false,2097152,array['image/jpeg','image/png','image/webp']);
create function directory_private.workspace_photo_allowed(p_path text,p_write boolean) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare parts text[]; r text;
begin
 if auth.uid() is null or p_path !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}\.(jpg|png|webp)$' then return false; end if;
 parts:=string_to_array(p_path,'/');
 if parts[1] !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' or parts[2] !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return false; end if;
 r:=directory_private.workspace_role(parts[1]::uuid);
 if r is null then return false; end if;
 if not exists(select 1 from public.workspace_people where workspace_id=parts[1]::uuid and id=parts[2]::uuid) then return false; end if;
 if p_write then return r in ('owner','admin') or exists(select 1 from public.workspace_members where workspace_id=parts[1]::uuid and user_id=auth.uid() and employee_id=parts[2]::uuid and active); end if;
 return true;
end;
$$;
revoke all on function directory_private.workspace_photo_allowed(text,boolean) from public,anon;
grant execute on function directory_private.workspace_photo_allowed(text,boolean) to authenticated;
create policy "Company members download private photos" on storage.objects for select to authenticated
 using(bucket_id='workspace-photos' and directory_private.workspace_photo_allowed(name,false));
create policy "Company editors upload private photos" on storage.objects for insert to authenticated
 with check(bucket_id='workspace-photos' and directory_private.workspace_photo_allowed(name,true));
create policy "Company editors clean unused private photos" on storage.objects for delete to authenticated
 using(bucket_id='workspace-photos' and directory_private.workspace_photo_allowed(name,true)
 and not exists(select 1 from public.workspace_people p where p.photo_path=storage.objects.name));

create function directory_private.workspace_set_photo(p_workspace uuid,p_person uuid,p_path text,p_expected timestamptz)
returns public.workspace_people language plpgsql security definer set search_path='' as $$
declare person public.workspace_people; r text;
begin
 r:=directory_private.workspace_role(p_workspace);
 if r is null then raise exception 'Workspace access required.' using errcode='42501'; end if;
 select * into person from public.workspace_people where workspace_id=p_workspace and id=p_person for update;
 if not found then raise exception 'Company profile unavailable.'; end if;
 if r not in ('owner','admin') and not exists(select 1 from public.workspace_members where workspace_id=p_workspace and user_id=auth.uid() and employee_id=p_person and active) then raise exception 'You may change only your own photo.' using errcode='42501'; end if;
 if p_expected is null or p_expected<>person.updated_at then raise exception 'Profile changed. Reload before saving.'; end if;
 if p_path is null then raise exception 'Invalid photo.'; end if;
 if p_path<>'' and (not directory_private.workspace_photo_allowed(p_path,true)
 or split_part(p_path,'/',1)<>p_workspace::text or split_part(p_path,'/',2)<>p_person::text
 or not exists(select 1 from storage.objects where bucket_id='workspace-photos' and name=p_path)) then raise exception 'Upload a photo for this profile first.' using errcode='42501'; end if;
 update public.workspace_people set photo_path=p_path,updated_at=clock_timestamp() where workspace_id=p_workspace and id=p_person returning * into person;
 return person;
end;
$$;
create function public.workspace_set_photo(p_workspace uuid,p_person uuid,p_path text,p_expected timestamptz)
returns public.workspace_people language sql security invoker set search_path='' as $$ select directory_private.workspace_set_photo(p_workspace,p_person,p_path,p_expected); $$;
revoke all on function directory_private.workspace_set_photo(uuid,uuid,text,timestamptz),public.workspace_set_photo(uuid,uuid,text,timestamptz) from public,anon;
grant execute on function directory_private.workspace_set_photo(uuid,uuid,text,timestamptz),public.workspace_set_photo(uuid,uuid,text,timestamptz) to authenticated;
