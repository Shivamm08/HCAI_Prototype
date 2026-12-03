import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cx } from '../cx';
import styles from './InsetRow.module.css';

export interface InsetRowProps {
  /** Left: usually a Dot or a small icon. */
  leading?: ReactNode;
  title: ReactNode;
  /** Right-aligned meta text, e.g. "Alex · Sarah". */
  meta?: ReactNode;
  /** Optional second line. */
  sub?: ReactNode;
  /** Makes the row a router link. */
  to?: string;
  /** Makes the row a button. */
  onClick?: () => void;
  /** Shows a chevron (default true for links and buttons). */
  chevron?: boolean;
  'aria-label'?: string;
  className?: string;
}

/** A grey rounded row on a white surface, e.g. the conflict rows in "2 things to sort out". */
export function InsetRow({ leading, title, meta, sub, to, onClick, chevron, className, 'aria-label': ariaLabel }: InsetRowProps) {
  const interactive = to !== undefined || onClick !== undefined;
  const body = (
    <>
      {leading ? <span className={styles.leading}>{leading}</span> : null}
      <span className={styles.main}>
        <span className={styles.title}>{title}</span>
        {sub ? <span className={styles.sub}>{sub}</span> : null}
      </span>
      {meta ? <span className={styles.meta}>{meta}</span> : null}
      {chevron ?? interactive ? <ChevronRight className={styles.chevron} aria-hidden /> : null}
    </>
  );
  const classes = cx(styles.row, interactive && styles.interactive, className);

  if (to !== undefined) {
    return (
      <Link to={to} className={classes} aria-label={ariaLabel}>
        {body}
      </Link>
    );
  }
  if (onClick !== undefined) {
    return (
      <button type="button" onClick={onClick} className={classes} aria-label={ariaLabel}>
        {body}
      </button>
    );
  }
  return <div className={classes}>{body}</div>;
}
