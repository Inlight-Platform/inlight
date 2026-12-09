BEGIN;

CREATE TABLE public.community_introductions (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  favorite_movie text,
  favorite_artist text,
  dream_project text,
  proud_of text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT community_introductions_nonempty CHECK (
    coalesce(favorite_movie, '') ~ '[^[:space:]]'
    OR coalesce(favorite_artist, '') ~ '[^[:space:]]'
    OR coalesce(dream_project, '') ~ '[^[:space:]]'
    OR coalesce(proud_of, '') ~ '[^[:space:]]'
  ),
  CONSTRAINT community_introductions_lengths CHECK (
    char_length(favorite_movie) <= 200
    AND char_length(favorite_artist) <= 200
    AND char_length(dream_project) <= 1000
    AND char_length(proud_of) <= 1000
  )
);

CREATE INDEX community_introductions_created_at_idx
  ON public.community_introductions (created_at DESC, user_id);

CREATE TRIGGER update_community_introductions_updated_at
  BEFORE UPDATE ON public.community_introductions
  FOR EACH ROW EXECUTE FUNCTION public.update_engagement_updated_at();

ALTER TABLE public.community_introductions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_introductions FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.community_introductions TO authenticated;
GRANT INSERT (user_id, favorite_movie, favorite_artist, dream_project, proud_of)
  ON public.community_introductions TO authenticated;
GRANT UPDATE (favorite_movie, favorite_artist, dream_project, proud_of)
  ON public.community_introductions TO authenticated;

CREATE POLICY "Visible introductions are readable by authenticated users"
  ON public.community_introductions FOR SELECT TO authenticated
  USING (public.profile_is_visible_to_current_user(user_id));

CREATE POLICY "Users can create their own introduction"
  ON public.community_introductions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can update their own introduction"
  ON public.community_introductions FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete their own introduction"
  ON public.community_introductions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

NOTIFY pgrst, 'reload schema';

COMMIT;
