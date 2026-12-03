// The compact idea card of SPEC 3.5: category tile, title and place, who shared it,
// up to three details with their certainty, votes, status and external links.
// The whole card opens the idea sheet; the vote, links and AI badge stay separate controls.
import { useId } from 'react';
import { ImageOff, MapPin, PencilLine, ThumbsUp, TriangleAlert } from 'lucide-react';
import { plural, type Idea, type Member } from '@fairvoyage/shared';
import { AIBadge, Avatar, AvatarStack, Button, Card, Chip, ExternalLinkButton, StatusBadge, cx } from '../../design/components';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { CategoryTile, IdeaStatusChip, NewMark } from './IdeaBits';
import { DETAIL_KEYS, DETAIL_LABELS, capitalize, detailStatus, detailText, dietFriendlyTag, placeText } from './ideaModel';
import { isAIOrganized, useSharedBy } from './useSharedBy';
import styles from './IdeaCard.module.css';

export interface IdeaCardProps {
  idea: Idea;
  isNew: boolean;
  onOpen: (ideaId: string) => void;
  onVote: (idea: Idea, on: boolean) => void;
}

export function IdeaCard({ idea, isNew, onOpen, onVote }: IdeaCardProps) {
  const titleId = useId();
  const place = placeText(idea);
  const warning = idea.warnings[0];
  const dietTag = dietFriendlyTag(idea);

  return (
    <Card as="article" padding="none" className={cx(styles.card, idea.status === 'dropped' && styles.dropped)} aria-labelledby={titleId}>
      <div className={styles.head}>
        <CategoryTile category={idea.category} />
        <div className={styles.titles}>
          <h3 id={titleId} className={styles.title}>
            <button type="button" className={styles.open} onClick={() => onOpen(idea.id)}>
              {idea.title}
            </button>
          </h3>
          {place ? (
            <p className={styles.place}>
              <MapPin aria-hidden />
              {place}
            </p>
          ) : null}
        </div>
        <IdeaStatusChip status={idea.status} />
      </div>

      <SharedByLine idea={idea} isNew={isNew} />

      <dl className={styles.details}>
        {DETAIL_KEYS.map((key) => {
          const text = detailText(idea, key);
          return (
            <div key={key} className={styles.detail}>
              <dt>{DETAIL_LABELS[key]}</dt>
              <dd className={cx(!text && styles.missing)}>{text ?? <span aria-hidden>–</span>}</dd>
              <StatusBadge status={detailStatus(idea, key)} />
            </div>
          );
        })}
      </dl>

      {warning ? (
        <p className={styles.warning}>
          <TriangleAlert aria-hidden />
          <span>{warning.text}</span>
        </p>
      ) : null}
      {!warning && dietTag ? (
        <div className={styles.tags}>
          <Chip variant="green" size="sm">
            {`${capitalize(dietTag)} ✓`}
          </Chip>
        </div>
      ) : null}

      <div className={styles.foot}>
        <VoteControl idea={idea} onVote={onVote} />
        {idea.links.length > 0 ? (
          <div className={styles.links}>
            {idea.links.map((link) => (
              <ExternalLinkButton key={`${link.kind}-${link.url}`} href={link.url} size="sm" className={styles.raised}>
                {link.label}
              </ExternalLinkButton>
            ))}
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function SharedByLine({ idea, isNew }: { idea: Idea; isNew: boolean }) {
  const shared = useSharedBy(idea);
  return (
    <div className={styles.shared}>
      {shared.member ? <Avatar member={shared.member} size={24} decorative /> : <Avatar ai size={24} decorative />}
      <span className={styles.sharedText}>
        {shared.name} · {shared.when}
      </span>
      {isNew ? <NewMark /> : null}
      {isAIOrganized(idea) ? <AIBadge className={cx(styles.raised, styles.ai)} /> : null}
    </div>
  );
}

/** Thumbs-up toggle for the persona, with the voters' avatars. */
export function VoteControl({ idea, onVote, size = 'sm' }: { idea: Idea; onVote: (idea: Idea, on: boolean) => void; size?: 'sm' | 'md' }) {
  const { memberById } = useTripContext();
  const { personaId } = usePersona();
  const voted = idea.votes.includes(personaId);
  const voters = idea.votes.map((id) => memberById(id)).filter((member): member is Member => member !== undefined);
  const names = voters.map((member) => (member.id === personaId ? 'you' : member.name));

  return (
    <div className={styles.votes}>
      <button
        type="button"
        className={cx(styles.vote, styles[`vote-${size}`], voted && styles.voted, styles.raised)}
        aria-pressed={voted}
        aria-label={`Vote for ${idea.title}, ${plural(idea.votes.length, 'vote')}`}
        onClick={() => onVote(idea, !voted)}
      >
        <ThumbsUp aria-hidden />
        <span className="fv-num">{idea.votes.length}</span>
      </button>
      {voters.length > 0 ? <AvatarStack members={voters} size={24} max={3} label={`Voted: ${names.join(', ')}`} className={styles.voters} /> : null}
    </div>
  );
}

export interface UnreadableCardProps {
  idea: Idea;
  onAddManually: (ideaId: string) => void;
  onSkip: (idea: Idea) => void;
  skipping?: boolean;
}

/** "Couldn't read this screenshot (IMG_2041.jpg from Mia)": Add manually or Skip. Nothing is invented. */
export function UnreadableCard({ idea, onAddManually, onSkip }: UnreadableCardProps) {
  const shared = useSharedBy(idea);
  const titleId = useId();
  return (
    <Card as="article" padding="none" className={cx(styles.card, styles.unreadable)} aria-labelledby={titleId}>
      <div className={styles.head}>
        <span className={styles.unreadableTile} aria-hidden>
          <ImageOff />
        </span>
        <div className={styles.titles}>
          <h3 id={titleId} className={styles.titleText}>
            Couldn't read this screenshot
          </h3>
          <p className={styles.unreadableMeta}>
            {idea.title} from {shared.name} · {shared.when}
          </p>
        </div>
      </div>
      <p className={styles.unreadableNote}>FairVoyage doesn't guess what's in it. Add what it shows, or skip it.</p>
      <div className={styles.unreadableActions}>
        <Button size="sm" variant="secondary" icon={<PencilLine aria-hidden />} onClick={() => onAddManually(idea.id)}>
          Add manually
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onSkip(idea)}>
          Skip
        </Button>
      </div>
    </Card>
  );
}
