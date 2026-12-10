-- Version facilities-v1 refers to the following text and its four bullets:
-- Respect for Facilities & Equipment. By joining a school community on Inlight,
-- you agree to treat every university, college and program you connect with
-- respectfully, including their spaces, property and policies.
-- Use only your own equipment. Don't use, borrow or take cameras, lighting,
-- sound gear, instruments, studio spaces or any other equipment that isn't
-- yours unless the owner or institution has given you clear permission.
-- Follow each school's rules. When you're on another campus or in another
-- program's space, follow its policies, booking procedures and access rules.
-- Leave spaces as you found them. Clean up, report any damage right away and
-- respect other people's work and belongings.
-- Ask first. If you aren't sure whether you can use something, don't use it
-- until you've asked.
create table public.department_disclaimer_acceptances (
  user_id uuid not null,
  disclaimer_version text not null,
  accepted_at timestamptz not null default clock_timestamp(),
  primary key (user_id, disclaimer_version)
);

alter table public.department_disclaimer_acceptances enable row level security;
revoke all on public.department_disclaimer_acceptances from public, anon, authenticated;

create function public.get_department_disclaimer_acceptance()
returns timestamptz
language sql stable security definer
set search_path = pg_catalog, public, auth
as $$
  select accepted_at from public.department_disclaimer_acceptances
  where user_id = auth.uid() and disclaimer_version = 'facilities-v1';
$$;

create function public.accept_department_disclaimer()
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
  return result;
end;
$$;

revoke all on function public.get_department_disclaimer_acceptance() from public, anon;
revoke all on function public.accept_department_disclaimer() from public, anon;
grant execute on function public.get_department_disclaimer_acceptance() to authenticated;
grant execute on function public.accept_department_disclaimer() to authenticated;
