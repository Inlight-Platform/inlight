import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TourProvider } from './TourProvider';
import { useTour } from '@/hooks/useTour';

const { facultyLookup } = vi.hoisted(() => ({
  facultyLookup: vi.fn(),
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'tour-user', created_at: '2026-12-08T00:00:00Z', email_confirmed_at: null } }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { has_completed_tour: false }, error: null }) }) }) }),
    rpc: facultyLookup,
  },
}));

function Step() {
  const { newTourStep, advanceNewTour, previousNewTour } = useTour();
  return <><p>Step: {newTourStep}</p><button onClick={advanceNewTour}>Advance</button><button onClick={previousNewTour}>Back</button></>;
}

beforeEach(() => {
  localStorage.clear();
  facultyLookup.mockReset();
  facultyLookup.mockResolvedValue({ data: [{ group_id: 'faculty-group' }], error: null });
});
afterEach(cleanup);

it('starts the welcome tour for a new faculty user', async () => {
  render(<TourProvider><Step /></TourProvider>);
  expect(await screen.findByText('Step: welcome')).toBeInTheDocument();
  expect(facultyLookup).not.toHaveBeenCalled();
});

it('restores Profile on reload and Connect after advancing from Profile', async () => {
  localStorage.setItem('inlight_tour:tour-user:new_step', 'profile');
  const view = render(<TourProvider><Step /></TourProvider>);
  expect(await screen.findByText('Step: profile')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Advance'));
  expect(screen.getByText('Step: connect')).toBeInTheDocument();
  expect(localStorage.getItem('inlight_tour:tour-user:new_step')).toBe('connect');
  view.unmount();
  render(<TourProvider><Step /></TourProvider>);
  expect(await screen.findByText('Step: connect')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByText('Step: profile')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByText('Step: welcome')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Advance'));
  fireEvent.click(screen.getByText('Advance'));
  fireEvent.click(screen.getByText('Advance'));
  expect(screen.getByText('Step: finish')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Back'));
  expect(screen.getByText('Step: connect')).toBeInTheDocument();
});
