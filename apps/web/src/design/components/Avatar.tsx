import type { CSSProperties } from 'react';
import { Sparkles } from 'lucide-react';
import { initialOf, memberPalette, type MemberColor } from '@fairvoyage/shared';
import { cx } from '../cx';
import styles from './Avatar.module.css';

/** Anything with a name and (optionally) a colour: a Member, or a trip for its colour tile. */
export interface AvatarSubject {
  name: string;
  initial?: string;
  color?: MemberColor;
  shade?: 'alt';
}

export type AvatarSize = 24 | 32 | 40 | 48 | 56;

export interface AvatarProps {
  /** The member (or trip) to draw. Leave out together with `ai` for the FairVoyage sparkle avatar. */
  member?: AvatarSubject | null;
  /** FairVoyage's own avatar (sparkle on indigo tint) for AI messages. */
  ai?: boolean;
  /** 24, 32 (default), 40, 48 or 56 px. */
  size?: AvatarSize;
  /** circle (people, default) or rounded square (trip tiles in the trips list). */
  shape?: 'circle' | 'rounded';
  /** White ring, used when avatars overlap in an AvatarStack. */
  ring?: boolean;
  /** Hide from assistive tech when the name is already written next to the avatar. */
  decorative?: boolean;
  /** Accessible name override (default: the member's name, or "FairVoyage"). */
  label?: string;
  className?: string;
}

/** Initial on the member's colour (SPEC section 4 member colours). */
export function Avatar({ member, ai = false, size = 32, shape = 'circle', ring = false, decorative = false, label, className }: AvatarProps) {
  const isAI = ai || !member;
  const palette = !isAI && member?.color ? memberPalette({ color: member.color, shade: member.shade }) : undefined;
  const style = {
    '--avatar-size': `${size}px`,
    ...(palette ? { '--avatar-bg': palette.bg, '--avatar-ink': palette.ink } : {}),
  } as CSSProperties;
  const name = label ?? (isAI ? 'FairVoyage' : member?.name ?? '');
  const a11y = decorative ? { 'aria-hidden': true as const } : { role: 'img' as const, 'aria-label': name };

  return (
    <span
      className={cx(styles.avatar, styles[shape], isAI && styles.ai, !isAI && !palette && styles.neutral, ring && styles.ring, className)}
      style={style}
      {...a11y}
    >
      {isAI ? <Sparkles aria-hidden className={styles.sparkle} /> : (member?.initial || initialOf(member?.name ?? '') || '?')}
    </span>
  );
}
