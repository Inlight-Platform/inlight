-- Jobs summary email: slots, guards, sweep, claim, persist and authorize.
BEGIN;

-- 1. KNOWN: The foundation grants service_role access and revokes client
-- access to the protected state tables; this slot follows that pattern.
-- PROPOSED: The three identity columns are also the referenced slot key.
CREATE TABLE public.jobs_email_summary_slot (
  recipient_id uuid NOT NULL,
  period_key text NOT NULL,
  delivery_generation integer NOT NULL,
  authorized boolean NOT NULL DEFAULT false
);

ALTER TABLE public.jobs_email_summary_slot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jobs_email_summary_slot FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.jobs_email_summary_slot TO service_role;

-- 2. KNOWN: A new NOT NULL column with constant DEFAULT 0 supplies 0 to
-- existing generation rows, so this addition alone cannot violate NOT NULL.
-- PROPOSED: The revision is separate from the opt-out generation.
ALTER TABLE public.jobs_email_generation_state
  ADD COLUMN jobs_email_frequency_revision integer NOT NULL DEFAULT 0;

-- 3. PROPOSED: Existing attempts are not backfilled. The new attempt fields
-- are nullable here; later routines must require complete values before use.
-- The composite slot FK uses the existing recipient and period with the new
-- generation, so the binding does not duplicate the slot identity.
ALTER TABLE public.jobs_email_summary_delivery
  ADD COLUMN member_ids uuid[],
  ADD COLUMN attestation uuid[],
  ADD COLUMN payload_digest text,
  ADD COLUMN delivery_generation integer,
  ADD COLUMN frequency_revision integer;

-- 4. KNOWN: period_key and frequency are nullable in the foundation draft.
-- PROPOSED: Stop with row counts before tightening either column or adding
-- the slot uniqueness constraint. No existing attempt is changed or deleted.
DO $$
DECLARE
  missing_period_count bigint;
  missing_frequency_count bigint;
  duplicate_slot_count bigint;
BEGIN
  SELECT count(*) INTO missing_period_count
  FROM public.jobs_email_summary_delivery WHERE period_key IS NULL;
  SELECT count(*) INTO missing_frequency_count
  FROM public.jobs_email_summary_delivery WHERE frequency IS NULL;
  SELECT count(*) INTO duplicate_slot_count
  FROM (
    SELECT recipient_id, period_key, delivery_generation
    FROM public.jobs_email_summary_slot
    GROUP BY recipient_id, period_key, delivery_generation
    HAVING count(*) > 1
  ) AS duplicate_slots;

  IF missing_period_count > 0 OR missing_frequency_count > 0 OR duplicate_slot_count > 0 THEN
    RAISE EXCEPTION 'Jobs email schema guard: null periods %, null frequencies %, duplicate slot identities %',
      missing_period_count, missing_frequency_count, duplicate_slot_count;
  END IF;
END;
$$;

-- 5. PROPOSED: Slot uniqueness replaces delivery-period uniqueness. The
-- original status values and the authorized_at column remain in place.
ALTER TABLE public.jobs_email_summary_slot
  ADD CONSTRAINT jobs_email_summary_slot_identity_key
  UNIQUE (recipient_id, period_key, delivery_generation);

ALTER TABLE public.jobs_email_generation_state
  ADD CONSTRAINT jobs_email_generation_state_frequency_revision_check
  CHECK (jobs_email_frequency_revision >= 0);

ALTER TABLE public.jobs_email_summary_delivery
  ALTER COLUMN period_key SET NOT NULL,
  ALTER COLUMN frequency SET NOT NULL,
  DROP CONSTRAINT jobs_email_summary_delivery_recipient_id_period_key_key,
  DROP CONSTRAINT jobs_email_summary_delivery_status_check,
  ADD CONSTRAINT jobs_email_summary_delivery_status_check
    CHECK (status IN ('pending', 'composing', 'authorized', 'sent', 'failed', 'send_outcome_unknown', 'cancelled')),
  ADD CONSTRAINT jobs_email_summary_delivery_slot_fkey
    FOREIGN KEY (recipient_id, period_key, delivery_generation)
    REFERENCES public.jobs_email_summary_slot (recipient_id, period_key, delivery_generation);

