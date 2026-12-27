-- Visitors who are not signed in must not read account names and roles.
revoke select on table lib_hospital.profiles from anon;

-- A new account may only set its own id and display name. Without this limit a
-- client could try to insert a profile that already carries the admin role.
-- Roles keep changing through lib_hospital.set_user_role().
do $$
declare
  target_role text;
begin
  foreach target_role in array array['anon', 'authenticated'] loop
    if has_table_privilege(target_role, 'lib_hospital.profiles', 'insert') then
      execute format('revoke insert on table lib_hospital.profiles from %I', target_role);
      execute format('grant insert (user_id, display_name) on table lib_hospital.profiles to %I', target_role);
    end if;
  end loop;
end;
$$;
