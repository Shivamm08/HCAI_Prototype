import type { ReactNode, Ref } from 'react';
import { cx } from '../design/cx';
import styles from './Screen.module.css';

export interface ScreenProps {
  /** Fixed content above the scrolling area, usually a TopBar. */
  header?: ReactNode;
  /** Fixed content below the scrolling area: main buttons or the chat composer. */
  footer?: ReactNode;
  /** The scrolling page content. */
  children: ReactNode;
  /** No side padding (for full-bleed content such as the chat). */
  flush?: boolean;
  /** Ref to the scrolling element (the chat uses it to stay at the newest message). */
  scrollRef?: Ref<HTMLElement>;
  /** Accessible name of the main region. */
  label?: string;
  className?: string;
  bodyClassName?: string;
  footerClassName?: string;
}

/**
 * One screen of the app: optional fixed header, a scrolling <main> and an optional fixed footer.
 * Inside TripLayout the trip header is already there, so tab pages usually pass only children and footer.
 */
export function Screen({ header, footer, children, flush = false, scrollRef, label, className, bodyClassName, footerClassName }: ScreenProps) {
  return (
    <div className={cx(styles.screen, className)}>
      {header ? <div className={styles.header}>{header}</div> : null}
      <main ref={scrollRef} className={cx(styles.body, flush && styles.flush, bodyClassName)} aria-label={label}>
        {children}
      </main>
      {footer ? <div className={cx(styles.footer, footerClassName)}>{footer}</div> : null}
    </div>
  );
}
