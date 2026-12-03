import { CERTAINTY_INFO, type Certainty } from '@fairvoyage/shared';
import { cx } from '../cx';
import { NamedIcon } from '../icons';
import styles from './StatusBadge.module.css';

export interface StatusBadgeProps {
  /** extracted (stated in the source), estimated (inferred), notFound, verified (confirmed by a person). */
  status: Certainty;
  /** sm for detail rows (default), md for headings. */
  size?: 'sm' | 'md';
  /** Show the plain-language hint as a tooltip (default true). */
  showHint?: boolean;
  className?: string;
}

/** Certainty of a detail, always as icon plus text (never colour alone). SPEC principle 4. */
export function StatusBadge({ status, size = 'sm', showHint = true, className }: StatusBadgeProps) {
  const info = CERTAINTY_INFO[status];
  return (
    <span className={cx(styles.badge, styles[status], styles[size], className)} title={showHint ? info.hint : undefined}>
      <NamedIcon name={info.icon} className={styles.icon} aria-hidden />
      <span>{info.label}</span>
    </span>
  );
}
