// The expanded idea (SPEC 3.5): why it's here (with Change category), the source message
// with "Jump to message", every detail with its source sentence, inline edits with Undo,
// diet warnings, links, votes, and Shortlist / Maybe / Drop. Unreadable screenshots get
// the "Add manually" form instead, which never pre-fills anything.
import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, CircleHelp, ImageOff, MessageSquareText, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { IDEA_CATEGORY_INFO, relativeTime, type Idea, type IdeaCategory, type IdeaPatch, type Message } from '@fairvoyage/shared';
import { useAIInfo } from '../../api/hooks';
import {
  AIBadge,
  Avatar,
  Button,
  Chip,
  ExternalLinkButton,
  NamedIcon,
  Notice,
  Sheet,
  StatusBadge,
  TextField,
  cx,
} from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { DetailEditor, PlaceEditor } from './DetailEditor';
import { CategoryPicker, Highlighted, IdeaStatusChip } from './IdeaBits';
import { VoteControl } from './IdeaCard';
import { DETAIL_KEYS, STATUS_CHOICES, categoryLabel, dietFriendlyTag, extraTags, isPersonReason, placeText, sentenceAround } from './ideaModel';
import type { IdeaActions } from './useIdeaActions';
import { isAIOrganized, useSharedBy } from './useSharedBy';
import styles from './IdeaSheet.module.css';

const TILE_TONES: Record<IdeaCategory, 'primary' | 'amber' | 'green' | 'rose' | 'neutral'> = {
  stay: 'rose',
  food: 'amber',
  sight: 'primary',
  activity: 'green',
  transport: 'neutral',
  other: 'neutral',
};

export interface IdeaSheetProps {
  /** The idea to show; null closes the sheet. */
  ideaId: string | null;
  onClose: () => void;
  actions: IdeaActions;
}

export function IdeaSheet({ ideaId, onClose, actions }: IdeaSheetProps) {
  const { bundle } = useTripContext();
  const live = ideaId ? bundle.ideas.find((idea) => idea.id === ideaId) : undefined;
  // While the sheet slides away (or after someone else removed the idea) keep showing the last version.
  const [last, setLast] = useState<Idea | undefined>(live);
  if (live && live !== last) setLast(live);
  const idea = live ?? (last && last.id === ideaId ? last : undefined) ?? (ideaId ? undefined : last);
  const gone = ideaId !== null && !live;

  if (!idea) {
    return (
      <Sheet open={ideaId !== null} onClose={onClose} title="Idea not found" icon={<CircleHelp aria-hidden />} iconTone="neutral">
        <p className={styles.body}>This idea is no longer in the trip. Someone may have skipped or removed it.</p>
      </Sheet>
    );
  }

  const info = IDEA_CATEGORY_INFO[idea.category];
  const place = placeText(idea);

  if (!idea.readable) {
    return (
      <Sheet
        open={ideaId !== null}
        onClose={onClose}
        title="Add what the screenshot shows"
        description={`${idea.title} · FairVoyage couldn't read it, so nothing is filled in.`}
        icon={<ImageOff aria-hidden />}
        iconTone="neutral"
        size="tall"
        footer={
          <div className={styles.footerStack}>
            <Button type="submit" form="fv-manual-idea" block loading={actions.saving} disabled={gone}>
              Save idea
            </Button>
            <Button
              block
              variant="ghost"
              disabled={gone}
              onClick={() => {
                onClose();
                actions.skip(idea);
              }}
            >
              Skip screenshot
            </Button>
          </div>
        }
      >
        <ManualIdeaForm idea={idea} actions={actions} />
      </Sheet>
    );
  }

  return (
    <Sheet
      open={ideaId !== null}
      onClose={onClose}
      title={idea.title}
      description={[info.singular, place].filter(Boolean).join(' · ')}
      icon={<NamedIcon name={info.icon} aria-hidden />}
      iconTone={TILE_TONES[idea.category]}
      size="tall"
      footer={<StatusButtons idea={idea} actions={actions} disabled={gone} />}
    >
      {gone ? (
        <Notice tone="neutral" role="status">
          This idea was just removed from the trip.
        </Notice>
      ) : null}
      <SharedRow idea={idea} actions={actions} />
      <WhySection idea={idea} actions={actions} />
      <SourceSection idea={idea} onJump={onClose} />
      <DetailsSection idea={idea} actions={actions} />
      <WarningsSection idea={idea} />
      <LinksSection idea={idea} />
    </Sheet>
  );
}

