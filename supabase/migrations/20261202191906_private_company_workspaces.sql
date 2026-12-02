-- Private pilot workspaces share the existing free project, never the public employees table.
-- All authorization comes from database memberships, not editable Auth user metadata.
create schema if not exists directory_private;
revoke all on schema directory_private from public;
grant usage on schema directory_private to authenticated;

create table public.workspaces (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 100),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create table public.workspace_people (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 120),
 title text not null check(length(trim(title)) between 1 and 120),
 department text not null check(length(trim(department)) between 1 and 80),
 email text not null check(length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 location text not null default '' check(length(location)<=160),
 bio text not null default '' check(length(bio)<=2000),
 skills text[] not null default '{}' check(cardinality(skills)<=20),
 updated_at timestamptz not null default now(),
 unique(workspace_id,id)
);
create unique index workspace_people_email on public.workspace_people(workspace_id,lower(email));
create index workspace_people_name on public.workspace_people(workspace_id,name);
create table public.workspace_members (
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('owner','admin','employee')),
 employee_id uuid,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 primary key(workspace_id,user_id),
 unique(workspace_id,employee_id),
 foreign key(workspace_id,employee_id) references public.workspace_people(workspace_id,id),
 check(role='owner' or employee_id is not null)
);
create index workspace_members_user on public.workspace_members(user_id,workspace_id);
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_people enable row level security;
revoke all on public.workspaces,public.workspace_people,public.workspace_members from public,anon,authenticated;
grant select on public.workspaces,public.workspace_people,public.workspace_members to authenticated;
grant all on public.workspaces,public.workspace_people,public.workspace_members to service_role;

-- Internal helper avoids recursive membership policies; only returns the caller's role.
create function directory_private.workspace_role(p_workspace uuid) returns text
language sql stable security definer set search_path='' as $$
 select m.role from public.workspace_members m join auth.users u on u.id=m.user_id
 where auth.uid() is not null and m.workspace_id=p_workspace and m.user_id=auth.uid()
 and m.active and (u.banned_until is null or u.banned_until<now());
$$;
revoke all on function directory_private.workspace_role(uuid) from public,anon;
grant execute on function directory_private.workspace_role(uuid) to authenticated;
create policy "Members read their workspaces" on public.workspaces for select to authenticated
 using(directory_private.workspace_role(id) is not null);
create policy "Members read their company profiles" on public.workspace_people for select to authenticated
 using(directory_private.workspace_role(workspace_id) is not null);
create policy "Members read their company memberships" on public.workspace_members for select to authenticated
 using(directory_private.workspace_role(workspace_id) is not null);

-- Mutations use narrowly scoped internal functions. No client can directly change IDs or roles.
create function directory_private.workspace_create(p_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.directory_site_owners o
 join auth.users u on u.id=o.user_id where o.user_id=auth.uid()
 and (u.banned_until is null or u.banned_until<now())) then
  raise exception 'Only the site owner can create pilot workspaces.' using errcode='42501';
 end if;
 if (select count(*) from public.workspaces where created_by=auth.uid())>=10 then
  raise exception 'Pilot limit: use up to 10 workspaces.';
 end if;
 insert into public.workspaces(name,created_by) values(trim(p_name),auth.uid()) returning id into w;
 insert into public.workspace_members(workspace_id,user_id,role) values(w,auth.uid(),'owner');
 return w;
end;
$$;
create function public.workspace_create(p_name text) returns uuid language sql security invoker set search_path='' as $$
 select directory_private.workspace_create(p_name);
$$;

