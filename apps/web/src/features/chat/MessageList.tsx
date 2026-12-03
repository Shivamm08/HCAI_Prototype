// The group chat's messages: bubbles, link previews, unreadable attachments,
// FairVoyage's AI messages, grey system lines and the AI chips under messages.
import { memo, type ReactNode } from 'react';
import { BotOff, CircleAlert, ExternalLink, FileDiff, ImageOff, Image as ImageIcon, Link2 } from 'lucide-react';
import { IDEA_CATEGORY_INFO, type LinkPreview, type Member, type Message } from '@fairvoyage/shared';
import { AIBadge, Avatar, ButtonLink, Chip, NamedIcon, Shimmer, cx, isSafeExternalUrl } from '../../design/components';
import { dayLabel, fullTime, isPending, messageElementId, type ChipView, type MessageRow } from './chatModel';
import styles from './MessageList.module.css';

/** Why FairVoyage did not read a message, from the viewer's point of view. */
export type AIOffReason = 'off-for-everyone' | 'off-for-author';

export interface MessageListProps {
  rows: MessageRow[];
  personaId: string;
  memberById: (id: string) => Member | undefined;
  /** Chips for a message, already resolved for the persona. */
  chipsFor: (message: Message) => ChipView[];
  /** True while "FairVoyage is reading…" shows under the message (its chips wait until then). */
  readingFor: (message: Message) => boolean;
  onChip: (view: ChipView, message: Message) => void;
  /** Shows the "New since you were here" divider before this message. */
  firstNewMessageId?: string;
  /** Briefly highlighted after a jump ("5 messages" in the catch-up card). */
  highlightedId?: string;
  aiOff: AIOffReason | undefined;
  /** Content after the last message (the "What FairVoyage picked up" pill). */
  footer?: ReactNode;
}

/** The chat transcript as an ordered list. */
export function MessageList({ rows, personaId, memberById, chipsFor, readingFor, onChip, firstNewMessageId, highlightedId, aiOff, footer }: MessageListProps) {
  return (
    <ol className={styles.list} aria-label="Messages">
      {rows.map((row) => (
        <MessageRowItem
          key={row.message.id}
          row={row}
          mine={row.message.authorId === personaId}
          author={memberById(row.message.authorId)}
          chips={chipsFor(row.message)}
          reading={readingFor(row.message)}
          onChip={onChip}
          firstNew={row.message.id === firstNewMessageId}
          highlighted={row.message.id === highlightedId}
          aiOff={aiOff}
        />
      ))}
      {footer ? <li className={styles.footer}>{footer}</li> : null}
    </ol>
  );
}

interface RowProps {
  row: MessageRow;
  mine: boolean;
  author: Member | undefined;
  chips: ChipView[];
  reading: boolean;
  onChip: (view: ChipView, message: Message) => void;
  firstNew: boolean;
  highlighted: boolean;
  aiOff: AIOffReason | undefined;
}

const MessageRowItem = memo(function MessageRowItem({ row, mine, author, chips, reading, onChip, firstNew, highlighted, aiOff }: RowProps) {
  const { message } = row;
  return (
    <>
      {row.dayStart ? (
        <li className={styles.day} aria-hidden>
          <span>{dayLabel(message.at)}</span>
        </li>
      ) : null}
      {firstNew ? (
        <li className={styles.newDivider}>
          <span>New since you were here</span>
        </li>
      ) : null}
      {message.kind === 'system' || message.authorId === 'system' ? (
        <li id={messageElementId(message.id)} className={cx(styles.system, highlighted && styles.highlighted)} tabIndex={-1}>
          {message.text}
        </li>
      ) : message.kind === 'ai' || message.authorId === 'fairvoyage' ? (
        <AIMessage message={message} highlighted={highlighted} />
      ) : (
        <PersonMessage row={row} mine={mine} author={author} chips={chips} reading={reading} onChip={onChip} highlighted={highlighted} aiOff={aiOff} />
      )}
    </>
  );
});

