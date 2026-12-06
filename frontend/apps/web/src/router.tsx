import { Navigate, type RouteObject } from 'react-router';
import { AppLayout } from './layout/AppLayout';
import { FeatureRoute } from './pages/FeatureRoute';
import { NotFoundPage } from './pages/NotFoundPage';
import { RouteErrorPage } from './pages/RouteErrorPage';
import type { ShellRegistry } from './shell/registry';

/** Route tree: the layout, every contributed route inside it, and the not-found page. */
export function createAppRoutes(registry: ShellRegistry): RouteObject[] {
  return [
    {
      path: '/',
      element: <AppLayout />,
      errorElement: <RouteErrorPage />,
      children: [
        { index: true, element: <Navigate to="/boards" replace /> },
        ...registry.routes().map(({ id, path, component: Page, featureFlag }): RouteObject => ({
          id,
          path,
          element: (
            <FeatureRoute flag={featureFlag}>
              <Page />
            </FeatureRoute>
          ),
        })),
        { path: '*', element: <NotFoundPage /> },
      ],
    },
  ];
}
