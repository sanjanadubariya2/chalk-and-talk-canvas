import { Icons } from '@cat/ui';
import { NavLink } from 'react-router';
import { navItemClass } from './nav-item-class';

/** Courses, units and lessons (@cat/curriculum, CR-A5-10). Shown while the `curriculum` flag is on. */
export function CoursesNavLink() {
  return (
    <NavLink to="/courses" className={navItemClass}>
      <Icons.BookOpen aria-hidden />
      <span>Courses</span>
    </NavLink>
  );
}
