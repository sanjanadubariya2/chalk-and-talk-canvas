import { copilotSidebarContribution } from '@cat/ai-assistant';
import { LoginPage } from '../auth/LoginPage';
import { RegisterPage } from '../auth/RegisterPage';
import { BoardWorkspace } from '../board/BoardWorkspace';
import { BoardsNavLink } from '../layout/BoardsNavLink';
import { BoardsPage } from '../pages/BoardsPage';
import { NewBoardPage } from '../pages/NewBoardPage';
import { createShellRegistry, type ShellRegistry } from './registry';

/**
 * The app's registry. The shell registers its own routes here; feature packages contribute their
 * exported routes and slots from this file as they land (module-boundaries §3.2).
 */
export function createAppRegistry(): ShellRegistry {
  const registry = createShellRegistry();
  // Public: sign-in and registration (A1-T3), full screen without the app navigation.
  registry.registerRoute(
    { id: 'shell/login', path: '/login', component: LoginPage, requiresAuth: false },
    { layout: 'full-screen' },
  );
  registry.registerRoute(
    { id: 'shell/register', path: '/register', component: RegisterPage, requiresAuth: false },
    { layout: 'full-screen' },
  );
  // requiresAuth routes are wrapped in RequireAuth by the router.
  registry.registerRoute({
    id: 'shell/boards',
    path: '/boards',
    component: BoardsPage,
    requiresAuth: true,
  });
  // A1-T4: creates an empty board and opens it (static segment, so it wins over :boardId).
  registry.registerRoute({
    id: 'shell/board-new',
    path: '/boards/new',
    component: NewBoardPage,
    requiresAuth: true,
  });
  // The board workspace (A1-T6) is full screen; A1-T4 opens the board and mounts the canvas.
  registry.registerRoute(
    {
      id: 'shell/board',
      path: '/boards/:boardId',
      component: BoardWorkspace,
      requiresAuth: true,
    },
    { layout: 'full-screen' },
  );
  registry.registerSlot({
    id: 'shell/boards-nav',
    slot: 'app.nav',
    component: BoardsNavLink,
    order: 0,
  });
  // A1-T8 (CR-A6-9): the Copilot fills the sidebar's fixed Copilot tab. No flag: with
  // `features.ai` off the tab shows its own honest state (BoardCopilotHost provides the data).
  registry.registerSlot(copilotSidebarContribution);
  return registry;
}
