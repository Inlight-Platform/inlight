import React, { useState, useMemo } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Search, Compass, Users, GraduationCap, Clock, Building2, ChevronDown, Inbox, UserRound, UserPlus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useNetworkConnections } from '@/hooks/useNetworkConnections';
import { useConnectionRequests } from '@/hooks/useConnectionRequests';
import PersonCard from '@/components/people/PersonCard';
import CompanyCard from '@/components/people/CompanyCard';
import { useCompanyFollows } from '@/hooks/useCompanyFollows';
import { useAuth } from '@/hooks/useAuth';
import { InviteFriendDialog } from '@/components/invitations/InviteFriendDialog';
import { VisitorAuthOverlay } from '@/components/auth/VisitorAuthPrompt';
import { useDepartmentCatalog } from '@/components/profile/DepartmentPicker';

interface Department {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

const SCHOOLS = ['NYU', 'Pratt Institute', 'The New School'];

const SCHOOL_DEPARTMENTS: Record<string, string[]> = {
  NYU: [
    'Atlantic Theater Company', 'CCM', 'Cinema Studies', 'Classical Studio',
    'Clive Davis Institute', 'Collaborative Arts', 'Dance', 'Experimental Theatre Wing',
    'Film and TV', 'Game Design', 'Graduate Acting', 'Interactive Media Arts', 'Meisner',
    'Music', 'New Studio on Broadway', 'NYU Tandon IDM', 'Photography', 'Playwrights Horizons',
    'Production and Design', 'Stella Adler', 'Stonestreet Studios', 'Strasberg', 'The Innovation Studio',
  ],
  'Pratt Institute': [
    'Film and Video', 'Digital Arts: 2D Animation', 'Digital Arts: 3D Animation & Motion Arts',
    'Digital Arts: Interactive Arts', 'Communications Design: Graphic Design',
    'Communications Design: Illustration', 'Industrial Design', 'Interior Design', 'Photography',
    'Fine Arts: Painting and Drawing', 'Fine Arts: Printmaking',
    'Fine Arts: Sculpture and Integrated Practices', 'Fashion Design', 'Creative Writing',
    'History of Art and Design',
  ],
  'The New School': [
    'College of Performing Arts (CoPA): School of Drama (BFA Dramatic Arts & MFA Acting / Directing / Playwriting)',
    'Mannes School of Music (Classical & Contemporary Composition / Performance)',
    'School of Jazz and Contemporary Music',
    'Parsons: School of Art, Media, and Technology (AMT) - Design and Technology (BFA / MFA)',
    'Parsons: AMT - Communication Design (BFA)', 'Parsons: AMT - Photography (BFA / MFA)',
    'Parsons: AMT - Fine Arts (BFA / MFA)', 'Parsons: AMT - Illustration (BFA)',
    'Parsons: School of Design Strategies (SDS) - Strategic Design and Management',
    'Parsons: School of Constructed Environments (SCE) - Interior Design & Lighting Design',
    'Parsons: School of Fashion - Fashion Design', 'Eugene Lang: Department of Theater',
    'Eugene Lang: Department of Culture and Media (Screenwriting, Film & Media Studies)',
    'Eugene Lang: Department of Contemporary Dance', 'Eugene Lang: Department of Contemporary Music',
    'Eugene Lang: Department of The Arts (Visual Arts)',
    'School of Media Studies (Bachelors, MA Media Studies & MS Media Management)',
    'Creative Writing Program (MFA & Riggio Honors Program)',
  ],
};

const DEPARTMENT_ICONS: Record<string, string> = {
  'Atlantic Theater Company': '🌊',
  'Cinema Studies': '🎬',
  'Classical Studio': '📜',
  'Clive Davis Institute': '🎤',
  'Collaborative Arts': '🤝',
  'Dance': '💃',
  'Experimental Theatre Wing': '🎭',
  'Film and TV': '📺',
  'Game Design': '🕹️',
  'Graduate Acting': '🎓',
  'Interactive Media Arts': '⚡',
  'Meisner': '🎯',
  'New Studio on Broadway': '🎵',
  'Photography': '📷',
  'Playwrights Horizons': '✍️',
  'Production and Design': '🎨',
  'Stella Adler': '⭐',
  'Stonestreet Studios': '🎥',
  'Strasberg': '☕',
  'The Innovation Studio': '💡',
  'Film and Video': '🎬',
  'Digital Arts: 2D Animation': '✏️',
  'Digital Arts: 3D Animation & Motion Arts': '🎞️',
  'Digital Arts: Interactive Arts': '🕹️',
  'Communications Design: Graphic Design': '🎨',
  'Communications Design: Illustration': '🖌️',
  'Industrial Design': '🛠️',
  'Interior Design': '🛋️',
  'Fine Arts: Painting and Drawing': '🖼️',
  'Fine Arts: Printmaking': '🖨️',
  'Fine Arts: Sculpture and Integrated Practices': '🗿',
  'Fashion Design': '👗',
  'Creative Writing': '✍️',
  'History of Art and Design': '🏛️',
  'College of Performing Arts (CoPA): School of Drama (BFA Dramatic Arts & MFA Acting / Directing / Playwriting)': '🎭',
  'Mannes School of Music (Classical & Contemporary Composition / Performance)': '🎼',
  'School of Jazz and Contemporary Music': '🎷',
  'Parsons: School of Art, Media, and Technology (AMT) - Design and Technology (BFA / MFA)': '💻',
  'Parsons: AMT - Communication Design (BFA)': '🎨',
  'Parsons: AMT - Photography (BFA / MFA)': '📷',
  'Parsons: AMT - Fine Arts (BFA / MFA)': '🖼️',
  'Parsons: AMT - Illustration (BFA)': '🖌️',
  'Parsons: School of Design Strategies (SDS) - Strategic Design and Management': '📐',
  'Parsons: School of Constructed Environments (SCE) - Interior Design & Lighting Design': '💡',
  'Parsons: School of Fashion - Fashion Design': '👗',
  'Eugene Lang: Department of Theater': '🎭',
  'Eugene Lang: Department of Culture and Media (Screenwriting, Film & Media Studies)': '🎬',
  'Eugene Lang: Department of Contemporary Dance': '💃',
  'Eugene Lang: Department of Contemporary Music': '🎵',
  'Eugene Lang: Department of The Arts (Visual Arts)': '🎨',
  'School of Media Studies (Bachelors, MA Media Studies & MS Media Management)': '📺',
  'Creative Writing Program (MFA & Riggio Honors Program)': '✍️',
};

const startDepartmentNameScroll = (card: HTMLElement) => {
  const name = card.querySelector<HTMLElement>('[data-department-name]');
  const container = name?.parentElement;
  if (!name || !container) return;

  const overflow = name.scrollWidth - container.clientWidth;
  if (overflow <= 0 || name.getAnimations().length > 0) return;

  name.animate(
    [{ transform: 'translateX(0)' }, { transform: `translateX(-${overflow}px)` }],
    { duration: (overflow / 30) * 1000, iterations: Infinity, direction: 'alternate', easing: 'linear' },
  );
};

const stopDepartmentNameScroll = (card: HTMLElement) => {
  card.querySelector<HTMLElement>('[data-department-name]')?.getAnimations().forEach((animation) => animation.cancel());
};

const GroupsSection: React.FC<{
  departments: Department[];
  departmentsLoading: boolean;
  onDepartmentClick: (slug: string) => void;
}> = ({
  departments,
  departmentsLoading,
  onDepartmentClick,
}) => {
  const [directoryTab, setDirectoryTab] = useState('departments');
  const [selectedSchool, setSelectedSchool] = useState<string | null>(null);
  const catalog = useDepartmentCatalog();
  const selectedSchoolId = catalog.data?.schools.find((school) => school.name === selectedSchool)?.id;
  const selectedDepartments = selectedSchool && selectedSchoolId
    ? SCHOOL_DEPARTMENTS[selectedSchool].map((name) => ({
        name,
        matches: catalog.data?.departments.filter((department) => department.schoolId === selectedSchoolId && department.name === name) ?? [],
      }))
    : [];
  const missingDepartments = !!selectedSchool && !!catalog.data &&
    (!selectedSchoolId || selectedDepartments.some((department) => department.matches.length !== 1));

  return (
    <section className="mb-8">
      <Tabs value={directoryTab} onValueChange={setDirectoryTab}>
        <div className="mb-5 flex justify-center overflow-x-auto">
          <TabsList className="grid min-w-[280px] grid-cols-2">
            <TabsTrigger value="departments">Departments</TabsTrigger>
            <TabsTrigger value="affiliations">Affiliations</TabsTrigger>
          </TabsList>
        </div>

            <TabsContent value="departments" className="mt-0 space-y-4">
              <div>
                <p className="text-sm font-medium">Department portals</p>
                <p className="text-sm text-muted-foreground">Member-only posts, rosters, and resources.</p>
              </div>
              {departmentsLoading ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-28 rounded-md" />)}
                </div>
              ) : departments.length > 0 ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {departments.map((department) => (
                    <Card
                      key={department.id}
                      className="cursor-pointer transition-colors hover:bg-accent/50"
                      onClick={() => onDepartmentClick(department.slug)}
                    >
                      <CardContent className="p-4">
                        <div className="flex items-start gap-3">
                          <GraduationCap className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                          <div className="min-w-0">
                            <h3 className="font-semibold">{department.name}</h3>
                            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                              {department.description || 'Private department portal'}
                            </p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">No listed departments yet.</p>
              )}
            </TabsContent>

            <TabsContent value="affiliations" className="mt-0 space-y-4">
              {selectedSchool ? (
                <div className="space-y-3">
                  <Button variant="ghost" size="sm" onClick={() => setSelectedSchool(null)}>
                    Back to affiliations
                  </Button>
                  <h3 className="font-semibold">{selectedSchool}</h3>
                  {catalog.isLoading ? <p className="text-sm text-muted-foreground">Loading departments…</p> : catalog.isError || missingDepartments ? (
                    <div role="alert" className="space-y-2">
                      <p className="text-sm text-muted-foreground">Departments could not be loaded.</p>
                      <Button type="button" variant="outline" size="sm" onClick={() => void catalog.refetch()}>Retry</Button>
                    </div>
                  ) : <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {selectedDepartments.map(({ name: department, matches }) => (
                      <li key={department}>
                        <Link to={`/group?badge=${encodeURIComponent(matches[0].tag)}`} state={{ returnTo: '/people?section=groups' }} className="block h-full">
                        <Card
                          className="h-full lg:aspect-square lg:h-auto"
                          onPointerEnter={(event) => {
                            if (event.pointerType !== 'touch') startDepartmentNameScroll(event.currentTarget);
                          }}
                          onPointerLeave={(event) => stopDepartmentNameScroll(event.currentTarget)}
                          onPointerDown={(event) => {
                            if (event.pointerType === 'touch') startDepartmentNameScroll(event.currentTarget);
                          }}
                          onPointerUp={(event) => stopDepartmentNameScroll(event.currentTarget)}
                          onPointerCancel={(event) => stopDepartmentNameScroll(event.currentTarget)}
                        >
                          <CardContent className="flex h-full flex-col items-center justify-center p-4 text-center">
                            {DEPARTMENT_ICONS[department] && (
                              <span className="mb-2 block shrink-0 text-3xl" aria-hidden="true">{DEPARTMENT_ICONS[department]}</span>
                            )}
                            <h3 className="w-full overflow-hidden text-ellipsis whitespace-nowrap text-xs font-semibold">
                              <span className="inline-block" data-department-name>{department}</span>
                            </h3>
                          </CardContent>
                        </Card>
                        </Link>
                      </li>
                    ))}
                  </ul>}
                </div>
              ) : (
                <>
                  <p className="text-sm font-medium">Affiliations</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {SCHOOLS.map((school) => (
                      <Card
                        key={school}
                        className="cursor-pointer transition-colors hover:bg-accent/50"
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedSchool(school)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setSelectedSchool(school);
                          }
                        }}
                      >
                        <CardContent className="p-4">
                          <div className="flex items-start gap-3">
                            <GraduationCap className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                            <div className="min-w-0">
                              <h3 className="font-semibold">{school}</h3>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </>
              )}
            </TabsContent>
      </Tabs>
    </section>
  );
};

const PeopleVisitorPreview: React.FC = () => (
  <div className="space-y-4">
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <UserRound className="h-5 w-5 text-primary" />
          <span className="font-display text-base sm:text-lg font-semibold">People</span>
        </div>
        <ChevronDown className="h-5 w-5 text-muted-foreground rotate-180" />
      </div>
      <div className="p-4 border-t border-border space-y-6">
        <div className="overflow-hidden">
          <Tabs value="explore">
            <TabsList className="inline-flex w-auto min-w-full sm:min-w-0">
              <TabsTrigger value="explore" className="flex items-center gap-1.5">
                <Compass className="w-4 h-4" />
                Explore
              </TabsTrigger>
              <TabsTrigger value="network" className="flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                Community
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <div>
          <h2 className="text-xl font-display font-semibold">Creators to Connect With</h2>
          <p className="text-sm text-muted-foreground">Explore performers, filmmakers, musicians, and collaborators.</p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <Card key={index} className="overflow-hidden">
              <Skeleton className="h-24 w-full" />
              <CardContent className="p-4 space-y-3">
                <Skeleton className="h-16 w-16 rounded-full mx-auto -mt-10" />
                <Skeleton className="h-4 w-24 mx-auto" />
                <Skeleton className="h-3 w-20 mx-auto" />
                <Skeleton className="h-9 w-full rounded-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>

    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <GraduationCap className="h-5 w-5 text-primary" />
        <span className="font-display text-base sm:text-lg font-semibold">Groups</span>
      </div>
    </div>

    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <Building2 className="h-5 w-5 text-primary" />
        <span className="font-display text-base sm:text-lg font-semibold">Companies</span>
      </div>
    </div>
  </div>
);

const PeoplePage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const fallbackCurrentUserId = useStore((s) => s.currentUserId);
  const { user: authUser } = useAuth();
  const currentUserId = authUser?.id || fallbackCurrentUserId;
  
  const { isMutual, firstDegree } = useNetworkConnections();
  const { sentRequests, pendingRequests, cancelRequest, sendRequest, acceptRequest, rejectRequest } = useConnectionRequests();
  const { companies, companiesLoading, isFollowingCompany, followCompany, unfollowCompany } = useCompanyFollows();
  
  // Get pending sent requests
  const pendingSentRequests = useMemo(() => 
    sentRequests.filter(r => r.status === 'pending'), 
    [sentRequests]
  );
  
  // Get pending receiver IDs for quick lookup
  const pendingReceiverIds = useMemo(() => 
    new Set(pendingSentRequests.map(r => r.receiver_id)), 
    [pendingSentRequests]
  );

  const incomingRequestBySenderId = useMemo(() =>
    new Map(pendingRequests.map((request) => [request.sender_id, request])),
    [pendingRequests]
  );
  
  const initialSection = searchParams.get('section');
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    initialTab && ['explore', 'network', 'incoming', 'pending'].includes(initialTab) ? initialTab : 'explore'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [openSections, setOpenSections] = useState<Record<'people' | 'groups' | 'companies', boolean>>({
    people: initialSection === 'people',
    groups: initialSection === 'groups',
    companies: initialSection === 'companies',
  });
  const setPeopleRouteState = (next: { section?: 'people' | 'groups' | 'companies' | null; tab?: string }) => {
    const params = new URLSearchParams(searchParams);
    if (next.section) params.set('section', next.section);
    else if (next.section === null) params.delete('section');
    if (next.tab) params.set('tab', next.tab);
    setSearchParams(params, { replace: true });
  };
  const toggleSection = (key: 'people' | 'groups' | 'companies') =>
    setOpenSections((prev) => {
      const isOpening = !prev[key];
      setPeopleRouteState({ section: isOpening ? key : null, tab: key === 'people' ? activeTab : undefined });
      return { ...prev, [key]: isOpening };
    });
  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    setPeopleRouteState({ section: 'people', tab });
  };
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  
  // Fetch all users from the database
  const { data: allUsers = [], isLoading, error: allUsersError } = useQuery({
    queryKey: ['all-users'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles_public')
        .select('id, user_id, display_name, stage_name, avatar_url, cover_url, location, role, badges, bio, headline, skills, instagram_url, website_url, graduation_status, graduation_year, created_at, updated_at, activity_score')
        .order('activity_score', { ascending: false })
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data || [];
    },
  });

