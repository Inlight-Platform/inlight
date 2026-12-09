import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tourSuggestions } from './connectSuggestions';

type Profile = { user_id: string; display_name: string; badges: string[]; skills: string[]; hidden?: boolean };
const mocks = vi.hoisted(() => ({
  profiles: [] as Profile[],
  domainIds: [] as string[],
  secondIds: [] as string[],
  edges: [] as Array<{ follower_id: string; following_id: string }>,
  requests: [] as Array<{ sender_id: string; receiver_id: string }>,
  viewerHidden: false,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: async (name: string) => ({
      data: (name === 'get_tour_same_domain_people' ? mocks.domainIds : mocks.secondIds).map(user_id => ({ user_id })),
      error: null,
    }),
    from: (table: string) => {
      let ids: string[] | null = null;
      const visible = () => mocks.profiles.filter(p => (!p.hidden || mocks.viewerHidden) && p.user_id !== 'me' && (!ids || ids.includes(p.user_id)));
      const chain = {
        select: () => chain,
        eq: () => chain,
        neq: () => chain,
        order: () => chain,
        in: (_column: string, values: string[]) => { ids = values; return chain; },
        maybeSingle: async () => ({ data: { badges: ['film'], skills: ['Actor'] }, error: null }),
        range: async (start: number, end: number) => ({
          data: table === 'connection_requests' ? mocks.requests.slice(start, end + 1) : visible().slice(start, end + 1),
          error: null,
        }),
        or: () => chain,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve({
          data: table === 'studios_browse'
            ? [{ id: 'film', name: 'Film', badge_tag: 'film', school_id: 'school-a', icon: null },
               { id: 'theatre', name: 'Theatre', badge_tag: 'theatre', school_id: 'school-a', icon: null },
               { id: 'other', name: 'Other', badge_tag: 'other', school_id: 'school-b', icon: null }]
            : table === 'connections' ? mocks.edges : visible(),
          error: null,
        }).then(resolve, reject),
      };
      return chain;
    },
  },
}));

const person = (user_id: string, badges: string[] = [], skills: string[] = [], hidden = false): Profile =>
  ({ user_id, display_name: user_id, badges, skills, hidden });

beforeEach(() => {
  mocks.profiles = [];
  mocks.domainIds = [];
  mocks.secondIds = [];
  mocks.edges = [];
  mocks.requests = [];
  mocks.viewerHidden = false;
});

describe('tour suggestion ranking', () => {
  it('prioritizes department, school, skills, domain, then existing fills', async () => {
    mocks.profiles = [
      person('01-fill'), person('02-domain'), person('03-skill', [], [' actor ']),
      person('04-school', ['theatre']), person('05-department', ['film']),
    ];
    mocks.domainIds = ['02-domain'];
    expect((await tourSuggestions('me')).map(p => p.user_id)).toEqual(['05-department', '04-school', '03-skill']);

    mocks.profiles = mocks.profiles.filter(p => p.user_id !== '05-department' && p.user_id !== '04-school');
    expect((await tourSuggestions('me')).map(p => p.user_id)).toEqual(['03-skill', '02-domain', '01-fill']);
  });

  it('uses second-degree picks before general fills and returns fewer than three when needed', async () => {
    mocks.profiles = [person('01-general'), person('02-second')];
    mocks.secondIds = ['02-second'];
    expect((await tourSuggestions('me')).map(p => p.user_id)).toEqual(['02-second', '01-general']);
  });

  it('keeps existing connection and request exclusions after ranking', async () => {
    mocks.profiles = [person('01-edge', ['film']), person('02-request', ['film']), person('03-free')];
    mocks.edges = [{ follower_id: 'me', following_id: '01-edge' }];
    mocks.requests = [{ sender_id: '02-request', receiver_id: 'me' }];
    expect((await tourSuggestions('me')).map(p => p.user_id)).toEqual(['03-free']);
  });

  it('never displays a profile the viewer cannot see, even if the domain RPC returns it', async () => {
    mocks.profiles = [person('01-hidden', ['film'], [], true), person('02-visible')];
    mocks.domainIds = ['01-hidden'];
    expect((await tourSuggestions('me')).map(p => p.user_id)).toEqual(['02-visible']);
    mocks.viewerHidden = true;
    expect((await tourSuggestions('me')).map(p => p.user_id)).toEqual(['01-hidden', '02-visible']);
  });
});
