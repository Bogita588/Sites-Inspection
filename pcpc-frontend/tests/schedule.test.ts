import { describe, expect, it } from 'vitest';

import { dayKey, matchesFilter, orderSchedule, scheduleKind, summarise } from '@/lib/schedule';

// A fixed moment, so the tests never depend on the day they run: Wednesday 12 November 2026, 10:00 in the viewer's own zone.
const NOW = new Date(2026, 10, 12, 10, 0, 0);
const at = (dayOffset: number, hour = 9) => new Date(2026, 10, 12 + dayOffset, hour, 0, 0).toISOString();
const inspection = (scheduledAt: string | null, createdAt = '2026-11-01T08:00:00Z') => ({ scheduledAt, createdAt });

describe('what an open inspection is on the schedule', () => {
  it('is "today" when it is scheduled for today, whatever the hour', () => {
    expect(scheduleKind(inspection(at(0, 0)), NOW)).toBe('today');
    expect(scheduleKind(inspection(at(0, 23)), NOW)).toBe('today');
  });

  it('is "upcoming" when scheduled for a later day, and "overdue" when its day has passed and it is still open', () => {
    expect(scheduleKind(inspection(at(1)), NOW)).toBe('upcoming');
    expect(scheduleKind(inspection(at(30)), NOW)).toBe('upcoming');
    expect(scheduleKind(inspection(at(-1)), NOW)).toBe('overdue');
    expect(scheduleKind(inspection(at(-40)), NOW)).toBe('overdue');
  });

  it('is simply "open" when it has no date', () => {
    expect(scheduleKind(inspection(null), NOW)).toBe('open');
  });

  it('goes by the calendar day in the viewer\'s own zone, not by 24 hours', () => {
    expect(dayKey(new Date(2026, 10, 3, 23, 59))).toBe('2026-11-03');
    expect(dayKey(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
    expect(scheduleKind(inspection(new Date(2026, 10, 12, 23, 59).toISOString()), new Date(2026, 10, 12, 0, 1))).toBe('today');
  });
});

describe('the summary above the schedule', () => {
  it('counts every open inspection, and each kind', () => {
    const summary = summarise([inspection(at(0)), inspection(at(0, 15)), inspection(at(3)), inspection(at(-2)), inspection(null), inspection(null)], NOW);
    expect(summary).toEqual({ open: 6, today: 2, upcoming: 1, overdue: 1, undated: 2 });
  });

  it('is all zero when nothing is open', () => {
    expect(summarise([], NOW)).toEqual({ open: 0, today: 0, upcoming: 0, overdue: 0, undated: 0 });
  });
});

describe('the filters', () => {
  const rows = { today: inspection(at(0)), later: inspection(at(4)), late: inspection(at(-3)), none: inspection(null) };

  it('shows everything for "all"', () => {
    for (const row of Object.values(rows)) expect(matchesFilter(row, 'all', NOW)).toBe(true);
  });

  it('shows only today\'s for "today"', () => {
    expect(Object.entries(rows).filter(([, row]) => matchesFilter(row, 'today', NOW)).map(([key]) => key)).toEqual(['today']);
  });

  it('shows everything that has a date for "scheduled" (today, upcoming and overdue)', () => {
    expect(Object.entries(rows).filter(([, row]) => matchesFilter(row, 'scheduled', NOW)).map(([key]) => key)).toEqual(['today', 'later', 'late']);
  });

  it('shows only the undated for "open"', () => {
    expect(Object.entries(rows).filter(([, row]) => matchesFilter(row, 'open', NOW)).map(([key]) => key)).toEqual(['none']);
  });
});

describe('the order of the schedule', () => {
  it('puts today first, then what is overdue, then what is coming, then the undated', () => {
    const ordered = orderSchedule(
      [
        { id: 'none', ...inspection(null) },
        { id: 'later', ...inspection(at(5)) },
        { id: 'late', ...inspection(at(-2)) },
        { id: 'today', ...inspection(at(0)) },
        { id: 'soon', ...inspection(at(1)) },
      ],
      NOW,
    );
    expect(ordered.map((row) => row.id)).toEqual(['today', 'late', 'soon', 'later', 'none']);
  });

  it('puts the earlier day first within a kind, and the newest first among the undated', () => {
    const ordered = orderSchedule(
      [
        { id: 'b', ...inspection(null, '2026-11-02T00:00:00Z') },
        { id: 'a', ...inspection(null, '2026-11-09T00:00:00Z') },
        { id: 'y', ...inspection(at(9)) },
        { id: 'x', ...inspection(at(2)) },
      ],
      NOW,
    );
    expect(ordered.map((row) => row.id)).toEqual(['x', 'y', 'a', 'b']);
  });

  it('leaves the list it was given untouched', () => {
    const input = [{ id: 'n', ...inspection(null) }, { id: 't', ...inspection(at(0)) }];
    orderSchedule(input, NOW);
    expect(input.map((row) => row.id)).toEqual(['n', 't']);
  });
});
