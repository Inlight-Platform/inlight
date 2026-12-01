BEGIN;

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
  queue_recipient_id uuid;
  queue_generation integer;
  queue_snapshot jsonb;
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

    -- Generation is recorded for future authorization checks; this alone
    -- does not close races with an Off transition.
    BEGIN
      SELECT context.recipient_id, COALESCE(generation.jobs_email_generation, 0),
        jsonb_build_object(
          'applicant_name', COALESCE(NULLIF(applicant.display_name, ''), NULLIF(split_part(applicant.email, '@', 1), ''), 'Someone'),
          'role_name', COALESCE(NULLIF(role.role_name, ''), 'a role'),
          'project_title', COALESCE(NULLIF(project.title, ''), 'your project'),
          'project_id', project.id,
          'application_id', NEW.id
        )
      INTO queue_recipient_id, queue_generation, queue_snapshot
      FROM public.jobs_notification_email_context AS context
      JOIN public.notifications AS notification ON notification.id = context.notification_id
      JOIN public.profiles AS profile ON profile.user_id = context.recipient_id
      JOIN public.project_roles AS role ON role.id = context.role_id
      JOIN public.projects AS project ON project.id = role.project_id
      LEFT JOIN public.profiles AS applicant ON applicant.user_id = context.actor_id
      LEFT JOIN public.jobs_email_generation_state AS generation ON generation.recipient_id = context.recipient_id
      WHERE context.notification_id = notification_id_val
        AND context.recipient_id = notification.user_id
        AND context.action = 'submission'
        AND context.application_id = NEW.id
        AND context.role_id = NEW.project_role_id
        AND context.actor_id = jobs_actor
        AND profile.email_notifications IS TRUE
        AND profile.jobs_email_frequency IN ('daily', 'weekly');
    EXCEPTION WHEN OTHERS THEN
      queue_recipient_id := NULL;
      RAISE WARNING 'Jobs queue eligibility lookup failed.';
    END;

    IF queue_recipient_id IS NOT NULL THEN
      INSERT INTO public.jobs_email_summary_queue
        (notification_id, context_notification_id, recipient_id, event_kind, status, item_snapshot, stamped_generation)
      VALUES (notification_id_val, notification_id_val, queue_recipient_id, 'application_submitted', 'pending', queue_snapshot, queue_generation);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
