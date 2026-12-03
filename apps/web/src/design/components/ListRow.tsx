import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cx } from '../cx';
import styles from './ListRow.module.css';

export interface ListRowProps {
  /** Left: an Avatar, icon tile or dot. */
  leading?: ReactNode;
  title: ReactNode;
  /** Second line in meta style (last message, "Messages & shared links"). */
  sub?: ReactNode;
  /** Small text at the top right (time, "Edit" link). */
  meta?: ReactNode;
  /** Right side: a Switch, a status, a count badge. */
  trailing?: ReactNode;
  /** Extra content under the text, such as chips. */
  children?: ReactNode;
  /** Makes the whole row a router link (no other controls inside then). */
  to?: string;
  /** Makes the whole row a button (no other controls inside then). */
  onClick?: () => void;
  /** Shows a chevron; defaults to true for links and buttons. */
  chevron?: boolean;
  /** Element for the row: div (default) or li inside a Card as="ul". */
  as?: 'div' | 'li';
  /** Align leading and trailing to the top instead of the centre (rows with chips). */
  align?: 'center' | 'top';
  'aria-label'?: string;
  'aria-current'?: 'page' | 'true' | undefined;
  className?: string;
}

/** One row of a list inside a Card; rows are separated by inset hairlines. */
export function ListRow({
  leading,
  title,
  sub,
  meta,
  trailing,
  children,
  to,
  onClick,
  chevron,
  as: Tag = 'div',
  align = 'center',
  className,
  'aria-label': ariaLabel,
  'aria-current': ariaCurrent,
}: ListRowProps) {
  const interactive = to !== undefined || onClick !== undefined;
  const showChevron = chevron ?? interactive;
  const body = (
    <>
      {leading ? <span className={styles.leading}>{leading}</span> : null}
      <span className={styles.main}>
        <span className={styles.titleLine}>
          <span className={styles.title}>{title}</span>
          {meta ? <span className={styles.meta}>{meta}</span> : null}
        </span>
        {sub ? <span className={styles.sub}>{sub}</span> : null}
        {children ? <span className={styles.extra}>{children}</span> : null}
      </span>
      {trailing ? <span className={styles.trailing}>{trailing}</span> : null}
      {showChevron ? <ChevronRight className={styles.chevron} aria-hidden /> : null}
    </>
  );
  const innerClass = cx(styles.inner, align === 'top' && styles.alignTop, interactive && styles.interactive);

  return (
    <Tag className={cx(styles.row, className)}>
      {to !== undefined ? (
        <Link to={to} className={innerClass} aria-label={ariaLabel} aria-current={ariaCurrent}>
          {body}
        </Link>
      ) : onClick !== undefined ? (
        <button type="button" onClick={onClick} className={innerClass} aria-label={ariaLabel}>
          {body}
        </button>
      ) : (
        <div className={innerClass}>{body}</div>
      )}
    </Tag>
  );
}
