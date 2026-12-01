import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OpportunityView } from '@/hooks/useOpportunities';
import OpportunityCard from './OpportunityCard';
import OpportunityDetailSheet from './OpportunityDetailSheet';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/hooks/useAdmin', () => ({ useAdmin: () => ({ isAdmin: false }) }));
vi.mock('@/hooks/useOpportunities', () => ({ useOpportunities: () => ({ deleteOpportunity: vi.fn() }) }));
vi.mock('@/hooks/useSavedItems', () => ({ useSavedItems: () => ({ isSaved: () => false, toggleSave: vi.fn() }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: vi.fn() } }));
vi.mock('./ApplicationDialog', () => ({ default: () => null }));
vi.mock('./EditOpportunityDialog', () => ({ default: () => null }));
vi.mock('@/components/auth/VisitorAuthPrompt', () => ({ VisitorAuthPrompt: () => null }));

afterEach(() => cleanup());

const opportunity = (deadline?: string): OpportunityView => ({
  id: 'job-1', title: 'Synthetic Job', description: 'Description', type: 'job', status: 'open',
  postedBy: 'owner', location: 'Remote', isRemote: true, experienceLevel: 'any',
  roles: [], skills: [], requirements: [], tags: [], createdAt: '2026-01-01T12:00:00',
  isFeatured: false, actionType: 'apply', applicants: [], deadline,
});

describe.each(['card', 'sheet'])('%s deadline', (kind) => {
  it.each([
    { deadline: undefined, expected: null },
    { deadline: 'invalid', expected: null },
    { deadline: '2099-02-02T12:00:00', expected: 'Feb 2, 2099 · 12:00 PM' },
    { deadline: '2099-02-02', expected: 'Apply by Feb 2, 2099' },
    { deadline: '2000-02-02T12:00:00', expected: 'Deadline passed' },
  ])('renders deadline $deadline appropriately', ({ deadline, expected }) => {
    const job = opportunity(deadline);
    render(<MemoryRouter>{kind === 'card'
      ? <OpportunityCard opportunity={job} />
      : <OpportunityDetailSheet opportunity={job} open onOpenChange={vi.fn()} posterProfile={null} hasApplied={false} onApply={vi.fn()} />}
    </MemoryRouter>);
    if (expected) expect(screen.getByText(expected)).toBeTruthy();
    else expect(screen.queryByText(/apply by|deadline|date tbd/i)).toBeNull();
  });
});

it('displays the calendar date on a compact card', () => {
  render(<MemoryRouter><OpportunityCard opportunity={opportunity('2099-02-02')} compact /></MemoryRouter>);
  expect(screen.getByText('Apply by Feb 2, 2099')).toBeTruthy();
});

const externalOpportunity = (deadline?: string): OpportunityView => ({
  ...opportunity(deadline), actionType: 'external', linkUrl: 'https://example.test/apply', linkTitle: 'Apply on site',
});

const renderSheet = (job: OpportunityView) => render(<MemoryRouter>
  <OpportunityDetailSheet opportunity={job} open onOpenChange={vi.fn()} posterProfile={null} hasApplied={false} onApply={vi.fn()} />
</MemoryRouter>);

describe('external application deadlines', () => {
  it('replaces a passed external link with a disabled button', () => {
    renderSheet(externalOpportunity('2000-02-02'));
    expect(screen.getByRole('button', { name: 'Deadline passed' })).toBeDisabled();
    expect(screen.queryByRole('link', { name: 'Apply on site' })).not.toBeInTheDocument();
  });

  it.each(['2099-02-02', undefined, 'invalid'])('preserves the external link for deadline %s', (deadline) => {
    renderSheet(externalOpportunity(deadline));
    expect(screen.getByRole('link', { name: 'Apply on site' })).toHaveAttribute('href', 'https://example.test/apply');
  });

  it.each([
    { deadline: '2000-02-02', opens: false },
    { deadline: '2099-02-02', opens: true },
    { deadline: undefined, opens: true },
    { deadline: 'invalid', opens: true },
  ])('guards compact external clicks for deadline $deadline', ({ deadline, opens }) => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    render(<MemoryRouter><OpportunityCard opportunity={externalOpportunity(deadline)} compact /></MemoryRouter>);
    fireEvent.click(screen.getByText('Synthetic Job'));
    if (opens) expect(open).toHaveBeenCalledWith('https://example.test/apply', '_blank', 'noopener,noreferrer');
    else expect(open).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it('updates an open sheet when its deadline passes', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
      renderSheet(externalOpportunity('2026-01-01T12:00:01Z'));
      expect(screen.getByRole('link', { name: 'Apply on site' })).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1001); });
      expect(screen.getByRole('button', { name: 'Deadline passed' })).toBeDisabled();
      expect(screen.queryByRole('link', { name: 'Apply on site' })).not.toBeInTheDocument();
    } finally {
      cleanup();
      vi.useRealTimers();
    }
  });
});
