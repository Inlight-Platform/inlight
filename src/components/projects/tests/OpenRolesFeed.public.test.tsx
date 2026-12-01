import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenRolesFeed } from '../OpenRolesFeed';
import type { OpportunityView } from '@/hooks/useOpportunities';

const state = vi.hoisted(() => ({
  rows: new Array<Record<string, unknown>>(),
  errors: new Map<string, Error>(),
  from: vi.fn(), select: vi.fn(), order: vi.fn(),
  user: null as { id: string } | null,
  rpc: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(),
  upload: vi.fn(),
  projectDeadline: null as string | null,
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('sonner', () => ({ toast: { error: state.toastError, success: state.toastSuccess } }));
vi.mock('@/hooks/useSavedItems', () => ({ useSavedItems: () => ({ isSaved: () => false, toggleSave: vi.fn() }) }));
vi.mock('@/components/auth/VisitorAuthPrompt', () => ({ VisitorAuthPrompt: () => null }));
vi.mock('@/components/opportunities/ApplicationDialog', () => ({ default: () => null }));
vi.mock('@/components/opportunities/OpportunityDetailSheet', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: state.rpc,
    storage: { from: () => ({ upload: state.upload, getPublicUrl: () => ({ data: { publicUrl: 'https://example.test/resume.pdf' } }) }) },
    from: (table: string) => {
      state.from(table);
      const chain = {
        select: (fields: string) => { state.select(table, fields); return chain; },
        is: () => chain, eq: () => chain, in: () => chain,
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: table === 'projects_browse' ? [{ id: 'project-1', title: 'Synthetic Project', end_date: state.projectDeadline }] : [], error: null }).then(resolve),
        order: async (column: string, options: unknown) => {
          state.order(table, column, options);
          const error = state.errors.get(table) || null;
          return { data: error ? null : state.rows, error };
        },
      };
      return chain;
    },
  },
}));

const validRole = () => ({
  id: 'role-1', role_name: 'Synthetic Director', project_id: 'project-1',
  project_title: 'Synthetic Project', project_deadline: null, created_at: '2099-01-01T12:00:00',
});
const renderFeed = (prependOpportunities: OpportunityView[] = [], roleState: 'open' | 'expired' = 'open') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={client}><OpenRolesFeed prependOpportunities={prependOpportunities} roleState={roleState} /></QueryClientProvider></MemoryRouter>);
  return client;
};
const waitForQuery = async (client: QueryClient, status: 'success' | 'error') => {
  await waitFor(() => expect(client.getQueryState(['open-roles-feed', undefined])?.status).toBe(status));
};

beforeEach(() => {
  state.rows = []; state.errors.clear(); state.projectDeadline = null;
  state.user = null; state.rpc.mockReset(); state.toastError.mockReset(); state.toastSuccess.mockReset(); state.upload.mockReset();
  state.from.mockReset(); state.select.mockReset(); state.order.mockReset();
});

