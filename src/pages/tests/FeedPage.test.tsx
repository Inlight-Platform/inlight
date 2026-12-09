// NOTE: This is a focused, minimal test outline for FeedPage behavior. Adjust selects/rpc calls to match your implementation.
import { beforeEach, describe, it, vi, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';

const { mockMyGroups } = vi.hoisted(() => ({
  mockMyGroups: [] as { id: string; slug: string; name: string; is_faculty: boolean }[],
}));

const { mockGroupAuthorLookupError } = vi.hoisted(() => ({
  mockGroupAuthorLookupError: { current: false },
}));

const { mockViewer } = vi.hoisted(() => ({
  mockViewer: { user: { id: 'viewer' } as { id: string } | null },
}));

const { projectFilters } = vi.hoisted(() => ({ projectFilters: [] as string[] }));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: mockViewer.user, loading: false }),
}));

vi.mock('@/hooks/useNetworkConnections', () => ({
  useNetworkConnections: () => ({
    firstDegree: [],
    secondDegree: [],
    getConnectionDegree: () => null,
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useGroups', () => ({
  useMyGroups: () => ({ data: mockMyGroups, isLoading: false }),
}));

interface MockFeedItem {
  content?: string;
  title?: string;
}

vi.mock('@/components/feed/FeedBentoCard', () => ({
  FeedBentoCard: ({ item }: { item: MockFeedItem }) => (
    <article data-testid="bento-card">{item.content || item.title}</article>
  ),
  FeedBentoCardWithComments: ({ item }: { item: MockFeedItem }) => (
    <article data-testid="bento-card">{item.content || item.title}</article>
  ),
  getBentoSize: () => 'medium',
}));

vi.mock('@/components/feed/FeedItem', () => ({
  FeedItem: ({ item }: { item: MockFeedItem }) => (
    <article data-testid="list-card">{item.content || item.title}</article>
  ),
}));

vi.mock('@/components/feed/WelcomeMessage', () => ({
  WelcomeMessage: () => null,
}));

vi.mock('@/components/feed/PostCreator', () => ({
  PostCreator: () => null,
}));

vi.mock('@/components/feed/YouTab', () => ({
  YouTab: () => null,
}));

vi.mock('@/components/feed/ServicesTab', () => ({
  ServicesTab: () => null,
}));

vi.mock('@/components/feed/CommunityTab', () => ({
  CommunityTab: () => <div>Community introduction fixture</div>,
}));

vi.mock('@/components/feed/FeedSurvey', () => ({
  FeedSurvey: () => null,
}));

vi.mock('@/integrations/supabase/client', () => {
  const posts = [
    {
      id: 'p1',
      content: 'Visible Post',
      user_id: 'u1',
      visibility: 'public',
      author_identity: 'personal',
      author_group_id: null,
      created_at: '2026-01-02T00:00:00Z',
    },
    {
      id: 'p2',
      content: 'Orphan Post',
      user_id: 'missing',
      visibility: 'public',
      author_identity: 'personal',
      author_group_id: null,
      created_at: '2026-01-01T00:00:00Z',
    },
  ];
  const groupPostLinks = [
    {
      post_id: 'gp1',
      posts: {
        id: 'gp1',
        content: 'Private Group Post',
        user_id: 'u1',
        visibility: 'group',
        author_identity: 'personal',
        author_group_id: null,
        created_at: '2026-01-03T00:00:00Z',
      },
    },
  ];
  const profiles = [{ user_id: 'u1', display_name: 'Alice', avatar_url: null }];
  const events = [
    {
      id: 'event-personal',
      title: 'Personal Public Event',
      user_id: 'u1',
      visibility: 'public',
      author_identity: 'personal',
      author_group_id: null,
      event_date: '2026-10-27T23:39:00Z',
      created_at: '2026-10-01T00:00:00Z',
    },
    {
      id: 'event-group',
      title: 'Department Public Event',
      user_id: 'u2',
      visibility: 'public',
      author_identity: 'group',
      author_group_id: 'group-1',
      event_date: '2026-10-28T23:39:00Z',
      created_at: '2026-10-02T00:00:00Z',
    },
  ];

  const resultFor = (table: string) => {
    if (table === 'projects_browse') return [{
      id: 'public-project', title: 'Public Project Teaser',
      creator_id: mockViewer.user ? 'u1' : null,
      visibility: 'public',
      author_identity: mockViewer.user ? 'personal' : null,
      author_group_id: null,
      created_at: '2026-01-04T00:00:00Z', status: 'active',
    }];
    if (table === 'posts') return posts;
    if (table === 'events') return events;
    if (table === 'post_groups') return groupPostLinks;
    if (table === 'project_groups') return [];
    if (table === 'profiles_public') return profiles;
    return [];
  };

  return {
    supabase: {
      from: (table: string) => {
        const resolve = () => Promise.resolve({ data: resultFor(table), error: null });
        type MockChain = {
          select: () => MockChain;
          not: () => MockChain;
          neq: () => MockChain;
          order: () => MockChain;
          limit: typeof resolve;
          in: () => MockChain;
          eq: () => MockChain;
          or: (filter: string) => MockChain;
          maybeSingle: () => Promise<{ data: null; error: null }>;
          update: () => MockChain;
          insert: () => MockChain;
          delete: () => MockChain;
          then?: (...args: Parameters<Promise<unknown>['then']>) => Promise<unknown>;
          catch?: (...args: Parameters<Promise<unknown>['catch']>) => Promise<unknown>;
          finally?: (...args: Parameters<Promise<unknown>['finally']>) => Promise<unknown>;
        };
        const chain: MockChain = {
          select: vi.fn(() => chain),
          not: vi.fn(() => chain),
          neq: vi.fn(() => chain),
          order: vi.fn(() => chain),
          limit: vi.fn(resolve),
          in: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          or: vi.fn((filter: string) => {
            if (table === 'projects_browse') projectFilters.push(filter);
            return chain;
          }),
          maybeSingle: vi.fn(async () => ({ data: null, error: null })),
          update: vi.fn(() => chain),
          insert: vi.fn(() => chain),
          delete: vi.fn(() => chain),
        };
        chain.then = (...args: Parameters<Promise<unknown>['then']>) => resolve().then(...args);
        chain.catch = (...args: Parameters<Promise<unknown>['catch']>) => resolve().catch(...args);
        chain.finally = (...args: Parameters<Promise<unknown>['finally']>) => resolve().finally(...args);
        return chain;
      },
      rpc: vi.fn(async (fn: string) => {
        if (fn === 'get_public_profiles') {
          return { data: profiles, error: null };
        }
        if (fn === 'get_public_group_authors') {
          return mockGroupAuthorLookupError.current
            ? { data: null, error: { message: 'Group identities unavailable' } }
            : { data: [{ id: 'group-1', name: 'Film Department' }], error: null };
        }
        return { data: null, error: null };
      }),
    },
  };
});

const renderFeed = (ui: React.ReactElement, initialEntries = ['/']) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </MemoryRouter>
  );
};

