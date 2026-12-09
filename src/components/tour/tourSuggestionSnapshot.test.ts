import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTourSuggestionSnapshot, markTourSuggestionSent, markTourSuggestionsDirty } from './tourSuggestionSnapshot';

const mocks = vi.hoisted(() => ({ ranked: vi.fn(), visible: vi.fn() }));
vi.mock('./connectSuggestions', () => ({ tourSuggestions: mocks.ranked, visibleTourPeople: mocks.visible }));

const person = (user_id: string) => ({ user_id, display_name: user_id, avatar_url: null, headline: null, role: null });
const ids = (people: Array<{ user_id: string }>) => people.map(person => person.user_id);

beforeEach(() => {
  sessionStorage.clear();
  mocks.ranked.mockReset();
  mocks.visible.mockReset();
});

describe('tour suggestion snapshot', () => {
  it('keeps the same order on return even if a new ranking would differ', async () => {
    mocks.ranked.mockResolvedValue([person('a'), person('b'), person('c')]);
    expect(ids((await loadTourSuggestionSnapshot('me')).people)).toEqual(['a', 'b', 'c']);
    mocks.ranked.mockResolvedValue([person('x'), person('c'), person('b')]);
    mocks.visible.mockResolvedValue([person('a'), person('b'), person('c')]);
    expect(ids((await loadTourSuggestionSnapshot('me')).people)).toEqual(['a', 'b', 'c']);
    expect(mocks.ranked).toHaveBeenCalledOnce();
    expect(mocks.visible).toHaveBeenCalledWith('me', ['a', 'b', 'c']);
  });

  it('rebuilds unsent slots but keeps multiple sent people in place', async () => {
    mocks.ranked.mockResolvedValueOnce([person('a'), person('b'), person('c')])
      .mockResolvedValueOnce([person('x'), person('y'), person('z')]);
    await loadTourSuggestionSnapshot('me');
    markTourSuggestionSent('me', 'a');
    markTourSuggestionSent('me', 'c');
    markTourSuggestionsDirty('me');
    mocks.visible.mockResolvedValue([person('a'), person('b'), person('c')]);
    const result = await loadTourSuggestionSnapshot('me');
    expect(ids(result.people)).toEqual(['a', 'x', 'c']);
    expect(result.sentIds).toEqual(['a', 'c']);
    mocks.visible.mockResolvedValue([person('a'), person('x'), person('c')]);
    expect(ids((await loadTourSuggestionSnapshot('me')).people)).toEqual(['a', 'x', 'c']);
    expect(mocks.ranked).toHaveBeenCalledTimes(2);
  });

  it('never restores a profile no longer returned by the visibility view', async () => {
    mocks.ranked.mockResolvedValueOnce([person('a'), person('hidden'), person('c')]);
    await loadTourSuggestionSnapshot('me');
    markTourSuggestionSent('me', 'hidden');
    mocks.visible.mockResolvedValue([person('a'), person('c')]);
    expect(ids((await loadTourSuggestionSnapshot('me')).people)).toEqual(['a', 'c']);
    markTourSuggestionsDirty('me');
    mocks.ranked.mockResolvedValueOnce([person('x'), person('y')]);
    expect(ids((await loadTourSuggestionSnapshot('me')).people)).toEqual(['x', 'y']);
  });

  it('does not replace the previous snapshot if rebuilding fails', async () => {
    mocks.ranked.mockResolvedValueOnce([person('a')]).mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce([person('b')]);
    await loadTourSuggestionSnapshot('me');
    markTourSuggestionsDirty('me');
    mocks.visible.mockResolvedValue([person('a')]);
    await expect(loadTourSuggestionSnapshot('me')).rejects.toThrow('network');
    expect(ids((await loadTourSuggestionSnapshot('me')).people)).toEqual(['b']);
  });
});
