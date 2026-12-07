import { Icons } from '@cat/ui';
import { NavLink } from 'react-router';
import { useAppT } from '../i18n/use-app-t';
import { navItemClass } from './nav-item-class';

export function BoardsNavLink() {
  const t = useAppT();
  return (
    <NavLink to="/boards" className={navItemClass}>
      <Icons.LayoutGrid aria-hidden />
      <span>{t('layout.boards')}</span>
    </NavLink>
  );
}
