import React from 'react';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({
  update: vi.fn(),
  decisionFilter: vi.fn(),
  decisionSelect: vi.fn(),
  insert: vi.fn(),
  rpc: vi.fn(),
  lookup: vi.fn(),
  lookupFilter: vi.fn(),
  userId: 'owner-1',
  submitError: null as null | { code: string; message: string; details: string; hint: string },
}));

vi.mock('@/hooks/useAuth', () => {
  const users = new Map<string, { id: string }>();
  return {
    useAuth: () => {
      let user = users.get(calls.userId);
      if (!user) {
        user = { id: calls.userId };
        users.set(calls.userId, user);
      }
      return { user, loading: false };
    },
  };
});

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: (name: string, args: unknown) => {
      calls.rpc(name, args);
      return Promise.resolve({ error: calls.submitError });
    },
    from: (table: string) => {
      let isDecision = false;
      let isApplicationLookup = false;
      let lookupRoleIds: string[] = [];
      const rows: Record<string, unknown[]> = {
        projects: [{ title: 'Test project' }],
        project_roles: [{ id: 'role-1', role_name: 'Sound Mixer', assigned_user_id: null, project_id: 'project-1' }],
        project_invitations: [],
        project_members: [],
        role_applications: [{
          id: 'application-1', project_role_id: 'role-1', applicant_id: 'applicant-1',
          message: 'Interested', reel_url: null, resume_url: null, status: 'pending',
          created_at: '2026-01-01T00:00:00Z',
        }],
        profiles_public: [{ user_id: 'applicant-1', display_name: 'Applicant', avatar_url: null }],
        profiles: [{ display_name: 'Applicant', avatar_url: null, headline: null, role: null }],
      };
      const result = () => ({ data: isDecision ? [] : rows[table], error: null });
      const chain = {
        select: (columns: string) => {
          if (isDecision) calls.decisionSelect(columns);
          if (table === 'role_applications' && columns === 'project_role_id, status') isApplicationLookup = true;
          return chain;
        },
        eq: (column: string, value: string) => {
          if (isDecision) calls.decisionFilter(column, value);
          return chain;
        },
        in: (column: string, values: string[]) => {
          if (isApplicationLookup) {
            lookupRoleIds = values;
            calls.lookupFilter(column, values);
          }
          return chain;
        },
        order: () => chain,
        single: async () => ({ data: rows[table]?.[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: rows[table]?.[0] ?? null, error: null }),
        update: (values: unknown) => {
          isDecision = true;
          calls.update(table, values);
          return chain;
        },
        insert: (values: unknown) => {
          calls.insert(table, values);
          return Promise.resolve({ error: null });
        },
        then: (resolve: (value: { data: unknown[] | undefined | null; error: Error | null }) => unknown) => {
          const response = isApplicationLookup ? calls.lookup(lookupRoleIds) : result();
          return Promise.resolve(response).then(resolve);
        },
      };
      return chain;
    },
  },
}));

let queryClient: QueryClient;
let networkAttempts: string[];

beforeEach(() => {
  vi.clearAllMocks();
  calls.userId = 'owner-1';
  calls.submitError = null;
  calls.lookup.mockReset();
  calls.lookup.mockResolvedValue({ data: [], error: null });
  networkAttempts = [];
  const block = (kind: string) => () => {
    networkAttempts.push(kind);
    throw new Error(`Unexpected network request: ${kind}`);
  };
  vi.stubGlobal('fetch', block('fetch'));
  vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(block('XMLHttpRequest'));
  vi.spyOn(http, 'request').mockImplementation(block('http.request'));
  vi.spyOn(http, 'get').mockImplementation(block('http.get'));
  vi.spyOn(https, 'request').mockImplementation(block('https.request'));
  vi.spyOn(https, 'get').mockImplementation(block('https.get'));
  vi.spyOn(net.Socket.prototype, 'connect').mockImplementation(block('socket.connect'));
  vi.spyOn(tls, 'connect').mockImplementation(block('tls.connect'));
  vi.stubGlobal('WebSocket', class {
    constructor() { block('WebSocket')(); }
  });
  vi.stubGlobal('EventSource', class {
    constructor() { block('EventSource')(); }
  });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  toast.dismiss();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  expect(networkAttempts).toEqual([]);
});

