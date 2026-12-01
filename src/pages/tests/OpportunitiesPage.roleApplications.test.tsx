import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OpportunitiesPage from '../OpportunitiesPage';
import { isDeadlinePassed } from '@/lib/opportunityCalendar';

const state = vi.hoisted(() => ({
  user: { id: 'owner' } as { id: string } | null,
  rows: [] as Array<{ id: string; project_role_id: string; project_id: string; role_name: string; project_title: string; message: string; reel_url: string | null; resume_url: string | null; status: string; created_at: string }>,
  error: null as Error | null,
  rpc: vi.fn(),
  review: false,
  opportunities: [] as unknown[],
  projectRoles: [] as Array<{ roleId: string; roleName: string; projectId: string; projectTitle: string; projectDeadline: string | null; createdAt: string }>,
  rolesLoading: false,
  tableRows: {} as Record<string, unknown[]>,
  update: vi.fn(), insert: vi.fn(), membershipError: null as Error | null,
  toastError: vi.fn(), toastSuccess: vi.fn(),
}));
vi.mock('@/lib/featureFlags', () => ({ JOBS_ENABLED: true }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/hooks/useAdmin', () => ({ useAdmin: () => ({ isAdmin: false }) }));
vi.mock('@/hooks/useFeatureAccess', () => ({ useFeatureAccess: () => ({ canManageJobs: state.review, showRestrictedToast: vi.fn() }) }));
vi.mock('@/hooks/useOpportunities', () => ({ useOpportunities: () => ({ opportunities: state.opportunities, isLoading: false, isError: false, deleteOpportunity: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: state.toastError, success: state.toastSuccess } }));
vi.mock('@/components/projects/AcceptApplicationDialog', () => ({ AcceptApplicationDialog: ({ open, onConfirm }: { open: boolean; onConfirm: (message: string) => void }) => open ? <button onClick={() => onConfirm('')}>Confirm acceptance</button> : null }));
vi.mock('@/components/projects/useOpenRoles', () => ({ useOpenRoles: () => ({ data: state.projectRoles, isLoading: state.rolesLoading }) }));
vi.mock('@/components/projects/OpenRolesFeed', () => ({ OpenRolesFeed: ({ roleState }: { roleState?: string }) => roleState === 'expired'
  ? state.rolesLoading ? <div>Loading role list</div> : state.projectRoles.some(role => isDeadlinePassed(role.projectDeadline)) ? <div>Expired role list</div> : null
  : null }));
vi.mock('@/components/opportunities/OpportunityCard', () => ({ default: ({ opportunity }: { opportunity: { title: string } }) => <div>{opportunity.title}</div> }));
vi.mock('@/components/opportunities/OpportunityFilters', () => ({ default: () => null }));
vi.mock('@/components/opportunities/OpportunityCreator', () => ({ default: () => null }));
vi.mock('@/components/opportunities/OpportunityDetailSheet', () => ({ default: () => null }));
vi.mock('@/components/opportunities/EditOpportunityDialog', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: state.rpc,
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel: vi.fn(),
    from: (table: string) => {
      const chain = {
        select: () => chain, eq: (column: string, value: unknown) => { if (updating) state.update(table, updates, column, value); return chain; }, in: () => chain, order: () => chain,
        update: (value: unknown) => { updating = true; updates = value; return chain; },
        insert: async (value: unknown) => { state.insert(table, value); return { error: table === 'project_members' ? state.membershipError : null }; },
        maybeSingle: async () => ({ data: null, error: null }),
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
          Promise.resolve({ data: state.tableRows[table] || [], error: null }).then(resolve),
      };
      let updating = false;
      let updates: unknown;
      return chain;
    },
  },
}));

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<MemoryRouter initialEntries={['/jobs']}><QueryClientProvider client={client}>
    <Routes><Route path="/jobs" element={<OpportunitiesPage />} /><Route path="/projects/:id" element={<p>Project destination</p>} /></Routes>
  </QueryClientProvider></MemoryRouter>);
  return client;
};
beforeEach(() => {
  state.user = { id: 'owner' }; state.rows = []; state.error = null; state.rpc.mockReset();
  state.review = false; state.opportunities = []; state.projectRoles = []; state.rolesLoading = false; state.tableRows = {}; state.membershipError = null;
  state.update.mockReset(); state.insert.mockReset(); state.toastError.mockReset(); state.toastSuccess.mockReset();
  state.rpc.mockImplementation(async (name: string) => name === 'get_my_role_applications_for_jobs'
    ? { data: state.error ? null : state.rows, error: state.error } : { data: 'application-1', error: null });
});

