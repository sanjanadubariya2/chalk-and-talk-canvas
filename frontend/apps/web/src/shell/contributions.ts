import { BoardWorkspace } from '../board/BoardWorkspace';
import { BoardsNavLink } from '../layout/BoardsNavLink';
import { BoardsPage } from '../pages/BoardsPage';
import { createShellRegistry, type ShellRegistry } from './registry';

/**
 * The app's registry. The shell registers its own routes here; feature packages contribute their
 * exported routes and slots from this file as they land (module-boundaries §3.2).
 */
export function createAppRegistry(): ShellRegistry {
  const registry = createShellRegistry();
  // requiresAuth is recorded now and enforced by the route guard in A1-T3.
  registry.registerRoute({
    id: 'shell/boards',
    path: '/boards',
    component: BoardsPage,
    requiresAuth: true,
  });
  // The board workspace (A1-T6) is full screen. Its board is not loaded yet: A1-T4 mounts the canvas.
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
  return registry;
}
