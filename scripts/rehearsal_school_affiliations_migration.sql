BEGIN;

-- Prevent catalog or profile changes between validation and backfill.
LOCK TABLE public.studios, public.profiles IN SHARE ROW EXCLUSIVE MODE;

-- The supplied audit is the expected starting catalog.
CREATE TEMP TABLE expected_nyu_studios (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  badge_tag text NOT NULL
) ON COMMIT DROP;

INSERT INTO expected_nyu_studios (id, name, badge_tag) VALUES
  ('f0bcd69f-f9d1-46b2-8a5f-55674176694a', 'Atlantic Theater Company', 'atlantic'),
  ('88e7452f-8cf6-4df4-a539-413417c60cfe', 'CCM', 'ccm'),
  ('dfe8c8e6-0bcd-4edb-9985-b5595181afb1', 'Cinema Studies', 'cinemastudies'),
  ('23fc6e72-ca5e-41f7-8e0b-4ed983818187', 'Classical Studio', 'classical'),
  ('7aa61903-e138-4f28-8703-afb38cbef8d9', 'Clive Davis Institute', 'recordedmusic'),
  ('794fee53-f865-4a56-8b9c-79a354fdcd62', 'Collaborative Arts', 'collabarts'),
  ('982a926c-eac0-4ba7-b92a-8892d9eee29e', 'Dance', 'dance'),
  ('de62781a-99e9-4316-8c2f-076163dbaac8', 'Experimental Theatre Wing', 'etw'),
  ('09509e08-dc6f-4f54-8a1e-6be75df069c1', 'Film and TV', 'UGFTV'),
  ('a0a65518-1418-41a0-942c-101ffa53aeab', 'Game Design', 'gamedesign'),
  ('a5bc3523-002f-4def-86cc-36a0cc994714', 'Graduate Acting', 'gradacting'),
  ('b243007d-dfcd-45bc-b6a5-b9afffe3f62b', 'Interactive Media Arts', 'ima'),
  ('9c420708-fed6-4458-b5a2-3bbd7aad26ca', 'Meisner', 'meisner'),
  ('99db21ba-91c1-4e90-b5f4-0e4f5d8c22b0', 'Music', 'music'),
  ('27bc91b9-27c5-4b52-b008-915701f6aeba', 'New Studio on Broadway', 'nsb'),
  ('c3180563-4e4b-4ba9-9d42-d14e40188a50', 'NYU Tandon IDM', 'nyutandonidm'),
  ('1bac2076-889c-4d55-a28c-9a2ef0e30ce0', 'Photography', 'photography'),
  ('e1331956-576c-4ab3-9fbf-6c52be40c73a', 'Playwrights Horizons', 'playwrights'),
  ('b73c8f70-64ff-40e1-b416-1c8fc84640f7', 'Production and Design', 'p&d'),
  ('1db5e5cf-e3b6-4005-a44f-05c5a675c52f', 'Stella Adler', 'adler'),
  ('22675413-4fd9-40cc-a20d-7b7932547944', 'Stonestreet Studios', 'stonestreet'),
  ('34e03be2-702e-45db-9f86-1a7f2fd5f867', 'Strasberg', 'strasberg'),
  ('adc4a8ac-5539-4835-83d1-6d929fe476cb', 'The Innovation Studio', 'innovation');

CREATE TEMP TABLE new_departments (
  school_key text NOT NULL,
  name text NOT NULL,
  badge_tag text PRIMARY KEY
) ON COMMIT DROP;