describe('OpenRolesDisplay decision update', () => {
  it.each([
    { action: 'Accept', status: 'accepted' },
    { action: 'Decline', status: 'rejected' },
  ])('reports an unconfirmed $action without follow-on writes', async ({ action, status }) => {
    const successToast = vi.spyOn(toast, 'success');
    const { OpenRolesDisplay } = await import('@/components/projects/OpenRolesDisplay');
    render(
      <MemoryRouter>
        <QueryClientProvider client={queryClient}>
          <OpenRolesDisplay projectId="project-1" creatorId="owner-1" />
          <Toaster />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    fireEvent.click(await screen.findByRole('button', { name: action }));
    if (action === 'Accept') {
      fireEvent.change(await screen.findByLabelText('Welcome Message'), { target: { value: 'Welcome to the team!' } });
      fireEvent.click(screen.getByRole('button', { name: 'Accept & Send' }));
    }

    expect(await screen.findByText('Application decision could not be confirmed.')).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(calls.update).toHaveBeenCalledWith('role_applications', { status });
    expect(calls.decisionFilter).toHaveBeenCalledWith('id', 'application-1');
    expect(calls.decisionSelect).toHaveBeenCalledWith('id');
    expect(successToast).not.toHaveBeenCalled();
    expect(calls.insert).not.toHaveBeenCalledWith('project_members', expect.anything());
    expect(calls.insert).not.toHaveBeenCalledWith('messages', expect.anything());
  });
});

const renderApplicant = async (creatorId = 'owner-1', projectEndDate?: string | null) => {
  const { OpenRolesDisplay } = await import('@/components/projects/OpenRolesDisplay');
  render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <OpenRolesDisplay projectId="project-1" creatorId={creatorId} projectEndDate={projectEndDate} />
        <Toaster />
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

type LookupResult = { data: Array<{ project_role_id: string; status: string }> | null; error: Error | null };

const deferredLookup = () => {
  let resolve!: (result: LookupResult) => void;
  const promise = new Promise<LookupResult>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
};

describe('OpenRolesDisplay application lookup', () => {
  beforeEach(() => { calls.userId = 'applicant-1'; });

  it('disables Apply while the initial lookup is pending', async () => {
    const lookup = deferredLookup();
    calls.lookup.mockReturnValueOnce(lookup.promise);
    await renderApplicant();

    expect(await screen.findByRole('button', { name: 'Checking application status...' })).toBeDisabled();
    expect(calls.lookupFilter).toHaveBeenCalledWith('project_role_id', ['role-1']);
  });

  it('disables Apply when the initial lookup fails', async () => {
    calls.lookup.mockResolvedValueOnce({ data: null, error: new Error('Lookup failed') });
    await renderApplicant();

    expect(await screen.findByRole('button', { name: 'Application status unavailable' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  });

  it('disables Apply after a successful empty lookup later fails to refetch', async () => {
    await renderApplicant();
    expect(await screen.findByRole('button', { name: 'Apply' })).toBeEnabled();

    calls.lookup.mockResolvedValueOnce({ data: null, error: new Error('Lookup failed') });
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['my-applications', 'project-1', 'applicant-1'] });
    });

    expect(await screen.findByRole('button', { name: 'Application status unavailable' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  });

  it.each([
    { status: 'pending', badge: 'Pending' },
    { status: 'accepted', badge: 'Accepted' },
    { status: 'rejected', badge: 'Declined' },
  ])('keeps the $status badge instead of Apply', async ({ status, badge }) => {
    calls.lookup.mockResolvedValueOnce({ data: [{ project_role_id: 'role-1', status }], error: null });
    await renderApplicant();

    expect(await screen.findByText(badge)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  });

  it('enables Apply after a successful empty lookup', async () => {
    await renderApplicant();

    expect(await screen.findByRole('button', { name: 'Apply' })).toBeEnabled();
    expect(calls.lookupFilter).toHaveBeenCalledWith('project_role_id', ['role-1']);
  });

  it('waits for a lookup of the changed role set after an earlier success', async () => {
    await renderApplicant();
    expect(await screen.findByRole('button', { name: 'Apply' })).toBeEnabled();

    const lookup = deferredLookup();
    calls.lookup.mockReturnValueOnce(lookup.promise);
    act(() => {
      queryClient.setQueryData(['open-roles', 'project-1'], [
        { id: 'role-2', role_name: 'Editor', assigned_user_id: null, project_id: 'project-1' },
        { id: 'role-1', role_name: 'Sound Mixer', assigned_user_id: null, project_id: 'project-1' },
      ]);
    });

    const roleCard = (await screen.findByText('Editor')).closest('.p-4');
    expect(roleCard).not.toBeNull();
    expect(within(roleCard as HTMLElement).getByRole('button', { name: 'Checking application status...' })).toBeDisabled();
    await waitFor(() => expect(calls.lookupFilter).toHaveBeenCalledWith('project_role_id', ['role-1', 'role-2']));

    await act(async () => { lookup.resolve({ data: [], error: null }); });
    expect(await within(roleCard as HTMLElement).findByRole('button', { name: 'Apply' })).toBeEnabled();
  });

  it('keeps owner review controls visible without applicant Apply controls', async () => {
    calls.userId = 'owner-1';
    await renderApplicant();

    expect(await screen.findByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Interested in joining\?/)).not.toBeInTheDocument();
  });
});

describe('OpenRolesDisplay project deadline', () => {
  beforeEach(() => { calls.userId = 'applicant-1'; });

  it.each([undefined, null, 'invalid', '2099-01-01'])('keeps Apply for deadline %s', async (deadline) => {
    await renderApplicant('owner-1', deadline);
    expect(await screen.findByRole('button', { name: 'Apply' })).toBeEnabled();
  });

  it('replaces Apply after the deadline', async () => {
    await renderApplicant('owner-1', '2000-01-01');
    expect(await screen.findByText('Deadline passed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  });

  it.each(['pending', 'accepted', 'rejected'])('preserves the %s application badge', async (status) => {
    calls.lookup.mockResolvedValueOnce({ data: [{ project_role_id: 'role-1', status }], error: null });
    await renderApplicant('owner-1', '2000-01-01');
    expect(await screen.findByText(status === 'rejected' ? 'Declined' : status === 'pending' ? 'Pending' : 'Accepted')).toBeInTheDocument();
    expect(screen.queryByText('Deadline passed')).not.toBeInTheDocument();
  });

  it('keeps creator review controls after the deadline', async () => {
    calls.userId = 'owner-1';
    await renderApplicant('owner-1', '2000-01-01');
    expect(await screen.findByRole('button', { name: 'Review' })).toBeInTheDocument();
    expect(screen.queryByText('Deadline passed')).not.toBeInTheDocument();
  });

  it('keeps assigned roles unchanged after the deadline', async () => {
    calls.userId = 'owner-1';
    await renderApplicant('owner-1', '2000-01-01');
    await screen.findByRole('button', { name: 'Review' });
    act(() => {
      queryClient.setQueryData(['open-roles', 'project-1'], [
        { id: 'role-1', role_name: 'Sound Mixer', assigned_user_id: 'invitee-1', project_id: 'project-1' },
      ]);
    });
    expect(await screen.findByText(/Invited:/)).toBeInTheDocument();
    expect(screen.queryByText('Deadline passed')).not.toBeInTheDocument();
  });

  it('blocks an open dialog when the deadline passes', async () => {
    await renderApplicant('owner-1', new Date(Date.now() + 1000).toISOString());
    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    fireEvent.change(await screen.findByLabelText('Message *'), { target: { value: 'I would like to apply.' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Submit Application' })).toBeDisabled(), { timeout: 3000 });
    expect(screen.getByRole('button', { name: 'Submit Application' })).toBeDisabled();
    expect(screen.getAllByText('Deadline passed').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(calls.rpc).not.toHaveBeenCalledWith('submit_jobs_role_application', expect.anything());
  });
});

describe('OpenRolesDisplay submission errors', () => {
  beforeEach(() => { calls.userId = 'applicant-1'; });

  it.each([
    {
      description: 'the application uniqueness constraint',
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "role_applications_project_role_id_applicant_id_key"',
        details: 'Key already exists.',
        hint: '',
      },
      expected: 'You have already applied to this role.',
    },
    {
      description: 'a different error',
      error: { code: '42501', message: 'Permission denied', details: '', hint: '' },
      expected: 'Permission denied',
    },
    {
      description: 'a unique violation on another constraint',
      error: {
        code: '23505',
        message: 'duplicate key value violates unique constraint "another_constraint"',
        details: 'Key already exists.',
        hint: '',
      },
      expected: 'duplicate key value violates unique constraint "another_constraint"',
    },
  ])('shows the appropriate error for $description', async ({ error, expected }) => {
    calls.submitError = error;
    await renderApplicant();

    fireEvent.click(await screen.findByRole('button', { name: 'Apply' }));
    fireEvent.change(await screen.findByLabelText('Message *'), { target: { value: 'I would like to apply.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));

    expect(await screen.findByText(expected)).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    expect(calls.rpc).toHaveBeenCalledWith('submit_jobs_role_application', {
      p_role_id: 'role-1',
      p_message: 'I would like to apply.',
      p_reel_url: null,
      p_resume_url: null,
      p_include_profile: true,
    });
    if (expected !== 'You have already applied to this role.') {
      expect(screen.queryByText('You have already applied to this role.')).not.toBeInTheDocument();
    }
  });
});
