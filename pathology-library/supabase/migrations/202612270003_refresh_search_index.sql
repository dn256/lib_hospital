-- The search index of a case holds the names of its organ, diagnosis and tags,
-- but it was only rebuilt when the case itself changed. Renaming a catalog entry
-- or changing the tags of a case left the old words in the index.

-- Rename in organs, diagnoses or tags: rebuild every case that uses the entry.
-- Runs as the owner because the person renaming may not edit those cases.
create or replace function lib_hospital.trg_catalog_refresh_search()
returns trigger
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
begin
  if tg_table_name = 'organs' then
    perform lib_hospital.rebuild_case_version_search_vector(cv.id)
    from lib_hospital.case_versions cv
    where cv.organ_id = new.id;
  elsif tg_table_name = 'diagnoses' then
    perform lib_hospital.rebuild_case_version_search_vector(cv.id)
    from lib_hospital.case_versions cv
    where cv.diagnosis_id = new.id;
  elsif tg_table_name = 'tags' then
    perform lib_hospital.rebuild_case_version_search_vector(cvt.version_id)
    from lib_hospital.case_version_tags cvt
    where cvt.tag_id = new.id;
  end if;
  return null;
end;
$$;

drop trigger if exists t_organs_refresh_search on lib_hospital.organs;
create trigger t_organs_refresh_search
  after update of name on lib_hospital.organs
  for each row when (old.name is distinct from new.name)
  execute function lib_hospital.trg_catalog_refresh_search();

drop trigger if exists t_diagnoses_refresh_search on lib_hospital.diagnoses;
create trigger t_diagnoses_refresh_search
  after update of name on lib_hospital.diagnoses
  for each row when (old.name is distinct from new.name)
  execute function lib_hospital.trg_catalog_refresh_search();

drop trigger if exists t_tags_refresh_search on lib_hospital.tags;
create trigger t_tags_refresh_search
  after update of name on lib_hospital.tags
  for each row when (old.name is distinct from new.name)
  execute function lib_hospital.trg_catalog_refresh_search();

-- Tags are saved after the case, so the case trigger never sees the new ones.
-- Once per statement: saving several tags rebuilds the case only once.
create or replace function lib_hospital.trg_case_version_tags_refresh_search()
returns trigger
language plpgsql
security definer
set search_path = lib_hospital, public, pg_temp
as $$
begin
  perform lib_hospital.rebuild_case_version_search_vector(changed.version_id)
  from (select distinct version_id from changed_tags) changed;
  return null;
end;
$$;

drop trigger if exists t_case_version_tags_added on lib_hospital.case_version_tags;
create trigger t_case_version_tags_added
  after insert on lib_hospital.case_version_tags
  referencing new table as changed_tags
  for each statement
  execute function lib_hospital.trg_case_version_tags_refresh_search();

drop trigger if exists t_case_version_tags_removed on lib_hospital.case_version_tags;
create trigger t_case_version_tags_removed
  after delete on lib_hospital.case_version_tags
  referencing old table as changed_tags
  for each statement
  execute function lib_hospital.trg_case_version_tags_refresh_search();
