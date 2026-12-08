BEGIN;

ALTER TABLE public.profiles
  DISABLE TRIGGER auto_join_strasberg_on_profile;

COMMIT;