  const { data: departments = [], isLoading: departmentsLoading } = useQuery({
    queryKey: ['listed-departments'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_discoverable_groups');
      if (error) throw error;
      return (data || []) as Department[];
    },
  });
  
  // Get profiles for pending sent requests
  const pendingReceiverIdsList = useMemo(() => 
    pendingSentRequests.map(r => r.receiver_id), 
    [pendingSentRequests]
  );
  
  const { data: pendingProfiles = [] } = useQuery({
    queryKey: ['pending-request-profiles', pendingReceiverIdsList],
    queryFn: async () => {
      if (pendingReceiverIdsList.length === 0) return [];
      const { data, error } = await supabase
        .from('profiles_public')
        .select('*')
        .in('user_id', pendingReceiverIdsList);
      if (error) throw error;
      return data || [];
    },
    enabled: pendingReceiverIdsList.length > 0,
  });

  // Get profiles for incoming request senders
  const incomingSenderIds = useMemo(() => 
    pendingRequests.map(r => r.sender_id), 
    [pendingRequests]
  );
  
  const { data: incomingProfiles = [] } = useQuery({
    queryKey: ['incoming-request-profiles', incomingSenderIds],
    queryFn: async () => {
      if (incomingSenderIds.length === 0) return [];
      const { data, error } = await supabase
        .from('profiles_public')
        .select('*')
        .in('user_id', incomingSenderIds);
      if (error) throw error;
      return data || [];
    },
    enabled: incomingSenderIds.length > 0,
  });

