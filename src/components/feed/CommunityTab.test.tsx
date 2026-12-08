import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CommunityTab } from './CommunityTab';

const mocks = vi.hoisted(() => ({
  user: { id: 'viewer' } as { id: string } | null,
  cards: [] as Array<Record<string, unknown>>,
  profiles: [] as Array<Record<string, unknown>>,
  requests: vi.fn(),
  tables: [] as string[],
  failed: false,
  remove: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/hooks/useNetworkConnections', () => ({ useNetworkConnections: () => ({ isMutual: (id: string) => id === 'connected', isLoading: false }) }));
vi.mock('@/hooks/useConnectionRequests', () => ({
  useConnectionRequests: () => ({
    sendRequest: { mutate: mocks.requests, isPending: false },
    hasSentRequestTo: (id: string) => id === 'pending',
    hasReceivedRequestFrom: (id: string) => id === 'incoming',
    isLoading: false,
  }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      mocks.tables.push(table);
      const chain = {
        select: () => chain,
        delete: () => chain,
        eq: (_column: string, value: string) => { mocks.remove(value); return chain; },
        maybeSingle: async () => {
          if (mocks.failed) return { data: null, error: new Error('failed') };
          mocks.cards = mocks.cards.filter(card => card.user_id !== 'viewer');
          return { data: { user_id: 'viewer' }, error: null };
        },
        order: () => chain,
        range: async () => ({ data: mocks.cards, error: mocks.failed ? new Error('failed') : null }),
        in: async () => ({ data: mocks.profiles, error: null }),
      };
      return chain;
    },
  },
}));

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}</span>;
}

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<MemoryRouter><QueryClientProvider client={client}><CommunityTab /><LocationProbe /></QueryClientProvider></MemoryRouter>);
}
beforeEach(() => {
  mocks.user = { id: 'viewer' };
  mocks.cards = [];
  mocks.profiles = [];
  mocks.tables = [];
  mocks.failed = false;
  mocks.requests.mockReset();
  mocks.remove.mockReset();
});
afterEach(cleanup);

it('asks signed-out visitors to sign in without querying introductions', () => {
  mocks.user = null;
  renderTab();
  expect(screen.getByText('Sign in to see Community introductions.')).toBeInTheDocument();
  expect(mocks.tables).toEqual([]);
});

it('renders answers as plain text, suppresses profiles not returned by the visibility-aware view, and connects', async () => {
  mocks.cards = [
    { user_id: 'other', favorite_movie: '<img src=x onerror=alert(1)>', dream_project: '<script>alert(1)</script>', created_at: '2026-12-08' },
    { user_id: 'missing', favorite_movie: 'Hidden answer', created_at: '2026-12-07' },
    { user_id: 'viewer', proud_of: 'My work', created_at: '2026-12-06' },
  ];
  mocks.profiles = [
    { user_id: 'other', display_name: 'Other', avatar_url: null, headline: null, hidden_from_public: false },
    { user_id: 'viewer', display_name: 'Me', avatar_url: null, headline: null, hidden_from_public: false },
  ];
  const { container } = renderTab();
  expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
  expect(container.querySelector('script')).toBeNull();
  expect(container.querySelector('img[src="x"]')).toBeNull();
  expect(screen.queryByText('Hidden answer')).not.toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }));
  expect(mocks.requests).toHaveBeenCalledWith('other', expect.objectContaining({ onError: expect.any(Function) }));
});

it('shows existing connection, outgoing pending, and incoming request states', async () => {
  mocks.cards = ['connected', 'pending', 'incoming'].map(user_id => ({ user_id, favorite_artist: 'Artist', created_at: '2026-12-08' }));
  mocks.profiles = ['connected', 'pending', 'incoming'].map(user_id => ({ user_id, display_name: user_id, hidden_from_public: false }));
  renderTab();
  expect(await screen.findByRole('button', { name: 'Connected' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Pending' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Accept request' }));
  expect(mocks.requests).toHaveBeenCalledWith('incoming', expect.objectContaining({ onError: expect.any(Function) }));
});

