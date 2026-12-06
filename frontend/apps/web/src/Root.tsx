import { createQueryClient } from '@cat/api-client';
import { ThemeProvider, ToastProvider, TooltipProvider } from '@cat/ui';
import { lazy, Suspense, useState } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { AppProviders } from './AppProviders';
import { isGalleryLocation } from './dev/gallery-route';
import { createAppRoutes } from './router';
import { createAppRegistry } from './shell/contributions';

// Development only. The condition is static, so a production build (VITE_UI_GALLERY unset)
// drops the import and emits no gallery chunk at all.
const UiGallery =
  import.meta.env.DEV || import.meta.env.VITE_UI_GALLERY === 'true'
    ? lazy(() => import('./dev/UiGallery'))
    : null;

export function Root() {
  if (UiGallery !== null && isGalleryLocation(window.location)) {
    return (
      <ThemeProvider>
        <TooltipProvider>
          <ToastProvider>
            <Suspense fallback={null}>
              <UiGallery />
            </Suspense>
          </ToastProvider>
        </TooltipProvider>
      </ThemeProvider>
    );
  }
  return <App />;
}

function App() {
  const [{ queryClient, registry, router }] = useState(() => {
    const appRegistry = createAppRegistry();
    return {
      queryClient: createQueryClient(),
      registry: appRegistry,
      router: createBrowserRouter(createAppRoutes(appRegistry)),
    };
  });
  return (
    <AppProviders queryClient={queryClient} registry={registry}>
      <RouterProvider router={router} />
    </AppProviders>
  );
}
