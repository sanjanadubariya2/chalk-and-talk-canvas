import { Navigate, type RouteObject } from 'react-router';
import { RequireAuth } from './auth/RequireAuth';
import { AppLayout } from './layout/AppLayout';
import { FeatureRoute } from './pages/FeatureRoute';
import { NotFoundPage } from './pages/NotFoundPage';
import { RouteErrorPage } from './pages/RouteErrorPage';
import type { RegisteredRoute, ShellRegistry } from './shell/registry';

function toRouteObject({
  id,
  path,
  component: Page,
  featureFlag,
  requiresAuth,
}: RegisteredRoute): RouteObject {
  const page = (
    <FeatureRoute flag={featureFlag}>
      <Page />
    </FeatureRoute>
  );
  // A1-T3: protected routes need a session; signed out, RequireAuth sends the teacher to sign in.
  return { id, path, element: requiresAuth ? <RequireAuth>{page}</RequireAuth> : page };
}

/**
 * Route tree: app-layout routes inside the layout, full-screen routes (the board workspace) beside
 * it with their own chrome, and the not-found page.
 */
export function createAppRoutes(registry: ShellRegistry): RouteObject[] {
  const routes = registry.routes();
  return [
    {
      path: '/',
      element: <AppLayout />,
      errorElement: <RouteErrorPage />,
      children: [
        { index: true, element: <Navigate to="/boards" replace /> },
        ...routes.filter((r) => r.layout === 'app').map(toRouteObject),
        { path: '*', element: <NotFoundPage /> },
      ],
    },
    ...routes
      .filter((r) => r.layout === 'full-screen')
      .map((r) => ({ ...toRouteObject(r), errorElement: <RouteErrorPage /> })),
  ];
}
