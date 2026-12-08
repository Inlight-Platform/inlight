import { supabase } from '@/integrations/supabase/client';

export type CommunityAnswers = {
  favorite_movie: string | null;
  favorite_artist: string | null;
  dream_project: string | null;
  proud_of: string | null;
};

export async function saveCommunityIntroduction(userId: string, answers: CommunityAnswers) {
  const update = async () => {
    const { data, error } = await supabase.from('community_introductions')
      .update(answers).eq('user_id', userId).select('user_id').maybeSingle();
    if (error) throw error;
    return data;
  };

  if (await update()) return;
  const { error } = await supabase.from('community_introductions')
    .insert({ user_id: userId, ...answers });
  if (!error) return;
  if (error.code !== '23505') throw error;

  // Another save inserted the same user's row after our update found none.
  if (!await update()) throw new Error('Community card changed while saving. Please retry.');
}
