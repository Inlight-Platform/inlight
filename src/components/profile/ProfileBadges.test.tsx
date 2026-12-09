import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AffiliationTag, VouchCountBadge } from './ProfileBadges';

it('retains the profile pill markup and invokes affiliation navigation', () => {
  const navigate = vi.fn();
  render(<><VouchCountBadge count={3} /><AffiliationTag badge="idm" onClick={navigate} /></>);
  expect(screen.getByText('3').parentElement).toHaveClass('bg-amber-500/10');
  const badge = screen.getByRole('button', { name: 'idm' });
  expect(badge).toHaveClass('badge-pill');
  fireEvent.click(badge);
  expect(navigate).toHaveBeenCalledOnce();
});
