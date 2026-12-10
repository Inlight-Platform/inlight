-- Preserve the installed invitation claim behavior, but defer claims until the
-- target user has accepted. Returning zero keeps signup and confirmation flows
-- working and leaves the invitations pending.
do $migration$
declare
  definition text;
  anchor text := E'  if _user_id is null then\n    return 0;\n  end if;';
  acceptance_check text := E'\n\n  if not exists (\n    select 1 from public.department_disclaimer_acceptances\n    where user_id = _user_id and disclaimer_version = ''facilities-v1''\n  ) then\n    return 0;\n  end if;';
begin
  select pg_get_functiondef('public.claim_group_member_invites_for_user(uuid)'::regprocedure)
    into definition;

  if position(anchor in definition) = 0
     or position(anchor in substring(definition from position(anchor in definition) + length(anchor))) <> 0
     or position('department_disclaimer_acceptances' in definition) <> 0 then
    raise exception 'Unexpected claim_group_member_invites_for_user definition; inspect before applying this migration';
  end if;

  execute replace(definition, anchor, anchor || acceptance_check);
end;
$migration$;

-- Retry this caller's deferred member invitations in the same transaction as
-- the explicit acceptance. Existing acceptances keep their original timestamp.
create or replace function public.accept_department_disclaimer()
returns timestamptz
language plpgsql security definer
set search_path = pg_catalog, public, auth
as $$
declare
  caller uuid := auth.uid();
  result timestamptz;
begin
  if caller is null then
    raise exception 'Authentication required';
  end if;
  insert into public.department_disclaimer_acceptances (user_id, disclaimer_version)
  values (caller, 'facilities-v1')
  on conflict (user_id, disclaimer_version) do nothing;
  select accepted_at into result from public.department_disclaimer_acceptances
  where user_id = caller and disclaimer_version = 'facilities-v1';

  perform public.claim_group_member_invites_for_user(caller);
  return result;
end;
$$;