describe('posted application decision wiring', () => {
  const prepare = async (source: 'project_role' | 'opportunity') => {
    state.review = true;
    const created = '2026-01-01T00:00:00Z';
    state.tableRows.profiles_public = [{ user_id: 'applicant', display_name: 'Applicant', headline: null, role: null }];
    if (source === 'project_role') {
      state.tableRows.projects = [{ id: 'project-1', title: 'Project', end_date: null }];
      state.tableRows.project_roles = [{ id: 'role-1', role_name: 'Role', project_id: 'project-1', created_at: created }];
      state.tableRows.role_applications = [{ id: 'application-1', project_role_id: 'role-1', applicant_id: 'applicant', message: '', reel_url: null, resume_url: null, status: 'pending', created_at: created }];
    } else {
      state.opportunities = [{ id: 'job-1', title: 'Job', postedBy: 'owner', source: 'opportunity', status: 'open', createdAt: created, deadline: null, tags: [], roles: [], description: '' }];
      state.tableRows.opportunity_applications = [{ id: 'application-2', opportunity_id: 'job-1', applicant_id: 'applicant', message: '', resume_url: null, portfolio_url: null, additional_materials: [], status: 'pending', created_at: created }];
    }
    renderPage();
    await waitFor(() => expect(screen.getByRole('button', { name: /applications/i })).toHaveTextContent('1'));
    fireEvent.click(screen.getByRole('button', { name: /applications/i }));
    fireEvent.click(await screen.findByRole('button', { name: source === 'project_role' ? /role.*project/i : /job.*application/i }));
    await screen.findByText('Applicant');
  };
  const acceptRole = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirm acceptance' }));
  };

  it('accepts a project role by RPC and then inserts membership, without a direct update', async () => {
    await prepare('project_role'); await acceptRole();
    await waitFor(() => expect(state.insert).toHaveBeenCalledWith('project_members', { project_id: 'project-1', user_id: 'applicant', role: 'Role' }));
    expect(state.rpc).toHaveBeenCalledWith('accept_jobs_role_application', { p_application_id: 'application-1' });
    expect(state.update).not.toHaveBeenCalledWith('role_applications', expect.anything(), expect.anything(), expect.anything());
    expect(state.rpc.mock.invocationCallOrder.find((_, i) => state.rpc.mock.calls[i][0] === 'accept_jobs_role_application')).toBeLessThan(state.insert.mock.invocationCallOrder[0]);
  });
  it('uses the direct role application update for rejection', async () => {
    await prepare('project_role'); fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith('role_applications', { status: 'rejected' }, 'id', 'application-1'));
    expect(state.rpc).not.toHaveBeenCalledWith('accept_jobs_role_application', expect.anything());
  });
  it('tolerates duplicate membership errors', async () => {
    state.membershipError = new Error('duplicate member');
    await prepare('project_role'); await acceptRole();
    await waitFor(() => expect(state.toastSuccess).toHaveBeenCalledWith('Application accepted.'));
    expect(state.toastError).not.toHaveBeenCalled();
  });
  it('surfaces non-duplicate membership errors', async () => {
    state.membershipError = new Error('membership failed');
    await prepare('project_role'); await acceptRole();
    await waitFor(() => expect(state.toastError).toHaveBeenCalledWith('membership failed'));
    expect(state.toastSuccess).not.toHaveBeenCalled();
  });
  it('keeps standalone acceptance on the opportunity application update', async () => {
    await prepare('opportunity'); fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith('opportunity_applications', { status: 'accepted' }, 'id', 'application-2'));
    expect(state.rpc).not.toHaveBeenCalledWith('accept_jobs_role_application', expect.anything());
    expect(state.insert).not.toHaveBeenCalled();
  });
});

