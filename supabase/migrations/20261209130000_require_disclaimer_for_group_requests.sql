-- Preserve the installed request function, including its existing readiness
-- checks and permissions, and add only the caller's acceptance check.
do $migration$
declare
  definition text;
  anchor text := E'  if requester_id is null then\n    raise exception ''Authentication required'';\n  end if;';
  acceptance_check text := E'\n\n  if not exists (\n    select 1 from public.department_disclaimer_acceptances\n    where user_id = requester_id and disclaimer_version = ''facilities-v1''\n  ) then\n    raise exception ''Accept the facilities and equipment disclaimer before requesting to join'';\n  end if;';
begin
  select pg_get_functiondef('public.request_group_membership(uuid)'::regprocedure)
    into definition;

  if position(anchor in definition) = 0
     or position(anchor in substring(definition from position(anchor in definition) + length(anchor))) <> 0
     or position('department_disclaimer_acceptances' in definition) <> 0 then
    raise exception 'Unexpected request_group_membership definition; inspect before applying this migration';
  end if;

  execute replace(definition, anchor, anchor || acceptance_check);
end;
$migration$;
