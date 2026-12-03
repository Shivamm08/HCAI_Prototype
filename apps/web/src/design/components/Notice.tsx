import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { cx } from '../cx';
import styles from './Notice.module.css';

export type NoticeTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

const ICONS = { info: Info, success: CircleCheck, warning: TriangleAlert, danger: CircleAlert, neutral: Info } as const;

export interface NoticeProps {
  /** info (indigo), success (green), warning (amber), danger (rose; e.g. a broken hard limit), neutral (grey). */
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  /** Icon element, or false for none (default: an icon for the tone). */
  icon?: ReactNode | false;
  /** A small Button or link on the right / below. */
  action?: ReactNode;
  /** Use "alert" only for urgent problems; "status" announces politely. Omit for static text. */
  role?: 'status' | 'alert';
  className?: string;
}

/** An inline message box: "AI is off", "Basic mode used", "This plan breaks Mia's hard limit". */
export function Notice({ tone = 'info', title, children, icon, action, role, className }: NoticeProps) {
  const Icon = ICONS[tone];
  const leading = icon === false ? null : icon ?? <Icon aria-hidden />;
  return (
    <div className={cx(styles.notice, styles[tone], className)} role={role}>
      {leading ? <span className={styles.icon}>{leading}</span> : null}
      <div className={styles.content}>
        {title ? <p className={styles.title}>{title}</p> : null}
        {children ? <div className={styles.body}>{children}</div> : null}
      </div>
      {action ? <div className={styles.action}>{action}</div> : null}
    </div>
  );
}
