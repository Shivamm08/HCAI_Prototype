// "Wishes, per member" (SPEC 3.6, design screen 06), transparent by default.
import { useState } from 'react';
import { EyeOff, History, Lock, Scale, Sparkles } from 'lucide-react';
import type { Wish } from '@fairvoyage/shared';
import { Avatar, Button, Card, Chip, SectionHeader } from '../../design/components';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { privateChipLabel, sectionId, wishAriaLabel, wishLook, wishRows } from './decideModel';
import { MyWishesSheet, WishInfoSheet } from './WishSheets';
import styles from './Decide.module.css';

export function WishesSection() {
  const { bundle, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const rows = wishRows(bundle, personaId);
  // The persona's own wishes open the Edit sheet (optionally at one wish); other people's open a read-only sheet.
  const [mine, setMine] = useState<{ open: boolean; focusId?: string }>({ open: false });
  const [viewing, setViewing] = useState<{ open: boolean; wish?: Wish }>({ open: false });

  const openWish = (wish: Wish) => {
    if (wish.memberId === personaId) setMine({ open: true, focusId: wish.id });
    else setViewing({ open: true, wish });
  };

  return (
    <section id={sectionId('wishes')} tabIndex={-1} className={styles.section} aria-labelledby="decide-wishes-title">
      <SectionHeader id="decide-wishes-title" variant="title" title="Wishes" sub="From this chat, plus what FairVoyage remembers." />
      <Card as="ul" padding="none" className={styles.wishCard}>
        {rows.map((row) => (
          <li key={row.member.id} className={styles.wishRow}>
            <Avatar member={row.member} size={40} decorative />
            <div className={styles.wishMain}>
              <p className={styles.wishName}>
                {row.member.name}
                {row.isMe ? <span className={styles.you}> (you)</span> : null}
              </p>
              {row.wishes.length === 0 && row.privateCount === 0 ? (
                <p className="fv-meta">{row.isMe ? 'No wishes yet. Add what matters to you.' : 'No wishes yet'}</p>
              ) : (
                <ul className={styles.chips} aria-label={`${row.isMe ? 'Your' : `${row.member.name}'s`} wishes`}>
                  {row.wishes.map((wish) => (
                    <li key={wish.id}>
                      <WishChip wish={wish} ownerName={row.member.name} isMe={row.isMe} onOpen={() => openWish(wish)} />
                    </li>
                  ))}
                  {row.privateCount > 0 ? (
                    <li>
                      <Chip variant="private" aria-label={`${row.member.name} keeps ${privateChipLabel(row.privateCount)}`}>
                        {privateChipLabel(row.privateCount)}
                      </Chip>
                    </li>
                  ) : null}
                </ul>
              )}
            </div>
            {row.isMe ? (
              <Button variant="ghost" size="sm" className={styles.editButton} onClick={() => setMine({ open: true })} aria-label="Edit your wishes">
                Edit
              </Button>
            ) : null}
          </li>
        ))}
      </Card>

      <ul className={styles.legend} aria-label="What the chips mean">
        <li>
          <Lock aria-hidden className={styles.legendHard} /> Hard limit
        </li>
        <li>
          <History aria-hidden className={styles.legendRemembered} /> Remembered from past trips
        </li>
        <li>
          <span className={styles.legendDotted} aria-hidden>
            <Sparkles />
          </span>
          Dotted: suggested from chat
        </li>
        <li>
          <EyeOff aria-hidden /> Private: only its owner sees it
        </li>
      </ul>

      <p className={styles.fairnessNote}>
        <Scale aria-hidden />
        <span>Everyone's wishes count equally. Hard limits are never broken without the person agreeing.</span>
      </p>

      <MyWishesSheet open={mine.open} focusId={mine.focusId} onClose={() => setMine((state) => ({ ...state, open: false }))} />
      <WishInfoSheet
        open={viewing.open}
        wish={viewing.wish}
        ownerName={viewing.wish ? nameOf(viewing.wish.memberId) : ''}
        onClose={() => setViewing((state) => ({ ...state, open: false }))}
      />
    </section>
  );
}

interface WishChipProps {
  wish: Wish;
  ownerName: string;
  isMe: boolean;
  onOpen: () => void;
}

/** Lock + amber for hard limits, history for remembered, dotted for suggested ("awaiting Mia"). */
function WishChip({ wish, ownerName, isMe, onOpen }: WishChipProps) {
  const look = wishLook(wish);
  const privateMark = wish.visibility === 'private' ? <EyeOff aria-hidden className={styles.privateMark} /> : null;
  const label = wishAriaLabel(wish, isMe ? 'You' : ownerName);
  if (look === 'suggested') {
    return (
      <Chip
        variant="dashed"
        ai
        icon={wish.strength === 'hard' ? <Lock aria-hidden /> : undefined}
        trailing={
          <>
            {privateMark}
            {isMe ? 'Confirm?' : `awaiting ${ownerName}`}
          </>
        }
        onClick={onOpen}
        aria-label={`${label}. ${isMe ? 'Open to confirm, edit or dismiss' : 'Show details'}`}
      >
        {wish.label}
      </Chip>
    );
  }
  return (
    <Chip
      variant={look === 'hard' ? 'amber' : look === 'remembered' ? 'primary' : 'neutral'}
      icon={look === 'hard' ? <Lock aria-hidden /> : look === 'remembered' ? <History aria-hidden /> : undefined}
      trailing={privateMark}
      onClick={onOpen}
      aria-label={`${label}. ${isMe ? 'Edit' : 'Show details'}`}
    >
      {wish.label}
    </Chip>
  );
}
