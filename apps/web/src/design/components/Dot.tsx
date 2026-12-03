import type { CSSProperties } from 'react';
import { cx } from '../cx';
import styles from './Dot.module.css';

export type DotTone = 'primary' | 'amber' | 'green' | 'rose' | 'neutral';

export interface DotProps {
  /** Colour of the dot (amber for open conflicts, primary for "new"). */
  tone?: DotTone;
  /** Any CSS colour instead of a tone (e.g. a city colour). */
  color?: string;
  /** Diameter in px (default 8). */
  size?: number;
  /** Text for assistive tech; without it the dot is decorative. */
  label?: string;
  className?: string;
}

/** A small coloured dot (conflict rows, city markers, "new" markers). Pair it with text. */
export function Dot({ tone = 'primary', color, size = 8, label, className }: DotProps) {
  const style = { '--dot-size': `${size}px`, ...(color ? { '--dot-color': color } : {}) } as CSSProperties;
  return (
    <span
      className={cx(styles.dot, styles[tone], className)}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}

export interface CountBadgeProps {
  count: number;
  /** Accessible text, e.g. "2 unread messages". */
  label: string;
  tone?: 'primary' | 'amber';
  className?: string;
}

/** A round count bubble, e.g. unread messages in the trips list. Hidden when the count is 0. */
export function CountBadge({ count, label, tone = 'primary', className }: CountBadgeProps) {
  if (count <= 0) return null;
  return (
    <span className={cx(styles.count, styles[`count-${tone}`], className)}>
      <span aria-hidden>{count > 99 ? '99+' : count}</span>
      <span className="fv-sr-only">{label}</span>
    </span>
  );
}
