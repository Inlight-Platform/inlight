BEGIN;

-- Enqueue-time guards do not replace the durable opt-out boundary deferred
-- to the delivery piece; eligibility is re-checked there at send time.
CREATE FUNCTION public.capture_jobs_match_for_summary()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  eligible_recipient_id uuid;
  queue_generation integer;
  queue_snapshot jsonb;
BEGIN
  BEGIN
    -- Profiles belong to auth users, and the authenticated opportunities
    -- SELECT policy permits those users to view opportunity rows.
    SELECT profile.user_id, COALESCE(generation.jobs_email_generation, 0),
      jsonb_build_object('opportunity_id', opportunity.id, 'opportunity_title', opportunity.title, 'matched_roles', opportunity.roles)
    INTO eligible_recipient_id, queue_generation, queue_snapshot
    FROM public.profiles AS profile
    JOIN public.opportunities AS opportunity
      ON opportunity.id = (NEW.data ->> 'opportunity_id')::uuid
    LEFT JOIN public.jobs_email_generation_state AS generation ON generation.recipient_id = profile.user_id
    WHERE profile.user_id = NEW.user_id
      AND opportunity.type = 'job'
      AND opportunity.status = 'open'
      -- Date-only values mean midnight UTC; timestamps with an explicit zone
      -- retain their instant; unzoned date-times fail closed. End-of-day
      -- handling needs a product decision, a timezone choice, and consistent
      -- changes to the feed, capture, and sender.
      AND CASE
        WHEN opportunity.deadline IS NULL THEN true
        WHEN opportunity.deadline ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          THEN (opportunity.deadline::date::timestamp AT TIME ZONE 'UTC') >= now()
        WHEN opportunity.deadline ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?([Zz]|[+-][0-9]{2}(:?[0-9]{2})?)$'
          THEN opportunity.deadline::timestamptz >= now()
        ELSE false
      END
      AND profile.email_notifications IS TRUE
      AND profile.jobs_email_frequency IN ('daily', 'weekly');
  EXCEPTION WHEN OTHERS THEN
    eligible_recipient_id := NULL;
    RAISE WARNING 'Jobs match queue eligibility lookup failed.';
  END;

  IF eligible_recipient_id IS NOT NULL THEN
    INSERT INTO public.jobs_email_summary_queue
      (notification_id, context_notification_id, recipient_id, event_kind, status, item_snapshot, stamped_generation)
    VALUES (NEW.id, NULL, eligible_recipient_id, 'job_match', 'pending', queue_snapshot, queue_generation);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.capture_jobs_match_for_summary() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER capture_jobs_match_for_summary
AFTER INSERT ON public.notifications
FOR EACH ROW
WHEN (NEW.type = 'job_match')
EXECUTE FUNCTION public.capture_jobs_match_for_summary();

COMMIT;
