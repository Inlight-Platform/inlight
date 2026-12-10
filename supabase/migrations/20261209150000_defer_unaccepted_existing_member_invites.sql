-- Keep existing users without an acceptance on the pending invitation path.
-- Users who have accepted retain the installed immediate-membership behavior.
do $migration$
declare
  definition text;
  anchor text := '    if target_user_id is not null then';
  replacement text := E'    if target_user_id is not null and exists (\n      select 1 from public.department_disclaimer_acceptances\n      where user_id = target_user_id and disclaimer_version = ''facilities-v1''\n    ) then';
begin
  select pg_get_functiondef('public.create_group_member_invites(uuid,text[],text,text)'::regprocedure)
    into definition;

  if position(anchor in definition) = 0
     or position(anchor in substring(definition from position(anchor in definition) + length(anchor))) <> 0
     or position('department_disclaimer_acceptances' in definition) <> 0 then
    raise exception 'Unexpected create_group_member_invites definition; inspect before applying this migration';
  end if;

  execute replace(definition, anchor, replacement);
end;
$migration$;
