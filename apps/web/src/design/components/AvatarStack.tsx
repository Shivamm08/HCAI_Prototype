import type { CSSProperties } from 'react';
import { listNames } from '@fairvoyage/shared';
import { cx } from '../cx';
import { Avatar, type AvatarSize, type AvatarSubject } from './Avatar';
import styles from './AvatarStack.module.css';

export interface AvatarStackProps {
  members: AvatarSubject[];
  /** 24, 32 (default) or 40 px. */
  size?: Extract<AvatarSize, 24 | 32 | 40>;
  /** At most this many avatars; the rest becomes "+n" (default 4). */
  max?: number;
  /** Accessible label (default "Alex, Sarah, Ken and Mia"). */
  label?: string;
  className?: string;
}

/** Overlapping avatars, e.g. the trip members in the top bar. */
export function AvatarStack({ members, size = 32, max = 4, label, className }: AvatarStackProps) {
  const shown = members.length > max ? members.slice(0, max - 1) : members;
  const hidden = members.length - shown.length;
  const name = label ?? listNames(members.map((member) => member.name));

  return (
    <span className={cx(styles.stack, className)} role="img" aria-label={name} style={{ '--stack-size': `${size}px` } as CSSProperties}>
      {shown.map((member, index) => (
        <Avatar key={`${member.name}-${index}`} member={member} size={size} ring decorative className={styles.item} />
      ))}
      {hidden > 0 ? (
        <span className={cx(styles.item, styles.more)} aria-hidden>
          +{hidden}
        </span>
      ) : null}
    </span>
  );
}