create function directory_private.workspace_save_person(p_workspace uuid,p_id uuid,p_expected timestamptz,p_profile jsonb)
returns public.workspace_people language plpgsql security definer set search_path='' as $$
declare r text; old public.workspace_people; saved public.workspace_people; skill_list text[];
begin
 r:=directory_private.workspace_role(p_workspace);
 if r is null then raise exception 'Workspace access required.' using errcode='42501'; end if;
 if p_id is not null then
  select * into old from public.workspace_people where workspace_id=p_workspace and id=p_id for update;
  if not found then raise exception 'Profile unavailable.' using errcode='42501'; end if;
  if p_expected is null or old.updated_at<>p_expected then raise exception 'Profile changed. Reload before saving.'; end if;
 end if;
 if r='employee' then
  if p_id is null or not exists(select 1 from public.workspace_members where workspace_id=p_workspace
   and user_id=auth.uid() and employee_id=p_id and active) then
   raise exception 'You may edit only your own profile.' using errcode='42501';
  end if;
  if p_profile ?| array['name','title','department','email'] then
   raise exception 'Ask your company admin to change name, role, department or email.' using errcode='42501';
  end if;
 end if;
 if jsonb_typeof(coalesce(p_profile->'skills','[]'::jsonb))<>'array' then raise exception 'Skills must be a list.'; end if;
 select coalesce(array_agg(trim(value)) filter(where trim(value)<>''),'{}') into skill_list
 from jsonb_array_elements_text(coalesce(p_profile->'skills','[]'::jsonb));
 if cardinality(skill_list)>20 or exists(select 1 from unnest(skill_list) s where length(s)>80) then
  raise exception 'Use up to 20 skills, with at most 80 characters each.';
 end if;
 if p_id is null then
  insert into public.workspace_people(workspace_id,name,title,department,email,location,bio,skills)
  values(p_workspace,trim(p_profile->>'name'),trim(p_profile->>'title'),trim(p_profile->>'department'),
   lower(trim(p_profile->>'email')),trim(coalesce(p_profile->>'location','')),trim(coalesce(p_profile->>'bio','')),skill_list)
  returning * into saved;
 else
  -- Linked login identity must be explicitly revoked before changing its contact email.
  if r in ('owner','admin') and lower(trim(p_profile->>'email')) is distinct from old.email
   and exists(select 1 from public.workspace_members where workspace_id=p_workspace and employee_id=p_id and active) then
   raise exception 'Revoke this profile''s workspace access before changing its email.';
  end if;
  update public.workspace_people set
   name=case when r='employee' then old.name else trim(p_profile->>'name') end,
   title=case when r='employee' then old.title else trim(p_profile->>'title') end,
   department=case when r='employee' then old.department else trim(p_profile->>'department') end,
   email=case when r='employee' then old.email else lower(trim(p_profile->>'email')) end,
   location=trim(coalesce(p_profile->>'location','')),bio=trim(coalesce(p_profile->>'bio','')),
   skills=skill_list,updated_at=clock_timestamp()
   where workspace_id=p_workspace and id=p_id returning * into saved;
 end if;
 return saved;
end;
$$;
create function public.workspace_save_person(p_workspace uuid,p_id uuid,p_expected timestamptz,p_profile jsonb)
returns public.workspace_people language sql security invoker set search_path='' as $$
 select directory_private.workspace_save_person(p_workspace,p_id,p_expected,p_profile);
$$;

create function directory_private.workspace_import_people(p_workspace uuid,p_rows jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare item jsonb; n integer:=0;
begin
 if coalesce(directory_private.workspace_role(p_workspace),'') not in ('owner','admin') then
  raise exception 'Company admin access required.' using errcode='42501';
 end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows) not between 1 and 250 then
  raise exception 'Import 1–250 employees at a time.';
 end if;
 for item in select value from jsonb_array_elements(p_rows) loop
  perform directory_private.workspace_save_person(p_workspace,null,null,item);
  n:=n+1;
 end loop;
 return n;
 -- Any invalid row or duplicate aborts the entire import transaction.
end;
$$;
create function public.workspace_import_people(p_workspace uuid,p_rows jsonb) returns integer
language sql security invoker set search_path='' as $$
 select directory_private.workspace_import_people(p_workspace,p_rows);
$$;

create function directory_private.workspace_set_member(p_workspace uuid,p_user uuid,p_role text,p_active boolean) returns void
language plpgsql security definer set search_path='' as $$
declare r text; target_role text;
begin
 r:=directory_private.workspace_role(p_workspace);
 if coalesce(r,'') not in ('owner','admin') then raise exception 'Company admin access required.' using errcode='42501'; end if;
 select role into target_role from public.workspace_members where workspace_id=p_workspace and user_id=p_user for update;
 if not found or target_role='owner' or p_user=auth.uid() then raise exception 'This membership cannot be changed here.'; end if;
 if r<>'owner' and (target_role<>'employee' or p_role<>'employee') then raise exception 'Only the owner can manage administrators.' using errcode='42501'; end if;
 if p_role not in ('admin','employee') then raise exception 'Choose admin or employee.'; end if;
 -- Reactivation always requires a fresh invitation, to re-check email-to-profile identity.
 if p_active then raise exception 'Use Invite to grant or restore access.'; end if;
 update public.workspace_members set role=p_role,active=false where workspace_id=p_workspace and user_id=p_user;
