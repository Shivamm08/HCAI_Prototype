import type { CSSProperties, ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { cx } from '../cx';
import styles from './Skeleton.module.css';

export interface SkeletonProps {
  /** CSS width (default 100%). */
  width?: number | string;
  /** CSS height (default 14px, a line of text). */
  height?: number | string;
  /** CSS border radius (default 8px). */
  radius?: number | string;
  /** A circle of `height` (avatars). */
  circle?: boolean;
  className?: string;
}

/** Grey placeholder block with a soft shimmer, shown while data loads. Hidden from assistive tech. */
export function Skeleton({ width = '100%', height = 14, radius = 8, circle = false, className }: SkeletonProps) {
  const style: CSSProperties = circle ? { width: height, height, borderRadius: 999 } : { width, height, borderRadius: radius };
  return <span className={cx(styles.skeleton, className)} style={style} aria-hidden />;
}

/** A few text lines; the last one is shorter. */
export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <span className={cx(styles.lines, className)} aria-hidden>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} width={index === lines - 1 && lines > 1 ? '60%' : '100%'} />
      ))}
    </span>
  );
}

export interface ShimmerProps {
  /** Text such as "FairVoyage is reading…". */
  children: ReactNode;
  /** Leading icon (default: sparkle). Pass null for none. */
  icon?: ReactNode;
  className?: string;
}

/** Animated "working" text for AI activity, announced politely to screen readers. */
export function Shimmer({ children, icon, className }: ShimmerProps) {
  const leading = icon === undefined ? <Sparkles aria-hidden /> : icon;
  return (
    <span className={cx(styles.shimmer, className)} role="status" aria-live="polite">
      {leading ? <span className={styles.shimmerIcon}>{leading}</span> : null}
      <span className={styles.shimmerText}>{children}</span>
    </span>
  );
}
