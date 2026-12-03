import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cx } from '../cx';
import styles from './TopBar.module.css';

export interface TopBarProps {
  /** Title next to the back button ("Japan Trip"). */
  title?: ReactNode;
  /** Second line under the title ("Alex, Sarah, Ken, Mia"). */
  sub?: ReactNode;
  /** Back target: a route path, or a click handler. Leave out for no back button. */
  back?: string | (() => void);
  /** Visible text after the chevron ("Profile"), as in the design's "‹ Profile". */
  backLabel?: string;
  /** Accessible name of the back control (default "Back" or "Back to <backLabel>"). */
  backAriaLabel?: string;
  /** Right side: avatars, an IconButton, a step indicator. */
  right?: ReactNode;
  /** Heading level of the title (default h1; use h2 when the page has its own h1 below). */
  titleAs?: 'h1' | 'h2' | 'p';
  className?: string;
}

/** The bar at the top of a screen: Back, title and sub-line, and a right slot. */
export function TopBar({ title, sub, back, backLabel, backAriaLabel, right, titleAs: TitleTag = 'h1', className }: TopBarProps) {
  const ariaLabel = backAriaLabel ?? (backLabel ? `Back to ${backLabel}` : 'Back');
  const backContent = (
    <>
      <ChevronLeft className={styles.chevron} aria-hidden />
      {backLabel ? <span className={styles.backText}>{backLabel}</span> : null}
    </>
  );
  const backClass = cx(styles.back, backLabel && styles.backWithText);

  return (
    <div className={cx(styles.bar, back === undefined && styles.noBack, className)}>
      {typeof back === 'string' ? (
        <Link to={back} className={backClass} aria-label={backLabel ? undefined : ariaLabel} title={ariaLabel}>
          {backContent}
        </Link>
      ) : typeof back === 'function' ? (
        <button type="button" onClick={back} className={backClass} aria-label={backLabel ? undefined : ariaLabel} title={ariaLabel}>
          {backContent}
        </button>
      ) : null}
      <div className={styles.titles}>
        {title ? <TitleTag className={styles.title}>{title}</TitleTag> : null}
        {sub ? <p className={styles.sub}>{sub}</p> : null}
      </div>
      {right ? <div className={styles.right}>{right}</div> : null}
    </div>
  );
}
