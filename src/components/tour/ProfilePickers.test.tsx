import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { DepartmentPicker } from '@/components/profile/DepartmentPicker';
import { SkillsCombobox } from '@/components/ui/skills-combobox';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: (table: string) => ({
    select: async () => ({
      data: table === 'schools'
        ? [{ id: 'school', name: 'School', school_key: 'school' }]
        : Array.from({ length: 30 }, (_, i) => ({ id: String(i), name: `Department ${i}`, badge_tag: `tag${i}`, school_id: 'school', icon: null })),
      error: null,
    }),
  }) },
}));
beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
});
afterEach(cleanup);

function Pickers({ inDialog }: { inDialog: boolean }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const content = <><DepartmentPicker badges={[]} onChange={() => {}} portalContainer={container} /><SkillsCombobox existingSkills={[]} onAddSkill={() => {}} portalContainer={container} /></>;
  return inDialog ? <Dialog open><DialogContent ref={setContainer}><DialogTitle>Profile step</DialogTitle><DialogDescription>Pick fields</DialogDescription>{content}</DialogContent></Dialog> : content;
}

function renderPickers(inDialog: boolean) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><Pickers inDialog={inDialog} /></QueryClientProvider>);
}

it.each([true, false])('renders both scrollable picker lists in the correct portal (dialog: %s)', async (inDialog) => {
  renderPickers(inDialog);
  fireEvent.click(screen.getByRole('button', { name: /affiliation/i }));
  const search = await screen.findByPlaceholderText('Search departments or schools...');
  await screen.findByText('Department 0');
  const departmentList = search.closest('[cmdk-root]')?.querySelector('[cmdk-list]');
  expect(departmentList).toHaveClass('overflow-y-auto');
  if (inDialog) expect(within(screen.getByRole('dialog', { name: 'Profile step' })).getByPlaceholderText('Search departments or schools...')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /affiliation/i }));
  await waitFor(() => expect(screen.queryByPlaceholderText('Search departments or schools...')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: /add skill/i }));
  const skills = await screen.findByPlaceholderText('Search or type skill...');
  expect(skills.closest('[cmdk-root]')?.querySelector('[cmdk-list]')).toHaveClass('overflow-y-auto');
  if (inDialog) expect(within(screen.getByRole('dialog', { name: 'Profile step' })).getByPlaceholderText('Search or type skill...')).toBeInTheDocument();
});