/** A message from FairVoyage: sparkle avatar, text and an optional action button (screen 11). */
function AIMessage({ message, highlighted }: { message: Message; highlighted: boolean }) {
  return (
    <li id={messageElementId(message.id)} className={cx(styles.aiRow, highlighted && styles.highlighted)} tabIndex={-1}>
      <article className={styles.aiCard} aria-label={`FairVoyage, ${fullTime(message.at)}`}>
        <header className={styles.aiHeader}>
          <Avatar ai size={24} decorative />
          <span className={styles.aiName}>FairVoyage</span>
          <AIBadge />
        </header>
        <p className={styles.aiText}>
          <EmphasizeVersions text={message.text} />
        </p>
        {message.action ? (
          <ButtonLink to={message.action.to} block className={styles.aiAction}>
            {message.action.label}
          </ButtonLink>
        ) : null}
      </article>
    </li>
  );
}

/** "I drafted **v2**: …": plan versions stand out in FairVoyage's messages (screen 11). */
function EmphasizeVersions({ text }: { text: string }) {
  const parts = text.split(/\b(v\d+)\b/);
  return <>{parts.map((part, index) => (index % 2 === 1 ? <strong key={index}>{part}</strong> : part))}</>;
}

interface PersonMessageProps {
  row: MessageRow;
  mine: boolean;
  author: Member | undefined;
  chips: ChipView[];
  reading: boolean;
  onChip: (view: ChipView, message: Message) => void;
  highlighted: boolean;
  aiOff: AIOffReason | undefined;
}

