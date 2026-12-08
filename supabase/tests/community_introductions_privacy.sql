-- LOCAL ONLY. Run as a local database administrator able to SET ROLE.
-- Synthetic fixtures and all changes are contained in this transaction.
-- A fixture ID/email conflict fails; use a disposable local database.
-- Expected: PASS notices followed by ROLLBACK. On error, issue ROLLBACK.
BEGIN;

INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('eb000000-0000-4000-8000-000000000001', 'community-visible-owner@example.invalid', now(), now()),
  ('eb000000-0000-4000-8000-000000000002', 'community-visible-viewer@example.invalid', now(), now()),
  ('eb000000-0000-4000-8000-000000000003', 'community-hidden-owner@example.invalid', now(), now()),
  ('eb000000-0000-4000-8000-000000000004', 'community-hidden-viewer@example.invalid', now(), now());

INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('eb000000-0000-4000-8000-000000000001', 'community-visible-owner@example.invalid', false),
  ('eb000000-0000-4000-8000-000000000002', 'community-visible-viewer@example.invalid', false),
  ('eb000000-0000-4000-8000-000000000003', 'community-hidden-owner@example.invalid', true),
  ('eb000000-0000-4000-8000-000000000004', 'community-hidden-viewer@example.invalid', true)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;

-- Owner can create and edit their own row. Blank-only and excessive answers fail.
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eb000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN
    INSERT INTO public.community_introductions (user_id, favorite_movie)
    VALUES ('eb000000-0000-4000-8000-000000000001', E' \n\t');
  EXCEPTION WHEN check_violation THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: blank-only answers were accepted'; END IF;

  denied := false;
  BEGIN
    INSERT INTO public.community_introductions (user_id, favorite_movie)
    VALUES ('eb000000-0000-4000-8000-000000000001', repeat('x', 201));
  EXCEPTION WHEN check_violation THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: oversized movie answer was accepted'; END IF;

  INSERT INTO public.community_introductions (user_id, favorite_movie)
  VALUES ('eb000000-0000-4000-8000-000000000001', 'Movie');
  UPDATE public.community_introductions SET proud_of = 'A project'
  WHERE user_id = 'eb000000-0000-4000-8000-000000000001';
  IF NOT EXISTS (
    SELECT 1 FROM public.community_introductions
    WHERE user_id = 'eb000000-0000-4000-8000-000000000001' AND proud_of = 'A project'
  ) THEN RAISE EXCEPTION 'FAIL: owner insert or update failed'; END IF;
  RAISE NOTICE 'PASS: owner insert/update and answer constraints';
END $$;
RESET ROLE;

-- Hidden author creates a row as themselves.
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eb000000-0000-4000-8000-000000000003"}', true);
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000003', true);
SET LOCAL ROLE authenticated;
INSERT INTO public.community_introductions (user_id, favorite_artist)
VALUES ('eb000000-0000-4000-8000-000000000003', 'Hidden author answer');
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.community_introductions WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'FAIL: hidden owner cannot see own introduction';
  END IF;
  RAISE NOTICE 'PASS: hidden owner can see own introduction';
END $$;
RESET ROLE;

-- Ordinary viewer sees the visible author but neither the hidden ID nor its answers.
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eb000000-0000-4000-8000-000000000002"}', true);
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000002', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE affected integer; denied boolean := false;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.community_introductions WHERE user_id = 'eb000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: visible introduction missing';
  END IF;
  IF EXISTS (SELECT 1 FROM public.community_introductions WHERE user_id = 'eb000000-0000-4000-8000-000000000003' OR favorite_artist = 'Hidden author answer') THEN
    RAISE EXCEPTION 'FAIL: hidden introduction leaked';
  END IF;
  BEGIN
    INSERT INTO public.community_introductions (user_id, dream_project)
    VALUES ('eb000000-0000-4000-8000-000000000004', 'Impersonation');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: another user could be impersonated'; END IF;

  UPDATE public.community_introductions SET favorite_movie = 'Tampered'
    WHERE user_id = 'eb000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'FAIL: another user updated the introduction'; END IF;
  DELETE FROM public.community_introductions
    WHERE user_id = 'eb000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 0 THEN RAISE EXCEPTION 'FAIL: another user deleted the introduction'; END IF;
  RAISE NOTICE 'PASS: visible/hidden read and cross-owner writes';
END $$;

-- Changing one's own flag must not unlock another hidden author's card.
UPDATE public.profiles SET hidden_from_public = true
WHERE user_id = 'eb000000-0000-4000-8000-000000000002';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND hidden_from_public IS TRUE) THEN
    RAISE EXCEPTION 'FAIL: fixture viewer could not set their own hidden flag';
  END IF;
  IF EXISTS (SELECT 1 FROM public.community_introductions WHERE user_id = 'eb000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: self-hidden viewer gained access to hidden introduction';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.community_introductions WHERE user_id = 'eb000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: self-hidden viewer cannot see visible introduction';
  END IF;
  RAISE NOTICE 'PASS: setting own hidden flag does not unlock hidden cards';
END $$;
RESET ROLE;

-- A hidden viewer cannot see another hidden author's introduction.
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eb000000-0000-4000-8000-000000000004"}', true);
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000004', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.community_introductions
    WHERE user_id = 'eb000000-0000-4000-8000-000000000003' AND favorite_artist = 'Hidden author answer'
  ) THEN RAISE EXCEPTION 'FAIL: hidden viewer can see another hidden introduction'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.community_introductions WHERE user_id = 'eb000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: hidden viewer cannot see visible introduction';
  END IF;
  RAISE NOTICE 'PASS: hidden viewer cannot see another hidden introduction';
END $$;
RESET ROLE;

-- Anonymous users have no table read or write privileges.
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('request.jwt.claim.sub', '', true);
SET LOCAL ROLE anon;
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.community_introductions;
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: anonymous read was allowed'; END IF;
  denied := false;
  BEGIN
    INSERT INTO public.community_introductions (user_id, dream_project)
    VALUES ('eb000000-0000-4000-8000-000000000002', 'Anonymous');
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: anonymous insert was allowed'; END IF;
  RAISE NOTICE 'PASS: anonymous read and insert denied';
END $$;
RESET ROLE;

-- Ownership cannot be changed; owner can delete their own introduction.
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"eb000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'eb000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE denied boolean := false; affected integer;
BEGIN
  BEGIN
    UPDATE public.community_introductions
    SET user_id = 'eb000000-0000-4000-8000-000000000002'
    WHERE user_id = auth.uid();
  EXCEPTION WHEN insufficient_privilege THEN denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: ownership change was allowed'; END IF;
  DELETE FROM public.community_introductions WHERE user_id = auth.uid();
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> 1 THEN RAISE EXCEPTION 'FAIL: owner could not delete own row'; END IF;
  RAISE NOTICE 'PASS: owner-only ownership and delete controls';
END $$;
RESET ROLE;

ROLLBACK;
