-- LOCAL ONLY: run manually against a disposable local Supabase database.
-- This test writes synthetic fixtures inside a transaction and rolls them back.
-- Run as a local database administrator that can insert fixtures and SET ROLE.
-- A conflicting fixture UUID or email fails rather than modifying an existing user.
-- PASS notices followed by ROLLBACK indicate success. On any error, issue ROLLBACK.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.groups WHERE slug = 'strasberg') THEN
    RAISE EXCEPTION 'Missing Strasberg group fixture prerequisite';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.department_badge_aliases a
    JOIN public.studios s ON s.id = a.studio_id
    WHERE a.badge_key = 'strasberg' AND lower(s.badge_tag) = 'strasberg'
  ) THEN
    RAISE EXCEPTION 'Missing Strasberg department and badge alias prerequisite';
  END IF;
END $$;

INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('eab00000-0000-4000-8000-000000000001', 'tour-strasberg-no-membership@example.invalid', now(), now()),
  ('eab00000-0000-4000-8000-000000000002', 'tour-strasberg-pending@example.invalid', now(), now());

-- Some schemas create profiles on signup; supply them if no trigger does.
INSERT INTO public.profiles (user_id, email, badges) VALUES
  ('eab00000-0000-4000-8000-000000000001', 'tour-strasberg-no-membership@example.invalid', ARRAY[]::text[]),
  ('eab00000-0000-4000-8000-000000000002', 'tour-strasberg-pending@example.invalid', ARRAY[]::text[])
ON CONFLICT (user_id) DO NOTHING;

-- The second fixture starts pending: it must not become active or otherwise change.
INSERT INTO public.group_members (group_id, user_id, status)
SELECT id, 'eab00000-0000-4000-8000-000000000002', 'pending'
FROM public.groups WHERE slug = 'strasberg';

CREATE TEMP TABLE strasberg_membership_before ON COMMIT DROP AS
SELECT gm.*
FROM public.group_members gm JOIN public.groups g ON g.id = gm.group_id
WHERE g.slug = 'strasberg'
  AND gm.user_id IN ('eab00000-0000-4000-8000-000000000001',
                     'eab00000-0000-4000-8000-000000000002');

-- Simulate each authenticated user saving the badge through their own profile.
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eab00000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'eab00000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
UPDATE public.profiles SET badges = ARRAY['strasberg'] WHERE user_id = 'eab00000-0000-4000-8000-000000000001';
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eab00000-0000-4000-8000-000000000002"}', true);
SELECT set_config('request.jwt.claim.sub', 'eab00000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
UPDATE public.profiles SET badges = ARRAY['strasberg'] WHERE user_id = 'eab00000-0000-4000-8000-000000000002';
RESET ROLE;

DO $$
DECLARE matched integer;
BEGIN
  SELECT count(*) INTO matched
  FROM public.profiles p
  JOIN public.profile_departments pd ON pd.user_id = p.user_id
  JOIN public.department_badge_aliases a ON a.studio_id = pd.studio_id AND a.badge_key = 'strasberg'
  WHERE p.user_id IN ('eab00000-0000-4000-8000-000000000001',
                      'eab00000-0000-4000-8000-000000000002')
    AND 'strasberg' = ANY (p.badges);
  IF matched <> 2 THEN RAISE EXCEPTION 'FAIL: badge or department link missing'; END IF;

  IF EXISTS (
    SELECT gm.* FROM public.group_members gm JOIN public.groups g ON g.id = gm.group_id
    WHERE g.slug = 'strasberg' AND gm.status = 'active'
      AND gm.user_id IN ('eab00000-0000-4000-8000-000000000001',
                         'eab00000-0000-4000-8000-000000000002')
  ) THEN RAISE EXCEPTION 'FAIL: badge created or reactivated a membership'; END IF;
  IF EXISTS (
    (SELECT gm.* FROM public.group_members gm JOIN public.groups g ON g.id = gm.group_id
     WHERE g.slug = 'strasberg' AND gm.user_id IN ('eab00000-0000-4000-8000-000000000001', 'eab00000-0000-4000-8000-000000000002')
     EXCEPT SELECT * FROM strasberg_membership_before)
    UNION ALL
    (SELECT * FROM strasberg_membership_before EXCEPT
     SELECT gm.* FROM public.group_members gm JOIN public.groups g ON g.id = gm.group_id
     WHERE g.slug = 'strasberg' AND gm.user_id IN ('eab00000-0000-4000-8000-000000000001', 'eab00000-0000-4000-8000-000000000002'))
  ) THEN RAISE EXCEPTION 'FAIL: adding badge changed membership rows'; END IF;
  RAISE NOTICE 'PASS: adding badge preserves memberships and creates department links';
END $$;

SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eab00000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'eab00000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
UPDATE public.profiles SET badges = ARRAY[]::text[] WHERE user_id = 'eab00000-0000-4000-8000-000000000001';
RESET ROLE;

SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eab00000-0000-4000-8000-000000000002"}', true);
SELECT set_config('request.jwt.claim.sub', 'eab00000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
UPDATE public.profiles SET badges = ARRAY[]::text[] WHERE user_id = 'eab00000-0000-4000-8000-000000000002';
RESET ROLE;

DO $$
BEGIN
  IF EXISTS (
    SELECT gm.* FROM public.group_members gm JOIN public.groups g ON g.id = gm.group_id
    WHERE g.slug = 'strasberg' AND gm.user_id IN ('eab00000-0000-4000-8000-000000000001', 'eab00000-0000-4000-8000-000000000002')
    EXCEPT SELECT * FROM strasberg_membership_before
  ) OR EXISTS (
    SELECT * FROM strasberg_membership_before EXCEPT
    SELECT gm.* FROM public.group_members gm JOIN public.groups g ON g.id = gm.group_id
    WHERE g.slug = 'strasberg' AND gm.user_id IN ('eab00000-0000-4000-8000-000000000001', 'eab00000-0000-4000-8000-000000000002')
  ) THEN RAISE EXCEPTION 'FAIL: removing badge changed membership rows'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.profile_departments pd
    JOIN public.department_badge_aliases a ON a.studio_id = pd.studio_id
    WHERE a.badge_key = 'strasberg'
      AND pd.user_id IN ('eab00000-0000-4000-8000-000000000001', 'eab00000-0000-4000-8000-000000000002')
  ) THEN RAISE EXCEPTION 'FAIL: department link remains after removing badge'; END IF;
  RAISE NOTICE 'PASS: removing badge leaves memberships unchanged and removes links';
END $$;

ROLLBACK;
