BEGIN;

-- The same-owner reauthorization early return remains an authorization-history
-- response. SQL acquisition rechecks preferences and generation before an attempt.
-- This boundary is at acquisition only: Off may commit after acquisition and
-- before provider dispatch; that window remains open.
CREATE OR REPLACE FUNCTION public.begin_jobs_email_send_attempt(
  p_delivery_id uuid, p_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_changed bigint;
  v_recipient_id uuid;
  v_generation integer;
  v_frequency text;
  v_master boolean;
BEGIN
  IF p_delivery_id IS NULL OR p_owner_token IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary send attempt input';
  END IF;
  -- Read identity without a delivery lock, then lock generation first.
  SELECT d.recipient_id INTO v_recipient_id
  FROM public.jobs_email_summary_delivery AS d WHERE d.id = p_delivery_id;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_started');
  END IF;
  PERFORM 1 FROM public.jobs_email_generation_state AS g
  WHERE g.recipient_id = v_recipient_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_started');
  END IF;
  SELECT g.jobs_email_generation, p.jobs_email_frequency, p.email_notifications
  INTO v_generation, v_frequency, v_master
  FROM public.jobs_email_generation_state AS g
  LEFT JOIN public.profiles AS p ON p.user_id = g.recipient_id
  WHERE g.recipient_id = v_recipient_id;
  IF NOT FOUND OR v_master IS DISTINCT FROM TRUE OR v_frequency IS NULL
     OR v_frequency NOT IN ('daily', 'weekly') THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_started');
  END IF;
  UPDATE public.jobs_email_summary_delivery AS d
  SET attempts = 1, first_attempt_at = pg_catalog.clock_timestamp()
  WHERE d.id = p_delivery_id
    AND d.owner_token = p_owner_token
    AND d.authorized_at IS NOT NULL
    AND d.attempts = 0
    AND d.first_attempt_at IS NULL
    AND d.payload_digest IS NOT NULL
    AND d.to_address IS NOT NULL
    AND d.from_address IS NOT NULL
    AND d.subject IS NOT NULL
    AND d.html IS NOT NULL
    AND d.status = 'composing'
    AND d.recipient_id = v_recipient_id
    AND d.frequency = v_frequency
    AND d.delivery_generation = v_generation
  RETURNING d.id INTO v_id;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed = 1 THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'acquired', 'delivery_id', v_id);
  END IF;
  RETURN pg_catalog.jsonb_build_object('outcome', 'already_started');
END;
$$;
REVOKE ALL ON FUNCTION public.begin_jobs_email_send_attempt(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_jobs_email_send_attempt(uuid, uuid)
  TO service_role;

-- Lock order: run -> generation -> delivery. Preference predicates remain in
-- the shared guard; the window and lease are rechecked after all lock waits.
CREATE OR REPLACE FUNCTION public.begin_jobs_email_send_attempt_for_run(
  p_period_key text, p_frequency text, p_run_owner_token uuid,
  p_delivery_id uuid, p_delivery_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_run public.jobs_email_summary_run%ROWTYPE;
  v_period text;
  v_clock timestamptz;
  v_recipient_id uuid;
BEGIN
  IF p_period_key IS NULL OR p_frequency IS NULL
     OR p_frequency NOT IN ('daily', 'weekly') OR p_run_owner_token IS NULL
     OR p_delivery_id IS NULL OR p_delivery_owner_token IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary run send attempt input';
  END IF;
  SELECT r.* INTO v_run FROM public.jobs_email_summary_run AS r
  WHERE r.period_key = p_period_key AND r.frequency = p_frequency FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'run_unavailable');
  END IF;
  IF v_run.run_owner_token IS DISTINCT FROM p_run_owner_token
     OR v_run.run_lease_expires_at IS NULL
     OR v_run.run_lease_expires_at <= pg_catalog.clock_timestamp()
     OR v_run.state <> 'open' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'run_unavailable');
  END IF;
  -- Run is locked; read delivery identity without locking it, then lock generation.
  SELECT d.recipient_id INTO v_recipient_id FROM public.jobs_email_summary_delivery AS d
  WHERE d.id = p_delivery_id AND d.period_key = p_period_key AND d.frequency = p_frequency;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'run_unavailable');
  END IF;
  PERFORM 1 FROM public.jobs_email_generation_state AS g
  WHERE g.recipient_id = v_recipient_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'run_unavailable');
  END IF;
  -- Delivery is locked only after the run and generation locks.
  PERFORM 1 FROM public.jobs_email_summary_delivery AS d
  WHERE d.id = p_delivery_id AND d.period_key = p_period_key
    AND d.frequency = p_frequency FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'run_unavailable');
  END IF;
  IF p_frequency = 'daily' THEN
    v_period := 'daily:' || pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD');
  ELSE
    v_period := 'weekly:' || pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'America/New_York', 'IYYY"-W"IW');
  END IF;
  v_clock := pg_catalog.clock_timestamp();
  IF v_period IS DISTINCT FROM p_period_key
     OR v_run.run_lease_expires_at <= v_clock
     OR EXTRACT(HOUR FROM v_clock AT TIME ZONE 'America/New_York') <> 9
     OR (p_frequency = 'weekly' AND EXTRACT(ISODOW FROM v_clock AT TIME ZONE 'America/New_York') <> 1) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'run_unavailable');
  END IF;
  RETURN public.begin_jobs_email_send_attempt(p_delivery_id, p_delivery_owner_token);
END;
$$;
REVOKE ALL ON FUNCTION public.begin_jobs_email_send_attempt_for_run(text, text, uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.begin_jobs_email_send_attempt_for_run(text, text, uuid, uuid, uuid)
  TO service_role;

COMMIT;
