import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { cx } from '../cx';
import styles from './ExternalLinkButton.module.css';

/** Only http(s) links are opened; chat content is untrusted. */
export function isSafeExternalUrl(href: string | undefined): href is string {
  if (!href) return false;
  try {
    const url = new URL(href);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ExternalLinkButtonProps {
  href: string;
  /** Visible label: "Booking.com", "Maps", "Tickets", "Open". */
  children: ReactNode;
  /** sm 28px or md 34px (default). */
  size?: 'sm' | 'md';
  className?: string;
}

/** "Booking.com ↗": opens another site in a new tab (target=_blank, rel=noopener noreferrer). */
export function ExternalLinkButton({ href, children, size = 'md', className }: ExternalLinkButtonProps) {
  const classes = cx(styles.link, styles[size], className);
  if (!isSafeExternalUrl(href)) {
    return (
      <span className={cx(classes, styles.disabled)} aria-disabled="true" title="This link can't be opened">
        {children}
      </span>
    );
  }
  return (
    <a className={classes} href={href} target="_blank" rel="noopener noreferrer">
      <span>{children}</span>
      <ArrowUpRight className={styles.icon} aria-hidden />
      <span className="fv-sr-only"> (opens in a new tab)</span>
    </a>
  );
}
