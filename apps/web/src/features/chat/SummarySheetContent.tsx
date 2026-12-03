// "What FairVoyage picked up": open conflicts (design screen 05) and every wish,
// grouped by person, with the same legend as Decide (SPEC 3.4 and 3.6).
import { EyeOff, History, Lock } from 'lucide-react';
import type { Conflict, Member, TripBundle, Wish } from '@fairvoyage/shared';
import { Avatar, Chip, Dot, InsetRow } from '../../design/components';
import { paths } from '../../paths';
import { wishesByMember } from './chatModel';
import styles from './ChatSheet.module.css';

export interface SummaryContentProps {
  bundle: TripBundle;
  personaId: string;
  conflicts: Conflict[];
  memberById: (id: string) => Member | undefined;
  onWish: (wish: Wish) => void;
}

export function SummaryContent({ bundle, personaId, conflicts, memberById, onWish }: SummaryContentProps) {
  const groups = wishesByMember(bundle, personaId);
  const names = (ids: string[]) => ids.map((id) => memberById(id)?.name ?? 'Someone').join(' · ');

  return (
    <div className={styles.content}>
      {conflicts.length > 0 ? (
        <ul className={styles.conflicts} aria-label="To sort out">
          {conflicts.map((conflict) => (
            <li key={conflict.id}>
              <InsetRow
                leading={<Dot tone="amber" />}
                title={conflict.title}
                meta={conflict.status === 'flagged' ? `Flagged · ${names(conflict.memberIds)}` : names(conflict.memberIds)}
                to={paths.conflict(bundle.trip.id, conflict.id)}
                aria-label={`${conflict.title}, ${names(conflict.memberIds)}${conflict.status === 'flagged' ? ', flagged' : ''}`}
              />
            </li>
          ))}
        </ul>
      ) : null}

      {conflicts.length > 0 ? <h3 className={styles.subheading}>What FairVoyage picked up</h3> : null}
      {groups.length === 0 ? (
        <p className={styles.empty}>Nothing yet. Wishes like budgets, dates and must-dos show up here as people mention them in the chat.</p>
      ) : (
        <ul className={styles.people}>
          {groups.map((group) => {
            const member = memberById(group.memberId);
            const isMe = group.memberId === personaId;
            return (
              <li key={group.memberId} className={styles.person}>
                <p className={styles.personName}>
                  <Avatar member={member} size={24} decorative />
                  {member?.name ?? 'Someone'}
                  {isMe ? <span className={styles.you}> (you)</span> : null}
                </p>
                <div className={styles.personChips}>
                  {group.wishes.map((wish) => (
                    <WishChip key={wish.id} wish={wish} isMine={isMe} ownerName={member?.name ?? 'its owner'} onClick={() => onWish(wish)} />
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className={styles.legend}>
        <span>
          <Lock aria-hidden /> hard limit
        </span>
        <span>
          <History aria-hidden /> remembered from profile
        </span>
        <span>
          <span className={styles.legendDashed} aria-hidden /> suggested from chat
        </span>
        <span>
          <EyeOff aria-hidden /> private
        </span>
      </p>
    </div>
  );
}

function WishChip({ wish, isMine, ownerName, onClick }: { wish: Wish; isMine: boolean; ownerName: string; onClick: () => void }) {
  const hidden = wish.visibility === 'private' && !isMine;
  const suggested = wish.status === 'suggested';
  const icon = hidden || wish.visibility === 'private' ? (
    <EyeOff aria-hidden />
  ) : wish.source.kind === 'profile' ? (
    <History aria-hidden />
  ) : wish.strength === 'hard' ? (
    <Lock aria-hidden />
  ) : undefined;
  const variant = hidden ? 'private' : suggested ? 'dashed' : wish.strength === 'hard' ? 'amber' : 'primary';
  const trailing = suggested && !hidden ? (isMine ? 'Confirm?' : `awaiting ${ownerName}`) : undefined;
  const description = [
    wish.label,
    wish.strength === 'hard' ? 'hard limit' : undefined,
    wish.source.kind === 'profile' ? 'remembered from profile' : undefined,
    suggested ? (isMine ? 'suggested from chat, tap to confirm' : `suggested from chat, awaiting ${ownerName}`) : undefined,
    wish.visibility === 'private' ? 'private' : undefined,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Chip size="sm" variant={variant} icon={icon} ai={!icon && wish.source.kind !== 'manual'} trailing={trailing} onClick={onClick} aria-label={description}>
      {wish.label}
    </Chip>
  );
}
