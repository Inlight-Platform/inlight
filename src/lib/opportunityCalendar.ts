import { useEffect, useState } from 'react';
import type { OpportunityView } from '@/hooks/useOpportunities';

const DEFAULT_EVENT_DURATION_MS = 2 * 60 * 60 * 1000;

type OpportunityCalendarSource = Pick<
  OpportunityView,
  'title' | 'description' | 'isRemote' | 'location' | 'deadline' | 'startDate'
>;

const isValidDate = (value: Date | null | undefined): value is Date =>
  Boolean(value && !Number.isNaN(value.getTime()));

export const parseOpportunityDate = (value?: string | null) => {
  if (!value) return null;

  const parsed = new Date(value);
  return isValidDate(parsed) ? parsed : null;
};

// Date-only deadlines are calendar days in the viewer's local timezone.
export const parseDeadlineDate = (value?: string | null) => {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return parseOpportunityDate(value);
  const [, year, month, day] = match;
  const parsed = new Date(0);
  parsed.setFullYear(Number(year), Number(month) - 1, Number(day));
  parsed.setHours(0, 0, 0, 0);
  return parsed.getFullYear() === Number(year) && parsed.getMonth() === Number(month) - 1 && parsed.getDate() === Number(day)
    ? parsed : null;
};

export const isDeadlinePassed = (value?: string | null, now = new Date()) => {
  const date = parseDeadlineDate(value);
  if (!date) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value!)) {
    date.setDate(date.getDate() + 1);
    return now.getTime() >= date.getTime();
  }
  return now.getTime() > date.getTime();
};

// Re-render at the next deadline boundary, even when the page stays open.
export const useDeadlineRefresh = (values: (string | null | undefined)[]) => {
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify(values);
  useEffect(() => {
    const deadlines: (string | null | undefined)[] = JSON.parse(key);
    const now = Date.now();
    const boundaries = deadlines.map(value => {
      const date = parseDeadlineDate(value);
      if (!date) return Infinity;
      if (/^\d{4}-\d{2}-\d{2}$/.test(value!)) date.setDate(date.getDate() + 1);
      else date.setTime(date.getTime() + 1);
      return date.getTime();
    }).filter(time => time > now);
    if (!boundaries.length) return;
    const delay = Math.min(Math.min(...boundaries) - now, 2147483647);
    const timer = window.setTimeout(() => setRevision(previous => previous + 1), delay);
    return () => window.clearTimeout(timer);
  }, [key, revision]);
  return revision;
};

export const createOpportunityDateTimeIso = (date: string, time: string) => {
  if (!date || !time) return undefined;

  const parsed = new Date(`${date}T${time}`);
  return isValidDate(parsed) ? parsed.toISOString() : undefined;
};

export const getTimeInputValue = (value?: string | null) => {
  const parsed = parseOpportunityDate(value);
  if (!parsed) return '';

  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
};

export const getOpportunityCalendarRange = (
  opportunity: Pick<OpportunityView, 'deadline' | 'startDate'>,
) => {
  const start = parseOpportunityDate(opportunity.startDate);
  const end = parseOpportunityDate(opportunity.deadline);

  if (start && end && end.getTime() > start.getTime()) {
    return { start, end };
  }

  if (start) {
    return {
      start,
      end: new Date(start.getTime() + DEFAULT_EVENT_DURATION_MS),
    };
  }

  if (end) {
    return {
      start: end,
      end: new Date(end.getTime() + DEFAULT_EVENT_DURATION_MS),
    };
  }

  return null;
};

const toGoogleCalendarDate = (date: Date) =>
  `${date.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;

export const buildOpportunityCalendarUrl = (
  opportunity: OpportunityCalendarSource,
) => {
  const range = getOpportunityCalendarRange(opportunity);
  if (!range) return null;

  const title = encodeURIComponent(opportunity.title);
  const details = encodeURIComponent(opportunity.description);
  const location = encodeURIComponent(
    opportunity.isRemote ? 'Remote' : opportunity.location || '',
  );

  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&location=${location}&dates=${toGoogleCalendarDate(range.start)}/${toGoogleCalendarDate(range.end)}`;
};