INSERT INTO new_departments (school_key, name, badge_tag) VALUES
  ('pratt', 'Film and Video', 'pratt-film-video'),
  ('pratt', 'Digital Arts: 2D Animation', 'pratt-2d-animation'),
  ('pratt', 'Digital Arts: 3D Animation & Motion Arts', 'pratt-3d-motion'),
  ('pratt', 'Digital Arts: Interactive Arts', 'pratt-interactive-arts'),
  ('pratt', 'Communications Design: Graphic Design', 'pratt-graphic-design'),
  ('pratt', 'Communications Design: Illustration', 'pratt-illustration'),
  ('pratt', 'Industrial Design', 'pratt-industrial-design'),
  ('pratt', 'Interior Design', 'pratt-interior-design'),
  ('pratt', 'Photography', 'pratt-photography'),
  ('pratt', 'Fine Arts: Painting and Drawing', 'pratt-painting-drawing'),
  ('pratt', 'Fine Arts: Printmaking', 'pratt-printmaking'),
  ('pratt', 'Fine Arts: Sculpture and Integrated Practices', 'pratt-sculpture'),
  ('pratt', 'Fashion Design', 'pratt-fashion-design'),
  ('pratt', 'Creative Writing', 'pratt-creative-writing'),
  ('pratt', 'History of Art and Design', 'pratt-art-design-history'),

  ('new-school',
   'College of Performing Arts (CoPA): School of Drama (BFA Dramatic Arts & MFA Acting / Directing / Playwriting)',
   'newschool-drama'),
  ('new-school',
   'Mannes School of Music (Classical & Contemporary Composition / Performance)',
   'newschool-mannes-music'),
  ('new-school', 'School of Jazz and Contemporary Music', 'newschool-jazz-music'),
  ('new-school',
   'Parsons: School of Art, Media, and Technology (AMT) - Design and Technology (BFA / MFA)',
   'newschool-parsons-design'),
  ('new-school', 'Parsons: AMT - Communication Design (BFA)', 'newschool-parsons-comm'),
  ('new-school', 'Parsons: AMT - Photography (BFA / MFA)', 'newschool-parsons-photo'),
  ('new-school', 'Parsons: AMT - Fine Arts (BFA / MFA)', 'newschool-parsons-art'),
  ('new-school', 'Parsons: AMT - Illustration (BFA)', 'newschool-parsons-illust'),
  ('new-school',
   'Parsons: School of Design Strategies (SDS) - Strategic Design and Management',
   'newschool-strategic'),
  ('new-school',
   'Parsons: School of Constructed Environments (SCE) - Interior Design & Lighting Design',
   'newschool-interior-light'),
  ('new-school', 'Parsons: School of Fashion - Fashion Design', 'newschool-parsons-fashion'),
  ('new-school', 'Eugene Lang: Department of Theater', 'newschool-lang-theater'),
  ('new-school',
   'Eugene Lang: Department of Culture and Media (Screenwriting, Film & Media Studies)',
   'newschool-lang-media'),
  ('new-school', 'Eugene Lang: Department of Contemporary Dance', 'newschool-lang-dance'),
  ('new-school', 'Eugene Lang: Department of Contemporary Music', 'newschool-lang-music'),
  ('new-school', 'Eugene Lang: Department of The Arts (Visual Arts)', 'newschool-lang-arts'),
  ('new-school',
   'School of Media Studies (Bachelors, MA Media Studies & MS Media Management)',
   'newschool-media-studies'),
  ('new-school',
   'Creative Writing Program (MFA & Riggio Honors Program)',
   'newschool-creative-write');

DO $$
BEGIN
  IF (SELECT count(*) FROM public.studios) <> 23
     OR EXISTS (
       SELECT 1
       FROM expected_nyu_studios e
       LEFT JOIN public.studios s ON s.id = e.id
       WHERE s.id IS NULL
          OR s.name IS DISTINCT FROM e.name
          OR s.badge_tag IS DISTINCT FROM e.badge_tag
     )
  THEN
    RAISE EXCEPTION 'Existing studio catalog differs from the supplied audit';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.studios
    GROUP BY lower(badge_tag)
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Existing studio tags are not unique ignoring case';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM new_departments n
    JOIN public.studios s ON lower(s.badge_tag) = lower(n.badge_tag)
  ) OR EXISTS (
    SELECT 1
    FROM public.profiles p
    CROSS JOIN LATERAL unnest(p.badges) AS b(badge)
    JOIN new_departments n ON lower(n.badge_tag) = lower(b.badge)
  ) THEN
    RAISE EXCEPTION 'A proposed new tag already exists in the catalog or profiles';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM new_departments
    WHERE badge_tag !~ '^[a-z0-9-]+$'
       OR length(badge_tag) > 25
  ) THEN
    RAISE EXCEPTION 'A proposed new tag is invalid for the profile editor';
  END IF;

  -- Existing badges must match one audited tag, or the reviewed pd alias.
  -- lower() maps both UGFTV and ugftv to Film and TV.
  IF EXISTS (
    SELECT 1
    FROM public.profiles p
    CROSS JOIN LATERAL unnest(p.badges) AS b(badge)
    WHERE b.badge IS NULL
       OR NOT EXISTS (
         SELECT 1
         FROM expected_nyu_studios e
         WHERE lower(e.badge_tag) = lower(b.badge)
            OR (lower(b.badge) = 'pd' AND e.badge_tag = 'p&d')
       )
  ) THEN
    RAISE EXCEPTION 'Unmapped profile badge found; migration aborted';
  END IF;
END;
$$;

CREATE TABLE public.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_key text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE
);

INSERT INTO public.schools (school_key, name) VALUES
  ('nyu', 'NYU'),
  ('pratt', 'Pratt Institute'),
  ('new-school', 'The New School');

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.schools FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.schools TO authenticated;

CREATE POLICY "Signed-in users can browse schools"
  ON public.schools FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) IS NOT NULL);

-- Existing studio IDs and existing fields remain unchanged.
ALTER TABLE public.studios
  ADD COLUMN school_id uuid REFERENCES public.schools(id);

