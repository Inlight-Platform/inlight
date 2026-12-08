import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InviteFriendDialog } from '@/components/invitations/InviteFriendDialog';
import { useSendConnectionRequest } from '@/hooks/useConnectionRequests';
import { capitalizeName } from '@/lib/utils';
import { hasOutgoingRequest, unavailablePeople, type Person } from './connectSuggestions';
import { loadTourSuggestionSnapshot, markTourSuggestionSent } from './tourSuggestionSnapshot';
import { TourProgress } from './TourProgress';

type ConnectSheetProps = {
  userId: string;
  onBack: () => void;
  onNext: () => void;
};

export function ConnectSheet({ userId, onBack, onNext }: ConnectSheetProps) {
  const queryClient = useQueryClient();
  const storageKey = `inlight_tour:${userId}:connect_recipient`;
  const [recipient, setRecipient] = useState(() => localStorage.getItem(storageKey));
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const pendingRef = useRef(new Set<string>());
  const confirmedRef = useRef<string | null>(null);
  const [visibleSuggestions, setVisibleSuggestions] = useState<Person[] | null>(null);
  const [readError, setReadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const send = useSendConnectionRequest(userId, async (id) => {
    // The list may have changed in another tab since it was shown.
    const unavailable = await unavailablePeople(userId, [id]);
    if (unavailable.has(id)) throw new Error('This person is no longer available.');
    return false;
  });
  const receiptKey = (id: string | null) => ['tour-outgoing-request', userId, id];
  const receipt = useQuery({
    queryKey: receiptKey(recipient),
    queryFn: () => hasOutgoingRequest(userId, recipient!),
    enabled: !!recipient && !pendingIds.has(recipient),
    staleTime: 0,
  });
  useEffect(() => {
    let cancelled = false;
    setReadError(false);
    loadTourSuggestionSnapshot(userId, () => !cancelled).then(({ people, sentIds: saved }) => {
      if (cancelled) return;
      setVisibleSuggestions(people);
      setSentIds(current => new Set([...current, ...saved]));
    }).catch(() => { if (!cancelled) setReadError(true); });
    return () => { cancelled = true; };
  }, [userId, retry]);

  useEffect(() => {
    if (visibleSuggestions && recipient && receipt.isSuccess && receipt.data) {
      confirmedRef.current = recipient;
      setSentIds(current => new Set(current).add(recipient));
      markTourSuggestionSent(userId, recipient);
    }
  }, [recipient, receipt.isSuccess, receipt.data, userId, visibleSuggestions]);

  async function connect(id: string) {
    if (pendingRef.current.has(id) || sentIds.has(id)) return;
    pendingRef.current.add(id);
    setPendingIds(current => new Set(current).add(id));
    setFailedIds(current => { const next = new Set(current); next.delete(id); return next; });
    // Retain an in-flight recipient for reload recovery until a request is confirmed.
    if (!confirmedRef.current) {
      localStorage.setItem(storageKey, id);
      setRecipient(id);
    }
    try {
      await send.mutateAsync(id);
      confirmedRef.current = id;
      localStorage.setItem(storageKey, id);
      setRecipient(id);
      setSentIds(current => new Set(current).add(id));
      markTourSuggestionSent(userId, id);
    } catch {
      setFailedIds(current => new Set(current).add(id));
    } finally {
      pendingRef.current.delete(id);
      setPendingIds(current => { const next = new Set(current); next.delete(id); return next; });
      void queryClient.invalidateQueries({ queryKey: receiptKey(id) });
    }
  }

  const done = sentIds.size > 0 || (!!recipient && receipt.isSuccess && receipt.data);
  const loading = !visibleSuggestions && !readError;

  return (
    <Dialog open>
      <DialogContent
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="flex max-h-[min(90dvh,800px)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-hidden rounded-lg p-0 [&>button]:hidden"
      >
        <TourProgress step="connect" />
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6 text-left sm:px-8">
          <DialogTitle className="font-display text-2xl sm:text-3xl">Connect with one person</DialogTitle>
          <DialogDescription>Send a connection request to someone in the community, or skip this step.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto px-6 pb-5 text-sm sm:px-8" aria-live="polite">
          {readError ? (
            <div className="flex items-center gap-3">
              <p>Couldn’t load connection details.</p>
              <Button variant="outline" size="sm" onClick={() => {
                if (recipient) void receipt.refetch();
                setRetry(current => current + 1);
              }}>Retry</Button>
            </div>
          ) : loading ? (
            <p>Loading connection details…</p>
          ) : (
            <>
              {visibleSuggestions?.length ? (
                <ul className="divide-y">
                  {visibleSuggestions.map(person => {
                    const displayName = capitalizeName(person.display_name || 'Unknown User');
                    const sent = sentIds.has(person.user_id);
                    const pending = pendingIds.has(person.user_id);
                    return (
                      <li key={person.user_id} className="py-3">
                        <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10 shrink-0 border border-border">
                          <AvatarImage src={person.avatar_url || undefined} alt="" className="object-cover" />
                          <AvatarFallback className="bg-muted" aria-hidden="true">
                            {displayName[0]?.toUpperCase() || 'U'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="break-words font-medium">{displayName}</p>
                          {person.role && <p className="truncate text-sm text-muted-foreground">{person.role}</p>}
                        </div>
                        <Button size="sm" className="shrink-0" disabled={sent || pending} onClick={() => void connect(person.user_id)}
                          aria-label={sent ? `Request sent to ${displayName}` : `Connect with ${displayName}`}>{sent ? 'Request sent' : pending ? 'Sending…' : 'Connect'}</Button>
                        </div>
                        {failedIds.has(person.user_id) && <p role="alert" className="mt-2 text-destructive">Couldn’t send a request to {displayName}. Please try again.</p>}
                      </li>
                    );
                  })}
                </ul>
              ) : <p>No suggestions available right now.</p>}
            </>
          )}
          <div className="mt-4">
            <InviteFriendDialog>
              <Button type="button" variant={done ? 'default' : 'outline'}>Invite a friend</Button>
            </InviteFriendDialog>
          </div>
        </div>
        <div className="flex shrink-0 justify-end gap-3 border-t px-6 py-4 sm:px-8">
          <Button variant="outline" disabled={pendingIds.size > 0} onClick={onBack}>Back</Button>
          <Button disabled={pendingIds.size > 0} onClick={onNext}>{done ? 'Next' : 'Skip'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