describe('posted job deadlines', () => {
  it.each([
    { deadline: null, expected: null },
    { deadline: 'invalid', expected: null },
    { deadline: '2099-02-02T12:00:00', expected: 'Apply by Feb 2, 2099' },
    { deadline: '2000-02-02T12:00:00', expected: 'Deadline passed' },
  ])('renders deadline $deadline appropriately', async ({ deadline, expected }) => {
    state.review = true;
    state.opportunities = [{ id: 'job-1', title: 'Job', postedBy: 'owner', source: 'opportunity', status: 'open', createdAt: '2026-01-01T00:00:00Z', deadline, tags: [], roles: [], description: '' }];
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /applications/i }));
    const card = await screen.findByRole('button', { name: /job.*applications/i });
    if (expected) expect(within(card).getByText(expected)).toBeTruthy();
    else expect(within(card).queryByText(/apply by|deadline/i)).toBeNull();
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('role applications', () => {
  it('does not call the RPC when signed out', async () => {
    state.user = null;
    renderPage();
    expect(await screen.findByText(/open jobs/i)).toBeTruthy();
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('calls the no-argument RPC and renders an empty list', async () => {
    renderPage();
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('get_my_role_applications_for_jobs'));
    fireEvent.mouseDown(screen.getByRole('tab', { name: /my applications/i }), { button: 0, ctrlKey: false });
    expect(await screen.findByText('No job applications yet')).toBeTruthy();
  });

  it('sorts role applications, preserves nullable links, and opens the project', async () => {
    state.rows = [
      { id: 'old', project_role_id: 'role-old', project_id: 'project-old', role_name: 'Older Role', project_title: 'Old Project', message: '', reel_url: null, resume_url: null, status: 'pending', created_at: '2025-01-01T00:00:00Z' },
      { id: 'new', project_role_id: 'role-new', project_id: 'project-new', role_name: 'Newer Role', project_title: 'New Project', message: 'Hello', reel_url: 'https://example.test/reel', resume_url: 'https://example.test/resume', status: 'pending', created_at: '2026-01-01T00:00:00Z' },
    ];
    renderPage();
    await waitFor(() => expect(state.rpc).toHaveBeenCalledWith('get_my_role_applications_for_jobs'));
    fireEvent.mouseDown(await screen.findByRole('tab', { name: /my applications/i }), { button: 0, ctrlKey: false });
    const newer = await screen.findByText('Newer Role');
    const older = screen.getByText('Older Role');
    expect(newer.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: /reel \/ portfolio/i }).getAttribute('href')).toBe('https://example.test/reel');
    expect(screen.getByRole('link', { name: /resume/i }).getAttribute('href')).toBe('https://example.test/resume');
    const card = older.closest('.rounded-lg');
    if (!(card instanceof HTMLElement)) throw new Error('Missing application card');
    expect(within(card).queryByRole('link', { name: /resume/i })).toBeNull();
    expect(within(card).queryByRole('link', { name: /reel/i })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: /view job/i }));
    expect(await screen.findByText('Project destination')).toBeTruthy();
  });

  it('records an RPC error without inventing an error display', async () => {
    state.error = new Error('role applications failed');
    const client = renderPage();
    await waitFor(() => expect(client.getQueryState(['my-role-job-applications', 'owner'])?.status).toBe('error'));
    expect(client.getQueryState(['my-role-job-applications', 'owner'])?.error).toBe(state.error);
  });
});

