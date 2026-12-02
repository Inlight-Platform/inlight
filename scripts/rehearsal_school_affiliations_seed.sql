\set ON_ERROR_STOP on
-- Run only using the explicit local psql command in the phase 1 instructions.
SELECT :'HOST' = '127.0.0.1' AND :'PORT' = '54322' AS rehearsal_local_target \gset
\if :rehearsal_local_target
\else
  \echo 'Refusing to seed: connect directly to 127.0.0.1:54322.'
  \quit
\endif

BEGIN;
LOCK TABLE public.studios, public.profiles, auth.users IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE rehearsal_studios (
  id uuid PRIMARY KEY, name text NOT NULL, badge_tag text NOT NULL,
  description text, icon text
) ON COMMIT DROP;

INSERT INTO rehearsal_studios VALUES
 ('f0bcd69f-f9d1-46b2-8a5f-55674176694a','Atlantic Theater Company','atlantic','Practical Aesthetics acting technique','🌊'),
 ('88e7452f-8cf6-4df4-a539-413417c60cfe','CCM','ccm',NULL,NULL),
 ('dfe8c8e6-0bcd-4edb-9985-b5595181afb1','Cinema Studies','cinemastudies','Film history and theory studies','🎞️'),
 ('23fc6e72-ca5e-41f7-8e0b-4ed983818187','Classical Studio','classical','Shakespeare and classical text work','📜'),
 ('7aa61903-e138-4f28-8703-afb38cbef8d9','Clive Davis Institute','recordedmusic','Music Business & Entrepreneurship','🎤'),
 ('794fee53-f865-4a56-8b9c-79a354fdcd62','Collaborative Arts','collabarts','Interdisciplinary collaborative arts practice','🤝'),
 ('982a926c-eac0-4ba7-b92a-8892d9eee29e','Dance','dance','Dance performance and choreography','💃'),
 ('de62781a-99e9-4316-8c2f-076163dbaac8','Experimental Theatre Wing','etw','ETW - Avant-garde performance and devised theater','🎭'),
 ('09509e08-dc6f-4f54-8a1e-6be75df069c1','Film and TV','UGFTV','Undergraduate film and television program','📺'),
 ('a0a65518-1418-41a0-942c-101ffa53aeab','Game Design','gamedesign','Video game design and development','🕹️'),
 ('a5bc3523-002f-4def-86cc-36a0cc994714','Graduate Acting','gradacting','MFA graduate acting program','🎓'),
 ('b243007d-dfcd-45bc-b6a5-b9afffe3f62b','Interactive Media Arts','ima','Interdisciplinary creative technology','⚡'),
 ('9c420708-fed6-4458-b5a2-3bbd7aad26ca','Meisner','meisner','Living truthfully under imaginary circumstances','🎯'),
 ('99db21ba-91c1-4e90-b5f4-0e4f5d8c22b0','Music','music',NULL,NULL),
 ('27bc91b9-27c5-4b52-b008-915701f6aeba','New Studio on Broadway','nsb','Musical theatre training','🎵'),
 ('c3180563-4e4b-4ba9-9d42-d14e40188a50','NYU Tandon IDM','nyutandonidm',NULL,NULL),
 ('1bac2076-889c-4d55-a28c-9a2ef0e30ce0','Photography','photography','Still & Motion Photography','📷'),
 ('e1331956-576c-4ab3-9fbf-6c52be40c73a','Playwrights Horizons','playwrights','New play development and collaboration','✍️'),
 ('b73c8f70-64ff-40e1-b416-1c8fc84640f7','Production and Design','p&d','Film and theatre production and design','🎨'),
 ('1db5e5cf-e3b6-4005-a44f-05c5a675c52f','Stella Adler','adler','Imagination-based acting technique','⭐'),
 ('22675413-4fd9-40cc-a20d-7b7932547944','Stonestreet Studios','stonestreet','Film and television acting conservatory','🎬'),
 ('34e03be2-702e-45db-9f86-1a7f2fd5f867','Strasberg','strasberg','Method acting and emotional memory','☕'),
 ('adc4a8ac-5539-4835-83d1-6d929fe476cb','The Innovation Studio','innovation','Technology and new media performance','💡');

CREATE TEMP TABLE rehearsal_users (id uuid PRIMARY KEY, email text NOT NULL, badge text NOT NULL) ON COMMIT DROP;
INSERT INTO rehearsal_users VALUES
 ('fa000000-0000-4000-8000-000000000001','affiliation-pd@example.invalid','pd'),
 ('fa000000-0000-4000-8000-000000000002','affiliation-pandd@example.invalid','p&d'),
 ('fa000000-0000-4000-8000-000000000003','affiliation-ugftv-lower@example.invalid','ugftv'),
 ('fa000000-0000-4000-8000-000000000004','affiliation-ugftv-upper@example.invalid','UGFTV'),
 ('fa000000-0000-4000-8000-000000000005','affiliation-atlantic@example.invalid','atlantic'),
 ('fa000000-0000-4000-8000-000000000006','affiliation-strasberg@example.invalid','strasberg');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.studios s
    LEFT JOIN rehearsal_studios r ON r.id = s.id
    WHERE r.id IS NULL OR s.name IS DISTINCT FROM r.name
       OR s.badge_tag IS DISTINCT FROM r.badge_tag
       OR s.description IS DISTINCT FROM r.description OR s.icon IS DISTINCT FROM r.icon
  ) THEN
    RAISE EXCEPTION 'Existing studio catalog differs from the rehearsal catalog; no rows were changed';
  END IF;
  IF EXISTS (SELECT 1 FROM auth.users u JOIN rehearsal_users r ON u.id = r.id OR lower(u.email) = lower(r.email))
     OR EXISTS (SELECT 1 FROM public.profiles p JOIN rehearsal_users r ON p.user_id = r.id OR lower(p.email) = lower(r.email))
  THEN
    RAISE EXCEPTION 'A rehearsal user ID or email already exists; no rows were changed';
  END IF;
END $$;

-- Insert only missing IDs. Existing rows, foreign keys, and triggers are untouched.
INSERT INTO public.studios (id, name, badge_tag, description, icon)
SELECT r.id, r.name, r.badge_tag, r.description, r.icon
FROM rehearsal_studios r
WHERE NOT EXISTS (SELECT 1 FROM public.studios s WHERE s.id = r.id);

-- The existing auth trigger creates each corresponding profile.
INSERT INTO auth.users (id, email)
SELECT id, email FROM rehearsal_users;

UPDATE public.profiles p
SET badges = ARRAY[r.badge]
FROM rehearsal_users r
WHERE p.user_id = r.id;

DO $$
BEGIN
  IF (SELECT count(*) FROM public.profiles p JOIN rehearsal_users r ON p.user_id = r.id AND p.badges = ARRAY[r.badge]) <> 6 THEN
    RAISE EXCEPTION 'Not all rehearsal profiles were created with their intended badges';
  END IF;
END $$;

COMMIT;
