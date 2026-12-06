import { Icons } from '@cat/ui';
import { NavLink } from 'react-router';
import { navItemClass } from './nav-item-class';

export function BoardsNavLink() {
  return (
    <NavLink to="/boards" className={navItemClass}>
      <Icons.LayoutGrid aria-hidden />
      <span>Boards</span>
    </NavLink>
  );
}
