import { Icons } from '@cat/ui';
import { Link, Outlet } from 'react-router';
import { useSlot } from '../shell/use-slot';
import { UserMenu } from '../auth/UserMenu';
import { useAppT } from '../i18n/use-app-t';
import { AppearanceMenu } from './AppearanceMenu';
import { CapabilitiesNotice } from './CapabilitiesNotice';

/**
 * The app frame: top bar, main navigation and content (A1-T5). Works from 360 px phones to
 * interactive flat panels: below 768 px the navigation moves to a bottom bar within reach
 * (ADR-025), and density tokens size targets for touch.
 */
export function AppLayout() {
  const navItems = useSlot('app.nav');
  const t = useAppT();
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface-raised px-4 py-2 font-medium shadow-md focus:not-sr-only focus:fixed focus:top-2 focus:start-2"
      >
        {t('layout.skipToContent')}
      </a>
      <header className="sticky top-0 z-20 flex h-topbar shrink-0 items-center gap-2 border-b border-border bg-surface px-3 md:gap-4 md:px-4">
        <Link
          to="/boards"
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-md font-heading text-base font-bold md:text-lg"
        >
          <Icons.Presentation aria-hidden className="size-icon shrink-0 text-primary" />
          <span className="truncate">{t('app.name')}</span>
        </Link>
        {navItems.length > 0 && (
          <nav
            aria-label={t('layout.mainNav')}
            className="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:border-t max-md:border-border max-md:bg-surface max-md:pb-[env(safe-area-inset-bottom)]"
          >
            <ul className="flex items-stretch gap-1 max-md:justify-around max-md:overflow-x-auto max-md:px-2 max-md:py-1">
              {navItems.map(({ id, component: Item }) => (
                <li key={id} className="flex">
                  <Item />
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <AppearanceMenu />
          <UserMenu />
        </div>
      </header>
      <CapabilitiesNotice />
      <main
        id="main"
        tabIndex={-1}
        className={`flex min-w-0 flex-1 flex-col outline-none ${navItems.length > 0 ? 'max-md:pb-20' : ''}`}
      >
        <Outlet />
      </main>
    </div>
  );
}
