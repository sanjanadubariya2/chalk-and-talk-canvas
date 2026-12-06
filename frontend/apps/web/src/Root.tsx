import { ThemeProvider, ToastProvider, TooltipProvider } from '@cat/ui';
import { lazy, Suspense } from 'react';
import { App } from './App';
import { isGalleryLocation } from './dev/gallery-route';

// Development only. The condition is static, so a production build (VITE_UI_GALLERY unset)
// drops the import and emits no gallery chunk at all.
const UiGallery =
  import.meta.env.DEV || import.meta.env.VITE_UI_GALLERY === 'true'
    ? lazy(() => import('./dev/UiGallery'))
    : null;

/** App-wide providers (A1-T2: appearance, tooltips and toasts). A1-T5 adds the router, QueryClient and features. */
export function Root() {
  const showGallery = UiGallery !== null && isGalleryLocation(window.location);
  return (
    <ThemeProvider>
      <TooltipProvider>
        <ToastProvider>
          {showGallery ? (
            <Suspense fallback={null}>
              <UiGallery />
            </Suspense>
          ) : (
            <App />
          )}
        </ToastProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
