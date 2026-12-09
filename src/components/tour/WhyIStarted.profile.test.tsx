import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WhyIStarted } from '@/components/profile/WhyIStarted';

const mocks = vi.hoisted(() => ({ update: vi.fn(), success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => table === 'profiles_public'
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({
          data: { favorite_movie: null, favorite_artist: null, favorite_song: 'Song', why_artist: 'Reason', dream_project: 'Direct a film', proud_of: 'My team' },
          error: null,
        }) }) }) }
      : { update: mocks.update },
  },
}));
afterEach(cleanup);

it('shows the new profile answers and preserves other Why I Started answers when editing', async () => {
  mocks.update.mockReturnValue({ eq: async () => ({ error: null }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><WhyIStarted userId="user-1" isOwnProfile /></QueryClientProvider>);
  expect(await screen.findByText('Direct a film')).toBeInTheDocument();
  expect(screen.getByText('My team')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /edit/i }));
  fireEvent.change(screen.getByDisplayValue('Direct a film'), { target: { value: 'Direct a play' } });
  fireEvent.click(screen.getByRole('button', { name: /save/i }));
  await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
    dream_project: 'Direct a play', proud_of: 'My team', favorite_song: 'Song', why_artist: 'Reason',
  })));
});
