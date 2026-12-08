import { supabase } from '@/integrations/supabase/client';

export function suggestionProfiles(userId: string) {
  return supabase.from('profiles_public')
    .select('user_id, display_name, avatar_url, headline, role')
    .neq('user_id', userId);
}

export async function secondDegreeSuggestionProfiles(userId: string) {
  const { data } = await supabase.rpc('get_2nd_degree_connections', { target_user_id: userId });
  const ids = data?.slice(0, 10).map(person => person.user_id) ?? [];
  if (!ids.length) return [];
  const { data: profiles } = await suggestionProfiles(userId).in('user_id', ids);
  return profiles ?? [];
}