function SharedRow({ idea, actions }: { idea: Idea; actions: IdeaActions }) {
  const shared = useSharedBy(idea);
  return (
    <div className={styles.sharedRow}>
      <div className={styles.sharedBy}>
        {shared.member ? <Avatar member={shared.member} size={32} decorative /> : <Avatar ai size={32} decorative />}
        <p>
          <span className={styles.sharedName}>{shared.name}</span>
          <span className={styles.sharedWhen}>Shared {shared.when}</span>
        </p>
      </div>
      <div className={styles.sharedRight}>
        <IdeaStatusChip status={idea.status} />
        <VoteControl idea={idea} onVote={actions.vote} />
      </div>
    </div>
  );
}

function SectionTitle({ id, children, ai }: { id: string; children: string; ai?: boolean }) {
  return (
    <div className={styles.sectionHead}>
      <h3 id={id} className={styles.sectionTitle}>
        {children}
      </h3>
      {ai ? <AIBadge /> : null}
    </div>
  );
}

function WhySection({ idea, actions }: { idea: Idea; actions: IdeaActions }) {
  const [picking, setPicking] = useState(false);
  const id = `why-${idea.id}`;

  async function choose(category: IdeaCategory) {
    if (category === idea.category) {
      setPicking(false);
      return;
    }
    const saved = await actions.update(idea, { category }, `Moved to ${IDEA_CATEGORY_INFO[category].label}`);
    if (saved) setPicking(false);
  }

  return (
    <section className={styles.section} aria-labelledby={id}>
      <SectionTitle id={id} ai={isAIOrganized(idea) && !isPersonReason(idea.categoryReason)}>
        Why it's here
      </SectionTitle>
      <div className={styles.box}>
        <p className={styles.reason}>{idea.categoryReason}</p>
        {picking ? <CategoryPicker label="Category" value={idea.category} onChange={(category) => void choose(category)} disabled={actions.saving} /> : null}
        <div>
          <Button size="sm" variant={picking ? 'ghost' : 'secondary'} onClick={() => setPicking((open) => !open)} aria-expanded={picking}>
            {picking ? 'Keep it as it is' : 'Change category'}
          </Button>
        </div>
      </div>
    </section>
  );
}

function sourceMessageOf(idea: Idea, messages: readonly Message[]): Message | undefined {
  return idea.source.messageId ? messages.find((message) => message.id === idea.source.messageId) : undefined;
}

