import { tourSuggestions, visibleTourPeople, type Person } from './connectSuggestions';

type Snapshot = { ids: string[]; sentIds: string[]; dirty: boolean };
const key = (userId: string) => `inlight_tour:${userId}:suggestions_v1`;

function read(userId: string): Snapshot | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key(userId)) || 'null');
    if (!value || !Array.isArray(value.ids) || !Array.isArray(value.sentIds) ||
        !value.ids.every((id: unknown) => typeof id === 'string') ||
        !value.sentIds.every((id: unknown) => typeof id === 'string')) return null;
    return { ids: value.ids, sentIds: value.sentIds, dirty: value.dirty === true };
  } catch { return null; }
}

function write(userId: string, snapshot: Snapshot) {
  sessionStorage.setItem(key(userId), JSON.stringify(snapshot));
}

export function markTourSuggestionsDirty(userId: string) {
  const snapshot = read(userId);
  if (snapshot) write(userId, { ...snapshot, dirty: true });
}

export function markTourSuggestionSent(userId: string, id: string) {
  const snapshot = read(userId);
  if (snapshot && !snapshot.sentIds.includes(id)) write(userId, { ...snapshot, sentIds: [...snapshot.sentIds, id] });
}

export function clearTourSuggestions(userId: string) {
  sessionStorage.removeItem(key(userId));
}

export async function loadTourSuggestionSnapshot(userId: string, shouldSave: () => boolean = () => true): Promise<{ people: Person[]; sentIds: string[] }> {
  const snapshot = read(userId);
  if (!snapshot) {
    const people = await tourSuggestions(userId);
    if (shouldSave()) write(userId, { ids: people.map(person => person.user_id), sentIds: [], dirty: false });
    return { people, sentIds: [] };
  }
  const visible = await visibleTourPeople(userId, snapshot.ids);
  const visibleById = new Map(visible.map(person => [person.user_id, person]));
  if (!snapshot.dirty) return { people: visible, sentIds: snapshot.sentIds };

  const sent = new Set(snapshot.sentIds);
  const ranked = await tourSuggestions(userId);
  const retained = new Set(snapshot.ids.filter(id => sent.has(id) && visibleById.has(id)));
  const available = ranked.filter(person => !retained.has(person.user_id));
  const people: Person[] = [];
  for (const id of snapshot.ids) {
    if (retained.has(id)) people.push(visibleById.get(id)!);
    else if (available.length) people.push(available.shift()!);
  }
  while (people.length < 3 && available.length) people.push(available.shift()!);
  if (shouldSave()) write(userId, { ids: people.map(person => person.user_id), sentIds: snapshot.sentIds, dirty: false });
  return { people, sentIds: snapshot.sentIds };
}