  // Get profiles for 1st degree connections
  const { data: networkProfiles = [] } = useQuery({
    queryKey: ['network-profiles', firstDegree],
    queryFn: async () => {
      if (firstDegree.length === 0) return [];
      const { data, error } = await supabase
        .from('profiles_public')
        .select('*')
        .in('user_id', firstDegree);
      if (error) throw error;
      return data || [];
    },
    enabled: firstDegree.length > 0,
  });
  
  // Filter users based on search query
  const filteredUsers = useMemo(() => {
    // Exclude current user
    const usersExcludingSelf = allUsers.filter(u => u.user_id !== currentUserId);
    
    if (!searchQuery.trim()) return usersExcludingSelf;
    
    const query = searchQuery.toLowerCase();
    return usersExcludingSelf.filter((user) => {
      const nameMatch = user.display_name?.toLowerCase().includes(query);
      const roleMatch = user.role?.toLowerCase().includes(query);
      const badgesMatch = user.badges?.some((badge: string) => 
        badge.toLowerCase().includes(query)
      );
      const skillsMatch = user.skills?.some((skill: string) => 
        skill.toLowerCase().includes(query)
      );
      return nameMatch || roleMatch || badgesMatch || skillsMatch;
    });
  }, [allUsers, searchQuery, currentUserId]);

