-- Immunohistochemistry cases, readable only by approved accounts.
-- The rows are loaded separately and are not part of this repository.
-- Run this file, then load the rows, before deploying the matching version of the site.

create table if not exists lib_hospital.hmmd_cases (
  id text primary key,
  case_code text not null unique,
  organ text not null,
  specimen_site text not null default '',
  -- Empty when it is the same as the conclusion.
  title text not null default '',
  clinical_diagnosis text not null default '',
  conclusion text not null default '',
  notes text not null default '',
  positive text[] not null default '{}',
  negative text[] not null default '{}',
  positive_display text[] not null default '{}',
  negative_display text[] not null default '{}',
  icd10 text not null default '',
  icd10_name text not null default '',
  organ_confidence text not null default ''
);

-- Viewers who were approved by an administrator. Editors, reviewers and
-- administrators can read the cases because of their role.
create table if not exists lib_hospital.hmmd_readers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now()
);

alter table lib_hospital.hmmd_cases enable row level security;
alter table lib_hospital.hmmd_readers enable row level security;

-- Default privileges may have granted more than reading.
revoke all on table lib_hospital.hmmd_cases from public, anon, authenticated;
revoke all on table lib_hospital.hmmd_readers from public, anon, authenticated;
grant select on table lib_hospital.hmmd_cases to authenticated;
grant select on table lib_hospital.hmmd_readers to authenticated;

create or replace function lib_hospital.can_read_hmmd()
returns boolean
language sql
stable
security definer
set search_path = lib_hospital, pg_temp
as $$
  select exists (
    select 1
    from lib_hospital.profiles
    where user_id = auth.uid()
      and role in ('admin', 'editor', 'reviewer')
  ) or exists (
    select 1
    from lib_hospital.hmmd_readers
    where user_id = auth.uid()
  );
$$;

create or replace function lib_hospital.is_hmmd_admin()
returns boolean
language sql
stable
security definer
set search_path = lib_hospital, pg_temp
as $$
  select exists (
    select 1
    from lib_hospital.profiles
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

drop policy if exists "Approved accounts read hmmd cases" on lib_hospital.hmmd_cases;
create policy "Approved accounts read hmmd cases"
on lib_hospital.hmmd_cases for select
to authenticated
using ((select lib_hospital.can_read_hmmd()));

drop policy if exists "Administrators read hmmd readers" on lib_hospital.hmmd_readers;
create policy "Administrators read hmmd readers"
on lib_hospital.hmmd_readers for select
to authenticated
using ((select lib_hospital.is_hmmd_admin()));

-- One response with every case. The table API returns at most 1,000 rows per
-- request, and the page filters the whole set in the browser.
create or replace function lib_hospital.get_hmmd_cases()
returns jsonb
language plpgsql
stable
security invoker
set search_path = lib_hospital, pg_temp
as $$
begin
  if not lib_hospital.can_read_hmmd() then
    raise exception 'This account is not approved to read immunohistochemistry cases'
      using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb)
    from lib_hospital.hmmd_cases c
  );
end;
$$;

create or replace function lib_hospital.set_hmmd_access(
  target_user_id uuid,
  allowed boolean
)
returns void
language plpgsql
security definer
set search_path = lib_hospital, pg_temp
as $$
begin
  if not lib_hospital.is_hmmd_admin() then
    raise exception 'Only administrators may change access to immunohistochemistry cases'
      using errcode = '42501';
  end if;

  if allowed is null then
    raise exception 'Access must be true or false'
      using errcode = '22004';
  end if;

  if not exists (select 1 from lib_hospital.profiles where user_id = target_user_id) then
    raise exception 'User profile not found'
      using errcode = 'P0002';
  end if;

  if allowed then
    insert into lib_hospital.hmmd_readers (user_id, granted_by)
    values (target_user_id, auth.uid())
    on conflict (user_id) do nothing;
  else
    delete from lib_hospital.hmmd_readers where user_id = target_user_id;
  end if;
end;
$$;

revoke all on function lib_hospital.can_read_hmmd() from public, anon;
revoke all on function lib_hospital.is_hmmd_admin() from public, anon;
revoke all on function lib_hospital.get_hmmd_cases() from public, anon;
revoke all on function lib_hospital.set_hmmd_access(uuid, boolean) from public, anon;
grant execute on function lib_hospital.can_read_hmmd() to authenticated;
grant execute on function lib_hospital.is_hmmd_admin() to authenticated;
grant execute on function lib_hospital.get_hmmd_cases() to authenticated;
grant execute on function lib_hospital.set_hmmd_access(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