describe('signed-in role submission wiring', () => {
  const openForm = async () => {
    state.user = { id: 'applicant' };
    state.rows = [{ id: 'role-1', role_name: 'Synthetic Director', project_id: 'project-1', created_at: '2099-01-01T12:00:00' }];
    state.rpc.mockResolvedValue({ data: 'application-1', error: null });
    state.upload.mockResolvedValue({ error: null });
    renderFeed();
    fireEvent.click(await screen.findByText('Synthetic Director'));
    await screen.findByRole('dialog');
  };
  it('maps trimmed values, optional resume, and profile choice to the RPC, then closes and resets', async () => {
    await openForm();
    fireEvent.change(screen.getByPlaceholderText('Why are you a great fit for this role?'), { target: { value: '  My message  ' } });
    fireEvent.change(screen.getByPlaceholderText('https://...'), { target: { value: '  https://example.test/reel  ' } });
    fireEvent.click(screen.getByLabelText('Include my profile'));
    const input = document.getElementById('resume-upload-feed');
    if (!(input instanceof HTMLInputElement)) throw new Error('Missing resume input');
    fireEvent.change(input, { target: { files: [new File(['resume'], 'resume.pdf', { type: 'application/pdf' })] } });
    await screen.findByText('resume.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('submit_jobs_role_application', {
      p_role_id: 'role-1', p_message: 'My message', p_reel_url: 'https://example.test/reel',
      p_resume_url: 'https://example.test/resume.pdf', p_include_profile: false,
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByText('Synthetic Director'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByPlaceholderText('Why are you a great fit for this role?')).toHaveValue('');
    expect(within(dialog).getByPlaceholderText('https://...')).toHaveValue('');
    expect(within(dialog).getByLabelText('Include my profile')).toBeChecked();
    expect(within(dialog).queryByText('resume.pdf')).toBeNull();
  });
  it('maps empty optional fields to null', async () => {
    await openForm();
    fireEvent.change(screen.getByPlaceholderText('Why are you a great fit for this role?'), { target: { value: '  Hello  ' } });
    fireEvent.change(screen.getByPlaceholderText('https://...'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('submit_jobs_role_application', {
      p_role_id: 'role-1', p_message: 'Hello', p_reel_url: null, p_resume_url: null, p_include_profile: true,
    }));
  });
  it('surfaces a submission error and retains the dialog', async () => {
    await openForm();
    state.rpc.mockResolvedValue({ data: null, error: new Error('Application failed') });
    fireEvent.change(screen.getByPlaceholderText('Why are you a great fit for this role?'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    await waitFor(() => expect(state.toastError).toHaveBeenCalledWith('Application failed'));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('public open roles', () => {
  it('renders a public role without a deadline row for a null deadline', async () => {
    state.rows = [validRole()];
    const client = renderFeed();
    await waitForQuery(client, 'success');
    expect(screen.getByText('Synthetic Director')).toBeTruthy();
    expect(screen.getByText('Synthetic Project')).toBeTruthy();
    expect(screen.queryByText(/apply by|deadline/i)).toBeNull();
    expect(state.from).toHaveBeenCalledWith('project_roles_public_browse');
    expect(state.select).toHaveBeenCalledWith('project_roles_public_browse', 'id, role_name, project_id, project_title, project_deadline, created_at');
    expect(state.order).toHaveBeenCalledWith('project_roles_public_browse', 'created_at', { ascending: false });
  });

  it.each([
    { deadline: 'invalid', expected: null },
    { deadline: '2099-02-02T12:00:00', expected: 'Apply by Feb 2, 2099' },
  ])('renders project deadline $deadline appropriately', async ({ deadline, expected }) => {
    state.rows = [{ ...validRole(), project_deadline: deadline }];
    const client = renderFeed();
    await waitForQuery(client, 'success');
    if (expected) expect(screen.getByText(expected)).toBeTruthy();
    else expect(screen.queryByText(/apply by|deadline/i)).toBeNull();
  });

  it.each([
    { deadline: undefined, expected: null },
    { deadline: 'invalid', expected: null },
    { deadline: '2099-02-02T12:00:00', expected: 'Apply by Feb 2, 2099' },
    { deadline: '2000-02-02T12:00:00', expected: 'Deadline passed' },
  ])('renders opportunity deadline $deadline appropriately', ({ deadline, expected }) => {
    const opportunity: OpportunityView = {
      id: 'job-1', title: 'Synthetic Job', description: '', type: 'job', status: 'open',
      postedBy: 'owner', location: 'Remote', isRemote: true, experienceLevel: 'any',
      roles: [], skills: [], requirements: [], tags: [], createdAt: '2099-01-01T12:00:00',
      isFeatured: false, actionType: 'apply', applicants: [], deadline,
    };
    renderFeed([opportunity]);
    if (expected) expect(screen.getByText(expected)).toBeTruthy();
    else expect(screen.queryByText(/apply by|deadline/i)).toBeNull();
  });

  it('renders the settled empty state for no public rows', async () => {
    const client = renderFeed();
    await waitForQuery(client, 'success');
    expect(screen.getByText('No open roles right now')).toBeTruthy();
  });

  it('preserves the empty display after a returned query error', async () => {
    state.errors.set('project_roles_public_browse', new Error('Public roles unavailable'));
    const client = renderFeed();
    await waitForQuery(client, 'error');
    expect(screen.getByText('No open roles right now')).toBeTruthy();
  });

  it.each(['role_name', 'project_id', 'project_title', 'created_at'])(
    'hides a row with null %s while retaining a valid row', async (field) => {
      const incomplete: Record<string, unknown> = {
        ...validRole(), id: 'role-incomplete', role_name: 'Incomplete Role', project_title: 'Incomplete Project',
      };
      incomplete[field] = null;
      state.rows = [incomplete, validRole()];
      const client = renderFeed();
      await waitForQuery(client, 'success');
      expect(screen.getByText('Synthetic Director')).toBeTruthy();
      expect(screen.getByText('Synthetic Project')).toBeTruthy();
      expect(screen.queryByText('Incomplete Role')).toBeNull();
      expect(screen.queryByText('Incomplete Project')).toBeNull();
    },
  );
});

describe('expired project roles', () => {
  it('omits passed visitor roles from the open list', async () => {
    state.rows = [{ ...validRole(), project_deadline: '2000-02-02' }];
    const client = renderFeed();
    await waitForQuery(client, 'success');
    expect(screen.queryByText('Synthetic Director')).toBeNull();
    expect(screen.getByText('No open roles right now')).toBeTruthy();
  });

  it('shows a passed visitor role in expired without opening an application', async () => {
    state.rows = [{ ...validRole(), project_deadline: '2000-02-02' }];
    const client = renderFeed([], 'expired');
    await waitForQuery(client, 'success');
    fireEvent.click(screen.getByText('Synthetic Director'));
    expect(screen.getByText('Deadline passed')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('disables an already-open application when its deadline passes', async () => {
    state.user = { id: 'applicant' };
    state.projectDeadline = '2099-02-02';
    state.rows = [{ id: 'role-1', role_name: 'Synthetic Director', project_id: 'project-1', created_at: '2099-01-01T12:00:00' }];
    renderFeed();
    fireEvent.click(await screen.findByText('Synthetic Director'));
    const message = await screen.findByPlaceholderText('Why are you a great fit for this role?');
    fireEvent.change(message, { target: { value: 'Hello' } });
    expect(screen.getByRole('button', { name: 'Submit Application' })).toBeEnabled();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2100, 0, 1));
      fireEvent.change(message, { target: { value: 'Hello again' } });
      expect(screen.queryByRole('button', { name: 'Submit Application' })).toBeNull();
      expect(state.rpc).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a passed signed-in role without an apply control', async () => {
    state.user = { id: 'applicant' };
    state.projectDeadline = '2000-02-02';
    state.rows = [{ id: 'role-1', role_name: 'Synthetic Director', project_id: 'project-1', created_at: '2099-01-01T12:00:00' }];
    renderFeed([], 'expired');
    fireEvent.click(await screen.findByText('Synthetic Director'));
    expect(screen.getByText('Deadline passed')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
