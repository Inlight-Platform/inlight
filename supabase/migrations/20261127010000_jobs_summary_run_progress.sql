BEGIN;

-- FILE DRAFT ONLY: no execution or database behavior is established here.
-- LOCK ORDER: lock the summary RUN row FIRST, then any DELIVERY row.
-- Every function below was checked against this order: acquire/page/release
-- lock only a run row; advance locks run, then its deferred-reference row;
-- begin-for-run locks run, then delivery. Plain snapshot reads in page and
-- advance do not take delivery row locks. No new path may acquire a delivery
-- row lock and then a run row lock.
-- Nothing here sends email, grants delivery authorization, or clears attempt
-- evidence. Function 5 delegates to the existing attempt guard; it does not
-- set authorized_at or authorize a period slot. scan_complete means that the
-- scan finished, never that mail was delivered. Counters describe observations.

CREATE TABLE public.jobs_email_summary_run (
  period_key text NOT NULL,
  frequency text NOT NULL CHECK (frequency IN ('daily', 'weekly')),
  cursor_recipient_id uuid,
  run_owner_token uuid,
  run_lease_expires_at timestamptz,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'scan_complete')),
  considered integer NOT NULL DEFAULT 0,
  recorded_sent integer NOT NULL DEFAULT 0,
  no_items integer NOT NULL DEFAULT 0,
  deferred integer NOT NULL DEFAULT 0,
  invocation_errors integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (period_key, frequency)
);

CREATE TABLE public.jobs_email_summary_run_deferred (
  period_key text NOT NULL,
  frequency text NOT NULL CHECK (frequency IN ('daily', 'weekly')),
  recipient_id uuid NOT NULL,
  reason text NOT NULL,
  last_outcome text,
  first_considered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_considered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  delivery_id uuid,
  PRIMARY KEY (period_key, frequency, recipient_id)
);
-- Deferred rows never authorize sending and never clear attempt evidence.
-- delivery_id is an optional reference only, without a foreign key; the
-- delivery table remains authoritative. Advancement below records recipient
-- references and leaves delivery_id NULL rather than guessing a delivery ID.

ALTER TABLE public.jobs_email_summary_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs_email_summary_run_deferred ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jobs_email_summary_run FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.jobs_email_summary_run_deferred FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.jobs_email_summary_run TO service_role;
GRANT ALL ON public.jobs_email_summary_run_deferred TO service_role;

-- 1. Lease seconds are clamped to 1..120: finite ownership permits handover
-- after a crashed fire. This is not a bound on send latency or completion.
CREATE FUNCTION public.acquire_jobs_email_summary_run(
  p_frequency text, p_run_owner_token uuid, p_lease_seconds integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_period text;
  v_clock timestamptz;
  v_lease_seconds integer;
  v_run public.jobs_email_summary_run%ROWTYPE;
  v_renewed boolean;
BEGIN
  IF p_frequency IS NULL OR p_frequency NOT IN ('daily', 'weekly')
     OR p_run_owner_token IS NULL OR p_lease_seconds IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary run acquisition input';
  END IF;
  v_lease_seconds := GREATEST(1, LEAST(p_lease_seconds, 120));
  IF p_frequency = 'daily' THEN
    v_period := 'daily:' || pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD');
  ELSE
    v_period := 'weekly:' || pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'America/New_York', 'IYYY"-W"IW');
  END IF;
  v_clock := pg_catalog.clock_timestamp();
  IF EXTRACT(HOUR FROM v_clock AT TIME ZONE 'America/New_York') <> 9
     OR (p_frequency = 'weekly' AND EXTRACT(ISODOW FROM v_clock AT TIME ZONE 'America/New_York') <> 1) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'outside_window');
  END IF;

  INSERT INTO public.jobs_email_summary_run (period_key, frequency)
  VALUES (v_period, p_frequency)
  ON CONFLICT (period_key, frequency) DO NOTHING;
  SELECT r.* INTO v_run FROM public.jobs_email_summary_run AS r
  WHERE r.period_key = v_period AND r.frequency = p_frequency FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Jobs summary run disappeared during acquisition';
  END IF;
  -- Recheck the wall clock after any lock wait.
  v_clock := pg_catalog.clock_timestamp();
  IF EXTRACT(HOUR FROM v_clock AT TIME ZONE 'America/New_York') <> 9
     OR (p_frequency = 'weekly' AND EXTRACT(ISODOW FROM v_clock AT TIME ZONE 'America/New_York') <> 1) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'outside_window');
  END IF;
  IF v_run.state = 'scan_complete' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'scan_complete');
  END IF;
  v_renewed := COALESCE(v_run.run_owner_token = p_run_owner_token, false);
  UPDATE public.jobs_email_summary_run AS r
  SET run_owner_token = p_run_owner_token,
      run_lease_expires_at = v_clock + pg_catalog.make_interval(secs => v_lease_seconds),
      updated_at = v_clock
  WHERE r.period_key = v_period AND r.frequency = p_frequency
    AND r.state = 'open'
    AND (r.run_owner_token IS NULL OR r.run_lease_expires_at <= v_clock
      OR r.run_owner_token = p_run_owner_token)
  RETURNING r.* INTO v_run;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'busy');
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'outcome', CASE WHEN v_renewed THEN 'renewed' ELSE 'acquired' END,
    'period_key', v_run.period_key, 'frequency', v_run.frequency,
    'cursor', v_run.cursor_recipient_id, 'expiry', v_run.run_lease_expires_at);
