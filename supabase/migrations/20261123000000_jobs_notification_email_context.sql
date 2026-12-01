BEGIN;

-- Notification recipients can update every notifications column. Keep the durable
-- Jobs evidence separate, with no client grants or policies, so changing a
-- notification cannot create or alter permission to send Jobs email.
CREATE TABLE public.jobs_notification_email_context (
  notification_id uuid PRIMARY KEY REFERENCES public.notifications(id) ON DELETE CASCADE,
  application_id uuid NOT NULL REFERENCES public.role_applications(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  role_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('submission', 'acceptance')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.jobs_notification_email_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jobs_notification_email_context FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.jobs_notification_email_context TO service_role;

-- A private, transaction-bound capability is consumed by the matching trigger
-- before notification creation. It cannot be written or invoked by clients.
CREATE TABLE private.jobs_notification_pending_context (
  transaction_id bigint NOT NULL,
  application_id uuid NOT NULL,
  role_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('submission', 'acceptance')),
  PRIMARY KEY (transaction_id, application_id, action)
);
REVOKE ALL ON private.jobs_notification_pending_context FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_new_application()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  project_creator_id uuid;
  project_id_val uuid;
  role_name_val text;
  project_title_val text;
  notification_id_val uuid;
  jobs_actor uuid;
BEGIN
  SELECT p.creator_id, p.id, p.title, pr.role_name
  INTO project_creator_id, project_id_val, project_title_val, role_name_val
  FROM public.project_roles pr JOIN public.projects p ON p.id = pr.project_id
  WHERE pr.id = NEW.project_role_id;

  DELETE FROM private.jobs_notification_pending_context
  WHERE transaction_id = txid_current() AND application_id = NEW.id
    AND role_id = NEW.project_role_id AND actor_id = NEW.applicant_id
    AND actor_id = auth.uid() AND action = 'submission'
  RETURNING actor_id INTO jobs_actor;

  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (project_creator_id, 'application', 'New role application',
    'Someone applied for ' || role_name_val || ' on ' || project_title_val,
    jsonb_build_object('application_id', NEW.id, 'role_id', NEW.project_role_id,
      'applicant_id', NEW.applicant_id, 'project_id', project_id_val))
  RETURNING id INTO notification_id_val;
  IF jobs_actor IS NOT NULL THEN
    INSERT INTO public.jobs_notification_email_context (notification_id, application_id, actor_id, recipient_id, role_id, action)
    VALUES (notification_id_val, NEW.id, jobs_actor, project_creator_id, NEW.project_role_id, 'submission');
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_role_application_accepted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  project_title_val text;
  role_name_val text;
  project_id_val uuid;
  project_creator_id uuid;
  notification_id_val uuid;
  jobs_actor uuid;
BEGIN
  IF NEW.status = 'accepted' AND COALESCE(OLD.status, '') <> 'accepted' THEN
    SELECT pr.project_id, p.title, pr.role_name, p.creator_id
    INTO project_id_val, project_title_val, role_name_val, project_creator_id
    FROM public.project_roles pr JOIN public.projects p ON p.id = pr.project_id
    WHERE pr.id = NEW.project_role_id;

    DELETE FROM private.jobs_notification_pending_context
    WHERE transaction_id = txid_current() AND application_id = NEW.id
      AND role_id = NEW.project_role_id AND actor_id = project_creator_id
      AND actor_id = auth.uid() AND action = 'acceptance'
    RETURNING actor_id INTO jobs_actor;

    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.applicant_id, 'application_accepted', 'Congratulations! You''ve been accepted!',
      'You''ve been offered the role of ' || COALESCE(role_name_val, 'a role') || ' on ' || COALESCE(project_title_val, 'a project'),
      jsonb_build_object('sender_id', project_creator_id, 'project_id', project_id_val,
        'role_id', NEW.project_role_id, 'role_name', COALESCE(role_name_val, ''),
        'project_title', COALESCE(project_title_val, ''), 'application_id', NEW.id))
    RETURNING id INTO notification_id_val;
    IF jobs_actor IS NOT NULL THEN
      INSERT INTO public.jobs_notification_email_context (notification_id, application_id, actor_id, recipient_id, role_id, action)
      VALUES (notification_id_val, NEW.id, jobs_actor, NEW.applicant_id, NEW.project_role_id, 'acceptance');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.submit_jobs_role_application(
  p_role_id uuid, p_message text, p_reel_url text, p_resume_url text, p_include_profile boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  application_id_val uuid := gen_random_uuid();
  project_id_val uuid;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_message IS NULL OR btrim(p_message) = '' OR p_include_profile IS NULL THEN
    RAISE EXCEPTION 'Invalid application';
  END IF;
  SELECT project_id INTO project_id_val FROM public.project_roles
  WHERE id = p_role_id AND assigned_user_id IS NULL FOR UPDATE;
  IF NOT FOUND OR NOT public.can_browse_project(project_id_val) THEN
    RAISE EXCEPTION 'Role unavailable';
  END IF;
  INSERT INTO private.jobs_notification_pending_context
    (transaction_id, application_id, role_id, actor_id, action)
  VALUES (txid_current(), application_id_val, p_role_id, actor, 'submission');
  INSERT INTO public.role_applications (id, project_role_id, applicant_id, message, reel_url, resume_url, include_profile)
  VALUES (application_id_val, p_role_id, actor, p_message, p_reel_url, p_resume_url, p_include_profile);
  IF EXISTS (SELECT 1 FROM private.jobs_notification_pending_context
    WHERE transaction_id = txid_current() AND application_id = application_id_val AND action = 'submission') THEN
    RAISE EXCEPTION 'Submission context was not consumed';
  END IF;
  RETURN application_id_val;
END;
$$;

CREATE FUNCTION public.accept_jobs_role_application(p_application_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  role_id_val uuid;
  current_status text;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT ra.project_role_id, ra.status INTO role_id_val, current_status
  FROM public.role_applications ra
  JOIN public.project_roles pr ON pr.id = ra.project_role_id
  JOIN public.projects p ON p.id = pr.project_id
  WHERE ra.id = p_application_id AND p.creator_id = actor
  FOR UPDATE OF ra, pr, p;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application unavailable'; END IF;
  IF current_status = 'accepted' THEN RETURN p_application_id; END IF;
  INSERT INTO private.jobs_notification_pending_context
    (transaction_id, application_id, role_id, actor_id, action)
  VALUES (txid_current(), p_application_id, role_id_val, actor, 'acceptance');
  UPDATE public.role_applications SET status = 'accepted' WHERE id = p_application_id;
  IF EXISTS (SELECT 1 FROM private.jobs_notification_pending_context
    WHERE transaction_id = txid_current() AND application_id = p_application_id AND action = 'acceptance') THEN
    RAISE EXCEPTION 'Acceptance context was not consumed';
  END IF;
  RETURN p_application_id;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_jobs_role_application(uuid, text, text, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.accept_jobs_role_application(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_jobs_role_application(uuid, text, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_jobs_role_application(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.notify_new_application() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_role_application_accepted() FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