describe('FeedPage (filtered posts)', () => {
  beforeEach(() => {
    mockMyGroups.length = 0;
    mockGroupAuthorLookupError.current = false;
    mockViewer.user = { id: 'viewer' };
    projectFilters.length = 0;
  });

  it('keeps Community introductions separate from All', async () => {
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(<FeedPage />);
    expect(await screen.findByText('Visible Post')).toBeDefined();
    expect(screen.queryByText('Community introduction fixture')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Community' }));
    expect(await screen.findByText('Community introduction fixture')).toBeDefined();
    expect(screen.queryByText('Visible Post')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.queryByText('Community introduction fixture')).toBeNull();
  });

  it('hides the view switch on Community and keeps it on other tabs', async () => {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(<FeedPage />);
    expect(await screen.findByRole('combobox', { name: 'Feed view' })).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Community' }));
    expect(screen.queryByRole('combobox', { name: 'Feed view' })).toBeNull();
    for (const tab of ['All', 'You', 'Events', 'Projects', 'Services']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${tab}(?:\\s|$)`) }));
      expect(screen.getByRole('combobox', { name: 'Feed view' })).toBeDefined();
    }
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Feed view' }), { key: 'ArrowDown' });
    fireEvent.click(await screen.findByRole('option', { name: 'List' }));
    expect(screen.getByRole('combobox', { name: 'Feed view' })).toHaveTextContent('List');
    expect((await screen.findAllByTestId('list-card')).length).toBeGreaterThan(0);
  });

  it('includes legacy null visibility while excluding group projects in the feed query', async () => {
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(<FeedPage />);
    expect(await screen.findByText('Public Project Teaser')).toBeDefined();
    expect(projectFilters).toContain('visibility.is.null,visibility.neq.group');
  });

  it('shows public project teasers without a creator for signed-out visitors', async () => {
    mockViewer.user = null;
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(<FeedPage />);
    expect(await screen.findByText('Public Project Teaser')).toBeDefined();
  });

  it('shows public projects to signed-in nonmembers', async () => {
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(<FeedPage />);
    expect(await screen.findByText('Public Project Teaser')).toBeDefined();
  });

  it('shows posts with visible creator profiles and filters out orphan posts', async () => {
    // Lazy: import FeedPage to exercise rendering
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(FeedPage ? <FeedPage /> : null);

    // Behavior depends on implementation; this is an example expectation
    // Ensure 'Visible Post' is rendered and 'Orphan Post' is not
    expect(await screen.findByText('Visible Post')).toBeDefined();
    expect(screen.queryByText('Orphan Post')).toBeNull();
  });

  it('shows accessible department selectors on Home', async () => {
    mockMyGroups.push(
      { id: 'group-1', slug: 'film', name: 'Film Dept', is_faculty: false },
      { id: 'group-2', slug: 'acting', name: 'Acting Lab', is_faculty: true }
    );

    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(FeedPage ? <FeedPage /> : null);

    expect(await screen.findByText('Visible Post')).toBeDefined();
    expect(await screen.findByRole('button', { name: /Film Dept/i })).toBeDefined();
    expect(await screen.findByRole('button', { name: /Acting Lab/i })).toBeDefined();
  });

  it('keeps public events visible when department identity enrichment fails', async () => {
    mockGroupAuthorLookupError.current = true;

    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(FeedPage ? <FeedPage /> : null);

    expect(await screen.findByText('Personal Public Event')).toBeDefined();
  });

  it('falls back to the normal feed when a no-group user has a stale group tab URL', async () => {
    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(FeedPage ? <FeedPage /> : null, ['/?tab=group%3Astale-group']);

    expect(await screen.findByText('Visible Post')).toBeDefined();
    expect(screen.queryByText('You do not have access to this private group feed.')).toBeNull();
  });

  it('falls back to Home without rendering department content from a legacy group URL', async () => {
    mockMyGroups.push({ id: 'group-1', slug: 'film', name: 'Film Dept', is_faculty: false });

    const FeedPage = (await import('@/pages/FeedPage')).default;
    renderFeed(FeedPage ? <FeedPage /> : null, ['/?tab=group%3Agroup-1']);

    expect(await screen.findByText('Visible Post')).toBeDefined();
    expect(screen.queryByText('Private Group Post')).toBeNull();
    expect(screen.getAllByTestId('bento-card').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('list-card')).toBeNull();
  });
});
vi.mock('@/hooks/useTour', () => ({ useTour: () => ({ newTourStep: null }) }));
