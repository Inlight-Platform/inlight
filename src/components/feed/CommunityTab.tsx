import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { useConnectionRequests } from '@/hooks/useConnectionRequests';
import { useNetworkConnections } from '@/hooks/useNetworkConnections';
import { supabase } from '@/integrations/supabase/client';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { AffiliationTag, VouchCountBadge } from '@/components/profile/ProfileBadges';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';

const PAGE_SIZE = 20;

export function CommunityTab() {
  const { user } = useAuth();
  if (!user) {
    return <div className="py-12 text-center"><p>Sign in to see Community introductions.</p><Button asChild className="mt-4"><Link to="/auth">Sign in</Link></Button></div>;
  }
  return <CommunityList userId={user.id} />;
}

function CommunityList({ userId }: { userId: string }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { isMutual, isLoading: networkLoading } = useNetworkConnections();
  const { sendRequest, hasSentRequestTo, hasReceivedRequestFrom, isLoading: requestsLoading } = useConnectionRequests();
  const removeCard = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from('community_introductions')
        .delete().eq('user_id', userId).select('user_id').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Your card could not be found.');
    },
    onSuccess: async () => {
      setConfirmOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['community-introductions'] });
      toast.success('Your Community card was removed.');
    },
  });
  const query = useInfiniteQuery({
    queryKey: ['community-introductions', userId],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const { data: introductions, error } = await supabase.from('community_introductions')
        .select('user_id, favorite_movie, favorite_artist, dream_project, proud_of, created_at')
        .order('created_at', { ascending: false }).order('user_id')
        .range(pageParam, pageParam + PAGE_SIZE - 1);
      if (error) throw error;
      if (!introductions.length) return { cards: [], next: undefined };
      const ids = introductions.map(introduction => introduction.user_id);
      const [publicProfiles, visibility] = await Promise.all([
        supabase.from('profiles_public').select('user_id, display_name, avatar_url, headline, badges, vouch_count').in('user_id', ids),
        supabase.from('profiles').select('user_id, hidden_from_public').in('user_id', ids),
      ]);
      if (publicProfiles.error) throw publicProfiles.error;
      if (visibility.error) throw visibility.error;
      const visibleIds = new Set(visibility.data
        .filter(profile => profile.user_id === userId || profile.hidden_from_public === false)
        .map(profile => profile.user_id));
      const byId = new Map(
        publicProfiles.data.filter(profile => profile.user_id && visibleIds.has(profile.user_id))
          .map(profile => [profile.user_id, profile]),
      );
      return {
        cards: introductions.flatMap(introduction => {
          const profile = byId.get(introduction.user_id);
          return profile ? [{ introduction, profile }] : [];
        }),
        next: introductions.length === PAGE_SIZE ? pageParam + PAGE_SIZE : undefined,
      };
    },
    getNextPageParam: lastPage => lastPage.next,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  if (query.isPending || (query.isFetching && !query.isFetchingNextPage)) return <p role="status" className="py-12 text-center">Loading Community…</p>;
  if (query.isError && !query.isFetchNextPageError) {
    return <div role="alert" className="py-12 text-center"><p>Could not load Community introductions.</p><Button variant="outline" onClick={() => void query.refetch()} className="mt-4">Retry</Button></div>;
  }

  const cards = query.data?.pages.flatMap(page => page.cards) || [];
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {!cards.length && <p className="py-12 text-center text-muted-foreground">No Community introductions yet.</p>}
      {cards.map(({ introduction, profile }) => {
        const name = profile.display_name || 'Inlight member';
        const self = introduction.user_id === userId;
        const connected = isMutual(introduction.user_id);
        const pending = hasSentRequestTo(introduction.user_id);
        const incoming = hasReceivedRequestFrom(introduction.user_id);
        const answers = [
          ['Favorite movie', introduction.favorite_movie],
          ['Favorite artist', introduction.favorite_artist],
          ['Dream project', introduction.dream_project],
          ['Proud of', introduction.proud_of],
        ];
        return (
          <Card key={introduction.user_id}>
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center gap-3">
                <Link to={`/profile/${introduction.user_id}`} aria-label={`View ${name}'s profile`}>
                  <Avatar><AvatarImage src={profile.avatar_url || undefined} alt="" /><AvatarFallback>{name[0]?.toUpperCase()}</AvatarFallback></Avatar>
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/profile/${introduction.user_id}`} className="break-words font-semibold hover:underline">{name}</Link>
                    {(profile.vouch_count || 0) > 0 && <VouchCountBadge count={profile.vouch_count!} />}
                  </div>
                  {!!profile.badges?.length && <div className="mt-1 flex flex-wrap gap-1" aria-label="Affiliations">
                    {profile.badges.map(badge => <AffiliationTag key={badge} badge={badge} onClick={() => navigate(`/directory/${badge}`)} />)}
                  </div>}
                  {profile.headline && <p className="break-words text-sm text-muted-foreground">{profile.headline}</p>}
                </div>
                {self ? (
                  <AlertDialog open={confirmOpen} onOpenChange={open => {
                    if (!removeCard.isPending) {
                      setConfirmOpen(open);
                      if (open) removeCard.reset();
                    }
                  }}>
                    <AlertDialogTrigger asChild><Button size="sm" variant="outline">Remove my card</Button></AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remove your Community card?</AlertDialogTitle>
                        <AlertDialogDescription>This removes your card from Community. Your profile answers will stay on your profile.</AlertDialogDescription>
                      </AlertDialogHeader>
                      {removeCard.isError && <p role="alert" className="text-sm text-destructive">Could not remove your card. Please try again.</p>}
                      <AlertDialogFooter>
                        <AlertDialogCancel disabled={removeCard.isPending}>Cancel</AlertDialogCancel>
                        <AlertDialogAction disabled={removeCard.isPending} onClick={event => { event.preventDefault(); removeCard.mutate(); }}>
                          {removeCard.isPending ? 'Removing…' : 'Remove card'}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : <Button size="sm" variant={connected || pending ? 'outline' : 'default'}
                  disabled={connected || pending || sendRequest.isPending || networkLoading || requestsLoading}
                  onClick={() => sendRequest.mutate(introduction.user_id, { onError: () => toast.error('Could not send connection request.') })}>
                  {connected ? 'Connected' : pending ? 'Pending' : incoming ? 'Accept request' : 'Connect'}
                </Button>}
              </div>
              <dl className="space-y-3">
                {answers.filter(([, answer]) => answer?.trim()).map(([label, answer]) => (
                  <div key={label}><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="whitespace-pre-wrap break-words text-sm">{answer}</dd></div>
                ))}
              </dl>
            </CardContent>
          </Card>
        );
      })}
      {query.isFetchNextPageError && <p role="alert">Could not load more introductions.</p>}
      {query.hasNextPage && <div className="text-center"><Button variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Load more'}</Button></div>}
    </div>
  );
}
