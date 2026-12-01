BEGIN;

-- SB2: durable send-attempt guard for the Jobs summary sender.
-- KNOWN: claim writes status 'composing'; authorize sets authorized_at only.
-- KNOWN: the delivery row carries attempts, first_attempt_at,
-- provider_message_id. PROPOSED: refusal outcomes are normal results, not
-- exceptions; each update matches 0 or 1 rows by primary key. NULL inputs
-- are rejected explicitly; a NULL status never slips past a NOT IN.
CREATE FUNCTION public.begin_jobs_email_send_attempt(
  p_delivery_id uuid, p_owner_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_changed bigint;
BEGIN
  IF p_delivery_id IS NULL OR p_owner_token IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary send attempt input';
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

CREATE FUNCTION public.record_jobs_email_send_result(
  p_delivery_id uuid, p_owner_token uuid, p_status text,
  p_provider_message_id text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_changed bigint;
BEGIN
  IF p_delivery_id IS NULL OR p_owner_token IS NULL OR p_status IS NULL THEN
    RAISE EXCEPTION 'Invalid Jobs summary send result input';
  END IF;
  IF p_status = 'sent' THEN
    IF p_provider_message_id IS NULL OR pg_catalog.length(p_provider_message_id) = 0 THEN
      RAISE EXCEPTION 'Jobs summary sent result requires a provider message id';
    END IF;
    UPDATE public.jobs_email_summary_delivery AS d
    SET status = 'sent', provider_message_id = p_provider_message_id
    WHERE d.id = p_delivery_id
      AND d.owner_token = p_owner_token
      AND d.authorized_at IS NOT NULL
      AND d.attempts = 1
      AND d.status = 'composing'
    RETURNING d.id INTO v_id;
  ELSIF p_status = 'failed' OR p_status = 'send_outcome_unknown' THEN
    IF p_provider_message_id IS NOT NULL THEN
      RAISE EXCEPTION 'Jobs summary non-sent result carries no provider message id';
    END IF;
    UPDATE public.jobs_email_summary_delivery AS d
    SET status = p_status
    WHERE d.id = p_delivery_id
      AND d.owner_token = p_owner_token
      AND d.authorized_at IS NOT NULL
      AND d.attempts = 1
      AND d.status = 'composing'
    RETURNING d.id INTO v_id;
  ELSE
    RAISE EXCEPTION 'Invalid Jobs summary send result status';
  END IF;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed = 1 THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'recorded', 'delivery_id', v_id);
  END IF;
  RETURN pg_catalog.jsonb_build_object('outcome', 'record_refused');
END;
$$;
REVOKE ALL ON FUNCTION public.record_jobs_email_send_result(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_jobs_email_send_result(uuid, uuid, text, text)
  TO service_role;

COMMIT;
