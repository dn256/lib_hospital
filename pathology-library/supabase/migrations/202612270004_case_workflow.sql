-- Saving, reviewing, publishing and deleting a case.
--
-- The site used to update case_versions directly. Editing a published case
-- changed the public text at once, editors could publish without a review, and
-- a deleted case left an empty case_headers row behind. These functions keep the
-- published version untouched until its replacement is approved.
--
-- Run this file before deploying the matching version of the site.

-- Why a reviewer sent a version back to its author.
alter table lib_hospital.case_versions add column if not exists review_comment text;

-- Internal: publish one version and archive the one it replaces.
create or replace function lib_hospital.make_version_current(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
declare
  v_case_id uuid;
  v_version_no int;
begin
  select case_id, version_no into v_case_id, v_version_no
  from lib_hospital.case_versions
  where id = p_version_id;

  update lib_hospital.case_versions
  set status = 'archived',
      archived_reason = 'Được thay bằng phiên bản ' || v_version_no,
      updated_by = auth.uid(),
      updated_at = now()
  where case_id = v_case_id and status = 'published' and id <> p_version_id;

  update lib_hospital.case_versions
  set status = 'published',
      review_comment = null,
      archived_reason = null,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      published_at = now(),
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_version_id;

  update lib_hospital.case_headers
  set current_published_version_id = p_version_id
  where id = v_case_id;
end;
$$;

-- Save the edit form. Drafts and versions under review are changed in place.
-- Saving a published or archived version creates a new draft instead.
-- Returns the id of the version that holds the changes.
create or replace function lib_hospital.save_case_version(
  p_version_id uuid,
  p_organ_id bigint,
  p_diagnosis_id bigint,
  p_description text,
  p_note text default null,
  p_tag_ids bigint[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
declare
  v_role lib_hospital.app_role := lib_hospital.current_app_role();
  v_case_id uuid;
  v_owner uuid;
  v_status lib_hospital.case_status;
  v_target uuid := p_version_id;
begin
  if v_role not in ('editor', 'reviewer', 'admin') then
    raise exception 'Bạn không có quyền sửa ca bệnh.' using errcode = '42501';
  end if;
  if p_organ_id is null or p_diagnosis_id is null then
    raise exception 'Cần chọn cơ quan và chẩn đoán.';
  end if;
  if coalesce(trim(p_description), '') = '' then
    raise exception 'Cần nhập mô tả vi thể.';
  end if;

  select case_id into v_case_id from lib_hospital.case_versions where id = p_version_id;
  -- One person at a time changes the versions of a case.
  perform 1 from lib_hospital.case_headers where id = v_case_id for update;
  select created_by, status into v_owner, v_status
  from lib_hospital.case_versions
  where id = p_version_id;
  if not found then
    raise exception 'Không tìm thấy phiên bản này.' using errcode = 'P0002';
  end if;

  if v_status in ('draft', 'in_review') then
    if v_role = 'editor' and (v_owner <> auth.uid() or v_status = 'in_review') then
      raise exception 'Bạn chỉ sửa được bản nháp do mình tạo.' using errcode = '42501';
    end if;
    update lib_hospital.case_versions
    set organ_id = p_organ_id,
        diagnosis_id = p_diagnosis_id,
        microscopic_description = p_description,
        note = p_note,
        updated_by = auth.uid(),
        updated_at = now()
    where id = p_version_id;
  else
    if exists (
      select 1 from lib_hospital.case_versions
      where case_id = v_case_id and status in ('draft', 'in_review')
    ) then
      raise exception 'Ca này đã có bản nháp hoặc bản chờ duyệt. Hãy mở bản đó để sửa tiếp.';
    end if;
    insert into lib_hospital.case_versions (
      case_id, version_no, status, organ_id, diagnosis_id,
      microscopic_description, note, created_by, updated_by
    )
    select v_case_id, max(version_no) + 1, 'draft', p_organ_id, p_diagnosis_id,
           p_description, p_note, auth.uid(), auth.uid()
    from lib_hospital.case_versions
    where case_id = v_case_id
    returning id into v_target;
  end if;

  delete from lib_hospital.case_version_tags
  where version_id = v_target and not (tag_id = any (coalesce(p_tag_ids, '{}')));
  insert into lib_hospital.case_version_tags (version_id, tag_id)
  select v_target, tag_id from unnest(p_tag_ids) as tag_id
  on conflict do nothing;

  return v_target;
end;
$$;

-- Reviewers and administrators publish what was sent for review.
create or replace function lib_hospital.approve_and_publish(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
declare
  v_case_id uuid;
begin
  if lib_hospital.current_app_role() not in ('reviewer', 'admin') then
    raise exception 'Bạn không có quyền duyệt ca bệnh.' using errcode = '42501';
  end if;
  select case_id into v_case_id from lib_hospital.case_versions where id = p_version_id;
  perform 1 from lib_hospital.case_headers where id = v_case_id for update;
  if not exists (
    select 1 from lib_hospital.case_versions where id = p_version_id and status = 'in_review'
  ) then
    raise exception 'Chỉ duyệt được phiên bản đang chờ duyệt.';
  end if;
  perform lib_hospital.make_version_current(p_version_id);
end;
$$;

-- Administrators may publish a draft without a review.
create or replace function lib_hospital.publish_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
declare
  v_case_id uuid;
begin
  if lib_hospital.current_app_role() <> 'admin' then
    raise exception 'Chỉ quản trị viên được xuất bản ngay.' using errcode = '42501';
  end if;
  select case_id into v_case_id from lib_hospital.case_versions where id = p_version_id;
  perform 1 from lib_hospital.case_headers where id = v_case_id for update;
  if not exists (
    select 1 from lib_hospital.case_versions
    where id = p_version_id and status in ('draft', 'in_review')
  ) then
    raise exception 'Chỉ xuất bản được bản nháp hoặc bản chờ duyệt.';
  end if;
  perform lib_hospital.make_version_current(p_version_id);
end;
$$;

-- Send one version back to its author and keep the reason.
create or replace function lib_hospital.return_to_draft(p_version_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
begin
  if lib_hospital.current_app_role() not in ('reviewer', 'admin') then
    raise exception 'Bạn không có quyền trả lại ca bệnh.' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'Cần nhập lý do trả lại.';
  end if;
  update lib_hospital.case_versions
  set status = 'draft',
      review_comment = trim(p_reason),
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_by = auth.uid(),
      updated_at = now()
  where id = p_version_id and status = 'in_review';
  if not found then
    raise exception 'Chỉ trả lại được phiên bản đang chờ duyệt.';
  end if;
end;
$$;

-- Drop a draft and keep the other versions of the case.
create or replace function lib_hospital.discard_draft(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
declare
  v_role lib_hospital.app_role := lib_hospital.current_app_role();
  v_case_id uuid;
begin
  select case_id into v_case_id from lib_hospital.case_versions where id = p_version_id;
  perform 1 from lib_hospital.case_headers where id = v_case_id for update;
  if not exists (
    select 1 from lib_hospital.case_versions where case_id = v_case_id and id <> p_version_id
  ) then
    raise exception 'Đây là phiên bản duy nhất của ca. Hãy dùng chức năng xóa ca.';
  end if;
  delete from lib_hospital.case_versions
  where id = p_version_id
    and status = 'draft'
    and (v_role in ('reviewer', 'admin') or (v_role = 'editor' and created_by = auth.uid()));
  if not found then
    raise exception 'Bạn chỉ bỏ được bản nháp mà mình có quyền sửa.' using errcode = '42501';
  end if;
end;
$$;

-- Delete a case with all its versions. The versions and their tags follow the header.
create or replace function lib_hospital.delete_case(p_case_id uuid)
returns void
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
begin
  if lib_hospital.current_app_role() <> 'admin' then
    raise exception 'Chỉ quản trị viên được xóa ca bệnh.' using errcode = '42501';
  end if;
  delete from lib_hospital.case_headers where id = p_case_id;
  if not found then
    raise exception 'Không tìm thấy ca bệnh này.' using errcode = 'P0002';
  end if;
end;
$$;

-- A saved link may point to a version that has since been replaced.
create or replace function lib_hospital.published_version_for(p_version_id uuid)
returns uuid
language sql
stable
security definer
set search_path = lib_hospital, public, pg_temp
as $$
  select ch.current_published_version_id
  from lib_hospital.case_versions cv
  join lib_hospital.case_headers ch on ch.id = cv.case_id
  where cv.id = p_version_id and auth.uid() is not null;
$$;

-- Creating and publishing in one step now records the publication as well.
create or replace function lib_hospital.create_case_v1(
  p_organ_id integer,
  p_diagnosis_id integer,
  p_description text,
  p_note text default null,
  p_publish_immediately boolean default false
)
returns table (case_id uuid, version_id uuid)
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
declare
  v_role lib_hospital.app_role := lib_hospital.current_app_role();
  v_case_id uuid;
  v_version_id uuid;
begin
  if v_role not in ('editor', 'reviewer', 'admin') then
    raise exception 'Bạn không có quyền tạo ca bệnh.' using errcode = '42501';
  end if;
  if p_description is null or length(trim(p_description)) < 10 then
    raise exception 'Mô tả vi thể cần ít nhất 10 ký tự.';
  end if;

  insert into lib_hospital.case_headers (created_by)
  values (auth.uid())
  returning id into v_case_id;

  insert into lib_hospital.case_versions (
    case_id, version_no, status, organ_id, diagnosis_id,
    microscopic_description, note, created_by, updated_by
  )
  values (
    v_case_id, 1, 'draft', p_organ_id, p_diagnosis_id,
    p_description, p_note, auth.uid(), auth.uid()
  )
  returning id into v_version_id;

  -- Only administrators can publish immediately.
  if p_publish_immediately and v_role = 'admin' then
    perform lib_hospital.make_version_current(v_version_id);
  end if;

  return query select v_case_id, v_version_id;
end;
$$;

-- Record which version of each existing case is the public one. Their
-- publication date was never stored, so published_at stays empty.
update lib_hospital.case_headers ch
set current_published_version_id = cv.id
from lib_hospital.case_versions cv
where cv.case_id = ch.id
  and cv.status = 'published'
  and ch.current_published_version_id is null;

create unique index if not exists uq_case_versions_one_published
  on lib_hospital.case_versions (case_id)
  where status = 'published';

-- These broad rules let every account read drafts and let editors publish
-- directly. The narrower p_* rules that already exist stay in place.
drop policy if exists "Allow authenticated select case_versions" on lib_hospital.case_versions;
drop policy if exists "Allow editor+ insert case_versions" on lib_hospital.case_versions;
drop policy if exists "Allow editor+ update case_versions" on lib_hospital.case_versions;
drop policy if exists "Allow authenticated select case_version_tags" on lib_hospital.case_version_tags;
drop policy if exists "Allow editor+ insert case_version_tags" on lib_hospital.case_version_tags;
drop policy if exists "Allow editor+ delete case_version_tags" on lib_hospital.case_version_tags;
drop policy if exists "Allow authenticated select case_headers" on lib_hospital.case_headers;
drop policy if exists "Allow editor+ insert case_headers" on lib_hospital.case_headers;
drop policy if exists "Allow editor+ update case_headers" on lib_hospital.case_headers;

-- Editors see every version in the case list, so they may open them too.
drop policy if exists p_case_versions_select_editor on lib_hospital.case_versions;
create policy p_case_versions_select_editor on lib_hospital.case_versions
  for select to authenticated
  using (lib_hospital.current_app_role() = 'editor');
drop policy if exists p_cvt_select_editor on lib_hospital.case_version_tags;
create policy p_cvt_select_editor on lib_hospital.case_version_tags
  for select to authenticated
  using (lib_hospital.current_app_role() = 'editor');

-- Apply the same rules in this function, for signed-in accounts only.
alter function lib_hospital.get_case_version_detail(uuid) security invoker;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'make_version_current(uuid)',
    'save_case_version(uuid, bigint, bigint, text, text, bigint[])',
    'approve_and_publish(uuid)',
    'publish_version(uuid)',
    'return_to_draft(uuid, text)',
    'discard_draft(uuid)',
    'delete_case(uuid)',
    'published_version_for(uuid)',
    'get_case_version_detail(uuid)'
  ] loop
    execute format('revoke all on function lib_hospital.%s from public, anon, authenticated', fn);
    if fn <> 'make_version_current(uuid)' then
      execute format('grant execute on function lib_hospital.%s to authenticated', fn);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
