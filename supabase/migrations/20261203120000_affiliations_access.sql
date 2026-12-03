BEGIN;

-- This migration hardens the existing hierarchy; it does not create or seed it.
DO $$
DECLARE
  object_name text;
  unexpected_policies text;
BEGIN
  FOREACH object_name IN ARRAY ARRAY[
    'public.schools', 'public.studios', 'public.studios_signed_in_catalog',
    'public.studios_browse', 'public.department_badge_aliases', 'public.profile_departments'
  ] LOOP
    IF to_regclass(object_name) IS NULL THEN
      RAISE EXCEPTION 'Affiliations prerequisite missing: %', object_name;
    END IF;
  END LOOP;

  FOREACH object_name IN ARRAY ARRAY[
    'public.resolve_department_badge(text)', 'public.get_department_member_ids(uuid)',
    'public.sync_profile_departments_from_badges()', 'public.register_new_department_badge_alias()',
    'private.sync_signed_in_attribution_projection()'
  ] LOOP
    IF to_regprocedure(object_name) IS NULL THEN
      RAISE EXCEPTION 'Affiliations prerequisite missing: %', object_name;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute
    WHERE attrelid = 'public.studios_browse'::regclass AND attname = 'school_id' AND NOT attisdropped
  ) THEN
    RAISE EXCEPTION 'Affiliations prerequisite missing: studios_browse.school_id';
  END IF;

  -- Every selectable canonical tag must resolve to its own studio.
  IF EXISTS (
    SELECT 1 FROM public.studios s
    LEFT JOIN public.department_badge_aliases a ON a.badge_key = lower(s.badge_tag)
    WHERE s.badge_tag IS NULL OR s.badge_tag = '' OR a.studio_id IS DISTINCT FROM s.id
  ) THEN
    RAISE EXCEPTION 'Review missing or mismatched department badge aliases before continuing';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'public.studios'::regclass AND tgname = 'register_new_department_badge_alias'
      AND NOT tgisinternal AND tgenabled IN ('O', 'A')
  ) THEN
    RAISE EXCEPTION 'Affiliations prerequisite missing or disabled: register_new_department_badge_alias trigger';
  END IF;

  -- Do not silently override an unreviewed local or deployed policy.
  SELECT string_agg(format('%I.%I', tablename, policyname), ', ' ORDER BY tablename, policyname)
  INTO unexpected_policies
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('schools', 'studios', 'studios_signed_in_catalog', 'department_badge_aliases', 'profile_departments')
    AND NOT (
      (tablename = 'schools' AND policyname = 'Signed-in users can browse schools') OR
      (tablename = 'studios' AND policyname IN ('Admins can view studio rows', 'Admins can insert studios')) OR
      (tablename = 'studios_signed_in_catalog' AND policyname = 'Signed-in users can browse attribution') OR
      (tablename = 'profile_departments' AND policyname = 'Users can view their own department links')
    );
  IF unexpected_policies IS NOT NULL THEN
    RAISE EXCEPTION 'Review unexpected affiliations policies before continuing: %', unexpected_policies;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('schools', 'studios', 'studios_signed_in_catalog', 'department_badge_aliases', 'profile_departments')
      AND (permissive <> 'PERMISSIVE' OR cmd <> CASE WHEN policyname = 'Admins can insert studios' THEN 'INSERT' ELSE 'SELECT' END)
  ) THEN
    RAISE EXCEPTION 'Review affiliations policy command or mode before continuing';
  END IF;
END;
$$;

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.studios_signed_in_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department_badge_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_departments ENABLE ROW LEVEL SECURITY;
ALTER VIEW public.studios_browse SET (security_invoker = true);

REVOKE ALL ON public.schools, public.studios, public.studios_signed_in_catalog,
  public.studios_browse, public.department_badge_aliases, public.profile_departments
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.schools, public.studios_signed_in_catalog, public.studios_browse,
  public.profile_departments TO authenticated;
-- Base studio access remains admin-only through RLS, including request approval.
GRANT SELECT, INSERT ON public.studios TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'schools' AND policyname = 'Signed-in users can browse schools') THEN
    CREATE POLICY "Signed-in users can browse schools" ON public.schools FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
  ELSE
    ALTER POLICY "Signed-in users can browse schools" ON public.schools TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'studios_signed_in_catalog' AND policyname = 'Signed-in users can browse attribution') THEN
    CREATE POLICY "Signed-in users can browse attribution" ON public.studios_signed_in_catalog FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
  ELSE
    ALTER POLICY "Signed-in users can browse attribution" ON public.studios_signed_in_catalog TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'studios' AND policyname = 'Admins can view studio rows') THEN
    CREATE POLICY "Admins can view studio rows" ON public.studios FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
  ELSE
    ALTER POLICY "Admins can view studio rows" ON public.studios TO authenticated USING (public.has_role(auth.uid(), 'admin'::public.app_role));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'studios' AND policyname = 'Admins can insert studios') THEN
    CREATE POLICY "Admins can insert studios" ON public.studios FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
  ELSE
    ALTER POLICY "Admins can insert studios" ON public.studios TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname = 'public' AND tablename = 'profile_departments' AND policyname = 'Users can view their own department links') THEN
    CREATE POLICY "Users can view their own department links" ON public.profile_departments FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
  ELSE
    ALTER POLICY "Users can view their own department links" ON public.profile_departments TO authenticated USING ((SELECT auth.uid()) = user_id);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_department_badge(text), public.get_department_member_ids(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_department_badge(text), public.get_department_member_ids(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.sync_profile_departments_from_badges(),
  public.register_new_department_badge_alias(), private.sync_signed_in_attribution_projection()
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
