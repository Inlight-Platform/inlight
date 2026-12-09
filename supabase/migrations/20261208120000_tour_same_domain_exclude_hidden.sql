BEGIN;

CREATE OR REPLACE FUNCTION public.get_tour_same_domain_people()
RETURNS TABLE (user_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  WITH confirmed AS NOT MATERIALIZED (
    SELECT u.id, pg_catalog.lower(pg_catalog.substring(
      pg_catalog.btrim(u.email), '@([^@[:space:]]+)$'
    )) AS domain
    FROM auth.users AS u
    WHERE u.email_confirmed_at IS NOT NULL
  ), caller AS (
    SELECT c.id, c.domain
    FROM confirmed AS c
    WHERE c.id = auth.uid()
      AND public.profile_is_visible_to_current_user(c.id)
      AND c.domain NOT IN (
        'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.ca',
        'yahoo.co.in', 'ymail.com', 'rocketmail.com', 'outlook.com', 'hotmail.com',
        'hotmail.co.uk', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com',
        'aol.com', 'aim.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com',
        'gmx.net', 'gmx.de', 'mail.com', 'web.de', 'yandex.com', 'yandex.ru',
        'mail.ru', 'qq.com'
      )
  )
  SELECT candidate.id AS user_id
  FROM caller
  JOIN confirmed AS candidate ON candidate.domain = caller.domain
  WHERE candidate.id <> caller.id
    AND public.profile_is_visible_to_current_user(candidate.id)
    AND EXISTS (
      SELECT 1 FROM public.profiles AS profile
      WHERE profile.user_id = candidate.id
        AND profile.hidden_from_public IS FALSE
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.connections AS edge
      WHERE (edge.follower_id = caller.id AND edge.following_id = candidate.id)
         OR (edge.following_id = caller.id AND edge.follower_id = candidate.id)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.connection_requests AS req
      WHERE (req.sender_id = caller.id AND req.receiver_id = candidate.id)
         OR (req.receiver_id = caller.id AND req.sender_id = candidate.id
             AND req.status = 'pending')
    )
  ORDER BY candidate.id
  LIMIT 3;
$function$;

REVOKE ALL ON FUNCTION public.get_tour_same_domain_people()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tour_same_domain_people() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
