import type { ReactNode } from 'react';
import { cx } from '../cx';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** Icon element shown in a tinted tile. */
  icon?: ReactNode;
  tone?: 'primary' | 'amber' | 'green' | 'neutral';
  title: ReactNode;
  /** Explanation and the way forward ("Share links, reels or screenshots in the chat…"). */
  children?: ReactNode;
  /** A Button or ButtonLink. */
  action?: ReactNode;
  /** Less padding, for use inside a card or section. */
  compact?: boolean;
  className?: string;
}

/** What to show when there is nothing yet, and what to do about it. */
export function EmptyState({ icon, tone = 'primary', title, children, action, compact = false, className }: EmptyStateProps) {
  return (
    <div className={cx(styles.empty, compact && styles.compact, className)}>
      {icon ? <span className={cx(styles.icon, styles[tone])}>{icon}</span> : null}
      <p className={styles.title}>{title}</p>
      {children ? <div className={styles.body}>{children}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