it('suppresses another hidden author even if returned, but keeps a hidden viewer’s own card', async () => {
  mocks.cards = [
    { user_id: 'hidden-other', favorite_movie: 'Not visible', created_at: '2026-12-08' },
    { user_id: 'viewer', favorite_movie: 'My introduction', created_at: '2026-12-07' },
    { user_id: 'visible', favorite_movie: 'Visible introduction', created_at: '2026-12-06' },
  ];
  mocks.profiles = [
    { user_id: 'hidden-other', display_name: 'Hidden', hidden_from_public: true, badges: ['idm'] },
    { user_id: 'viewer', display_name: 'Me', hidden_from_public: true },
    { user_id: 'visible', display_name: 'Visible', hidden_from_public: false },
  ];
  renderTab();
  expect(await screen.findByText('My introduction')).toBeInTheDocument();
  expect(screen.getByText('Visible introduction')).toBeInTheDocument();
  expect(screen.queryByText('Not visible')).not.toBeInTheDocument();
  expect(screen.queryByText('NYU Tandon')).not.toBeInTheDocument();
});

it('shows vouches beside the name and affiliation tags without a school pill', async () => {
  mocks.cards = [
    { user_id: 'other', favorite_movie: 'Has affiliation', created_at: '2026-12-08' },
    { user_id: 'none', favorite_movie: 'No affiliation', created_at: '2026-12-07' },
  ];
  mocks.profiles = [
    { user_id: 'other', display_name: 'Other', hidden_from_public: false, badges: ['IDM', 'pd', 'unmapped'], vouch_count: 4 },
    { user_id: 'none', display_name: 'No badges', hidden_from_public: false, badges: [] },
  ];
  renderTab();
  expect(await screen.findByText('Has affiliation')).toBeInTheDocument();
  expect(screen.queryByText('NYU Tandon')).not.toBeInTheDocument();
  expect(screen.getByText('4')).toBeInTheDocument();
  expect(screen.getByText('4').parentElement?.parentElement).toContainElement(screen.getByRole('link', { name: 'Other' }));
  expect(screen.getByRole('button', { name: 'pd' })).toHaveClass('badge-pill');
  fireEvent.click(screen.getByRole('button', { name: 'IDM' }));
  expect(screen.getByTestId('location')).toHaveTextContent('/directory/IDM');
  const noAffiliation = screen.getByText('No affiliation').closest('[class*="rounded"]');
  expect(noAffiliation).not.toBeNull();
  expect(within(noAffiliation as HTMLElement).queryByLabelText('Affiliations')).toBeNull();
});

it('shows empty and load-error states', async () => {
  const view = renderTab();
  expect(await screen.findByText('No Community introductions yet.')).toBeInTheDocument();
  view.unmount();
  mocks.failed = true;
  renderTab();
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not load Community introductions.'));
});

it('offers removal only on the viewer’s own card and cancels without deleting', async () => {
  mocks.cards = [
    { user_id: 'viewer', favorite_movie: 'My movie', created_at: '2026-12-08' },
    { user_id: 'other', favorite_movie: 'Other movie', created_at: '2026-12-07' },
  ];
  mocks.profiles = [
    { user_id: 'viewer', display_name: 'Me', hidden_from_public: false },
    { user_id: 'other', display_name: 'Other', hidden_from_public: false },
  ];
  renderTab();
  expect(await screen.findByText('My movie')).toBeInTheDocument();
  const otherCard = screen.getByText('Other movie').closest('[class*="rounded"]');
  expect(otherCard).not.toBeNull();
  expect(within(otherCard as HTMLElement).queryByRole('button', { name: 'Remove my card' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Remove my card' }));
  const dialog = screen.getByRole('alertdialog');
  expect(within(dialog).getByText(/profile answers will stay/i)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(mocks.remove).not.toHaveBeenCalled();
  expect(screen.getByText('My movie')).toBeInTheDocument();
});

it('deletes only the viewer’s card after confirmation', async () => {
  mocks.cards = [{ user_id: 'viewer', favorite_movie: 'My movie', created_at: '2026-12-08' }];
  mocks.profiles = [{ user_id: 'viewer', display_name: 'Me', hidden_from_public: false }];
  renderTab();
  fireEvent.click(await screen.findByRole('button', { name: 'Remove my card' }));
  expect(mocks.remove).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove card' }));
  await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith('viewer'));
  expect(await screen.findByText('No Community introductions yet.')).toBeInTheDocument();
});

it('shows an error and retains the card if deletion fails', async () => {
  mocks.cards = [{ user_id: 'viewer', favorite_movie: 'My movie', created_at: '2026-12-08' }];
  mocks.profiles = [{ user_id: 'viewer', display_name: 'Me', hidden_from_public: false }];
  renderTab();
  fireEvent.click(await screen.findByRole('button', { name: 'Remove my card' }));
  mocks.failed = true;
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove card' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not remove your card.');
  expect(mocks.cards).toHaveLength(1);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
});
