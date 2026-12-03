import { MessageCircle, User, type LucideIcon } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { cx } from '../cx';
import styles from './BottomNav.module.css';

export interface BottomNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes that also make this item active. */
  matches?: string[];
}

/** The product's two main sections (SPEC section 2). */
export const DEFAULT_BOTTOM_NAV: BottomNavItem[] = [
  { to: '/trips', label: 'Trips', icon: MessageCircle, matches: ['/trips'] },
  { to: '/profile', label: 'Profile', icon: User, matches: ['/profile', '/about-ai'] },
];

export interface BottomNavProps {
  items?: BottomNavItem[];
  className?: string;
}

function isActive(pathname: string, item: BottomNavItem): boolean {
  const prefixes = item.matches ?? [item.to];
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Bottom navigation: Trips and Profile. The active item is indigo with a filled icon. */
export function BottomNav({ items = DEFAULT_BOTTOM_NAV, className }: BottomNavProps) {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Main" className={cx(styles.nav, className)}>
      {items.map((item) => {
        const active = isActive(pathname, item);
        const Icon = item.icon;
        return (
          <Link key={item.to} to={item.to} className={cx(styles.item, active && styles.active)} aria-current={active ? 'page' : undefined}>
            <Icon className={styles.icon} fill={active ? 'currentColor' : 'none'} aria-hidden />
            <span className={styles.label}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
