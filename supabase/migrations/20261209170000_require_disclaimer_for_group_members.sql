begin;

-- The trigger function runs as its owner and must be able to read acceptance
-- records despite the table's row-level security policies.
do $preflight$
begin
  if not pg_catalog.has_table_privilege(current_user, 'public.department_disclaimer_acceptances', 'SELECT')
     or pg_catalog.row_security_active('public.department_disclaimer_acceptances'::regclass) then
    raise exception 'Migration owner must be able to read all department disclaimer acceptances';
  end if;
end;
$preflight$;

create function public.require_disclaimer_for_group_members()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
  if (tg_op = 'INSERT' or new.status = 'active')
     and not exists (
       select 1
       from public.department_disclaimer_acceptances a
       where a.user_id = new.user_id
         and a.disclaimer_version = 'facilities-v1'
     ) then
    raise exception using
      errcode = '23514',
      message = 'Accept the facilities and equipment disclaimer before joining a department';
  end if;

  return new;
end;
$function$;

revoke all on function public.require_disclaimer_for_group_members() from public;

create trigger require_disclaimer_for_group_members
before insert or update of status, user_id on public.group_members
for each row execute function public.require_disclaimer_for_group_members();

commit;
