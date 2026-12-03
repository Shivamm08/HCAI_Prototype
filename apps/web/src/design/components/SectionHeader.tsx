import type { ReactNode } from 'react';
import { cx } from '../cx';
import styles from './SectionHeader.module.css';

export interface SectionHeaderProps {
  title: ReactNode;
  /** label: 12px uppercase ("TRAVEL STYLE", default). title: 26px / 800 section title. */
  variant?: 'label' | 'title';
  /** Heading element (default h2). */
  as?: 'h2' | 'h3' | 'h4';
  /** Right side: a small link or button ("Edit"). */
  action?: ReactNode;
  /** Text under the heading. */
  sub?: ReactNode;
  id?: string;
  className?: string;
}

/** Heading above a group of cards. */
export function SectionHeader({ title, variant = 'label', as: Tag = 'h2', action, sub, id, className }: SectionHeaderProps) {
  return (
    <div className={cx(styles.header, styles[variant], className)}>
      <div className={styles.line}>
        <Tag id={id} className={styles.heading}>
          {title}
        </Tag>
        {action ? <div className={styles.action}>{action}</div> : null}
      </div>
      {sub ? <p className={styles.sub}>{sub}</p> : null}
    </div>
  );
}

export interface PageHeaderProps {
  title: ReactNode;
  /** Small line above the title: "Alex · Sarah", "Plan v1 · Jun 14–19", "Requested by Ken". */
  eyebrow?: ReactNode;
  /** amber for the people in a conflict (design screen 07), neutral otherwise. */
  eyebrowTone?: 'neutral' | 'amber' | 'primary';
  /** A Chip shown above the title ("Plan v1 · Draft"). */
  badge?: ReactNode;
  /** Text under the title ("3 of 4 approved"). */
  sub?: ReactNode;
  /** Right side of the title line. */
  right?: ReactNode;
  /** Heading element (default h1). */
  as?: 'h1' | 'h2';
  className?: string;
}

/** Big page title (32px / 800 / -0.025em) with optional eyebrow, badge and sub-line. */
export function PageHeader({ title, eyebrow, eyebrowTone = 'neutral', badge, sub, right, as: Tag = 'h1', className }: PageHeaderProps) {
  return (
    <header className={cx(styles.page, className)}>
      {badge ? <div className={styles.badge}>{badge}</div> : null}
      {eyebrow ? <p className={cx(styles.eyebrow, styles[`eyebrow-${eyebrowTone}`])}>{eyebrow}</p> : null}
      <div className={styles.titleLine}>
        <Tag className={styles.pageTitle}>{title}</Tag>
        {right ? <div className={styles.right}>{right}</div> : null}
      </div>
      {sub ? <p className={styles.pageSub}>{sub}</p> : null}
    </header>
  );
}
