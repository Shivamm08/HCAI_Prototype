import type { CSSProperties } from 'react';
import { cx } from '../cx';
import styles from './FairnessRing.module.css';

export interface FairnessRingProps {
  /** Score from 0 to 100. */
  value: number;
  /** Diameter in px (default 120). */
  size?: number;
  /** Ring thickness in px (default 14). */
  thickness?: number;
  /** Prefix "≈" to show the score is approximate (default true; no false precision). */
  approx?: boolean;
  /** Small caption inside the ring under the number, e.g. "fair". */
  caption?: string;
  /** Accessible label (default "About 90% group fairness"). */
  label?: string;
  className?: string;
}

/** SVG ring for the group fairness score (design screen 09). */
export function FairnessRing({ value, size = 120, thickness = 14, approx = true, caption, label, className }: FairnessRingProps) {
  const score = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - score / 100);
  const center = size / 2;
  const accessibleLabel = label ?? `${approx ? 'About ' : ''}${score}% group fairness`;

  return (
    <div className={cx(styles.ring, className)} style={{ width: size, height: size }} role="img" aria-label={accessibleLabel}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle className={styles.track} cx={center} cy={center} r={radius} strokeWidth={thickness} fill="none" />
        <circle
          className={styles.value}
          cx={center}
          cy={center}
          r={radius}
          strokeWidth={thickness}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${center} ${center})`}
          style={{ '--ring-empty': `${circumference}px` } as CSSProperties}
        />
      </svg>
      <span className={styles.label} aria-hidden style={{ fontSize: Math.round(size * 0.24) }}>
        <span className={styles.number}>
          {approx ? <span className={styles.approx}>≈</span> : null}
          {score}%
        </span>
        {caption ? <span className={styles.caption}>{caption}</span> : null}
      </span>
    </div>
  );
}
