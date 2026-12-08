import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AvatarCropper } from '@/components/profile/AvatarCropper';
import { DepartmentPicker, badgeMatchesDepartment, useDepartmentCatalog } from '@/components/profile/DepartmentPicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SkillsCombobox } from '@/components/ui/skills-combobox';
import { supabase } from '@/integrations/supabase/client';
import { validateProfileField } from '@/lib/profileValidation';
import { saveCommunityIntroduction } from '@/lib/saveCommunityIntroduction';
import { TourProgress } from './TourProgress';
import { markTourSuggestionsDirty } from './tourSuggestionSnapshot';

type Answers = { favorite_movie: string; favorite_artist: string; dream_project: string; proud_of: string };
type ProfileData = { display_name: string | null; avatar_url: string | null; badges: string[] | null; skills: string[] | null } & { [K in keyof Answers]: string | null };
type Props = { userId: string; onBack: () => void; onNext: () => void };

// Apply the user's changes to the latest server values without dropping unrelated additions.
function mergeChanges(original: string[], edited: string[], latest: string[]) {
  const removed = new Set(original.filter(value => !edited.includes(value)));
  const added = edited.filter(value => !original.includes(value));
  return [...latest.filter(value => !removed.has(value)), ...added.filter(value => !latest.includes(value))];
}