END;
$$;
REVOKE ALL ON FUNCTION public.acquire_jobs_email_summary_run(text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.acquire_jobs_email_summary_run(text, uuid, integer)
  TO service_role;

-- 2. Page size is clamped to 1..100 to bound the returned window. There is
-- no population cap and no OFFSET. This enumerates; it never permits a send.
-- Eligibility is read at this statement's snapshot, not frozen for the period.
CREATE FUNCTION public.page_jobs_email_summary_run(
  p_period_key text, p_frequency text, p_run_owner_token uuid, p_page_size integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_run public.jobs_email_summary_run%ROWTYPE;
  v_page_size integer;
  v_rows jsonb;
BEGIN
  IF p_period_key IS NULL OR p_frequency IS NULL
     OR p_frequency NOT IN ('daily', 'weekly')
     OR p_run_owner_token IS NULL OR p_page_size IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary run page input';
  END IF;
  v_page_size := GREATEST(1, LEAST(p_page_size, 100));
  SELECT r.* INTO v_run FROM public.jobs_email_summary_run AS r
  WHERE r.period_key = p_period_key AND r.frequency = p_frequency FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
  END IF;
  IF v_run.run_owner_token IS DISTINCT FROM p_run_owner_token
     OR v_run.run_lease_expires_at IS NULL
     OR v_run.run_lease_expires_at <= pg_catalog.clock_timestamp()
     OR v_run.state <> 'open' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
  END IF;

  SELECT COALESCE(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object('recipient', page.recipient, 'frequency', page.frequency)
    ORDER BY page.recipient), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT p.user_id AS recipient, p.jobs_email_frequency AS frequency
    FROM public.profiles AS p
    LEFT JOIN public.jobs_email_generation_state AS g ON g.recipient_id = p.user_id
    WHERE p.email_notifications IS TRUE AND p.jobs_email_frequency = p_frequency
      AND (v_run.cursor_recipient_id IS NULL OR p.user_id > v_run.cursor_recipient_id)
      AND NOT EXISTS (
        SELECT 1 FROM public.jobs_email_summary_delivery AS d
        WHERE d.recipient_id = p.user_id AND d.period_key = p_period_key
          AND d.delivery_generation = COALESCE(g.jobs_email_generation, 0)
          AND d.status = 'sent'
      )
    ORDER BY p.user_id
    LIMIT v_page_size
  ) AS page;
  IF v_run.run_lease_expires_at <= pg_catalog.clock_timestamp() THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
  END IF;
  IF pg_catalog.jsonb_array_length(v_rows) = 0 THEN
    UPDATE public.jobs_email_summary_run AS r
    SET state = 'scan_complete', updated_at = pg_catalog.clock_timestamp()
    WHERE r.period_key = p_period_key AND r.frequency = p_frequency
      AND r.run_owner_token = p_run_owner_token
      AND r.run_lease_expires_at > pg_catalog.clock_timestamp()
      AND r.state = 'open';
    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
    END IF;
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'outcome', 'page', 'period_key', p_period_key, 'frequency', p_frequency,
    'rows', v_rows);
