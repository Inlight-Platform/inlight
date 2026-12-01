-- This column records a preference only; it grants no permission to send email.
-- The explicit-true profiles.email_notifications gate still applies.
ALTER TABLE public.profiles
  ADD COLUMN jobs_email_frequency text NOT NULL DEFAULT 'weekly'
  CHECK (jobs_email_frequency IN ('daily', 'weekly', 'off'));
