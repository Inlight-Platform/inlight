// Local-only API integration test. Creates two synthetic users and leaves them
// in place unless cleanup has separately been authorized by the operator.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { saveCommunityIntroduction } from '@/lib/saveCommunityIntroduction';

const state = vi.hoisted(() => ({ client: null as SupabaseClient | null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (table: string) => {
    if (!state.client) throw new Error('Local test client not initialized');
    return state.client.from(table);
  } },
}));

let owner: SupabaseClient;
let other: SupabaseClient;
let ownerId: string;
let otherId: string;

describe.skipIf(process.env.RUN_LOCAL_COMMUNITY_API_TESTS !== '1')('local Community API integration', () => {
beforeAll(async () => {
  const output = execFileSync(process.execPath, ['scripts/supabase-local-cli.mjs', 'status', '-o', 'env'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  const env = Object.fromEntries(output.split('\n').filter(line => line.includes('=')).map(line => {
    const index = line.indexOf('=');
    return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, '')];
  }));
  const url = new URL(env.API_URL);
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.port !== '54321') {
    throw new Error('Refusing to run: Supabase API is not local 127.0.0.1:54321');
  }
  const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false, storageKey: 'local-community-admin' } });
  const suffix = randomUUID();
  const password = `Local-${randomUUID()}-Aa1!`;
  const email1 = `community-test-owner-${suffix}@example.invalid`;
  const email2 = `community-test-other-${suffix}@example.invalid`;
  const first = await admin.auth.admin.createUser({ email: email1, password, email_confirm: true });
  if (first.error || !first.data.user) throw new Error('Could not create local owner fixture');
  ownerId = first.data.user.id;
  console.info(`Local integration fixture owner: ${ownerId}`);
  const second = await admin.auth.admin.createUser({ email: email2, password, email_confirm: true });
  if (second.error || !second.data.user) throw new Error('Could not create local second fixture');
  otherId = second.data.user.id;
  console.info(`Local integration fixture other: ${otherId}`);
  owner = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false, storageKey: 'local-community-owner' } });
  other = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false, storageKey: 'local-community-other' } });
  const signIn1 = await owner.auth.signInWithPassword({ email: email1, password });
  const signIn2 = await other.auth.signInWithPassword({ email: email2, password });
  if (signIn1.error || signIn2.error) throw new Error('Could not sign in local fixtures');
}, 30000);

it('uses the actual app API path for first and repeat saves and enforces ownership', async () => {
  const unauthorizedInsert = await other.from('community_introductions').insert({ user_id: ownerId, favorite_movie: 'Impersonation' });
  expect(unauthorizedInsert.error?.code).toBe('42501');

  state.client = owner;
  const first = { favorite_movie: 'First', favorite_artist: null, dream_project: null, proud_of: null };
  await saveCommunityIntroduction(ownerId, first);
  let read = await owner.from('community_introductions').select('user_id, favorite_movie').eq('user_id', ownerId).single();
  expect(read.error).toBeNull();
  expect(read.data.favorite_movie).toBe('First');
  await saveCommunityIntroduction(ownerId, { ...first, favorite_movie: 'Repeat' });
  read = await owner.from('community_introductions').select('user_id, favorite_movie').eq('user_id', ownerId).single();
  expect(read.error).toBeNull();
  expect(read.data.favorite_movie).toBe('Repeat');

  const unauthorizedUpdate = await other.from('community_introductions').update({ favorite_movie: 'Tampered' }).eq('user_id', ownerId).select('user_id');
  expect(unauthorizedUpdate.error).toBeNull();
  expect(unauthorizedUpdate.data).toEqual([]);
  const ownerChange = await owner.from('community_introductions').update({ user_id: otherId }).eq('user_id', ownerId).select('user_id');
  expect(ownerChange.error?.code).toBe('42501');
  read = await owner.from('community_introductions').select('user_id, favorite_movie').eq('user_id', ownerId).single();
  expect(read.data).toEqual({ user_id: ownerId, favorite_movie: 'Repeat' });
}, 30000);
});