-- 6. PROPOSED: The later claim routine will construct period_key as:
-- daily:  'daily:' || to_char(now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD')
-- weekly: 'weekly:' || to_char(now() AT TIME ZONE 'America/New_York', 'IYYY"-W"IW')
-- ASSUMPTION: The target PostgreSQL major version and year-boundary outputs
-- remain for the later database-test gate. No scheduling is implemented here.


-- 7. KNOWN: The signup trigger inserts profiles; the foundation Off trigger
-- runs after profile updates. These AFTER triggers keep the profile operation
-- before generation coordination. A failed outer transaction rolls back the
-- generation change. ASSUMPTION: Lock waits and transaction visibility are
-- subject to the later database-test gate.
CREATE FUNCTION public.coordinate_jobs_email_profile_lifecycle()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  inserted_recipient uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.jobs_email_generation_state (recipient_id)
    VALUES (NEW.user_id)
    ON CONFLICT (recipient_id) DO NOTHING
    RETURNING recipient_id INTO inserted_recipient;
    IF inserted_recipient IS NULL THEN
      PERFORM 1 FROM public.jobs_email_generation_state
      WHERE recipient_id = NEW.user_id FOR UPDATE;
      UPDATE public.jobs_email_generation_state
      SET jobs_email_generation = jobs_email_generation + 1
      WHERE recipient_id = NEW.user_id;
    END IF;
    RETURN NEW;
  END IF;

  INSERT INTO public.jobs_email_generation_state (recipient_id)
  VALUES (OLD.user_id) ON CONFLICT (recipient_id) DO NOTHING;
  PERFORM 1 FROM public.jobs_email_generation_state
  WHERE recipient_id = OLD.user_id FOR UPDATE;
  UPDATE public.jobs_email_generation_state
  SET jobs_email_generation = jobs_email_generation + 1
  WHERE recipient_id = OLD.user_id;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.coordinate_jobs_email_profile_lifecycle() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER coordinate_jobs_email_profile_lifecycle
AFTER INSERT OR DELETE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.coordinate_jobs_email_profile_lifecycle();

-- 8. PROPOSED: Each real frequency change advances the revision under the
-- recipient generation lock. The original Off upsert and discard statements
-- below are preserved. A daily/weekly change does not discard or advance the
-- opt-out generation. ASSUMPTION: Concurrent lock behavior needs DB tests.
CREATE OR REPLACE FUNCTION public.discard_pending_jobs_summary_on_off()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_generation integer;
BEGIN
  IF OLD.jobs_email_frequency IS DISTINCT FROM NEW.jobs_email_frequency THEN
    INSERT INTO public.jobs_email_generation_state (recipient_id)
    VALUES (NEW.user_id) ON CONFLICT (recipient_id) DO NOTHING;
    PERFORM 1 FROM public.jobs_email_generation_state
    WHERE recipient_id = NEW.user_id FOR UPDATE;
    UPDATE public.jobs_email_generation_state
    SET jobs_email_frequency_revision = jobs_email_frequency_revision + 1
    WHERE recipient_id = NEW.user_id;
  END IF;

  IF (OLD.email_notifications IS TRUE AND NEW.email_notifications IS NOT TRUE)
     OR (OLD.jobs_email_frequency IN ('daily', 'weekly') AND NEW.jobs_email_frequency = 'off') THEN
    INSERT INTO public.jobs_email_generation_state AS generation (recipient_id, jobs_email_generation)
    VALUES (NEW.user_id, 1)
    ON CONFLICT (recipient_id) DO UPDATE
      SET jobs_email_generation = generation.jobs_email_generation + 1
    RETURNING jobs_email_generation INTO current_generation;

    DELETE FROM public.jobs_email_summary_queue AS queue
    WHERE queue.recipient_id = NEW.user_id
      AND (queue.status = 'pending' OR (queue.status = 'claimed' AND queue.stamped_generation < current_generation))
      AND (queue.delivery_id IS NULL OR EXISTS (
        SELECT 1 FROM public.jobs_email_summary_delivery AS delivery
        WHERE delivery.id = queue.delivery_id
          AND delivery.authorized_at IS NULL
          AND delivery.status NOT IN ('authorized', 'sent', 'send_outcome_unknown')
      ));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER discard_pending_jobs_summary_on_off ON public.profiles;
CREATE TRIGGER discard_pending_jobs_summary_on_off
AFTER UPDATE OF email_notifications, jobs_email_frequency ON public.profiles
FOR EACH ROW
WHEN (
  (OLD.email_notifications IS TRUE AND NEW.email_notifications IS NOT TRUE)
  OR (OLD.jobs_email_frequency IS DISTINCT FROM NEW.jobs_email_frequency)
)
EXECUTE FUNCTION public.discard_pending_jobs_summary_on_off();

-- 9. KNOWN: The foundation revokes all from PUBLIC, anon and authenticated,
-- and grants ALL to service_role on generation and delivery. This draft grants
-- ALL to service_role on the new slot. Live memberships and additional grants
-- are UNKNOWN. PROPOSED: Remove the explicitly granted TRUNCATE privilege;
-- retain SELECT, INSERT and UPDATE. Queue permissions remain unchanged.
REVOKE TRUNCATE ON public.jobs_email_generation_state FROM service_role;
REVOKE TRUNCATE ON public.jobs_email_summary_slot FROM service_role;
REVOKE TRUNCATE ON public.jobs_email_summary_delivery FROM service_role;

-- 10. PROPOSED: Normal roles including service_role cannot delete or truncate
-- these evidence tables or move rows to new identities. An owner or superuser
-- can bypass protections. First-write counter inflation by direct insert for a
-- recipient with no generation row remains a limitation for review, not an
-- accepted risk. There are no insert-shape guards or status-transition table.
CREATE FUNCTION public.reject_jobs_email_evidence_removal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Jobs email evidence cannot be deleted or truncated';
END;
$$;
REVOKE ALL ON FUNCTION public.reject_jobs_email_evidence_removal() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_jobs_generation_delete BEFORE DELETE ON public.jobs_email_generation_state
FOR EACH ROW EXECUTE FUNCTION public.reject_jobs_email_evidence_removal();
CREATE TRIGGER protect_jobs_generation_truncate BEFORE TRUNCATE ON public.jobs_email_generation_state
FOR EACH STATEMENT EXECUTE FUNCTION public.reject_jobs_email_evidence_removal();
CREATE TRIGGER protect_jobs_slot_delete BEFORE DELETE ON public.jobs_email_summary_slot
FOR EACH ROW EXECUTE FUNCTION public.reject_jobs_email_evidence_removal();
CREATE TRIGGER protect_jobs_slot_truncate BEFORE TRUNCATE ON public.jobs_email_summary_slot
FOR EACH STATEMENT EXECUTE FUNCTION public.reject_jobs_email_evidence_removal();
CREATE TRIGGER protect_jobs_delivery_delete BEFORE DELETE ON public.jobs_email_summary_delivery
FOR EACH ROW EXECUTE FUNCTION public.reject_jobs_email_evidence_removal();
CREATE TRIGGER protect_jobs_delivery_truncate BEFORE TRUNCATE ON public.jobs_email_summary_delivery
FOR EACH STATEMENT EXECUTE FUNCTION public.reject_jobs_email_evidence_removal();

-- 11. PROPOSED: Counters cannot decrease, and an evidence identity cannot
-- move. The checks permit the existing generation upsert and lifecycle writes.
CREATE FUNCTION public.guard_jobs_email_generation_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
     OR NEW.jobs_email_generation < OLD.jobs_email_generation
     OR NEW.jobs_email_frequency_revision < OLD.jobs_email_frequency_revision THEN
    RAISE EXCEPTION 'Jobs email generation evidence is immutable or monotonic';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_jobs_email_generation_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_jobs_email_generation_update BEFORE UPDATE ON public.jobs_email_generation_state
FOR EACH ROW EXECUTE FUNCTION public.guard_jobs_email_generation_update();

-- 12. PROPOSED: A slot identity is fixed and its authorization is write-once.
CREATE FUNCTION public.guard_jobs_email_slot_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
     OR NEW.period_key IS DISTINCT FROM OLD.period_key
     OR NEW.delivery_generation IS DISTINCT FROM OLD.delivery_generation
     OR (OLD.authorized IS TRUE AND NEW.authorized IS DISTINCT FROM TRUE) THEN
    RAISE EXCEPTION 'Jobs email slot evidence is immutable';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_jobs_email_slot_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_jobs_email_slot_update BEFORE UPDATE ON public.jobs_email_summary_slot
FOR EACH ROW EXECUTE FUNCTION public.guard_jobs_email_slot_update();

-- 13. PROPOSED: Attempt identity is fixed at claim; the remaining evidence is
-- write-once, including against clearing. Cancellation is terminal. Sender
-- status transitions are not otherwise restricted in this draft.
CREATE FUNCTION public.guard_jobs_email_delivery_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.recipient_id IS DISTINCT FROM OLD.recipient_id
     OR NEW.period_key IS DISTINCT FROM OLD.period_key
     OR NEW.frequency IS DISTINCT FROM OLD.frequency
     OR (OLD.delivery_generation IS NOT NULL AND NEW.delivery_generation IS DISTINCT FROM OLD.delivery_generation)
     OR (OLD.frequency_revision IS NOT NULL AND NEW.frequency_revision IS DISTINCT FROM OLD.frequency_revision)
     OR (OLD.member_ids IS NOT NULL AND NEW.member_ids IS DISTINCT FROM OLD.member_ids)
     OR (OLD.attestation IS NOT NULL AND NEW.attestation IS DISTINCT FROM OLD.attestation)
     OR (OLD.payload_digest IS NOT NULL AND NEW.payload_digest IS DISTINCT FROM OLD.payload_digest)
     OR (OLD.to_address IS NOT NULL AND NEW.to_address IS DISTINCT FROM OLD.to_address)
     OR (OLD.from_address IS NOT NULL AND NEW.from_address IS DISTINCT FROM OLD.from_address)
     OR (OLD.subject IS NOT NULL AND NEW.subject IS DISTINCT FROM OLD.subject)
     OR (OLD.html IS NOT NULL AND NEW.html IS DISTINCT FROM OLD.html)
     OR (OLD.provider_message_id IS NOT NULL AND NEW.provider_message_id IS DISTINCT FROM OLD.provider_message_id)
     OR (OLD.authorized_at IS NOT NULL AND NEW.authorized_at IS DISTINCT FROM OLD.authorized_at)
     OR (OLD.status = 'cancelled' AND NEW.status IS DISTINCT FROM 'cancelled') THEN
    RAISE EXCEPTION 'Jobs email delivery evidence is immutable';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_jobs_email_delivery_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_jobs_email_delivery_update BEFORE UPDATE ON public.jobs_email_summary_delivery
FOR EACH ROW EXECUTE FUNCTION public.guard_jobs_email_delivery_update();

-- 14. PROPOSED: A shared helper binds the four exact UTF-8 payload fields to
-- the digest. It enforces structural integrity, not content accuracy or any
-- provider guarantee. ASSUMPTION: Encoding and digest behavior require the
-- later PostgreSQL database-test gate.
CREATE FUNCTION public.jobs_email_payload_digest(
  p_to_address text, p_from_address text, p_subject text, p_html text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  part text;
  field_bytes bytea;
  payload_bytes bytea := pg_catalog.decode('', 'hex');
BEGIN
  IF p_to_address IS NULL OR p_from_address IS NULL OR p_subject IS NULL OR p_html IS NULL THEN
    RAISE EXCEPTION 'Jobs email payload must be complete';
  END IF;
  FOREACH part IN ARRAY ARRAY[p_to_address, p_from_address, p_subject, p_html] LOOP
    field_bytes := pg_catalog.convert_to(part, 'UTF8');
    payload_bytes := payload_bytes
      || pg_catalog.decode(pg_catalog.lpad(pg_catalog.to_hex(pg_catalog.octet_length(field_bytes)), 8, '0'), 'hex')
      || field_bytes;
  END LOOP;
  RETURN pg_catalog.encode(extensions.digest(payload_bytes, 'sha256'), 'hex');
END;
$$;
REVOKE ALL ON FUNCTION public.jobs_email_payload_digest(text, text, text, text)
  FROM PUBLIC, anon, authenticated;

-- PROPOSED: D.1 1.1-1.7; runtime lock behavior is DB-GATE and unproved.
CREATE FUNCTION public.sweep_jobs_email_summary(p_recipient_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_generation integer;
  v_revision integer;
  v_frequency text;
  v_master boolean;
  v_snapshot jsonb;
  v_entry jsonb;
  v_slot record;
  v_attempt public.jobs_email_summary_delivery%ROWTYPE;
  v_queue public.jobs_email_summary_queue%ROWTYPE;
  v_missing_slot uuid[] := ARRAY[]::uuid[];
  v_eligible uuid[] := ARRAY[]::uuid[];
  v_ready uuid[] := ARRAY[]::uuid[];
  v_ids uuid[];
  v_current uuid[];
  v_id uuid;
  v_attempt_id uuid;
  v_bad boolean;
  v_swept integer := 0;
  v_normal integer := 0;
  v_anomalies integer := 0;
  v_changed bigint;
BEGIN
  IF p_recipient_id IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary sweep recipient';
  END IF;

  INSERT INTO public.jobs_email_generation_state (recipient_id)
  VALUES (p_recipient_id) ON CONFLICT (recipient_id) DO NOTHING;
  PERFORM 1 FROM public.jobs_email_generation_state AS g
  WHERE g.recipient_id = p_recipient_id FOR UPDATE;
  SELECT g.jobs_email_generation, g.jobs_email_frequency_revision,
         p.jobs_email_frequency, p.email_notifications
  INTO v_generation, v_revision, v_frequency, v_master
  FROM public.jobs_email_generation_state AS g
  LEFT JOIN public.profiles AS p ON p.user_id = g.recipient_id
  WHERE g.recipient_id = p_recipient_id;

  -- S3: one statement freezes attempts and their currently bound queue IDs.
  SELECT COALESCE(pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'id', d.id, 'recipient', d.recipient_id, 'period', d.period_key,
      'generation', d.delivery_generation, 'frequency', d.frequency,
      'revision', d.frequency_revision, 'queue_ids',
      COALESCE((SELECT pg_catalog.jsonb_agg(q.id ORDER BY q.id)
                FROM public.jobs_email_summary_queue AS q
                WHERE q.delivery_id = d.id), '[]'::jsonb))
    ORDER BY d.id), '[]'::jsonb)
  INTO v_snapshot
  FROM public.jobs_email_summary_delivery AS d
  WHERE d.recipient_id = p_recipient_id
    AND d.authorized_at IS NULL AND d.status <> 'cancelled'
    AND (d.delivery_generation IS NULL
      OR d.delivery_generation IS DISTINCT FROM v_generation
      OR d.frequency IS DISTINCT FROM v_frequency
      OR d.frequency_revision IS DISTINCT FROM v_revision);

  -- S4: all stamped slots precede any attempt lock.
  FOR v_slot IN
    SELECT DISTINCT e.value->>'period' AS period_key,
           (e.value->>'generation')::integer AS generation
    FROM pg_catalog.jsonb_array_elements(v_snapshot) AS e(value)
    WHERE e.value->>'generation' IS NOT NULL
    ORDER BY period_key, generation
  LOOP
    PERFORM 1 FROM public.jobs_email_summary_slot AS s
    WHERE s.recipient_id = p_recipient_id
      AND s.period_key = v_slot.period_key
      AND s.delivery_generation = v_slot.generation FOR UPDATE;
    IF NOT FOUND THEN
      FOR v_entry IN SELECT e.value
        FROM pg_catalog.jsonb_array_elements(v_snapshot) AS e(value)
        WHERE e.value->>'period' = v_slot.period_key
          AND (e.value->>'generation')::integer = v_slot.generation
      LOOP
        v_missing_slot := pg_catalog.array_append(v_missing_slot, (v_entry->>'id')::uuid);
      END LOOP;
    END IF;
  END LOOP;

  -- S5: classify snapshot attempts before taking any queue lock.
  FOR v_entry IN SELECT e.value
    FROM pg_catalog.jsonb_array_elements(v_snapshot) AS e(value)
    ORDER BY (e.value->>'id')::uuid
  LOOP
    v_attempt_id := (v_entry->>'id')::uuid;
    IF v_attempt_id = ANY(v_missing_slot) THEN
      v_anomalies := v_anomalies + 1;
      CONTINUE;
    END IF;
    SELECT d.* INTO v_attempt FROM public.jobs_email_summary_delivery AS d
    WHERE d.id = v_attempt_id FOR UPDATE;
    IF NOT FOUND THEN
      v_anomalies := v_anomalies + 1;
      CONTINUE;
    END IF;
    IF v_attempt.recipient_id IS DISTINCT FROM (v_entry->>'recipient')::uuid
       OR v_attempt.period_key IS DISTINCT FROM v_entry->>'period'
       OR v_attempt.delivery_generation IS DISTINCT FROM (v_entry->>'generation')::integer
       OR v_attempt.frequency IS DISTINCT FROM v_entry->>'frequency'
       OR v_attempt.frequency_revision IS DISTINCT FROM (v_entry->>'revision')::integer THEN
      v_anomalies := v_anomalies + 1;
      CONTINUE;
    END IF;
    SELECT ARRAY(SELECT x.value::uuid
      FROM pg_catalog.jsonb_array_elements_text(v_entry->'queue_ids') AS x(value)
      ORDER BY x.value::uuid) INTO v_ids;
    IF v_attempt.authorized_at IS NOT NULL OR v_attempt.status = 'cancelled' THEN
      SELECT COALESCE(pg_catalog.array_agg(q.id ORDER BY q.id), ARRAY[]::uuid[])
      INTO v_current FROM public.jobs_email_summary_queue AS q
      WHERE q.delivery_id = v_attempt_id;
      IF v_current IS DISTINCT FROM v_ids THEN
        v_anomalies := v_anomalies + 1;
      ELSE
        v_normal := v_normal + 1;
      END IF;
      CONTINUE;
    END IF;
    v_eligible := pg_catalog.array_append(v_eligible, v_attempt_id);
  END LOOP;

  -- S6: lock only snapshot IDs; inspect the complete bound set by plain read.
  FOR v_entry IN SELECT e.value
    FROM pg_catalog.jsonb_array_elements(v_snapshot) AS e(value)
    WHERE (e.value->>'id')::uuid = ANY(v_eligible)
    ORDER BY (e.value->>'id')::uuid
  LOOP
    v_attempt_id := (v_entry->>'id')::uuid;
    SELECT ARRAY(SELECT x.value::uuid
      FROM pg_catalog.jsonb_array_elements_text(v_entry->'queue_ids') AS x(value)
      ORDER BY x.value::uuid) INTO v_ids;
    v_bad := false;
    FOREACH v_id IN ARRAY v_ids LOOP
      SELECT q.* INTO v_queue FROM public.jobs_email_summary_queue AS q
      WHERE q.id = v_id FOR UPDATE;
      IF NOT FOUND THEN
        v_bad := true;
      ELSIF v_queue.delivery_id IS DISTINCT FROM v_attempt_id
         OR v_queue.recipient_id IS DISTINCT FROM (v_entry->>'recipient')::uuid
         OR v_queue.status IS DISTINCT FROM 'claimed' THEN
        v_bad := true;
      END IF;
    END LOOP;
    SELECT COALESCE(pg_catalog.array_agg(q.id ORDER BY q.id), ARRAY[]::uuid[])
    INTO v_current FROM public.jobs_email_summary_queue AS q
    WHERE q.delivery_id = v_attempt_id;
    IF v_bad OR v_current IS DISTINCT FROM v_ids THEN
      v_anomalies := v_anomalies + 1;
    ELSE
      v_ready := pg_catalog.array_append(v_ready, v_attempt_id);
    END IF;
  END LOOP;

  -- S7: all target rows are already locked; count each exact update.
  FOR v_entry IN SELECT e.value
    FROM pg_catalog.jsonb_array_elements(v_snapshot) AS e(value)
    WHERE (e.value->>'id')::uuid = ANY(v_ready)
    ORDER BY (e.value->>'id')::uuid
  LOOP
    v_attempt_id := (v_entry->>'id')::uuid;
    SELECT ARRAY(SELECT x.value::uuid
      FROM pg_catalog.jsonb_array_elements_text(v_entry->'queue_ids') AS x(value)
      ORDER BY x.value::uuid) INTO v_ids;
    WITH changed AS (
      UPDATE public.jobs_email_summary_delivery AS d SET status = 'cancelled'
      WHERE d.id = v_attempt_id AND d.authorized_at IS NULL
        AND d.status <> 'cancelled'
      RETURNING d.id
    ) SELECT pg_catalog.count(*) INTO v_changed FROM changed;
    IF v_changed <> 1 THEN
      RAISE EXCEPTION 'Jobs summary sweep attempt count mismatch';
    END IF;
    WITH changed AS (
      UPDATE public.jobs_email_summary_queue AS q
      SET status = 'pending', delivery_id = NULL, claimed_at = NULL
      WHERE q.id = ANY(v_ids) AND q.delivery_id = v_attempt_id
        AND q.recipient_id = (v_entry->>'recipient')::uuid AND q.status = 'claimed'
      RETURNING q.id
    ) SELECT pg_catalog.count(*) INTO v_changed FROM changed;
    IF v_changed <> pg_catalog.cardinality(v_ids) THEN
      RAISE EXCEPTION 'Jobs summary sweep queue count mismatch';
    END IF;
    v_swept := v_swept + 1;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object(
    'swept', v_swept, 'skipped_normal', v_normal, 'anomalies', v_anomalies);
END;
$$;
REVOKE ALL ON FUNCTION public.sweep_jobs_email_summary(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sweep_jobs_email_summary(uuid) TO service_role;

-- The following CLAIM detects stale attempts and returns needs_sweep; it does not sweep.
-- PROPOSED: D.2 2.1-2.9; runtime lock behavior is DB-GATE and unproved.
-- Outcomes: preference_unavailable, needs_sweep, slot_missing, period_authorized,
-- multiple_attempts, attempt_changed, incomplete_attempt, existing, owned,
-- fresh_owner_required, recovered, no_items, candidates_changed,
-- bind_shortfall, claimed.
CREATE FUNCTION public.claim_jobs_email_summary(
  p_recipient_id uuid, p_frequency text, p_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_generation integer;
  v_revision integer;
  v_frequency text;
  v_master boolean;
  v_period text;
  v_slot_authorized boolean;
  v_has_history boolean;
  v_slot_exists boolean;
  v_count bigint;
  v_changed bigint;
  v_attempt public.jobs_email_summary_delivery%ROWTYPE;
  v_members uuid[];
  v_actual uuid[];
  v_bound uuid[];
  v_attempt_id uuid;
  v_observed_owner uuid;
  v_observed_lease timestamptz;
BEGIN
  IF p_recipient_id IS NULL OR p_owner_token IS NULL
     OR p_frequency IS NULL OR p_frequency NOT IN ('daily', 'weekly') THEN
    RAISE EXCEPTION 'Invalid Jobs summary claim';
  END IF;

  -- C1-C2: generation first, followed by a separate read.
  INSERT INTO public.jobs_email_generation_state (recipient_id)
  VALUES (p_recipient_id) ON CONFLICT (recipient_id) DO NOTHING;
  PERFORM 1 FROM public.jobs_email_generation_state AS g
  WHERE g.recipient_id = p_recipient_id FOR UPDATE;
  SELECT g.jobs_email_generation, g.jobs_email_frequency_revision,
         p.jobs_email_frequency, p.email_notifications
  INTO v_generation, v_revision, v_frequency, v_master
  FROM public.jobs_email_generation_state AS g
  LEFT JOIN public.profiles AS p ON p.user_id = g.recipient_id
  WHERE g.recipient_id = p_recipient_id;

  IF v_master IS DISTINCT FROM TRUE
     OR v_frequency IS DISTINCT FROM p_frequency
     OR v_frequency NOT IN ('daily', 'weekly') THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'preference_unavailable');
  END IF;

  -- C4: detection only.
  IF EXISTS (SELECT 1 FROM public.jobs_email_summary_delivery AS d
    WHERE d.recipient_id = p_recipient_id AND d.authorized_at IS NULL
      AND d.status <> 'cancelled'
      AND (d.delivery_generation IS NULL
        OR d.delivery_generation IS DISTINCT FROM v_generation
        OR d.frequency IS DISTINCT FROM v_frequency
        OR d.frequency_revision IS DISTINCT FROM v_revision)) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'needs_sweep');
  END IF;

  IF p_frequency = 'daily' THEN
    v_period := 'daily:' || pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'America/New_York', 'YYYY-MM-DD');
  ELSE
    v_period := 'weekly:' || pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'America/New_York', 'IYYY"-W"IW');
  END IF;

  -- C5: existing history with no slot is reported without repair.
  SELECT EXISTS (SELECT 1 FROM public.jobs_email_summary_delivery AS d
    WHERE d.recipient_id = p_recipient_id AND d.period_key = v_period
      AND d.delivery_generation = v_generation)
  INTO v_has_history;
  SELECT EXISTS (SELECT 1 FROM public.jobs_email_summary_slot AS s
    WHERE s.recipient_id = p_recipient_id AND s.period_key = v_period
      AND s.delivery_generation = v_generation)
  INTO v_slot_exists;
  IF v_has_history AND NOT v_slot_exists THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'slot_missing');
  END IF;
  IF NOT v_has_history AND NOT v_slot_exists THEN
    INSERT INTO public.jobs_email_summary_slot
      (recipient_id, period_key, delivery_generation)
    VALUES (p_recipient_id, v_period, v_generation)
    ON CONFLICT (recipient_id, period_key, delivery_generation) DO NOTHING;
  END IF;
  SELECT s.authorized INTO v_slot_authorized
  FROM public.jobs_email_summary_slot AS s
  WHERE s.recipient_id = p_recipient_id AND s.period_key = v_period
    AND s.delivery_generation = v_generation FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'slot_missing');
  END IF;
  IF v_slot_authorized IS TRUE THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'period_authorized');
  END IF;

  -- C6: an existing attempt never falls through to new membership.
  SELECT pg_catalog.count(*) INTO v_count
  FROM public.jobs_email_summary_delivery AS d
  WHERE d.recipient_id = p_recipient_id AND d.period_key = v_period
    AND d.delivery_generation = v_generation
    AND d.authorized_at IS NULL AND d.status <> 'cancelled';
  IF v_count > 1 THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'multiple_attempts');
  END IF;
  IF v_count = 1 THEN
    SELECT d.* INTO v_attempt FROM public.jobs_email_summary_delivery AS d
    WHERE d.recipient_id = p_recipient_id AND d.period_key = v_period
      AND d.delivery_generation = v_generation
      AND d.authorized_at IS NULL AND d.status <> 'cancelled'
    FOR UPDATE;
    IF NOT FOUND THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'attempt_changed');
    END IF;
    IF v_attempt.recipient_id IS DISTINCT FROM p_recipient_id
       OR v_attempt.period_key IS DISTINCT FROM v_period
       OR v_attempt.delivery_generation IS DISTINCT FROM v_generation THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'attempt_changed');
    END IF;
    IF v_attempt.lease_expires_at > pg_catalog.clock_timestamp() THEN
      IF v_attempt.owner_token IS DISTINCT FROM p_owner_token THEN
        RETURN pg_catalog.jsonb_build_object('outcome', 'owned');
      END IF;
      RETURN pg_catalog.jsonb_build_object('outcome', 'existing', 'delivery_id', v_attempt.id);
    END IF;
    PERFORM 1 FROM public.jobs_email_summary_queue AS q
    WHERE q.delivery_id = v_attempt.id ORDER BY q.created_at, q.id FOR UPDATE;
    SELECT COALESCE(pg_catalog.array_agg(q.id ORDER BY q.created_at, q.id), ARRAY[]::uuid[])
    INTO v_actual FROM public.jobs_email_summary_queue AS q
    WHERE q.delivery_id = v_attempt.id;
    IF v_attempt.frequency IS DISTINCT FROM v_frequency
       OR v_attempt.frequency_revision IS DISTINCT FROM v_revision
       OR v_attempt.member_ids IS NULL OR pg_catalog.cardinality(v_attempt.member_ids) = 0
       OR v_attempt.owner_token IS NULL OR v_attempt.lease_expires_at IS NULL
       OR v_actual IS DISTINCT FROM v_attempt.member_ids
       OR EXISTS (SELECT 1 FROM public.jobs_email_summary_queue AS q
         WHERE q.delivery_id = v_attempt.id
           AND (q.recipient_id IS DISTINCT FROM p_recipient_id
             OR q.status IS DISTINCT FROM 'claimed'
             OR q.stamped_generation IS DISTINCT FROM v_generation)) THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'incomplete_attempt');
    END IF;
    v_observed_owner := v_attempt.owner_token;
    v_observed_lease := v_attempt.lease_expires_at;
    IF p_owner_token IS NOT DISTINCT FROM v_observed_owner THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'fresh_owner_required');
    END IF;
    UPDATE public.jobs_email_summary_delivery AS d
    SET owner_token = p_owner_token,
        lease_expires_at = pg_catalog.clock_timestamp() + interval '15 minutes'
    WHERE d.id = v_attempt.id AND d.owner_token = v_observed_owner
      AND d.lease_expires_at = v_observed_lease
      AND d.lease_expires_at <= pg_catalog.clock_timestamp()
      AND d.authorized_at IS NULL AND d.status <> 'cancelled'
      AND d.delivery_generation = v_generation AND d.frequency = v_frequency
      AND d.frequency_revision = v_revision
      AND d.member_ids = v_actual
      AND d.member_ids = (SELECT COALESCE(pg_catalog.array_agg(q.id ORDER BY q.created_at, q.id), ARRAY[]::uuid[])
                          FROM public.jobs_email_summary_queue AS q
                          WHERE q.delivery_id = d.id)
      AND NOT EXISTS (SELECT 1 FROM public.jobs_email_summary_queue AS q
        WHERE q.delivery_id = d.id AND
          (q.recipient_id IS DISTINCT FROM p_recipient_id
           OR q.status IS DISTINCT FROM 'claimed'
           OR q.stamped_generation IS DISTINCT FROM v_generation));
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> 1 THEN
      RAISE EXCEPTION 'Jobs summary recovery update changed unexpected row count: %', v_changed;
    END IF;
    RETURN pg_catalog.jsonb_build_object('outcome', 'recovered', 'delivery_id', v_attempt.id);
  END IF;

  -- C7-C8: select without locking, then insert the frozen attempt.
  SELECT COALESCE(pg_catalog.array_agg(q.id ORDER BY q.created_at, q.id), ARRAY[]::uuid[])
  INTO v_members FROM public.jobs_email_summary_queue AS q
  WHERE q.recipient_id = p_recipient_id AND q.status = 'pending'
    AND q.delivery_id IS NULL AND q.stamped_generation = v_generation;
  IF pg_catalog.cardinality(v_members) = 0 THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'no_items');
  END IF;
  INSERT INTO public.jobs_email_summary_delivery
    (recipient_id, period_key, delivery_generation, frequency, frequency_revision,
     member_ids, item_count, status, owner_token, lease_expires_at)
  VALUES (p_recipient_id, v_period, v_generation, v_frequency, v_revision,
          v_members, pg_catalog.cardinality(v_members), 'composing', p_owner_token,
          pg_catalog.clock_timestamp() + interval '15 minutes')
  RETURNING id INTO v_attempt_id;

  -- C9: lock and recheck exactly the selected IDs.
  PERFORM 1 FROM public.jobs_email_summary_queue AS q
  WHERE q.id = ANY(v_members) ORDER BY q.created_at, q.id FOR UPDATE;
  SELECT COALESCE(pg_catalog.array_agg(q.id ORDER BY q.created_at, q.id), ARRAY[]::uuid[])
  INTO v_actual FROM public.jobs_email_summary_queue AS q
  WHERE q.id = ANY(v_members) AND q.recipient_id = p_recipient_id
    AND q.status = 'pending' AND q.delivery_id IS NULL
    AND q.stamped_generation = v_generation;
  IF v_actual IS DISTINCT FROM v_members THEN
    UPDATE public.jobs_email_summary_delivery AS d SET status = 'cancelled'
    WHERE d.id = v_attempt_id AND d.authorized_at IS NULL AND d.status <> 'cancelled';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> 1 THEN
      RAISE EXCEPTION 'Jobs summary candidate cancellation count mismatch';
    END IF;
    RETURN pg_catalog.jsonb_build_object('outcome', 'candidates_changed');
  END IF;
  WITH bound AS (
    UPDATE public.jobs_email_summary_queue AS q
    SET status = 'claimed', delivery_id = v_attempt_id, claimed_at = pg_catalog.clock_timestamp()
    WHERE q.id = ANY(v_members) AND q.recipient_id = p_recipient_id
      AND q.status = 'pending' AND q.delivery_id IS NULL
      AND q.stamped_generation = v_generation
    RETURNING q.id
  )
  SELECT COALESCE(pg_catalog.array_agg(b.id ORDER BY b.id), ARRAY[]::uuid[])
  INTO v_bound FROM bound AS b;
  IF pg_catalog.cardinality(v_bound) <> pg_catalog.cardinality(v_members) THEN
    UPDATE public.jobs_email_summary_queue AS q
    SET status = 'pending', delivery_id = NULL, claimed_at = NULL
    WHERE q.id = ANY(v_bound) AND q.delivery_id = v_attempt_id;
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> pg_catalog.cardinality(v_bound) THEN
      RAISE EXCEPTION 'Jobs summary cleanup count mismatch';
    END IF;
    UPDATE public.jobs_email_summary_delivery AS d SET status = 'cancelled'
    WHERE d.id = v_attempt_id AND d.authorized_at IS NULL AND d.status <> 'cancelled';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> 1 THEN
      RAISE EXCEPTION 'Jobs summary shortfall cancellation count mismatch';
    END IF;
    RETURN pg_catalog.jsonb_build_object('outcome', 'bind_shortfall');
  END IF;

  -- C10: refresh the lease only after queue-lock waits and successful binding.
  UPDATE public.jobs_email_summary_delivery AS d
  SET lease_expires_at = pg_catalog.clock_timestamp() + interval '15 minutes'
  WHERE d.id = v_attempt_id AND d.authorized_at IS NULL;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> 1 THEN
    RAISE EXCEPTION 'Jobs summary lease count mismatch';
  END IF;
  RETURN pg_catalog.jsonb_build_object('outcome', 'claimed', 'delivery_id', v_attempt_id);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_jobs_email_summary(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_jobs_email_summary(uuid, text, uuid) TO service_role;

-- PROPOSED: Persist a verified payload for a locked attempt.
-- Runtime lock behavior is DB-GATE; writers outside I.2 are not covered.
CREATE FUNCTION public.persist_jobs_email_summary(
  p_recipient_id uuid, p_delivery_id uuid, p_owner_token uuid,
  p_to_address text, p_from_address text, p_subject text, p_html text,
  p_attestation uuid[]
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_generation integer;
  v_revision integer;
  v_frequency text;
  v_master boolean;
  v_lead public.jobs_email_summary_delivery%ROWTYPE;
  v_attempt public.jobs_email_summary_delivery%ROWTYPE;
  v_slot public.jobs_email_summary_slot%ROWTYPE;
  v_ids uuid[];
  v_changed bigint;
  v_instant timestamptz;
  v_id_ok boolean;
  v_recipient_ok boolean;
  v_owner_ok boolean;
  v_lease_ok boolean;
  v_authorized_ok boolean;
  v_to_ok boolean;
  v_from_ok boolean;
  v_subject_ok boolean;
  v_html_ok boolean;
  v_attestation_ok boolean;
  v_digest_ok boolean;
BEGIN
  IF p_recipient_id IS NULL OR p_delivery_id IS NULL OR p_owner_token IS NULL
     OR p_to_address IS NULL OR p_from_address IS NULL OR p_subject IS NULL
     OR p_html IS NULL OR p_attestation IS NULL
     OR EXISTS (SELECT 1 FROM pg_catalog.unnest(p_attestation) AS a(value) WHERE a.value IS NULL) THEN
    RAISE EXCEPTION 'Invalid Jobs summary persist input';
  END IF;

  INSERT INTO public.jobs_email_generation_state (recipient_id)
  VALUES (p_recipient_id) ON CONFLICT (recipient_id) DO NOTHING;
  PERFORM 1 FROM public.jobs_email_generation_state AS g
  WHERE g.recipient_id = p_recipient_id FOR UPDATE;
  SELECT g.jobs_email_generation, g.jobs_email_frequency_revision,
         p.jobs_email_frequency, p.email_notifications
  INTO v_generation, v_revision, v_frequency, v_master
  FROM public.jobs_email_generation_state AS g
  LEFT JOIN public.profiles AS p ON p.user_id = g.recipient_id
  WHERE g.recipient_id = p_recipient_id;

  SELECT d.* INTO v_lead FROM public.jobs_email_summary_delivery AS d
  WHERE d.id = p_delivery_id AND d.recipient_id = p_recipient_id;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'attempt_not_found');
  END IF;
  IF v_lead.delivery_generation IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'unstamped_needs_sweep');
  END IF;
  SELECT s.* INTO v_slot FROM public.jobs_email_summary_slot AS s
  WHERE s.recipient_id = v_lead.recipient_id AND s.period_key = v_lead.period_key
    AND s.delivery_generation = v_lead.delivery_generation FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'slot_missing');
  END IF;
  SELECT d.* INTO v_attempt FROM public.jobs_email_summary_delivery AS d
  WHERE d.id = p_delivery_id AND d.recipient_id = p_recipient_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'attempt_not_found');
  END IF;
  IF v_attempt.recipient_id IS DISTINCT FROM v_slot.recipient_id
     OR v_attempt.period_key IS DISTINCT FROM v_slot.period_key
     OR v_attempt.delivery_generation IS DISTINCT FROM v_slot.delivery_generation THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'identity_anomaly');
  END IF;
  SELECT COALESCE(pg_catalog.array_agg(s.id ORDER BY s.created_at, s.id), ARRAY[]::uuid[])
  INTO v_ids FROM (
    SELECT q.id, q.created_at FROM public.jobs_email_summary_queue AS q
    WHERE q.delivery_id = v_attempt.id ORDER BY q.created_at, q.id FOR UPDATE
  ) AS s;

  IF v_attempt.status = 'cancelled' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'cancelled');
  END IF;
  IF v_attempt.authorized_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_authorized');
  END IF;
  IF v_attempt.owner_token IS DISTINCT FROM p_owner_token THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'owned');
  END IF;

  IF v_attempt.delivery_generation IS DISTINCT FROM v_generation
     OR v_attempt.frequency IS DISTINCT FROM v_frequency
     OR v_attempt.frequency_revision IS DISTINCT FROM v_revision THEN
    IF EXISTS (SELECT 1 FROM public.jobs_email_summary_queue AS q
      WHERE q.delivery_id = v_attempt.id
        AND (q.recipient_id IS DISTINCT FROM v_attempt.recipient_id
          OR q.status IS DISTINCT FROM 'claimed')) THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'stale_refused');
    END IF;
    WITH changed AS (
      UPDATE public.jobs_email_summary_delivery AS d SET status = 'cancelled'
      WHERE d.id = v_attempt.id AND d.authorized_at IS NULL AND d.status <> 'cancelled'
      RETURNING d.id
    ) SELECT pg_catalog.count(*) INTO v_changed FROM changed;
    IF v_changed <> 1 THEN
      RAISE EXCEPTION 'Jobs summary persist cancellation count mismatch: %', v_changed;
    END IF;
    WITH changed AS (
      UPDATE public.jobs_email_summary_queue AS q
      SET status = 'pending', delivery_id = NULL, claimed_at = NULL
      WHERE q.id = ANY(v_ids) AND q.delivery_id = v_attempt.id
        AND q.recipient_id = v_attempt.recipient_id AND q.status = 'claimed'
      RETURNING q.id
    ) SELECT pg_catalog.count(*) INTO v_changed FROM changed;
    IF v_changed <> pg_catalog.cardinality(v_ids) THEN
      RAISE EXCEPTION 'Jobs summary persist unbind count mismatch: %', v_changed;
    END IF;
    RETURN pg_catalog.jsonb_build_object('outcome', 'stale_cancelled',
      'cancelled_count', 1, 'unbound_count', v_changed);
  END IF;

  IF v_attempt.lease_expires_at IS NULL
     OR v_attempt.lease_expires_at <= pg_catalog.clock_timestamp() THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_expired');
  END IF;
  IF v_attempt.member_ids IS NULL OR pg_catalog.cardinality(v_attempt.member_ids) = 0
     OR v_ids IS DISTINCT FROM v_attempt.member_ids
     OR v_attempt.delivery_generation IS DISTINCT FROM v_generation
     OR EXISTS (SELECT 1 FROM public.jobs_email_summary_queue AS q
       WHERE q.delivery_id = v_attempt.id
         AND (q.recipient_id IS DISTINCT FROM v_attempt.recipient_id
           OR q.status IS DISTINCT FROM 'claimed'
           OR q.stamped_generation IS DISTINCT FROM v_attempt.delivery_generation
           OR q.stamped_generation IS DISTINCT FROM v_generation)) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'membership_refused');
  END IF;
  IF p_attestation IS DISTINCT FROM v_ids THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'attestation_mismatch');
  END IF;
  IF v_attempt.payload_digest IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'digest_present');
  END IF;
  IF v_attempt.to_address IS NOT NULL OR v_attempt.from_address IS NOT NULL
     OR v_attempt.subject IS NOT NULL OR v_attempt.html IS NOT NULL
     OR v_attempt.attestation IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'partial_payload');
  END IF;

  WITH t AS MATERIALIZED (
    SELECT pg_catalog.clock_timestamp() AS now_ts
  ), u AS (
    UPDATE public.jobs_email_summary_delivery AS d
    SET to_address = p_to_address, from_address = p_from_address,
        subject = p_subject, html = p_html, attestation = p_attestation,
        payload_digest = public.jobs_email_payload_digest(
          p_to_address, p_from_address, p_subject, p_html),
        lease_expires_at = t.now_ts + interval '15 minutes'
    FROM t
    WHERE d.id = v_attempt.id AND d.recipient_id = v_attempt.recipient_id
      AND d.owner_token = p_owner_token AND d.lease_expires_at > t.now_ts
      AND d.authorized_at IS NULL AND d.to_address IS NULL
      AND d.from_address IS NULL AND d.subject IS NULL AND d.html IS NULL
      AND d.attestation IS NULL AND d.payload_digest IS NULL
    RETURNING d.id
  ), diagnostics AS (
    SELECT d.id = v_attempt.id AS id_ok,
           d.recipient_id = v_attempt.recipient_id AS recipient_ok,
           d.owner_token = p_owner_token AS owner_ok,
           d.lease_expires_at > t.now_ts AS lease_ok,
           d.authorized_at IS NULL AS authorized_ok,
           d.to_address IS NULL AS to_ok, d.from_address IS NULL AS from_ok,
           d.subject IS NULL AS subject_ok, d.html IS NULL AS html_ok,
           d.attestation IS NULL AS attestation_ok,
           d.payload_digest IS NULL AS digest_ok
    FROM t LEFT JOIN public.jobs_email_summary_delivery AS d ON d.id = v_attempt.id
  )
  SELECT (SELECT pg_catalog.count(*) FROM u), t.now_ts,
         diagnostics.id_ok, diagnostics.recipient_ok, diagnostics.owner_ok,
         diagnostics.lease_ok, diagnostics.authorized_ok, diagnostics.to_ok,
         diagnostics.from_ok, diagnostics.subject_ok, diagnostics.html_ok,
         diagnostics.attestation_ok, diagnostics.digest_ok
  INTO v_changed, v_instant, v_id_ok, v_recipient_ok, v_owner_ok,
       v_lease_ok, v_authorized_ok, v_to_ok, v_from_ok, v_subject_ok,
       v_html_ok, v_attestation_ok, v_digest_ok
  FROM t CROSS JOIN diagnostics;

  IF v_changed = 1 THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'persisted', 'delivery_id', v_attempt.id);
  END IF;
  IF v_changed = 0 AND v_lease_ok IS FALSE
     AND v_id_ok IS TRUE AND v_recipient_ok IS TRUE AND v_owner_ok IS TRUE
     AND v_authorized_ok IS TRUE AND v_to_ok IS TRUE AND v_from_ok IS TRUE
     AND v_subject_ok IS TRUE AND v_html_ok IS TRUE AND v_attestation_ok IS TRUE
     AND v_digest_ok IS TRUE THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_expired');
  END IF;
  RAISE EXCEPTION 'Jobs summary persist update count mismatch: %', v_changed;
