import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenRolesFeed } from '../OpenRolesFeed';

const state = vi.hoisted(() => ({
  rows: new Array<Record<string, unknown>>(),
  errors: new Map<string, Error>(),
  from: vi.fn(), select: vi.fn(), order: vi.fn(),
  user: null as { id: string } | null,
  rpc: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn(),
  upload: vi.fn(),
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
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: table === 'projects_browse' ? [{ id: 'project-1', title: 'Synthetic Project', end_date: null }] : [], error: null }).then(resolve),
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
const renderFeed = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<MemoryRouter><QueryClientProvider client={client}><OpenRolesFeed /></QueryClientProvider></MemoryRouter>);
  return client;
};
const waitForQuery = async (client: QueryClient, status: 'success' | 'error') => {
  await waitFor(() => expect(client.getQueryState(['open-roles-feed', undefined])?.status).toBe(status));
};

beforeEach(() => {
  state.rows = []; state.errors.clear();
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
  it('renders a public role and the existing created-date fallback for a null deadline', async () => {
    state.rows = [validRole()];
    const client = renderFeed();
    await waitForQuery(client, 'success');
    expect(screen.getByText('Synthetic Director')).toBeTruthy();
    expect(screen.getByText('Synthetic Project')).toBeTruthy();
    expect(screen.getByText('Apply by Feb 1, 2099')).toBeTruthy();
    expect(state.from).toHaveBeenCalledWith('project_roles_public_browse');
    expect(state.select).toHaveBeenCalledWith('project_roles_public_browse', 'id, role_name, project_id, project_title, project_deadline, created_at');
    expect(state.order).toHaveBeenCalledWith('project_roles_public_browse', 'created_at', { ascending: false });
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