export function ProfileSheet({ userId, onBack, onNext }: Props) {
  const queryClient = useQueryClient();
  const catalog = useDepartmentCatalog();
  const [initial, setInitial] = useState<ProfileData | null>(null);
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [badges, setBadges] = useState<string[]>([]);
  const [skills, setSkills] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Answers>({ favorite_movie: '', favorite_artist: '', dream_project: '', proud_of: '' });
  const [postToCommunity, setPostToCommunity] = useState(false);
  const [imageSrc, setImageSrc] = useState('');
  const [cropOpen, setCropOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [popoverContainer, setPopoverContainer] = useState<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const profile = useQuery({
    queryKey: ['tour-profile', userId],
    queryFn: async () => {
      const { data, error: loadError } = await supabase.from('profiles')
        .select('display_name, avatar_url, badges, skills, favorite_movie, favorite_artist, dream_project, proud_of').eq('user_id', userId).maybeSingle();
      if (loadError) throw loadError;
      if (!data) throw new Error('Profile not found');
      return data;
    },
  });

  useEffect(() => {
    if (!profile.data || initial) return;
    setInitial(profile.data);
    setName(profile.data.display_name || '');
    setAvatar(profile.data.avatar_url);
    setBadges(profile.data.badges || []);
    setSkills(profile.data.skills || []);
    setAnswers({
      favorite_movie: profile.data.favorite_movie || '',
      favorite_artist: profile.data.favorite_artist || '',
      dream_project: profile.data.dream_project || '',
      proud_of: profile.data.proud_of || '',
    });
  }, [profile.data, initial]);

  const busy = saving || uploading;

  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageSrc(reader.result);
        setCropOpen(true);
      }
    };
    reader.onerror = () => setError('Could not read the photo. Please try again.');
    reader.readAsDataURL(file);
    event.target.value = '';
  }

  async function uploadPhoto(blob: Blob) {
    setUploading(true);
    setError('');
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (authData.user?.id !== userId) throw new Error('Your session changed. Please sign in again.');
      const path = `${userId}/avatars/avatar-${Date.now()}.jpg`;
      const { error: uploadError } = await supabase.storage.from('profile-media')
        .upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('profile-media').getPublicUrl(path);
      const url = `${data.publicUrl}?t=${Date.now()}`;
      const { data: updated, error: updateError } = await supabase.from('profiles')
        .update({ avatar_url: url }).eq('user_id', userId).select('user_id').maybeSingle();
      if (updateError) throw updateError;
      if (!updated) throw new Error('Profile not found');
      setAvatar(url);
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] });
      toast.success('Photo updated!');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the photo. Please try again.');
      throw cause;
    } finally {
      setUploading(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!initial || busy) return;
    const trimmedName = name.trim();
    if (!validateProfileField('display_name', trimmedName)) return;
    setSaving(true);
    setError('');
    let profileSaved = false;
    let posting = false;
    try {
      const nameChanged = trimmedName !== (initial.display_name || '').trim();
      const badgesChanged = JSON.stringify(badges) !== JSON.stringify(initial.badges || []);
      const skillsChanged = JSON.stringify(skills) !== JSON.stringify(initial.skills || []);
      const normalizedAnswers = {
        favorite_movie: answers.favorite_movie.trim() || null,
        favorite_artist: answers.favorite_artist.trim() || null,
        dream_project: answers.dream_project.trim() || null,
        proud_of: answers.proud_of.trim() || null,
      };
      const answerKeys = ['favorite_movie', 'favorite_artist', 'dream_project', 'proud_of'] as const;
      const changedAnswers = answerKeys.filter(key => normalizedAnswers[key] !== (initial[key]?.trim() || null));
      if (nameChanged || badgesChanged || skillsChanged || changedAnswers.length) {
        const { data: latest, error: readError } = await supabase.from('profiles')
          .select('badges, skills').eq('user_id', userId).maybeSingle();
        if (readError) throw readError;
        if (!latest) throw new Error('Profile not found');
        const updates: { display_name?: string | null; badges?: string[]; skills?: string[] } & Partial<Record<keyof Answers, string | null>> = {};
        if (nameChanged) updates.display_name = trimmedName || null;
        if (badgesChanged) updates.badges = mergeChanges(initial.badges || [], badges, latest.badges || []);
        if (skillsChanged) updates.skills = mergeChanges(initial.skills || [], skills, latest.skills || []);
        for (const key of changedAnswers) updates[key] = normalizedAnswers[key];
        const { data: updated, error: updateError } = await supabase.from('profiles')
          .update(updates).eq('user_id', userId).select('user_id').maybeSingle();
        if (updateError) throw updateError;
        if (!updated) throw new Error('Profile not found');
        profileSaved = true;
        if ((updates.badges && JSON.stringify(updates.badges) !== JSON.stringify(latest.badges || [])) ||
            (updates.skills && JSON.stringify(updates.skills) !== JSON.stringify(latest.skills || []))) {
          markTourSuggestionsDirty(userId);
        }
        await queryClient.invalidateQueries({ queryKey: ['tour-profile', userId] });
        await queryClient.invalidateQueries({ queryKey: ['profile', userId] });
        await queryClient.invalidateQueries({ queryKey: ['why-i-started-answers', userId] });
        await queryClient.invalidateQueries({ queryKey: ['profile-section-content', userId] });
      }
      if (postToCommunity && Object.values(normalizedAnswers).some(Boolean)) {
        posting = true;
        await saveCommunityIntroduction(userId, normalizedAnswers);
        await queryClient.invalidateQueries({ queryKey: ['community-introductions'] });
      }
      onNext();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Please try again.';
      setError(posting
        ? `${profileSaved ? 'Your profile was saved, but ' : ''}Community posting failed. ${message} Retry or uncheck the posting option to continue.`
        : `Could not save your changes. ${message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open>
      <DialogContent ref={setPopoverContainer} onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()}
        className="flex max-h-[min(90dvh,800px)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-visible rounded-lg p-0 [&>button]:hidden">
        <TourProgress step="profile" />
        <DialogHeader className="shrink-0 px-6 pb-4 pt-6 text-left sm:px-8">
          <DialogTitle className="font-display text-2xl sm:text-3xl">First thing's first: create your profile!</DialogTitle>
          <DialogDescription>Add what you like now; you can update your profile later.</DialogDescription>
        </DialogHeader>
        <form onSubmit={event => void save(event)} className="flex min-h-0 flex-col">
          <div className="min-h-0 space-y-4 overflow-y-auto px-6 pb-5 sm:px-8">
            {profile.isPending && <p role="status">Loading your profile…</p>}
            {profile.isError && <div role="alert"><p>Could not load your profile.</p><Button type="button" variant="outline" onClick={() => void profile.refetch()}>Retry</Button></div>}
            {error && <p role="alert">{error}</p>}
            {initial && <>
              <div className="space-y-2"><Label htmlFor="tour-profile-name">Name</Label><Input id="tour-profile-name" value={name} onChange={event => setName(event.target.value)} maxLength={100} disabled={busy} /></div>
              <div className="space-y-2">
                <Label htmlFor="tour-profile-photo">Photo</Label>
                {avatar && <img src={avatar} alt="Current profile" className="h-16 w-16 rounded-full object-cover" />}
                <Input id="tour-profile-photo" ref={fileRef} type="file" accept="image/*" onChange={selectPhoto} disabled={busy} />
                <p className="text-xs text-muted-foreground">Photo changes save immediately.</p>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">School and department (if any)</p>
                <p className="text-xs text-muted-foreground">Choose a department under its school.</p>
                <div className="flex flex-wrap gap-2">
                  {badges.map(badge => {
                    const department = catalog.data?.departments.find(option => badgeMatchesDepartment(badge, option));
                    return <span key={badge} className="rounded bg-secondary px-2 py-1 text-sm">{department?.name || badge} <button type="button" disabled={busy} aria-label={`Remove ${department?.name || badge} affiliation`} onClick={() => setBadges(current => current.filter(item => item !== badge))}>×</button></span>;
                  })}
                </div>
                <DepartmentPicker badges={badges} onChange={setBadges} disabled={busy} portalContainer={popoverContainer} />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium">Skills</p>
                <p className="text-xs text-muted-foreground">Write out your hyphenates: actor, DP, makeup artist.</p>
                <div className="flex flex-wrap gap-2">
                  {skills.map(skill => <span key={skill} className="rounded bg-secondary px-2 py-1 text-sm">{skill} <button type="button" disabled={busy} aria-label={`Remove ${skill} skill`} onClick={() => setSkills(current => current.filter(item => item !== skill))}>×</button></span>)}
                </div>
                <SkillsCombobox existingSkills={skills} disabled={busy} portalContainer={popoverContainer} onAddSkill={skill => setSkills(current => current.some(item => item.toLowerCase() === skill.toLowerCase()) ? current : [...current, skill])} />
              </div>
              <fieldset className="space-y-4">
                <legend className="text-sm font-medium">Why I Started (optional)</legend>
                <p className="text-xs text-muted-foreground">Your answers will appear in the Why I Started section of your profile.</p>
                <div className="space-y-2"><Label htmlFor="tour-favorite-movie">Favorite movie</Label><Input id="tour-favorite-movie" maxLength={200} value={answers.favorite_movie} disabled={busy} onChange={event => setAnswers(current => ({ ...current, favorite_movie: event.target.value }))} /></div>
                <div className="space-y-2"><Label htmlFor="tour-favorite-artist">Favorite artist</Label><Input id="tour-favorite-artist" maxLength={200} value={answers.favorite_artist} disabled={busy} onChange={event => setAnswers(current => ({ ...current, favorite_artist: event.target.value }))} /></div>
                <div className="space-y-2"><Label htmlFor="tour-dream-project">If you could work on ANY project, what would it be and what would you do?</Label><Textarea id="tour-dream-project" maxLength={1000} value={answers.dream_project} disabled={busy} onChange={event => setAnswers(current => ({ ...current, dream_project: event.target.value }))} /></div>
                <div className="space-y-2"><Label htmlFor="tour-proud-of">Anything you're proud of?</Label><Textarea id="tour-proud-of" maxLength={1000} value={answers.proud_of} disabled={busy} onChange={event => setAnswers(current => ({ ...current, proud_of: event.target.value }))} /></div>
                <div className="flex items-start gap-2">
                  <input id="tour-post-community" type="checkbox" checked={postToCommunity} disabled={busy} onChange={event => setPostToCommunity(event.target.checked)} className="mt-1" />
                  <Label htmlFor="tour-post-community">Also post these answers to the Community tab</Label>
                </div>
              </fieldset>
            </>}
          </div>
          <div className="flex shrink-0 justify-end gap-3 border-t px-6 py-4 sm:px-8">
            <Button type="button" variant="outline" disabled={busy} onClick={onBack}>Back</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={onNext}>Skip</Button>
            <Button type="submit" disabled={!initial || busy}>{saving ? 'Saving…' : 'Save and continue'}</Button>
          </div>
        </form>
        <AvatarCropper open={cropOpen} onClose={() => setCropOpen(false)} imageSrc={imageSrc} onCropComplete={uploadPhoto} />
      </DialogContent>
    </Dialog>
  );
}
