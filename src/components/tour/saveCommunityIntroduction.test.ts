import { beforeEach, expect, it, vi } from 'vitest';
import { saveCommunityIntroduction } from '@/lib/saveCommunityIntroduction';

const mocks = vi.hoisted(() => ({ update: vi.fn(), insert: vi.fn(), eq: vi.fn(), result: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({
    update: mocks.update,
    insert: mocks.insert,
  }) },
}));
const answers = { favorite_movie: 'Film', favorite_artist: null, dream_project: null, proud_of: null };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.update.mockReturnValue({ eq: mocks.eq });
  mocks.eq.mockReturnValue({ select: () => ({ maybeSingle: mocks.result }) });
});

it('uses plain insert when no card exists', async () => {
  mocks.result.mockResolvedValue({ data: null, error: null });
  mocks.insert.mockResolvedValue({ error: null });
  await saveCommunityIntroduction('user-1', answers);
  expect(mocks.update).toHaveBeenCalledWith(answers);
  expect(mocks.eq).toHaveBeenCalledWith('user_id', 'user-1');
  expect(mocks.insert).toHaveBeenCalledWith({ user_id: 'user-1', ...answers });
});

it('updates answers only when the card exists', async () => {
  mocks.result.mockResolvedValue({ data: { user_id: 'user-1' }, error: null });
  await saveCommunityIntroduction('user-1', answers);
  expect(mocks.update).toHaveBeenCalledWith(answers);
  expect(mocks.insert).not.toHaveBeenCalled();
});

it('retries the owner-scoped update if another insert wins the race', async () => {
  mocks.result.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: { user_id: 'user-1' }, error: null });
  mocks.insert.mockResolvedValue({ error: { code: '23505' } });
  await saveCommunityIntroduction('user-1', answers);
  expect(mocks.update).toHaveBeenCalledTimes(2);
  expect(mocks.eq).toHaveBeenCalledTimes(2);
});

it('surfaces errors and does not claim success if a raced row vanishes', async () => {
  mocks.result.mockResolvedValue({ data: null, error: null });
  mocks.insert.mockResolvedValue({ error: { code: '23505' } });
  await expect(saveCommunityIntroduction('user-1', answers)).rejects.toThrow('Community card changed');
});
