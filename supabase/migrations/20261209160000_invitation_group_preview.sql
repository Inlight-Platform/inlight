-- A valid pending invitation token reveals only the non-member group header.
create function public.get_invited_group_preview(_slug text, _token text)
returns table(id uuid, slug text, name text, description text)
language sql stable security definer set search_path = pg_catalog, public
as $$
  select g.id, g.slug, g.name, g.description
  from public.groups g
  join public.group_invites gi on gi.group_id = g.id and gi.status = 'pending'
  join public.platform_invites pi on pi.id = gi.platform_invite_id
  where g.slug = _slug and pi.token = _token
    and (auth.uid() is null or exists (
      select 1 from auth.users u
      where u.id = auth.uid() and lower(btrim(u.email)) = lower(btrim(gi.email))
    ))
  limit 1;
$$;
revoke all on function public.get_invited_group_preview(text, text) from public;
grant execute on function public.get_invited_group_preview(text, text) to anon, authenticated;
