import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileSheet } from './ProfileSheet';
import { FIRST_LOGIN_STEPS, isFirstLoginStep } from './firstLoginSteps';

const mocks = vi.hoisted(() => ({
  row: { display_name: 'Original', avatar_url: null as string | null, badges: ['existing'], skills: ['Actor'] },
  updates: [] as Record<string, unknown>[],
  failUpdate: false,
  upload: vi.fn(),
  post: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock('@/lib/saveCommunityIntroduction', () => ({ saveCommunityIntroduction: mocks.post }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    storage: { from: () => ({
      upload: mocks.upload,
      getPublicUrl: () => ({ data: { publicUrl: 'http://127.0.0.1/photo.jpg' } }),
    }) },
    from: (table: string) => {
      let update: Record<string, unknown> | null = null;
      const chain = {
        select: () => chain,
        eq: () => chain,
        update: (value: Record<string, unknown>) => { update = value; mocks.updates.push(value); return chain; },
        maybeSingle: async () => update
          ? { data: mocks.failUpdate ? null : { user_id: 'user-1' }, error: mocks.failUpdate ? new Error('Save failed') : null }
          : { data: { ...mocks.row, badges: [...mocks.row.badges], skills: [...mocks.row.skills] }, error: null },
      };
      return chain;
    },
  },
}));
vi.mock('@/components/profile/DepartmentPicker', () => ({
  DepartmentPicker: ({ badges, onChange }: { badges: string[]; onChange: (value: string[]) => void }) =>
    <button type="button" onClick={() => onChange([...badges, 'new-department'])}>Add department</button>,
  badgeMatchesDepartment: (badge: string, department: { tag: string }) => badge === department.tag,
  useDepartmentCatalog: () => ({ data: { departments: [] } }),
}));
vi.mock('@/components/ui/skills-combobox', () => ({
  SkillsCombobox: ({ onAddSkill }: { onAddSkill: (value: string) => void }) =>
    <button type="button" onClick={() => onAddSkill('DP')}>Add DP</button>,
}));
vi.mock('@/components/profile/AvatarCropper', () => ({
  AvatarCropper: ({ open, onCropComplete }: { open: boolean; onCropComplete: (blob: Blob) => Promise<void> }) =>
    open ? <button type="button" onClick={() => void onCropComplete(new Blob(['test'])).catch(() => {})}>Confirm photo</button> : null,
}));

function renderSheet() {
  const onNext = vi.fn();
  const onBack = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><ProfileSheet userId="user-1" onBack={onBack} onNext={onNext} /></QueryClientProvider>);
  return { onNext, onBack };
}

