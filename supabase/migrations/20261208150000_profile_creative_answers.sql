BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN dream_project text,
  ADD COLUMN proud_of text,
  ADD CONSTRAINT profiles_dream_project_length CHECK (char_length(dream_project) <= 1000),
  ADD CONSTRAINT profiles_proud_of_length CHECK (char_length(proud_of) <= 1000);

CREATE OR REPLACE VIEW public.profiles_public
WITH (security_invoker = true)
AS
SELECT
  id, user_id, display_name, stage_name, avatar_url, cover_url, location,
  role, badges, bio, headline, skills, instagram_url, website_url,
  graduation_status, graduation_year, created_at, updated_at, activity_score,
  vouch_count, favorite_movie, favorite_artist, favorite_song, why_artist,
  watchlist_public,
  CASE WHEN show_union_status THEN union_status ELSE NULL END AS union_status,
  CASE WHEN show_representation THEN representation ELSE NULL END AS representation,
  CASE WHEN show_gear_list THEN gear_list ELSE NULL END AS gear_list_display,
  show_union_status, show_representation, show_gear_list,
  dream_project, proud_of
FROM public.profiles
WHERE public.profile_is_visible_to_current_user(user_id);

NOTIFY pgrst, 'reload schema';

COMMIT;