function PersonMessage({ row, mine, author, chips, reading, onChip, highlighted, aiOff }: PersonMessageProps) {
  const { message, continued, followed } = row;
  const name = author?.name ?? 'Someone';
  const showText = message.text.trim() !== '' && message.text !== message.link?.url;
  const pending = isPending(message);

  return (
    <li
      id={messageElementId(message.id)}
      className={cx(styles.row, mine && styles.mine, continued && styles.continued, highlighted && styles.highlighted)}
      tabIndex={-1}
    >
      {!mine ? (
        <span className={styles.avatarSlot}>{followed ? null : <Avatar member={author} size={32} decorative />}</span>
      ) : null}
      <div className={styles.stack}>
        {!mine && !continued ? (
          <p className={styles.author} aria-hidden>
            {name}
          </p>
        ) : null}
        <div className={cx(styles.bubble, pending && styles.pending)} title={fullTime(message.at)}>
          <span className="fv-sr-only">{mine ? 'You' : name}, {fullTime(message.at)}: </span>
          {showText ? (
            <p className={styles.text}>
              <LinkifiedText text={message.text} />
            </p>
          ) : null}
          {message.link ? <LinkPreviewCard link={message.link} mine={mine} /> : null}
          {message.attachments?.map((attachment) => (
            <div key={attachment.id} className={cx(styles.attachment, !attachment.readable && styles.unreadable)}>
              <span className={styles.attachmentIcon} aria-hidden>
                {attachment.readable ? <ImageIcon /> : <ImageOff />}
              </span>
              <span className={styles.attachmentText}>
                <span className={styles.attachmentName}>{attachment.name}</span>
                <span className={styles.attachmentSub}>{attachment.readable ? 'Photo' : "Couldn't read this screenshot"}</span>
              </span>
            </div>
          ))}
        </div>
        {reading ? (
          <Shimmer className={styles.reading}>FairVoyage is reading…</Shimmer>
        ) : pending ? (
          <p className={styles.status}>Sending…</p>
        ) : (
          <MessageStatus message={message} mine={mine} name={name} aiOff={aiOff} />
        )}
        {chips.length > 0 && !reading ? (
          <div className={styles.chips}>
            {chips.map((view) => (
              <ChatChip key={`${view.chip.kind}-${view.chip.refId}`} view={view} onClick={() => onChip(view, message)} />
            ))}
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** "AI is off for Ken" or a failure, under a person's message. */
function MessageStatus({ message, mine, name, aiOff }: { message: Message; mine: boolean; name: string; aiOff: AIOffReason | undefined }) {
  // Short enough for one line under a bubble; screen readers get the full sentence.
  if (message.organizer === 'ai-off') {
    const who = aiOff === 'off-for-everyone' ? '' : mine ? ' for you' : ` for ${name}`;
    return (
      <p className={styles.status} title="FairVoyage didn't read this message">
        <BotOff aria-hidden />
        <span>
          AI is off{who}
          <span className="fv-sr-only">: FairVoyage didn't read this message</span>
        </span>
      </p>
    );
  }
  if (message.organizer === 'failed') {
    return (
      <p className={styles.status}>
        <CircleAlert aria-hidden />
        <span>
          <span className="fv-sr-only">FairVoyage couldn't read this message. </span>
          Not read · try Sync now in Ideas
        </span>
      </p>
    );
  }
  return null;
}

/** One AI chip under a message. The look follows the chip's state for this persona. */
function ChatChip({ view, onClick }: { view: ChipView; onClick: () => void }) {
  const { state, label, wish, idea } = view;
  switch (state) {
    case 'confirm':
      return (
        <Chip size="sm" variant="dashed" ai trailing="Confirm?" onClick={onClick} aria-label={`${label}: picked up from your message. Confirm, edit or dismiss`}>
          {label}
        </Chip>
      );
    case 'suggested':
      return (
        <Chip size="sm" variant="dashed" ai onClick={onClick} aria-label={`${label}: suggested from chat, waiting for its owner to confirm`}>
          {label}
        </Chip>
      );
    case 'private':
      return (
        <Chip size="sm" variant="private" onClick={onClick} aria-label="Private limit: only its owner sees the value">
          {label}
        </Chip>
      );
    case 'confirmed':
      return (
        <Chip size="sm" variant="primary" ai onClick={onClick} aria-label={`${label}: wish picked up by FairVoyage${wish?.strength === 'hard' ? ', hard limit' : ''}`}>
          {label}
        </Chip>
      );
    case 'idea':
      return (
        <Chip
          size="sm"
          variant="primary"
          icon={idea ? <NamedIcon name={IDEA_CATEGORY_INFO[idea.category].icon} aria-hidden /> : undefined}
          onClick={onClick}
          aria-label={`${label}: ${idea ? IDEA_CATEGORY_INFO[idea.category].singular.toLowerCase() : 'idea'} picked up by FairVoyage`}
        >
          {label}
        </Chip>
      );
    case 'unreadable':
      return (
        <Chip size="sm" variant="amber" icon={<ImageOff aria-hidden />} onClick={onClick} aria-label={`${label}: FairVoyage couldn't read this file`}>
          {label}
        </Chip>
      );
    case 'plan':
      return (
        <Chip size="sm" variant="primary" icon={<FileDiff aria-hidden />} onClick={onClick} aria-label={`${label}: drafted a new plan version`}>
          {label}
        </Chip>
      );
  }
}

/** Web addresses in a message. Sentence punctuation right after one is not part of it. */
const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]'"]+$/;

/**
 * Message text with its http(s) links made clickable (they open in a new tab, without the
 * referrer). Everything else stays plain text, which React escapes.
 */
function LinkifiedText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let shownUpTo = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const start = match.index ?? 0;
    const url = match[0].replace(TRAILING_PUNCTUATION, '');
    if (!isSafeExternalUrl(url)) continue;
    parts.push(text.slice(shownUpTo, start));
    parts.push(
      <a key={start} className={styles.inlineLink} href={url} target="_blank" rel="noopener noreferrer">
        {url}
      </a>,
    );
    shownUpTo = start + url.length;
  }
  if (parts.length === 0) return <>{text}</>;
  parts.push(text.slice(shownUpTo));
  return <>{parts}</>;
}

/** Link preview inside a bubble: site, title and the price text if the preview had one. */
function LinkPreviewCard({ link, mine }: { link: LinkPreview; mine: boolean }) {
  const content = (
    <>
      <span className={styles.previewSite}>
        <Link2 aria-hidden />
        <span>{link.site}</span>
        <ExternalLink className={styles.previewOpen} aria-hidden />
      </span>
      <span className={styles.previewTitle}>{link.title}</span>
      {link.priceText ? <span className={styles.previewPrice}>{link.priceText}</span> : null}
      {link.caption ? <span className={styles.previewMeta}>“{link.caption}”</span> : null}
    </>
  );
  const classes = cx(styles.preview, mine && styles.previewMine);
  return isSafeExternalUrl(link.url) ? (
    <a className={classes} href={link.url} target="_blank" rel="noopener noreferrer">
      {content}
      <span className="fv-sr-only"> (opens {link.site} in a new tab)</span>
    </a>
  ) : (
    <span className={classes}>{content}</span>
  );
}