beforeEach(() => {
  sessionStorage.clear();
  mocks.row = { display_name: 'Original', avatar_url: null, badges: ['existing'], skills: ['Actor'] };
  mocks.updates = [];
  mocks.failUpdate = false;
  mocks.upload.mockReset().mockResolvedValue({ error: null });
  mocks.post.mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe('ProfileSheet', () => {
  const snapshotKey = 'inlight_tour:user-1:suggestions_v1';
  const seedSnapshot = () => sessionStorage.setItem(snapshotKey, JSON.stringify({ ids: ['a'], sentIds: [], dirty: false }));

  it('removes only the chosen affiliation and saves the remaining badges', async () => {
    mocks.row.badges = ['existing', 'other'];
    seedSnapshot();
    const { onNext } = renderSheet();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove existing affiliation' }));
    expect(screen.queryByRole('button', { name: 'Remove existing affiliation' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove other affiliation' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledOnce());
    expect(mocks.updates).toEqual([{ badges: ['other'] }]);
    expect(JSON.parse(sessionStorage.getItem(snapshotKey)!).dirty).toBe(true);
  });

  it('can remove a newly added affiliation and Skip without saving', async () => {
    const { onNext } = renderSheet();
    await screen.findByRole('button', { name: 'Remove existing affiliation' });
    fireEvent.click(screen.getByText('Add department'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove new-department affiliation' }));
    expect(screen.queryByRole('button', { name: 'Remove new-department affiliation' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove existing affiliation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(mocks.updates).toEqual([]);
  });

  it('disables affiliation removal while a photo upload is in progress', async () => {
    mocks.upload.mockReturnValue(new Promise(() => {}));
    renderSheet();
    fireEvent.change(await screen.findByLabelText('Photo'), { target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(await screen.findByText('Confirm photo'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remove existing affiliation' })).toBeDisabled());
  });

  it.each(['Add department', 'Add DP'])('marks suggestions for rebuild after saving %s', async button => {
    seedSnapshot();
    const { onNext } = renderSheet();
    await screen.findByLabelText('Name');
    fireEvent.click(screen.getByText(button));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledOnce());
    expect(JSON.parse(sessionStorage.getItem(snapshotKey)!).dirty).toBe(true);
  });

  it('does not rebuild after skipped edits or an unrelated saved answer', async () => {
    seedSnapshot();
    const { onNext } = renderSheet();
    await screen.findByLabelText('Name');
    fireEvent.click(screen.getByText('Add DP'));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onNext).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionStorage.getItem(snapshotKey)!).dirty).toBe(false);
    cleanup();
    const second = renderSheet();
    fireEvent.change(await screen.findByLabelText('Favorite movie'), { target: { value: 'Film' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(second.onNext).toHaveBeenCalledOnce());
    expect(JSON.parse(sessionStorage.getItem(snapshotKey)!).dirty).toBe(false);
  });

  it('does not rebuild when a skill save fails', async () => {
    seedSnapshot();
    mocks.failUpdate = true;
    renderSheet();
    await screen.findByLabelText('Name');
    fireEvent.click(screen.getByText('Add DP'));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
    expect(JSON.parse(sessionStorage.getItem(snapshotKey)!).dirty).toBe(false);
  });
  it('saves edited fields while preserving badges and skills added elsewhere', async () => {
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(screen.getByText('Add department'));
    fireEvent.click(screen.getByText('Add DP'));
    mocks.row.badges.push('other-tab');
    mocks.row.skills.push('Director');
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    expect(mocks.updates).toEqual([{
      display_name: 'New name',
      badges: ['existing', 'other-tab', 'new-department'],
      skills: ['Actor', 'Director', 'DP'],
    }]);
  });

  it('skips without saving unsaved edits', async () => {
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Unsaved' } });
    fireEvent.click(screen.getByText('Add department'));
    fireEvent.change(screen.getByLabelText('Favorite movie'), { target: { value: 'Unsaved movie' } });
    fireEvent.click(screen.getByLabelText('Also post these answers to the Community tab'));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(mocks.updates).toEqual([]);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('saves questionnaire answers to the profile without posting by default', async () => {
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Favorite movie'), { target: { value: ' Moonlight ' } });
    fireEvent.change(screen.getByLabelText('Favorite artist'), { target: { value: 'Artist' } });
    fireEvent.change(screen.getByLabelText(/If you could work on ANY project/), { target: { value: 'Direct a film' } });
    fireEvent.change(screen.getByLabelText(/Anything you.re proud of/), { target: { value: 'My team' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    expect(mocks.updates).toEqual([{ favorite_movie: 'Moonlight', favorite_artist: 'Artist', dream_project: 'Direct a film', proud_of: 'My team' }]);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('posts only after opt-in and at least one nonblank answer', async () => {
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Favorite movie'), { target: { value: ' Film ' } });
    fireEvent.click(screen.getByLabelText('Also post these answers to the Community tab'));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    expect(mocks.post).toHaveBeenCalledWith('user-1', { favorite_movie: 'Film', favorite_artist: null, dream_project: null, proud_of: null });
  });

  it('does not post if every answer is blank even when opted in', async () => {
    const { onNext } = renderSheet();
    await screen.findByLabelText('Favorite movie');
    fireEvent.click(screen.getByLabelText('Also post these answers to the Community tab'));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it('shows a post failure after saving the profile and permits continuing without posting', async () => {
    mocks.post.mockRejectedValue(new Error('Post failed'));
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Favorite artist'), { target: { value: 'Artist' } });
    fireEvent.click(screen.getByLabelText('Also post these answers to the Community tab'));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Your profile was saved, but Community posting failed.');
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('Also post these answers to the Community tab'));
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    await waitFor(() => expect(onNext).toHaveBeenCalledTimes(1));
  });

  it('keeps the step open and shows a save error', async () => {
    mocks.failUpdate = true;
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
    expect(onNext).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Name')).toHaveValue('New name');
  });

  it('uploads a cropped photo immediately using mocked local storage', async () => {
    const { onNext } = renderSheet();
    const input = await screen.findByLabelText('Photo');
    fireEvent.change(input, { target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(await screen.findByText('Confirm photo'));
    await waitFor(() => expect(mocks.updates).toEqual([expect.objectContaining({ avatar_url: expect.stringContaining('http://127.0.0.1/photo.jpg') })]));
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(onNext).not.toHaveBeenCalled();
  });

  it('reports a photo upload failure without advancing or updating the profile', async () => {
    mocks.upload.mockResolvedValue({ error: new Error('Upload failed') });
    const { onNext } = renderSheet();
    fireEvent.change(await screen.findByLabelText('Photo'), { target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(await screen.findByText('Confirm photo'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed');
    expect(mocks.updates).toEqual([]);
    expect(onNext).not.toHaveBeenCalled();
  });

  it('places the restorable profile step between Welcome and Connect', () => {
    expect(FIRST_LOGIN_STEPS).toEqual(['welcome', 'profile', 'connect', 'finish']);
    expect(isFirstLoginStep('profile')).toBe(true);
  });
});