UPDATE public.studios
SET school_id = (SELECT id FROM public.schools WHERE school_key = 'nyu');

ALTER TABLE public.studios ALTER COLUMN school_id SET NOT NULL;

INSERT INTO public.studios (school_id, name, badge_tag)
SELECT s.id, n.name, n.badge_tag
FROM new_departments n
JOIN public.schools s ON s.school_key = n.school_key;

CREATE UNIQUE INDEX studios_badge_tag_lower_unique
  ON public.studios (lower(badge_tag))
  WHERE badge_tag IS NOT NULL;

CREATE INDEX studios_school_id_idx ON public.studios (school_id);

-- Private lookup: canonical tags plus the reviewed pd alias.
-- Case-insensitive matching handles both UGFTV and ugftv.
CREATE TABLE public.department_badge_aliases (
  badge_key text PRIMARY KEY CHECK (badge_key = lower(badge_key)),
  studio_id uuid NOT NULL REFERENCES public.studios(id)
);

INSERT INTO public.department_badge_aliases (badge_key, studio_id)
SELECT lower(badge_tag), id
FROM public.studios
WHERE badge_tag IS NOT NULL;

INSERT INTO public.department_badge_aliases (badge_key, studio_id)
SELECT 'pd', id
FROM public.studios
WHERE id = 'b73c8f70-64ff-40e1-b416-1c8fc84640f7';

ALTER TABLE public.department_badge_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.department_badge_aliases FROM PUBLIC, anon, authenticated;

CREATE TABLE public.profile_departments (
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  studio_id uuid NOT NULL REFERENCES public.studios(id),
  PRIMARY KEY (user_id, studio_id)
);

CREATE INDEX profile_departments_studio_id_idx
  ON public.profile_departments (studio_id);

ALTER TABLE public.profile_departments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_departments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profile_departments TO authenticated;

CREATE POLICY "Users can view their own department links"
  ON public.profile_departments FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

INSERT INTO public.profile_departments (user_id, studio_id)
SELECT DISTINCT p.user_id, a.studio_id
FROM public.profiles p
CROSS JOIN LATERAL unnest(p.badges) AS b(badge)
JOIN public.department_badge_aliases a ON a.badge_key = lower(b.badge);

-- Keep links derived from badge arrays on subsequent profile writes.
-- An unmapped badge rejects the entire profile write.
CREATE FUNCTION public.sync_profile_departments_from_badges()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM unnest(NEW.badges) AS b(badge)
    WHERE b.badge IS NULL
       OR NOT EXISTS (
         SELECT 1
         FROM public.department_badge_aliases a
         WHERE a.badge_key = lower(b.badge)
       )
  ) THEN
    RAISE EXCEPTION 'Unmapped profile badge';
  END IF;

  DELETE FROM public.profile_departments
  WHERE user_id = NEW.user_id;

  INSERT INTO public.profile_departments (user_id, studio_id)
  SELECT DISTINCT NEW.user_id, a.studio_id
  FROM unnest(NEW.badges) AS b(badge)
  JOIN public.department_badge_aliases a
    ON a.badge_key = lower(b.badge);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_profile_departments_from_badges()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER sync_profile_departments_from_badges
  AFTER INSERT OR UPDATE OF badges ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_departments_from_badges();

-- Extend the existing signed-in projection and browse view.
-- The existing projection synchronization trigger remains in place.
ALTER TABLE public.studios_signed_in_catalog
  ADD COLUMN school_id uuid;

UPDATE public.studios_signed_in_catalog c
SET school_id = s.school_id
FROM public.studios s
WHERE s.id = c.id;

CREATE OR REPLACE VIEW public.studios_browse
WITH (security_barrier = true, security_invoker = true)
AS
SELECT id, name, description, icon, created_at, badge_tag, school_id
FROM public.studios_signed_in_catalog;

REVOKE ALL ON public.studios_browse FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.studios_browse TO authenticated;

-- Abort if the backfill omitted or added any mapped member link.
DO $$
BEGIN
  IF EXISTS (
    (
      SELECT DISTINCT p.user_id, a.studio_id
      FROM public.profiles p
      CROSS JOIN LATERAL unnest(p.badges) AS b(badge)
      JOIN public.department_badge_aliases a ON a.badge_key = lower(b.badge)
      EXCEPT
      SELECT user_id, studio_id FROM public.profile_departments
    )
    UNION ALL
    (
      SELECT user_id, studio_id FROM public.profile_departments
      EXCEPT
      SELECT DISTINCT p.user_id, a.studio_id
      FROM public.profiles p
      CROSS JOIN LATERAL unnest(p.badges) AS b(badge)
      JOIN public.department_badge_aliases a ON a.badge_key = lower(b.badge)
    )
  ) THEN
    RAISE EXCEPTION 'Department membership backfill mismatch';
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
