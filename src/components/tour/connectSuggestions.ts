import { supabase } from '@/integrations/supabase/client';
import { secondDegreeSuggestionProfiles, suggestionProfiles } from '@/lib/connectionSuggestions';
import { badgeMatchesDepartment, type DepartmentOption } from '@/components/profile/DepartmentPicker';

export type Person = Awaited<ReturnType<typeof secondDegreeSuggestionProfiles>>[number];

// Re-read saved IDs through the same visibility-aware view used by ranking.
export async function visibleTourPeople(userId: string, ids: string[]): Promise<Person[]> {
  if (!ids.length) return [];
  const { data, error } = await suggestionProfiles(userId).in('user_id', ids);
  if (error) throw error;
  const byId = new Map((data || []).map(person => [person.user_id, person]));
  return ids.flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
}

async function sameDomainSuggestionProfiles(userId: string) {
  const { data, error } = await supabase.rpc('get_tour_same_domain_people');
  if (error) {
    // PostgREST can lack the RPC before rollout or have a stale schema cache.
    if (error.code === 'PGRST202' ||
        (error.code === '42883' && error.message.includes('get_tour_same_domain_people('))) {
      return [];
    }
    throw error;
  }
  if (!data.length) return [];
  const ids = data.map(person => person.user_id);
  const profiles = await suggestionProfiles(userId).in('user_id', ids).order('user_id');
  if (profiles.error) throw profiles.error;
  return profiles.data;
}

export async function unavailablePeople(userId: string, ids: string[]) {
  const unavailable = new Set([userId]);
  if (!ids.length) return unavailable;

  // Every ID here comes from the signed-in session or a public profile row.
  const candidates = `in.(${ids.join(',')})`;
  const edges = supabase.from('connections').select('following_id, follower_id').or([
    `and(follower_id.eq.${userId},following_id.${candidates})`,
    `and(following_id.eq.${userId},follower_id.${candidates})`,
  ].join(','));
  const requestFilter = [
    `and(sender_id.eq.${userId},receiver_id.${candidates})`,
    `and(receiver_id.eq.${userId},sender_id.${candidates},status.eq.pending)`,
  ].join(',');

  // A pair can have multiple historical outgoing rows. Read all matches.
  const requestPage = (offset: number) => supabase.from('connection_requests')
    .select('sender_id, receiver_id').or(requestFilter).order('id').range(offset, offset + 99);
  const [connections, firstPage] = await Promise.all([edges, requestPage(0)]);
  if (connections.error) throw connections.error;
  for (const edge of connections.data) {
    unavailable.add(edge.follower_id === userId ? edge.following_id : edge.follower_id);
  }
  let page = firstPage;
  for (let offset = 100; ; offset += 100) {
    if (page.error) throw page.error;
    for (const row of page.data) {
      unavailable.add(row.sender_id === userId ? row.receiver_id : row.sender_id);
    }
    if (page.data.length < 100 || ids.every(id => unavailable.has(id))) return unavailable;
    page = await requestPage(offset);
  }
}

export async function tourSuggestions(userId: string) {
  const [ownResult, catalogResult, domainProfiles, secondDegreeProfiles] = await Promise.all([
    supabase.from('profiles').select('badges, skills').eq('user_id', userId).maybeSingle(),
    supabase.from('studios_browse').select('id, name, badge_tag, school_id, icon'),
    sameDomainSuggestionProfiles(userId),
    secondDegreeSuggestionProfiles(userId),
  ]);
  if (ownResult.error) throw ownResult.error;
  if (!ownResult.data) throw new Error('Profile not found');
  if (catalogResult.error) throw catalogResult.error;
  if ((catalogResult.data || []).some(row => !row.id || !row.name || !row.badge_tag || !row.school_id)) {
    throw new Error('The department catalog is incomplete.');
  }
  const departments: DepartmentOption[] = (catalogResult.data || []).map(row => ({
    id: row.id!, name: row.name!, tag: row.badge_tag!, schoolId: row.school_id!, icon: row.icon,
  }));
  const getDepartments = (badges: string[] | null) =>
    departments.filter(department => (badges || []).some(badge => badgeMatchesDepartment(badge, department)));
  const ownDepartments = getDepartments(ownResult.data.badges);
  const ownDepartmentIds = new Set(ownDepartments.map(department => department.id));
  const ownSchoolIds = new Set(ownDepartments.map(department => department.schoolId));
  const ownSkills = new Set((ownResult.data.skills || []).map(skill => skill.trim().toLowerCase()).filter(Boolean));
  const domainIds = new Set(domainProfiles.map(person => person.user_id));
  const secondDegreeOrder = new Map(secondDegreeProfiles.map((person, index) => [person.user_id, index]));
  const ranked: Array<{ person: Person; score: number[]; fillOrder: number }> = [];
  const pageSize = 100;

  // Read candidates only through the existing visibility-aware profile view.
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('profiles_public')
      .select('user_id, display_name, avatar_url, headline, role, badges, skills')
      .neq('user_id', userId).order('user_id').range(offset, offset + pageSize - 1);
    if (error) throw error;
    for (const person of data) {
      if (!person.user_id || person.user_id === userId) continue;
      const candidateDepartments = getDepartments(person.badges);
      const score = [
        Number(candidateDepartments.some(department => ownDepartmentIds.has(department.id))),
        Number(candidateDepartments.some(department => ownSchoolIds.has(department.schoolId))),
        Number((person.skills || []).some(skill => ownSkills.has(skill.trim().toLowerCase()))),
        Number(domainIds.has(person.user_id)),
      ];
      ranked.push({ person, score, fillOrder: secondDegreeOrder.get(person.user_id) ?? Number.MAX_SAFE_INTEGER });
    }
    if (data.length < pageSize) break;
  }
  ranked.sort((a, b) =>
    b.score[0] - a.score[0] || b.score[1] - a.score[1] ||
    b.score[2] - a.score[2] || b.score[3] - a.score[3] ||
    a.fillOrder - b.fillOrder || a.person.user_id.localeCompare(b.person.user_id));

  const suggestions: Person[] = [];
  // Check exclusions in bounded batches, including all historical outgoing requests.
  for (let offset = 0; offset < ranked.length && suggestions.length < 3; offset += 24) {
    const batch = ranked.slice(offset, offset + 24);
    const unavailable = await unavailablePeople(userId, batch.map(item => item.person.user_id));
    for (const { person } of batch) {
      if (!unavailable.has(person.user_id)) suggestions.push(person);
      if (suggestions.length === 3) break;
    }
  }
  return suggestions;
}

export async function hasOutgoingRequest(userId: string, recipientId: string) {
  const { data, error } = await supabase.from('connection_requests').select('id')
    .eq('sender_id', userId).eq('receiver_id', recipientId).limit(1);
  if (error) throw error;
  return data.length > 0;
}
