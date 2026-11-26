import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { notificationHref } from '@/components/shell/NotificationBell';
import { WeekRecords } from '@/components/weekly/WeekRecords';
import type { ApiNotification, ReportDerived } from '@/types/api';

const derived = (over: Partial<ReportDerived> = {}): ReportDerived => ({
  photoCount: 0,
  labour: { perDay: [], week: { total: 0, men: 0, women: 0, pwd: 0 }, visitorCount: 0 },
  incidents: { thisWeek: {}, toDate: {} },
  instructionsIssued: [],
  inspectionsClosed: [],
  ...over,
});

describe('what the platform already knows about the week', () => {
  it('lists the instructions issued and the inspections closed', () => {
    render(<WeekRecords derived={derived({ instructionsIssued: [{ id: 'i1', reference: 'INS-0012', title: 'Remove loose boards', issuedAt: '2026-11-17T07:00:00Z' }], inspectionsClosed: [{ id: 'v1', reference: 'SV-0004', purpose: 'Routine inspection', closedAt: '2026-11-18T10:00:00Z' }] })} />);
    expect(screen.getByText(/INS-0012: Remove loose boards/)).toBeInTheDocument();
    expect(screen.getByText(/SV-0004 .*Routine inspection/)).toBeInTheDocument();
  });

  it('says so when there is nothing', () => {
    render(<WeekRecords derived={derived()} />);
    expect(screen.getByText(/No site instructions were issued and no inspections were closed/)).toBeInTheDocument();
  });
});

describe('a report notice in the bell', () => {
  const note = (entityType: string): ApiNotification => ({ id: 'n1', projectId: 'p1', projectSlug: 'karen', projectName: 'Karen', projectReference: 'PRJ-1', category: 'report', event: 'report.returned', entityType, entityId: 'e9', title: 'Report PRG-0001 returned to you', body: null, createdAt: '2026-11-26T09:00:00Z', readAt: null }) as ApiNotification;

  it('opens the report, or the list of reports for a request', () => {
    expect(notificationHref(note('progress_report'))).toBe('/projects/karen/reports/e9');
    expect(notificationHref(note('report_request'))).toBe('/projects/karen/reports');
  });
});