END;
$$;
REVOKE ALL ON FUNCTION public.persist_jobs_email_summary(uuid, uuid, uuid, text, text, text, text, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.persist_jobs_email_summary(uuid, uuid, uuid, text, text, text, text, uuid[])
  TO service_role;

-- PROPOSED: Authorize a verified attempt and its period slot.
-- Runtime lock behavior is DB-GATE; writers outside I.2 are not covered.
CREATE FUNCTION public.authorize_jobs_email_summary(
  p_recipient_id uuid, p_delivery_id uuid, p_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_generation integer;
  v_revision integer;
  v_frequency text;
  v_master boolean;
  v_lead public.jobs_email_summary_delivery%ROWTYPE;
  v_attempt public.jobs_email_summary_delivery%ROWTYPE;
  v_slot public.jobs_email_summary_slot%ROWTYPE;
  v_ids uuid[];
  v_changed bigint;
  v_instant timestamptz;
  v_id_ok boolean;
  v_recipient_ok boolean;
  v_owner_ok boolean;
  v_lease_ok boolean;
  v_authorized_ok boolean;
BEGIN
  IF p_recipient_id IS NULL OR p_delivery_id IS NULL OR p_owner_token IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary authorize input';
  END IF;

  INSERT INTO public.jobs_email_generation_state (recipient_id)
  VALUES (p_recipient_id) ON CONFLICT (recipient_id) DO NOTHING;
  PERFORM 1 FROM public.jobs_email_generation_state AS g
  WHERE g.recipient_id = p_recipient_id FOR UPDATE;
  SELECT g.jobs_email_generation, g.jobs_email_frequency_revision,
         p.jobs_email_frequency, p.email_notifications
  INTO v_generation, v_revision, v_frequency, v_master
  FROM public.jobs_email_generation_state AS g
  LEFT JOIN public.profiles AS p ON p.user_id = g.recipient_id
  WHERE g.recipient_id = p_recipient_id;

  SELECT d.* INTO v_lead FROM public.jobs_email_summary_delivery AS d
  WHERE d.id = p_delivery_id AND d.recipient_id = p_recipient_id;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'attempt_not_found');
  END IF;
  IF v_lead.delivery_generation IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'unstamped_needs_sweep');
  END IF;
  SELECT s.* INTO v_slot FROM public.jobs_email_summary_slot AS s
  WHERE s.recipient_id = v_lead.recipient_id AND s.period_key = v_lead.period_key
    AND s.delivery_generation = v_lead.delivery_generation FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'slot_missing');
  END IF;
  SELECT d.* INTO v_attempt FROM public.jobs_email_summary_delivery AS d
  WHERE d.id = p_delivery_id AND d.recipient_id = p_recipient_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'attempt_not_found');
  END IF;
  SELECT COALESCE(pg_catalog.array_agg(s.id ORDER BY s.created_at, s.id), ARRAY[]::uuid[])
  INTO v_ids FROM (
    SELECT q.id, q.created_at FROM public.jobs_email_summary_queue AS q
    WHERE q.delivery_id = v_attempt.id ORDER BY q.created_at, q.id FOR UPDATE
  ) AS s;

  IF v_attempt.authorized_at IS NOT NULL
     AND v_attempt.owner_token = p_owner_token THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_authorized_same_owner',
      'delivery_id', v_attempt.id, 'authorized_at', v_attempt.authorized_at);
  END IF;
  IF v_attempt.recipient_id IS DISTINCT FROM v_slot.recipient_id
     OR v_attempt.period_key IS DISTINCT FROM v_slot.period_key
     OR v_attempt.delivery_generation IS DISTINCT FROM v_slot.delivery_generation THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'identity_anomaly');
  END IF;
  IF v_attempt.status = 'cancelled' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'cancelled');
  END IF;
  IF v_attempt.owner_token IS DISTINCT FROM p_owner_token THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'owned');
  END IF;

  IF v_attempt.authorized_at IS NULL AND
     (v_attempt.delivery_generation IS DISTINCT FROM v_generation
     OR v_attempt.frequency IS DISTINCT FROM v_frequency
     OR v_attempt.frequency_revision IS DISTINCT FROM v_revision) THEN
    IF EXISTS (SELECT 1 FROM public.jobs_email_summary_queue AS q
      WHERE q.delivery_id = v_attempt.id
        AND (q.recipient_id IS DISTINCT FROM v_attempt.recipient_id
          OR q.status IS DISTINCT FROM 'claimed')) THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'stale_refused');
    END IF;
    WITH changed AS (
      UPDATE public.jobs_email_summary_delivery AS d SET status = 'cancelled'
      WHERE d.id = v_attempt.id AND d.authorized_at IS NULL AND d.status <> 'cancelled'
      RETURNING d.id
    ) SELECT pg_catalog.count(*) INTO v_changed FROM changed;
    IF v_changed <> 1 THEN
      RAISE EXCEPTION 'Jobs summary authorize cancellation count mismatch: %', v_changed;
    END IF;
    WITH changed AS (
      UPDATE public.jobs_email_summary_queue AS q
      SET status = 'pending', delivery_id = NULL, claimed_at = NULL
      WHERE q.id = ANY(v_ids) AND q.delivery_id = v_attempt.id
        AND q.recipient_id = v_attempt.recipient_id AND q.status = 'claimed'
      RETURNING q.id
    ) SELECT pg_catalog.count(*) INTO v_changed FROM changed;
    IF v_changed <> pg_catalog.cardinality(v_ids) THEN
      RAISE EXCEPTION 'Jobs summary authorize unbind count mismatch: %', v_changed;
    END IF;
    RETURN pg_catalog.jsonb_build_object('outcome', 'stale_cancelled',
      'cancelled_count', 1, 'unbound_count', v_changed);
  END IF;

  IF v_master IS DISTINCT FROM TRUE OR v_frequency IS NULL
     OR v_frequency NOT IN ('daily', 'weekly') THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'preference_unavailable');
  END IF;
  IF v_attempt.lease_expires_at IS NULL
     OR v_attempt.lease_expires_at <= pg_catalog.clock_timestamp() THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'lease_expired');
  END IF;
  IF v_attempt.member_ids IS NULL OR pg_catalog.cardinality(v_attempt.member_ids) = 0
     OR v_ids IS DISTINCT FROM v_attempt.member_ids
     OR v_attempt.delivery_generation IS DISTINCT FROM v_generation
     OR EXISTS (SELECT 1 FROM public.jobs_email_summary_queue AS q
       WHERE q.delivery_id = v_attempt.id
         AND (q.recipient_id IS DISTINCT FROM v_attempt.recipient_id
           OR q.status IS DISTINCT FROM 'claimed'
           OR q.stamped_generation IS DISTINCT FROM v_attempt.delivery_generation
           OR q.stamped_generation IS DISTINCT FROM v_generation)) THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'membership_refused');
  END IF;

  IF v_attempt.payload_digest IS NULL OR v_attempt.to_address IS NULL
     OR v_attempt.from_address IS NULL OR v_attempt.subject IS NULL
     OR v_attempt.html IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'payload_missing');
  END IF;
  IF public.jobs_email_payload_digest(v_attempt.to_address, v_attempt.from_address,
       v_attempt.subject, v_attempt.html) IS DISTINCT FROM v_attempt.payload_digest THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'digest_mismatch');
  END IF;
  IF v_slot.authorized IS NOT FALSE THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'period_authorized');
  END IF;

  WITH t AS MATERIALIZED (
    SELECT pg_catalog.clock_timestamp() AS now_ts
  ), u AS (
    UPDATE public.jobs_email_summary_delivery AS d
    SET authorized_at = t.now_ts
    FROM t
    WHERE d.id = v_attempt.id AND d.recipient_id = v_attempt.recipient_id
      AND d.owner_token = p_owner_token AND d.lease_expires_at > t.now_ts
      AND d.authorized_at IS NULL
    RETURNING d.id
  ), diagnostics AS (
    SELECT d.id = v_attempt.id AS id_ok,
           d.recipient_id = v_attempt.recipient_id AS recipient_ok,
           d.owner_token = p_owner_token AS owner_ok,
           d.lease_expires_at > t.now_ts AS lease_ok,
           d.authorized_at IS NULL AS authorized_ok
    FROM t LEFT JOIN public.jobs_email_summary_delivery AS d ON d.id = v_attempt.id
  )
  SELECT (SELECT pg_catalog.count(*) FROM u), t.now_ts,
         diagnostics.id_ok, diagnostics.recipient_ok, diagnostics.owner_ok,
         diagnostics.lease_ok, diagnostics.authorized_ok
  INTO v_changed, v_instant, v_id_ok, v_recipient_ok, v_owner_ok,
       v_lease_ok, v_authorized_ok
  FROM t CROSS JOIN diagnostics;

  IF v_changed <> 1 THEN
    IF v_changed = 0 AND v_lease_ok IS FALSE AND v_id_ok IS TRUE
       AND v_recipient_ok IS TRUE AND v_owner_ok IS TRUE
       AND v_authorized_ok IS TRUE THEN
      RETURN pg_catalog.jsonb_build_object('outcome', 'lease_expired');
    END IF;
    RAISE EXCEPTION 'Jobs summary authorize update count mismatch: %', v_changed;
  END IF;
  UPDATE public.jobs_email_summary_slot AS s SET authorized = true
  WHERE s.recipient_id = v_slot.recipient_id AND s.period_key = v_slot.period_key
    AND s.delivery_generation = v_slot.delivery_generation AND s.authorized = false;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed <> 1 THEN
    RAISE EXCEPTION 'Jobs summary authorize slot count mismatch: %', v_changed;
  END IF;
  RETURN pg_catalog.jsonb_build_object('outcome', 'authorized', 'delivery_id', v_attempt.id);
END;
$$;
REVOKE ALL ON FUNCTION public.authorize_jobs_email_summary(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.authorize_jobs_email_summary(uuid, uuid, uuid)
  TO service_role;

-- Persist and authorize are complete in this migration. The scheduler is a separate later change.

COMMIT;
