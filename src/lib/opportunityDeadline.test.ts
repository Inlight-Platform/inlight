import { describe, expect, it } from 'vitest';
import { isDeadlinePassed, parseDeadlineDate } from './opportunityCalendar';

describe('date-only deadlines', () => {
  it('preserves the calendar date and expires at the next local midnight', () => {
    const date = parseDeadlineDate('2026-11-15')!;
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 10, 15]);
    expect(isDeadlinePassed('2026-11-15', new Date(2026, 10, 15, 23, 59, 59, 999))).toBe(false);
    expect(isDeadlinePassed('2026-11-15', new Date(2026, 10, 16))).toBe(true);
  });

  it.each(['2026-03-08', '2026-11-01'])('uses the next local midnight across DST for %s', value => {
    const date = parseDeadlineDate(value)!;
    const next = new Date(date);
    next.setDate(next.getDate() + 1);
    expect(isDeadlinePassed(value, new Date(next.getTime() - 1))).toBe(false);
    expect(isDeadlinePassed(value, next)).toBe(true);
  });

  it('rejects missing and invalid dates', () => {
    for (const value of [undefined, '', 'invalid', '2026-02-30']) {
      expect(parseDeadlineDate(value)).toBeNull();
      expect(isDeadlinePassed(value)).toBe(false);
    }
  });

  it('compares timestamp deadlines as instants', () => {
    const value = '2026-11-15T12:00:00Z';
    expect(isDeadlinePassed(value, new Date('2026-11-15T12:00:00Z'))).toBe(false);
    expect(isDeadlinePassed(value, new Date('2026-11-15T12:00:00.001Z'))).toBe(true);
  });
});
