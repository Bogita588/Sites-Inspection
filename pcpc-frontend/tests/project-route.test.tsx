import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useParams: () => ({ projectId: 'some-uuid' }) }));

import { ProjectRouteProvider, projectHref, useProjectId, useProjectPath } from '@/lib/project-route';

const wrap = ({ children }: { children: ReactNode }) => (
  <ProjectRouteProvider value={{ id: 'id-1', slug: 'kilimani-primary-school' }}>{children}</ProjectRouteProvider>
);

describe('project address', () => {
  it('gives the real id and builds name-based links inside a resolved project', () => {
    const { result } = renderHook(() => ({ id: useProjectId(), path: useProjectPath('id-1') }), { wrapper: wrap });
    expect(result.current.id).toBe('id-1');
    expect(result.current.path('/sim')).toBe('/projects/kilimani-primary-school/sim');
  });
  it('falls back to the address segment and the id outside a project layout', () => {
    const { result } = renderHook(() => ({ id: useProjectId(), path: useProjectPath('other') }));
    expect(result.current.id).toBe('some-uuid');
    expect(result.current.path('/team')).toBe('/projects/other/team');
  });
  it('links a listed project by name, or by id when it has none', () => {
    expect(projectHref({ id: 'a', slug: 'karen-villas' })).toBe('/projects/karen-villas');
    expect(projectHref({ id: 'a' }, '/team')).toBe('/projects/a/team');
  });
});
