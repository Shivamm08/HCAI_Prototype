import { Outlet } from 'react-router-dom';
import { BottomNav } from '../design/components';
import styles from './Layout.module.css';

/** Trips list and Profile: the page above, the bottom navigation (Trips · Profile) below. */
export function AppLayout() {
  return (
    <div className={styles.layout}>
      <div className={styles.content}>
        <Outlet />
      </div>
      <BottomNav />
    </div>
  );
}
