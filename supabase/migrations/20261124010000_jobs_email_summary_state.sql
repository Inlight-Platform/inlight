BEGIN;

-- These tables are read and written only by server-side code. A quarantined
-- row is never eligible for sending. Queue eligibility requires a protected
-- server-side path: a verified Jobs context match for submissions, or the
-- future insert-time capture for job_match, never a client-updatable
-- notification row alone. Profiles have client table-level UPDATE grants, so
-- generation lives in a separate server-only table. Claim/authorization and
-- lease enforcement are deferred; the generation alone does not close races.
CREATE TABLE public.jobs_email_generation_state (
  recipient_id uuid PRIMARY KEY,
  jobs_email_generation integer NOT NULL DEFAULT 0 CHECK (jobs_email_generation >= 0)
);

CREATE TABLE public.jobs_email_summary_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL UNIQUE REFERENCES public.notifications(id),
  event_kind text NOT NULL CHECK (event_kind IN ('application_submitted', 'job_match')),
  recipient_id uuid NOT NULL,
  context_notification_id uuid REFERENCES public.jobs_notification_email_context(notification_id),
  status text NOT NULL DEFAULT 'quarantined' CHECK (status IN ('pending', 'quarantined', 'claimed', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  last_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  item_snapshot jsonb NOT NULL,
  stamped_generation integer NOT NULL CHECK (stamped_generation >= 0),
  delivery_id uuid,
  CHECK (context_notification_id IS NULL OR event_kind = 'application_submitted'),
  CHECK (context_notification_id IS NULL OR context_notification_id = notification_id),
  CHECK (NOT (event_kind = 'application_submitted' AND status IN ('pending', 'claimed', 'sent')) OR context_notification_id IS NOT NULL)
);

-- Period key construction is deferred to the delivery piece after schedule decisions.
CREATE TABLE public.jobs_email_summary_delivery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'composing', 'authorized', 'sent', 'failed', 'send_outcome_unknown')),
  item_count integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  period_key text,
  frequency text CHECK (frequency IN ('daily', 'weekly')),
  owner_token uuid,
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  to_address text,
  from_address text,
  subject text,
  html text,
  provider_message_id text,
  first_attempt_at timestamptz,
  authorized_at timestamptz,
  UNIQUE (recipient_id, period_key)
);

-- Delivery code must persist the composed payload before the first send and
-- set authorized_at once; authorization history must not depend on status.
ALTER TABLE public.jobs_email_summary_queue
  ADD CONSTRAINT jobs_email_summary_queue_delivery_id_fkey
  FOREIGN KEY (delivery_id) REFERENCES public.jobs_email_summary_delivery(id);

ALTER TABLE public.jobs_email_generation_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs_email_summary_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobs_email_summary_delivery ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jobs_email_generation_state FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.jobs_email_summary_queue FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.jobs_email_summary_delivery FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.jobs_email_summary_queue TO service_role;
GRANT ALL ON public.jobs_email_summary_delivery TO service_role;
GRANT ALL ON public.jobs_email_generation_state TO service_role;

COMMIT;
