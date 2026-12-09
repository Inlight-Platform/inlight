-- LOCAL ONLY. Each numbered block is independent; run one BEGIN ... ROLLBACK block at a time.
-- Requires a privileged local test session able to create fixtures and SET ROLE.
-- Do not run against a database containing fixture UUIDs/emails: inserts fail on conflicts.
-- Case 1 asserts the requested rule for both caller types. The checked-in
-- visibility helper permits hidden callers to see hidden candidates, so 1b
-- is expected to report a privacy failure if that behavior is deployed.
-- 1a. Hidden candidate, visible caller
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
UPDATE public.profiles SET hidden_from_public = true WHERE user_id = 'ea000000-0000-4000-8000-000000000003';
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: hidden candidate appeared to visible caller';
  END IF;
  RAISE NOTICE 'PASS: 1a. Hidden candidate, visible caller';
END $$;
ROLLBACK;

-- 1b. Hidden candidate, hidden caller
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
UPDATE public.profiles SET hidden_from_public = true WHERE user_id IN ('ea000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000003');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: hidden candidate appeared to hidden caller';
  END IF;
  RAISE NOTICE 'PASS: 1b. Hidden candidate, hidden caller';
END $$;
ROLLBACK;


-- 2. Existing connection excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', now(), now());
-- Explicitly ensure fixture profiles exist, regardless of signup trigger behavior.
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connections (follower_id, following_id) VALUES
  ('ea000000-0000-4000-8000-000000000001','ea000000-0000-4000-8000-000000000003');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: connected candidate appeared';
  END IF;
  RAISE NOTICE 'PASS: 2. Existing connection excluded';
END $$;
ROLLBACK;

-- Case 3: outgoing requests of every status are excluded; incoming pending
-- is excluded, while incoming accepted and rejected are eligible if no connection exists.
-- 'rejected' represents the requested declined case. The checked-in request
-- status constraint does not support 'blocked'; no blocked fixture is inserted.
-- Accepted rows are inserted directly to test the RPC filter independently of
-- the pending-to-accepted UPDATE trigger that can create connections.
-- 3. outgoing pending: candidate excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connection_requests (sender_id, receiver_id, status) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000003', 'pending');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: outgoing pending candidate appeared';
  END IF;
  RAISE NOTICE 'PASS: 3. outgoing pending: candidate excluded';
END $$;
ROLLBACK;

-- 3. outgoing accepted: candidate excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connection_requests (sender_id, receiver_id, status) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000003', 'accepted');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: outgoing accepted candidate appeared';
  END IF;
  RAISE NOTICE 'PASS: 3. outgoing accepted: candidate excluded';
END $$;
ROLLBACK;

-- 3. outgoing rejected: candidate excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connection_requests (sender_id, receiver_id, status) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000003', 'rejected');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: outgoing rejected candidate appeared';
  END IF;
  RAISE NOTICE 'PASS: 3. outgoing rejected: candidate excluded';
END $$;
ROLLBACK;

-- 3. incoming pending: candidate excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connection_requests (sender_id, receiver_id, status) VALUES
  ('ea000000-0000-4000-8000-000000000003', 'ea000000-0000-4000-8000-000000000001', 'pending');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: incoming pending candidate appeared';
  END IF;
  RAISE NOTICE 'PASS: 3. incoming pending: candidate excluded';
END $$;
ROLLBACK;

-- 3. incoming accepted: candidate eligible
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connection_requests (sender_id, receiver_id, status) VALUES
  ('ea000000-0000-4000-8000-000000000003', 'ea000000-0000-4000-8000-000000000001', 'accepted');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: incoming accepted eligible candidate missing';
  END IF;
  RAISE NOTICE 'PASS: 3. incoming accepted: candidate eligible';
END $$;
ROLLBACK;

-- 3. incoming rejected: candidate eligible
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now());
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
INSERT INTO public.connection_requests (sender_id, receiver_id, status) VALUES
  ('ea000000-0000-4000-8000-000000000003', 'ea000000-0000-4000-8000-000000000001', 'rejected');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000003') THEN
    RAISE EXCEPTION 'FAIL: incoming rejected eligible candidate missing';
  END IF;
  RAISE NOTICE 'PASS: 3. incoming rejected: candidate eligible';
END $$;
ROLLBACK;


-- 4. Caller excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', now(), now());
-- Explicitly ensure fixture profiles exist, regardless of signup trigger behavior.
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000001') THEN
    RAISE EXCEPTION 'FAIL: caller appeared';
  END IF;
  RAISE NOTICE 'PASS: 4. Caller excluded';
END $$;
ROLLBACK;

-- 5. Different domain excluded
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', now(), now());
-- Explicitly ensure fixture profiles exist, regardless of signup trigger behavior.
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000004') THEN
    RAISE EXCEPTION 'FAIL: different-domain candidate appeared';
  END IF;
  RAISE NOTICE 'PASS: 5. Different domain excluded';
END $$;
ROLLBACK;

-- 6. Signed-out call: expect caught insufficient_privilege and NOTICE PASS.
BEGIN;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT set_config('request.jwt.claim.sub', '', true);
SET LOCAL ROLE anon;
DO $$
DECLARE denied boolean := false;
BEGIN
  BEGIN
    PERFORM * FROM public.get_tour_same_domain_people();
  EXCEPTION WHEN insufficient_privilege THEN
    denied := true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL: anonymous RPC call was not denied'; END IF;
  RAISE NOTICE 'PASS: 6. Signed-out call denied';
END $$;
ROLLBACK;

-- 7. Only user_id is returned
-- Expected: NOTICE PASS and ROLLBACK; any ERROR is a failure.
BEGIN;
INSERT INTO auth.users (id, email, email_confirmed_at, created_at) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', now(), now()),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', now(), now());
-- Explicitly ensure fixture profiles exist, regardless of signup trigger behavior.
INSERT INTO public.profiles (user_id, email, hidden_from_public) VALUES
  ('ea000000-0000-4000-8000-000000000001', 'caller@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000002', 'control@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000003', 'candidate@tour-privacy-fixture.invalid', false),
  ('ea000000-0000-4000-8000-000000000004', 'other@tour-privacy-other.invalid', false)
ON CONFLICT (user_id) DO UPDATE SET hidden_from_public = EXCLUDED.hidden_from_public;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea000000-0000-4000-8000-000000000001"}', true);
SELECT set_config('request.jwt.claim.sub', 'ea000000-0000-4000-8000-000000000001', true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.get_tour_same_domain_people() WHERE user_id = 'ea000000-0000-4000-8000-000000000002') THEN
    RAISE EXCEPTION 'FAIL: eligible control missing; setup or RPC is not working';
  END IF;
  IF (SELECT p.proargnames IS DISTINCT FROM ARRAY['user_id']::text[]
             OR p.proallargtypes IS DISTINCT FROM ARRAY['uuid'::regtype::oid]
             OR p.proargmodes IS DISTINCT FROM ARRAY['t']::"char"[]
      FROM pg_catalog.pg_proc p
      WHERE p.oid = 'public.get_tour_same_domain_people()'::regprocedure) THEN
    RAISE EXCEPTION 'FAIL: RPC output contract is not exactly one uuid user_id';
  END IF;
  RAISE NOTICE 'PASS: 7. Only user_id is returned';
END $$;
ROLLBACK;


