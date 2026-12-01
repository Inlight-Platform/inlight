BEGIN;

-- Generation is stored outside profiles, so this update cannot recurse into
-- the profiles trigger. Claim, lease and authorization checks are deferred;
-- this foundation alone does not close the Off-transition race.
CREATE FUNCTION public.discard_pending_jobs_summary_on_off()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_generation integer;
BEGIN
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
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.discard_pending_jobs_summary_on_off() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER discard_pending_jobs_summary_on_off
AFTER UPDATE OF email_notifications, jobs_email_frequency ON public.profiles
FOR EACH ROW
WHEN (
  (OLD.email_notifications IS TRUE AND NEW.email_notifications IS NOT TRUE)
  OR (OLD.jobs_email_frequency IN ('daily', 'weekly') AND NEW.jobs_email_frequency = 'off')
)
EXECUTE FUNCTION public.discard_pending_jobs_summary_on_off();

COMMIT;
