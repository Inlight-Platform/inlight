BEGIN;

ALTER POLICY "Visible introductions are readable by authenticated users"
  ON public.community_introductions
  USING (
    auth.uid() IS NOT NULL
    AND (
      user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.profiles AS author
        WHERE author.user_id = community_introductions.user_id
          AND author.hidden_from_public IS FALSE
      )
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
