-- Expose only the lookup and visible member IDs needed by affiliation rosters.
-- The alias table and direct membership-table permissions remain private.
CREATE FUNCTION public.resolve_department_badge(p_badge text)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT a.studio_id
  FROM public.department_badge_aliases a
  WHERE auth.uid() IS NOT NULL AND a.badge_key = lower(p_badge)
$$;

CREATE FUNCTION public.get_department_member_ids(p_studio_id uuid)
RETURNS TABLE (user_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT pd.user_id
  FROM public.profile_departments pd
  WHERE auth.uid() IS NOT NULL
    AND pd.studio_id = p_studio_id
    AND public.profile_is_visible_to_current_user(pd.user_id)
  ORDER BY pd.user_id
$$;

REVOKE ALL ON FUNCTION public.resolve_department_badge(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_department_member_ids(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_department_badge(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_department_member_ids(uuid) TO authenticated;

-- New catalog entries must also be resolvable and accepted by the badge sync trigger.
CREATE FUNCTION public.register_new_department_badge_alias()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.badge_tag IS NOT NULL THEN
    INSERT INTO public.department_badge_aliases (badge_key, studio_id)
    VALUES (lower(NEW.badge_tag), NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.register_new_department_badge_alias() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER register_new_department_badge_alias
AFTER INSERT ON public.studios
FOR EACH ROW EXECUTE FUNCTION public.register_new_department_badge_alias();
NOTIFY pgrst, 'reload schema';
