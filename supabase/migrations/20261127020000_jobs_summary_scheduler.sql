-- DRAFT: cron registration is proposed; the notification sibling is trigger-based.
BEGIN;

create table private.jobs_summary_dispatch_capture (
  request_id bigint,
  captured_at timestamptz not null default pg_catalog.now()
);
alter table private.jobs_summary_dispatch_capture enable row level security;
revoke all on table private.jobs_summary_dispatch_capture from PUBLIC, anon, authenticated;

create or replace function public.dispatch_jobs_summary()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  supabase_url text;
  anon_key text;
  webhook_secret text;
  request_id bigint;
begin
  select decrypted_secret into supabase_url
  from vault.decrypted_secrets
  where name = 'SUPABASE_URL'
  limit 1;

  select decrypted_secret into anon_key
  from vault.decrypted_secrets
  where name = 'SUPABASE_ANON_KEY'
  limit 1;

  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets
  where name = 'NOTIFICATION_WEBHOOK_SECRET'
  limit 1;

  if supabase_url is null or anon_key is null or webhook_secret is null then
    raise warning 'Missing SUPABASE_URL, SUPABASE_ANON_KEY, or NOTIFICATION_WEBHOOK_SECRET secret for jobs summary dispatch';
    return;
  end if;

  begin
    select net.http_post(
      url := supabase_url || '/functions/v1/send-jobs-summary',
      headers := pg_catalog.jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || anon_key,
        'x-internal-webhook-secret', webhook_secret
      ),
      body := '{}'::pg_catalog.jsonb
    ) into request_id;
  exception when others then
    raise warning 'Failed to dispatch jobs summary: %', sqlerrm;
  end;
  if request_id is not null then
    insert into private.jobs_summary_dispatch_capture (request_id, captured_at)
    values (request_id, pg_catalog.now());
  end if;
end;
$function$;

-- Internal-function convention: 20261123000000 and 20260503172000.
REVOKE ALL ON FUNCTION public.dispatch_jobs_summary() FROM PUBLIC, anon, authenticated;

COMMIT;

-- Activation is separate and requires review and approval.
-- Intended job name: jobs-summary-minute-window.
-- Intended schedule: every minute during UTC hours 13 and 14.