end;
$$;
create function public.workspace_set_member(p_workspace uuid,p_user uuid,p_role text,p_active boolean) returns void
language sql security invoker set search_path='' as $$
 select directory_private.workspace_set_member(p_workspace,p_user,p_role,p_active);
$$;

revoke all on function directory_private.workspace_create(text),directory_private.workspace_save_person(uuid,uuid,timestamptz,jsonb),
 directory_private.workspace_import_people(uuid,jsonb),directory_private.workspace_set_member(uuid,uuid,text,boolean) from public,anon;
grant execute on function directory_private.workspace_create(text),directory_private.workspace_save_person(uuid,uuid,timestamptz,jsonb),
 directory_private.workspace_import_people(uuid,jsonb),directory_private.workspace_set_member(uuid,uuid,text,boolean) to authenticated;
revoke all on function public.workspace_create(text),public.workspace_save_person(uuid,uuid,timestamptz,jsonb),
 public.workspace_import_people(uuid,jsonb),public.workspace_set_member(uuid,uuid,text,boolean) from public,anon;
grant execute on function public.workspace_create(text),public.workspace_save_person(uuid,uuid,timestamptz,jsonb),
 public.workspace_import_people(uuid,jsonb),public.workspace_set_member(uuid,uuid,text,boolean) to authenticated;

-- Called only by the authenticated invitation server after verifying the inviter's JWT.
-- No browser role can call this function or assign workspace memberships directly.
create function directory_private.workspace_attach_member(p_inviter uuid,p_workspace uuid,p_person uuid,p_user uuid,p_role text)
returns void language plpgsql security definer set search_path='' as $$
declare inviter_role text; old_role text; profile_email text; account_email text;
begin
 if p_role not in ('employee','admin') then raise exception 'Invalid workspace role.'; end if;
 select m.role into inviter_role from public.workspace_members m join auth.users u on u.id=m.user_id
 where m.workspace_id=p_workspace and m.user_id=p_inviter and m.active
 and (u.banned_until is null or u.banned_until<now());
 if coalesce(inviter_role,'') not in ('owner','admin') or (p_role='admin' and inviter_role<>'owner') then
  raise exception 'Company owner or admin access required.' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_workspace::text||p_user::text,0));
 select email into profile_email from public.workspace_people where workspace_id=p_workspace and id=p_person for update;
 select lower(email) into account_email from auth.users where id=p_user and (banned_until is null or banned_until<now());
 if profile_email is null or account_email is null or lower(profile_email)<>account_email then
  raise exception 'The invited account must match the employee email.' using errcode='42501';
 end if;
 select role into old_role from public.workspace_members where workspace_id=p_workspace and user_id=p_user for update;
 if old_role='owner' or (old_role='admin' and inviter_role<>'owner') then
  raise exception 'Only the owner can manage administrators; owner access cannot be changed.' using errcode='42501';
 end if;
 insert into public.workspace_members(workspace_id,user_id,employee_id,role,active)
 values(p_workspace,p_user,p_person,p_role,true)
 on conflict(workspace_id,user_id) do update set employee_id=excluded.employee_id,role=excluded.role,active=true;
end;
$$;
create function public.workspace_attach_member(p_inviter uuid,p_workspace uuid,p_person uuid,p_user uuid,p_role text)
returns void language sql security invoker set search_path='' as $$
 select directory_private.workspace_attach_member(p_inviter,p_workspace,p_person,p_user,p_role);
$$;
revoke all on function directory_private.workspace_attach_member(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant usage on schema directory_private to service_role;
grant execute on function directory_private.workspace_attach_member(uuid,uuid,uuid,uuid,text) to service_role;
revoke all on function public.workspace_attach_member(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.workspace_attach_member(uuid,uuid,uuid,uuid,text) to service_role;