  // Get connection status for a user
  const getConnectionStatus = (userId: string): 'none' | 'pending' | 'connected' => {
    if (isMutual(userId)) return 'connected';
    if (pendingReceiverIds.has(userId)) return 'pending';
    return 'none';
  };
  
  const handleConnect = (userId: string) => {
    // Prevent connecting with self
    if (userId === currentUserId) {
      return;
    }
    sendRequest.mutate(userId);
  };

  // Get pending request ID for a user
  const getPendingRequestId = (userId: string) => {
    const request = pendingSentRequests.find(r => r.receiver_id === userId);
    return request?.id;
  };

  const handleCancelRequest = (requestId: string) => {
    cancelRequest.mutate(requestId);
  };

  const handleDepartmentClick = (slug: string) => {
    navigate(`/groups/${slug}`, { state: { returnTo } });
  };

  const handleAcceptRequest = (requestId: string) => {
    acceptRequest.mutate(requestId);
  };

  const handleDeclineRequest = (requestId: string) => {
    rejectRequest.mutate(requestId);
  };

  const userCount = filteredUsers.length;
  
  return (
    <div className="w-full">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-display font-bold">Community</h1>
            </div>
            {authUser && (
              <InviteFriendDialog>
                <Button size="sm" className="gap-2">
                  <UserPlus className="h-4 w-4" />
                  <span className="hidden sm:inline">Invite a friend</span>
                  <span className="sm:hidden">Invite</span>
                </Button>
              </InviteFriendDialog>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4">
        {!authUser ? (
          <VisitorAuthOverlay
            title="Community"
            description="Community is where you find people, groups, and companies across Inlight."
            features={['Explore', 'Community']}
          >
            <PeopleVisitorPreview />
          </VisitorAuthOverlay>
        ) : (
          <>

        {/* People dropdown */}
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('people')}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <UserRound className="h-5 w-5 text-primary" />
              <span className="font-display text-base sm:text-lg font-semibold">People</span>
            </div>
            <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${openSections.people ? 'rotate-180' : ''}`} />
          </button>
          {openSections.people && (
            <div className="p-4 border-t border-border">
        <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
          <div className="overflow-x-auto scrollbar-thin -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex sm:justify-center">
            <TabsList className="inline-flex w-auto min-w-full sm:min-w-0 mb-6">
              <TabsTrigger value="explore" className="data-[state=active]:bg-primary/20 flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap">
                <Compass className="w-4 h-4" />
                Explore
              </TabsTrigger>
              <TabsTrigger value="network" className="data-[state=active]:bg-green-500/20 flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap">
                <Users className="w-4 h-4" />
                <span className="hidden sm:inline">Community</span> ({firstDegree.length})
              </TabsTrigger>
              <TabsTrigger value="incoming" className="data-[state=active]:bg-primary/20 flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap">
                <Inbox className="w-4 h-4" />
                <span className="hidden sm:inline">Incoming</span>
                {pendingRequests.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-medium">
                    {pendingRequests.length}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="pending" className="data-[state=active]:bg-amber-500/20 flex items-center gap-1.5 flex-shrink-0 whitespace-nowrap">
                <Clock className="w-4 h-4" />
                <span className="hidden sm:inline">Sent</span> ({pendingSentRequests.length})
              </TabsTrigger>
            </TabsList>
          </div>
          
          <TabsContent value="explore">
            {/* Search and Count Header */}
            <div className="mb-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                <div>
                  <h2 className="text-xl font-display font-semibold">Creators to Connect With</h2>
                  <p className="text-sm text-muted-foreground">{userCount} creators found</p>
                </div>
              </div>
              <div className="relative max-w-xl mx-auto" data-tour="people-search">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                <Input
                  placeholder="Search by name, skills, or program..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-12 h-12 text-base rounded-full border-2 focus-visible:ring-primary/20"
                />
              </div>
            </div>
            
            {isLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="rounded-2xl overflow-hidden">
                    <Skeleton className="h-24 w-full" />
                    <div className="p-4 space-y-3">
                      <Skeleton className="h-20 w-20 rounded-full mx-auto -mt-12" />
                      <Skeleton className="h-5 w-32 mx-auto" />
                      <Skeleton className="h-4 w-24 mx-auto" />
                      <Skeleton className="h-10 w-full rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                {allUsersError && (
                  <p className="mb-4 text-sm text-destructive">
                    We couldn&apos;t load the people directory just yet. Please refresh and try again.
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredUsers.map((user) => {
                    const userId = user.user_id || '';
                    const isOwnProfile = userId === currentUserId;
                    const status = getConnectionStatus(userId);
                    const incomingRequest = incomingRequestBySenderId.get(userId);
                    const pendingRequestId = status === 'pending' ? getPendingRequestId(userId) : incomingRequest?.id;
                    
                    return (
                      <PersonCard
                        key={user.id}
                        user={user}
                        connectionStatus={status}
                        showCancelButton={status === 'pending'}
                        showIncomingActions={!!incomingRequest && status === 'none'}
                        requestId={pendingRequestId}
                        isOwnProfile={isOwnProfile}
                        onConnect={handleConnect}
                        onCancel={handleCancelRequest}
                        onAccept={handleAcceptRequest}
                        onDecline={handleDeclineRequest}
                        returnTo={returnTo}
                        
                      />
                    );
                  })}
                </div>
                {filteredUsers.length === 0 && (
                  <p className="text-center text-muted-foreground py-12">
                    {searchQuery ? 'No creators found matching your search.' : 'No creators yet.'}
                  </p>
                )}
              </>
            )}
          </TabsContent>
          
          <TabsContent value="network">
            <div className="mb-6">
              <h2 className="text-xl font-display font-semibold">Your Community</h2>
              <p className="text-sm text-muted-foreground">{networkProfiles.length} connections</p>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {networkProfiles.map((user) => (
                <PersonCard
                  key={user.id}
                  user={user}
                  connectionStatus="connected"
                  returnTo={returnTo}
                  
                />
              ))}
            </div>
            {networkProfiles.length === 0 && (
              <p className="text-center text-muted-foreground py-12">
                No mutual connections yet. Start connecting with others!
              </p>
            )}
          </TabsContent>

          <TabsContent value="incoming">
            <div className="mb-6">
              <h2 className="text-xl font-display font-semibold">Incoming Requests</h2>
              <p className="text-sm text-muted-foreground">{incomingProfiles.length} incoming</p>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {incomingProfiles.map((user) => {
                const request = pendingRequests.find(r => r.sender_id === user.user_id);
                return (
                  <PersonCard
                    key={user.id}
                    user={user}
                    showIncomingActions
                    requestId={request?.id}
                    onAccept={handleAcceptRequest}
                    onDecline={handleDeclineRequest}
                    returnTo={returnTo}
                  />
                );
              })}
            </div>
            {incomingProfiles.length === 0 && (
              <p className="text-center text-muted-foreground py-12">
                No incoming connection requests.
              </p>
            )}
          </TabsContent>
          
          <TabsContent value="pending">
            <div className="mb-6">
              <h2 className="text-xl font-display font-semibold">Sent Requests</h2>
              <p className="text-sm text-muted-foreground">{pendingProfiles.length} pending</p>
            </div>
            
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {pendingProfiles.map((user) => {
                const request = pendingSentRequests.find(r => r.receiver_id === user.user_id);
                return (
                  <PersonCard
                    key={user.id}
                    user={user}
                    showCancelButton
                    requestId={request?.id}
                    onCancel={(id) => cancelRequest.mutate(id)}
                    returnTo={returnTo}
                  />
                );
              })}
            </div>
            {pendingProfiles.length === 0 && (
              <p className="text-center text-muted-foreground py-12">
                No pending connection requests.
              </p>
            )}
          </TabsContent>
        </Tabs>
            </div>
          )}
        </div>

        {/* Groups dropdown */}
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('groups')}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <GraduationCap className="h-5 w-5 text-primary" />
              <span className="font-display text-base sm:text-lg font-semibold">Groups</span>
            </div>
            <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${openSections.groups ? 'rotate-180' : ''}`} />
          </button>
          {openSections.groups && (
            <div className="p-4 border-t border-border">
              <GroupsSection
                departments={departments}
                departmentsLoading={departmentsLoading}
                onDepartmentClick={handleDepartmentClick}
              />
            </div>
          )}
        </div>

        {/* Companies dropdown */}
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('companies')}
            className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-accent/40 transition-colors"
          >
            <div className="flex items-center gap-3">
              <Building2 className="h-5 w-5 text-primary" />
              <span className="font-display text-base sm:text-lg font-semibold">Companies</span>
            </div>
            <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform ${openSections.companies ? 'rotate-180' : ''}`} />
          </button>
          {openSections.companies && (
            <div className="p-4 border-t border-border">
              <p className="text-sm text-muted-foreground mb-6">
                {companies.length} companies sharing their portfolios and profiles
              </p>
              {companiesLoading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-48 rounded-xl" />
                  ))}
                </div>
              ) : companies.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {companies.map((company) => (
                    <CompanyCard
                      key={company.id}
                      company={company}
                      isFollowing={isFollowingCompany(company.id)}
                      onFollow={(id) => followCompany.mutate(id)}
                      onUnfollow={(id) => unfollowCompany.mutate(id)}
                      returnTo={returnTo}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-center text-muted-foreground py-8">No companies yet.</p>
              )}
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PeoplePage;