describe('expired project role count', () => {
  it.each([
    { jobs: true, roles: true, count: 2 },
    { jobs: true, roles: false, count: 1 },
    { jobs: false, roles: true, count: 1 },
    { jobs: false, roles: false, count: 0 },
  ])('shows headings for populated groups: jobs=$jobs roles=$roles', async ({ jobs, roles, count }) => {
    if (jobs) state.opportunities = [{ id: 'expired-job', title: 'Expired job card', deadline: '2000-01-01', createdAt: '2000-01-01', tags: [], roles: [], description: '' }];
    if (roles) state.projectRoles = [{ roleId: 'past', roleName: 'Past', projectId: 'p', projectTitle: 'Project', projectDeadline: '2000-01-01', createdAt: '2000-01-01' }];
    renderPage();
    fireEvent.mouseDown(screen.getByRole('tab', { name: `Expired (${count})` }), { button: 0, ctrlKey: false });
    expect(Boolean(screen.queryByRole('heading', { name: 'Jobs', level: 2 }))).toBe(jobs);
    expect(Boolean(screen.queryByRole('heading', { name: 'Project roles' }))).toBe(roles);
    if (jobs) expect(screen.getByRole('heading', { name: 'Jobs', level: 2 }).compareDocumentPosition(screen.getByText('Expired job card')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (roles) expect(screen.getByRole('heading', { name: 'Project roles' }).compareDocumentPosition(screen.getByText('Expired role list')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (jobs && roles) expect(screen.getByText('Expired job card').compareDocumentPosition(screen.getByRole('heading', { name: 'Project roles' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    if (!jobs && !roles) expect(screen.getByText('No expired opportunities')).toBeInTheDocument();
  });

  it('keeps the role feed mounted while loading without a premature heading', () => {
    state.rolesLoading = true;
    renderPage();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Expired (0)' }), { button: 0, ctrlKey: false });
    expect(screen.getByText('Loading role list')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Project roles' })).not.toBeInTheDocument();
  });

  it('includes passed roles with expired opportunities and renders the role list', async () => {
    state.projectRoles = [
      { roleId: 'past', roleName: 'Past', projectId: 'p', projectTitle: 'Project', projectDeadline: '2000-01-01', createdAt: '2000-01-01' },
      { roleId: 'open', roleName: 'Open', projectId: 'p', projectTitle: 'Project', projectDeadline: null, createdAt: '2000-01-01' },
    ];
    renderPage();
    const expired = screen.getByRole('tab', { name: /expired \(1\)/i });
    fireEvent.mouseDown(expired, { button: 0, ctrlKey: false });
    expect(await screen.findByText('Expired role list')).toBeTruthy();
  });

  it('hides the expired tab and content for signed-out visitors, including with a URL parameter', () => {
    state.user = null;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<MemoryRouter initialEntries={['/jobs?tab=expired']}><QueryClientProvider client={client}><OpportunitiesPage /></QueryClientProvider></MemoryRouter>);
    expect(screen.getByRole('tab', { name: 'Discover' })).toHaveAttribute('data-state', 'active');
    expect(screen.queryByRole('tab', { name: /expired/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Expired role list')).not.toBeInTheDocument();
  });

  it('returns to Discover and removes expired content when the user signs out', async () => {
    state.projectRoles = [{ roleId: 'past', roleName: 'Past', projectId: 'p', projectTitle: 'Project', projectDeadline: '2000-01-01', createdAt: '2000-01-01' }];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const page = <MemoryRouter><QueryClientProvider client={client}><OpportunitiesPage /></QueryClientProvider></MemoryRouter>;
    const view = render(page);
    fireEvent.mouseDown(screen.getByRole('tab', { name: /expired \(1\)/i }), { button: 0, ctrlKey: false });
    expect(await screen.findByText('Expired role list')).toBeInTheDocument();
    state.user = null;
    view.rerender(<MemoryRouter><QueryClientProvider client={client}><OpportunitiesPage /></QueryClientProvider></MemoryRouter>);
    expect(screen.getByRole('tab', { name: 'Discover' })).toHaveAttribute('data-state', 'active');
    expect(screen.queryByRole('tab', { name: /expired/i })).not.toBeInTheDocument();
    expect(screen.queryByText('Expired role list')).not.toBeInTheDocument();
  });
});
