import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './modules/ui/ui.css';
// Board text fonts, bundled so they work offline (SIL OFL 1.1). Opt-in styles; Regular stays the default.
import '@fontsource/playpen-sans/400.css';
import '@fontsource/playwrite-gb-j/400.css';
import { App } from './App';
import { StoreProvider } from './modules/shell/store';
import { ToastProvider, TooltipProvider } from './modules/ui';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <TooltipProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </TooltipProvider>
    </StoreProvider>
  </StrictMode>,
);
