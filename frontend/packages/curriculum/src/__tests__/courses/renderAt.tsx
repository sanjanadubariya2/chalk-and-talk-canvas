/** TEST ONLY. Renders the curriculum routes with the fake server as the API. */
import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { curriculumRoutes } from '../../index';
import type { FakeCurriculumServer } from './fakeServer';
import { CurriculumProviders, LocationProbe } from './providers';
import { testQueryClient } from './queryClient';

/** Renders the curriculum routes at `path`. Board routes render a marker. */
export function renderAt(path: string, server: FakeCurriculumServer) {
  const queryClient = testQueryClient();
  const result = render(
    <CurriculumProviders server={server} queryClient={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          {curriculumRoutes.map((route) => (
            <Route key={route.id} path={route.path} element={<route.component />} />
          ))}
          <Route path="/boards/:boardId" element={<p>Board page</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </CurriculumProviders>,
  );
  return { ...result, queryClient };
}