function SourceSection({ idea, onJump }: { idea: Idea; onJump: () => void }) {
  const { tripId, bundle, memberById, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const ai = useAIInfo().data;
  const message = sourceMessageOf(idea, bundle.messages);
  const quote = idea.source.quote;
  const id = `source-${idea.id}`;
  const author = message && message.authorId !== 'fairvoyage' && message.authorId !== 'system' ? memberById(message.authorId) : undefined;
  const authorName = message ? (message.authorId === personaId ? 'You' : nameOf(message.authorId)) : undefined;
  const manualBy = idea.source.kind === 'manual' && idea.sharedBy !== 'fairvoyage' ? idea.sharedBy : undefined;
  const basicMode = idea.source.engine === 'rule' && ai !== undefined && (ai.mode === 'anthropic' || ai.mode === 'openai-compatible');
  const kindNote =
    idea.source.kind === 'wish'
      ? `From ${authorName === 'You' ? 'your' : `${authorName ?? 'a member'}'s`} wish`
      : idea.source.kind === 'import'
        ? 'From the imported WhatsApp chat'
        : undefined;

  return (
    <section className={styles.section} aria-labelledby={id}>
      <SectionTitle id={id}>Source</SectionTitle>
      <div className={styles.box}>
        {message ? (
          <>
            <div className={styles.sourceAuthor}>
              {author ? <Avatar member={author} size={24} decorative /> : <Avatar ai size={24} decorative />}
              <span>
                {authorName} · {relativeTime(message.at)}
              </span>
              {kindNote ? (
                <Chip size="sm" variant="neutral">
                  {kindNote}
                </Chip>
              ) : null}
            </div>
            {message.text.trim() ? (
              <blockquote className={styles.quote}>
                <Highlighted text={sentenceAround(message.text, quote)} quote={quote} />
              </blockquote>
            ) : null}
            {message.link ? (
              <div className={styles.preview}>
                <span className={styles.previewSite}>{message.link.site}</span>
                <span className={styles.previewTitle}>
                  <Highlighted text={message.link.title} quote={quote} />
                </span>
                {message.link.priceText ? <span className={styles.previewMeta}>{message.link.priceText}</span> : null}
                {message.link.caption ? <span className={styles.previewMeta}>“{message.link.caption}”</span> : null}
              </div>
            ) : null}
            {message.attachments?.map((attachment) => (
              <p key={attachment.id} className={styles.attachment}>
                <ImageOff aria-hidden />
                {attachment.name}
                {attachment.readable ? '' : " · couldn't be read"}
              </p>
            ))}
            <Link className={styles.jump} to={`${paths.chat(tripId)}?message=${encodeURIComponent(message.id)}`} onClick={onJump}>
              <MessageSquareText aria-hidden />
              Jump to message
              <ArrowRight aria-hidden />
            </Link>
          </>
        ) : manualBy ? (
          <>
            <div className={styles.sourceAuthor}>
              {memberById(manualBy) ? <Avatar member={memberById(manualBy)} size={24} decorative /> : null}
              <span>Added by {manualBy === personaId ? 'you' : nameOf(manualBy)} in Ideas</span>
            </div>
            {quote ? <blockquote className={styles.quote}>“{quote}”</blockquote> : null}
          </>
        ) : (
          <p className={styles.reason}>{quote ? `“${quote}”` : 'No source message.'}</p>
        )}
      </div>
      {basicMode ? (
        <Notice tone="neutral" title="Basic mode used">
          FairVoyage's built-in rules sorted this idea, not the live AI. That happens when the live AI is slow or not available, or when the idea came in before it was switched on.
        </Notice>
      ) : null}
    </section>
  );
}

function DetailsSection({ idea, actions }: { idea: Idea; actions: IdeaActions }) {
  const { bundle } = useTripContext();
  const message = sourceMessageOf(idea, bundle.messages);
  const id = `details-${idea.id}`;
  const save = (patch: IdeaPatch, text: string) => actions.update(idea, patch, text);
  return (
    <section className={styles.section} aria-labelledby={id}>
      <SectionTitle id={id}>Details</SectionTitle>
      <div className={cx(styles.box, styles.details)}>
        <PlaceEditor key={`${idea.id}-place`} idea={idea} onSave={save} saving={actions.saving} />
        {DETAIL_KEYS.map((key) => (
          <DetailEditor key={`${idea.id}-${key}`} idea={idea} detailKey={key} sourceMessage={message} onSave={save} saving={actions.saving} />
        ))}
      </div>
      <p className={styles.hint}>Prices are estimates until someone checks them. Always check before booking.</p>
    </section>
  );
}

function WarningsSection({ idea }: { idea: Idea }) {
  const { bundle } = useTripContext();
  const id = `warnings-${idea.id}`;
  const isFood = idea.category === 'food';
  const groupHasDiets = bundle.wishes.some((wish) => wish.type === 'diet' && wish.status !== 'dismissed');
  const dietTag = dietFriendlyTag(idea);
  const tags = extraTags(idea);
  if (idea.warnings.length === 0 && !(isFood && groupHasDiets) && tags.length === 0) return null;

  return (
    <section className={styles.section} aria-labelledby={id}>
      <SectionTitle id={id} ai={idea.warnings.length > 0}>
        {idea.warnings.length > 0 || isFood ? 'Warnings' : 'Tags'}
      </SectionTitle>
      {idea.warnings.map((warning) => (
        <div key={warning.text} className={styles.warning}>
          <TriangleAlert aria-hidden />
          <div className={styles.warningBody}>
            <p>{warning.text}</p>
            <div className={styles.warningMeta}>
              <StatusBadge status={warning.certainty} />
              {idea.source.quote ? <span>Based on “{idea.source.quote}”</span> : null}
            </div>
          </div>
        </div>
      ))}
      {idea.warnings.length === 0 && isFood && groupHasDiets ? (
        dietTag ? (
          <p className={styles.dietOk}>
            <Check aria-hidden />
            Tagged {dietTag} in the chat. Check the menu anyway.
          </p>
        ) : (
          <p className={styles.dietUnknown}>
            <CircleHelp aria-hidden />
            Diet fit: not known. Check the menu before you go.
          </p>
        )
      ) : null}
      {tags.length > 0 ? (
        <div className={styles.tags}>
          {tags.map((tag) => (
            <Chip key={tag} size="sm" variant="neutral">
              {tag}
            </Chip>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function LinksSection({ idea }: { idea: Idea }) {
  if (idea.links.length === 0) return null;
  const id = `links-${idea.id}`;
  return (
    <section className={styles.section} aria-labelledby={id}>
      <SectionTitle id={id}>Links</SectionTitle>
      <div className={styles.links}>
        {idea.links.map((link) => (
          <ExternalLinkButton key={`${link.kind}-${link.url}`} href={link.url}>
            {link.label}
          </ExternalLinkButton>
        ))}
      </div>
    </section>
  );
}

function StatusButtons({ idea, actions, disabled }: { idea: Idea; actions: IdeaActions; disabled: boolean }) {
  return (
    <div className={styles.statusRow} role="group" aria-label="Decide on this idea">
      {STATUS_CHOICES.map((choice) => {
        const active = idea.status === choice.status;
        return (
          <Button
            key={choice.status}
            block
            variant={active ? 'primary' : 'secondary'}
            aria-pressed={active}
            disabled={disabled}
            onClick={() =>
              void actions.update(
                idea,
                { status: active ? 'new' : choice.status },
                active ? `${idea.title} is undecided again` : `${choice.verb}: ${idea.title}`,
              )
            }
          >
            {choice.label}
          </Button>
        );
      })}
    </div>
  );
}

/** "Add manually" for an unreadable screenshot: the person types what it shows. */
function ManualIdeaForm({ idea, actions }: { idea: Idea; actions: IdeaActions }) {
  const shared = useSharedBy(idea);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<IdeaCategory>();
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [error, setError] = useState<string>();

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = title.trim();
    if (!name) {
      setError('Write what the screenshot shows, for example a place name.');
      return;
    }
    const patch: IdeaPatch = { title: name };
    if (category) patch.category = category;
    if (city.trim()) patch.city = city.trim();
    if (area.trim()) patch.area = area.trim();
    void actions.update(idea, patch, `Added ${name}${category ? ` to ${IDEA_CATEGORY_INFO[category].label}` : ''}`);
  }

  return (
    <form id="fv-manual-idea" className={styles.manual} onSubmit={submit} noValidate>
      <p className={styles.body}>
        {shared.name} shared {idea.title} {shared.when}. If you know what it shows, add it here. Price and hours can be added afterwards.
      </p>
      <TextField
        label="What it shows"
        placeholder="e.g. Arashiyama bamboo grove"
        autoComplete="off"
        maxLength={120}
        value={title}
        error={error}
        onChange={(event) => {
          setTitle(event.target.value);
          setError(undefined);
        }}
      />
      <div className={styles.field}>
        <span className={styles.fieldLabel} aria-hidden>
          Category
        </span>
        <CategoryPicker label="Category" value={category} onChange={setCategory} />
        <span className={styles.hint}>{category ? categoryLabel(category) : 'Other, until you pick one'}</span>
      </div>
      <div className={styles.twoFields}>
        <TextField label="City" placeholder="e.g. Kyoto" maxLength={60} value={city} onChange={(event) => setCity(event.target.value)} />
        <TextField label="Area" placeholder="optional" maxLength={60} value={area} onChange={(event) => setArea(event.target.value)} />
      </div>
    </form>
  );
}
