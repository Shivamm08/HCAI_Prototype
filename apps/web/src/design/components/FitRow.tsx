import { Check, Contrast, X } from 'lucide-react';
import { FIT_INFO, type Fit, type Member, type MemberId } from '@fairvoyage/shared';
import { cx } from '../cx';
import { Avatar } from './Avatar';
import styles from './FitRow.module.css';

const FIT_ICONS = { fits: Check, partly: Contrast, no: X } as const;

export interface FitRowProps {
  /** Fit per member id (Suggestion.fits). */
  fits: Record<MemberId, Fit>;
  /** Members to show, in this order; members without a fit are skipped. */
  members: Member[];
  /** The current persona is written as "You". */
  meId?: MemberId;
  /** Accessible name of the list (default "Who this fits"). */
  label?: string;
  className?: string;
}

/** Per-member fit: avatar, name, and an icon plus text (fits / partly / doesn't fit). */
export function FitRow({ fits, members, meId, label = 'Who this fits', className }: FitRowProps) {
  const shown = members.filter((member) => fits[member.id] !== undefined);
  if (shown.length === 0) return null;
  return (
    <ul className={cx(styles.row, className)} aria-label={label}>
      {shown.map((member) => {
        const fit = fits[member.id] as Fit;
        const Icon = FIT_ICONS[fit];
        const name = member.id === meId ? 'You' : member.name;
        return (
          <li key={member.id} className={cx(styles.item, styles[fit])}>
            <Avatar member={member} size={24} decorative />
            <span className={styles.name}>{name}</span>
            <span className={styles.fit}>
              <Icon className={styles.icon} aria-hidden />
              <span>{FIT_INFO[fit].label.toLowerCase()}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