END;
$$;
REVOKE ALL ON FUNCTION public.page_jobs_email_summary_run(text, text, uuid, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.page_jobs_email_summary_run(text, text, uuid, integer)
  TO service_role;

-- 3. Dispositions: sent_skip, no_items, attempted_reconcile, resumed,
-- deferred_authorized_unresumable, fresh_result, rowless_deferral,
-- invocation_error. sent_skip additionally requires recorded sent evidence.
-- resumed/fresh_result describe a path, not a completed send: conservatively
-- count and retain them as deferred. A caller that observed recorded sent or
-- no_items should use the corresponding explicit disposition instead.
-- invocation_error increments invocation_errors and also retains a deferred
-- reference. Other deferred dispositions increment deferred. Each considered
-- recipient increments exactly one of the four disposition counters.
CREATE FUNCTION public.advance_jobs_email_summary_run(
  p_period_key text, p_frequency text, p_run_owner_token uuid,
  p_expected_cursor uuid, p_recipient_id uuid,
  p_disposition text, p_defer_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_run public.jobs_email_summary_run%ROWTYPE;
  v_is_deferred boolean;
  v_reason text;
BEGIN
  IF p_disposition IS NULL OR p_disposition NOT IN (
    'sent_skip', 'no_items', 'attempted_reconcile', 'resumed',
    'deferred_authorized_unresumable', 'fresh_result', 'rowless_deferral',
    'invocation_error'
  ) THEN
    RAISE EXCEPTION 'Invalid Jobs summary run disposition';
  END IF;
  IF p_period_key IS NULL OR p_frequency IS NULL
     OR p_frequency NOT IN ('daily', 'weekly')
     OR p_run_owner_token IS NULL OR p_recipient_id IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary run advancement input';
  END IF;
  SELECT r.* INTO v_run FROM public.jobs_email_summary_run AS r
  WHERE r.period_key = p_period_key AND r.frequency = p_frequency FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
  END IF;
  IF v_run.run_owner_token IS DISTINCT FROM p_run_owner_token
     OR v_run.run_lease_expires_at IS NULL
     OR v_run.run_lease_expires_at <= pg_catalog.clock_timestamp()
     OR v_run.state <> 'open' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
  END IF;
  IF v_run.cursor_recipient_id IS DISTINCT FROM p_expected_cursor
     OR (v_run.cursor_recipient_id IS NOT NULL AND p_recipient_id <= v_run.cursor_recipient_id) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'cursor_changed');
  END IF;
  IF p_disposition = 'sent_skip' AND NOT EXISTS (
    SELECT 1 FROM public.jobs_email_summary_delivery AS d
    LEFT JOIN public.jobs_email_generation_state AS g ON g.recipient_id = d.recipient_id
    WHERE d.recipient_id = p_recipient_id AND d.period_key = p_period_key
      AND d.frequency = p_frequency
      AND d.delivery_generation = COALESCE(g.jobs_email_generation, 0)
      AND d.status = 'sent'
  ) THEN
    RAISE EXCEPTION 'Jobs summary sent disposition lacks recorded evidence';
  END IF;
  v_is_deferred := p_disposition NOT IN ('sent_skip', 'no_items');
  v_reason := COALESCE(NULLIF(pg_catalog.btrim(p_defer_reason), ''), p_disposition);

  -- This subtransaction rolls back the deferred upsert if the conditional
  -- cursor write discovers that the lease expired while advancing.
  BEGIN
    IF v_is_deferred THEN
      INSERT INTO public.jobs_email_summary_run_deferred
        (period_key, frequency, recipient_id, reason, last_outcome)
      VALUES (p_period_key, p_frequency, p_recipient_id, v_reason, p_disposition)
      ON CONFLICT (period_key, frequency, recipient_id) DO UPDATE
      SET reason = EXCLUDED.reason, last_outcome = EXCLUDED.last_outcome,
          last_considered_at = pg_catalog.clock_timestamp();
    END IF;
    UPDATE public.jobs_email_summary_run AS r
    SET cursor_recipient_id = p_recipient_id,
        considered = r.considered + 1,
        recorded_sent = r.recorded_sent + CASE WHEN p_disposition = 'sent_skip' THEN 1 ELSE 0 END,
        no_items = r.no_items + CASE WHEN p_disposition = 'no_items' THEN 1 ELSE 0 END,
        deferred = r.deferred + CASE WHEN v_is_deferred AND p_disposition <> 'invocation_error' THEN 1 ELSE 0 END,
        invocation_errors = r.invocation_errors + CASE WHEN p_disposition = 'invocation_error' THEN 1 ELSE 0 END,
        updated_at = pg_catalog.clock_timestamp()
    WHERE r.period_key = p_period_key AND r.frequency = p_frequency
      AND r.run_owner_token = p_run_owner_token
      AND r.run_lease_expires_at > pg_catalog.clock_timestamp()
      AND r.state = 'open'
      AND r.cursor_recipient_id IS NOT DISTINCT FROM p_expected_cursor
      AND (r.cursor_recipient_id IS NULL OR p_recipient_id > r.cursor_recipient_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'J0001', MESSAGE = 'Jobs summary run lease expired during advancement';
    END IF;
  EXCEPTION WHEN SQLSTATE 'J0001' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
  END;
  RETURN pg_catalog.jsonb_build_object('outcome', 'advanced', 'cursor', p_recipient_id);
END;
$$;
REVOKE ALL ON FUNCTION public.advance_jobs_email_summary_run(text, text, uuid, uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.advance_jobs_email_summary_run(text, text, uuid, uuid, uuid, text, text)
  TO service_role;

-- 4. Completion does not prevent an owner from releasing its still-live lease.
CREATE FUNCTION public.release_jobs_email_summary_run(
  p_period_key text, p_frequency text, p_run_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF p_period_key IS NULL OR p_frequency IS NULL
     OR p_frequency NOT IN ('daily', 'weekly') OR p_run_owner_token IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary run release input';
  END IF;
  UPDATE public.jobs_email_summary_run AS r
  SET run_owner_token = NULL, run_lease_expires_at = NULL,
      updated_at = pg_catalog.clock_timestamp()
  WHERE r.period_key = p_period_key AND r.frequency = p_frequency
    AND r.run_owner_token = p_run_owner_token
    AND r.run_lease_expires_at > pg_catalog.clock_timestamp();
  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'released');
  END IF;
  RETURN pg_catalog.jsonb_build_object('outcome', 'lease_lost');
END;
$$;
REVOKE ALL ON FUNCTION public.release_jobs_email_summary_run(text, text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_jobs_email_summary_run(text, text, uuid)
  TO service_role;

-- 5. Successful acquisition is NOT external dispatch. Lease expiry or a time
-- change between acquisition and the provider call remains possible: no
-- zero-gap or delivery guarantee is made. Run and delivery tokens are separate.
CREATE FUNCTION public.begin_jobs_email_send_attempt_for_run(
  p_period_key text, p_frequency text, p_run_owner_token uuid,
  p_delivery_id uuid, p_delivery_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_run public.jobs_email_summary_run%ROWTYPE;
  v_period text;
  v_clock timestamptz;
BEGIN
  IF p_period_key IS NULL OR p_frequency IS NULL
     OR p_frequency NOT IN ('daily', 'weekly') OR p_run_owner_token IS NULL
     OR p_delivery_id IS NULL OR p_delivery_owner_token IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary run send attempt input';
  END IF;
  -- Lock run FIRST. No delivery row is locked on an unavailable-run path.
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
  -- Then lock only the matching delivery. The unchanged guard checks its
  -- delivery owner, authorization, attempts and payload predicates.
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
