// Where an AI chip came from: the quoted message with the matched words highlighted,
// or "Remembered from Alex's profile" (SPEC principle 3: show the source).
import { History, MessageSquareText, PenLine } from 'lucide-react';
import type { Message, SourceRef } from '@fairvoyage/shared';
import { dayLabel, findQuote, sourceTextFor } from './chatModel';
import styles from './ChatSheet.module.css';

export interface SourceQuoteProps {
  source: SourceRef;
  /** The message the source points at (when it is still in the chat). */
  message: Message | undefined;
  /** Display name of the message author (or wish owner for profile sources). */
  authorName: string;
  /** Shows a "Show in chat" button that closes the sheet and scrolls to the message. */
  onShowMessage?: (messageId: string) => void;
}

/** The source text with the quote highlighted; falls back to the quote alone. */
export function HighlightedText({ text, quote }: { text: string; quote: string | undefined }) {
  const range = findQuote(text, quote);
  if (!range) return <>{quote ? `“${quote}”` : text}</>;
  const [start, end] = range;
  return (
    <>
      {text.slice(0, start)}
      <mark className={styles.mark}>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

export function SourceQuote({ source, message, authorName, onShowMessage }: SourceQuoteProps) {
  if (source.kind === 'profile') {
    return (
      <p className={styles.sourceNote}>
        <History aria-hidden />
        Remembered from {authorName}'s profile ("Use in every trip organizer" is on).
      </p>
    );
  }
  if (source.kind === 'manual') {
    return (
      <p className={styles.sourceNote}>
        <PenLine aria-hidden />
        Added by {authorName} by hand.
      </p>
    );
  }

  const text = sourceTextFor(message, source.quote);
  if (!text && !source.quote) return null;
  const from = source.kind === 'import' ? 'WhatsApp import' : 'message';
  return (
    <figure className={styles.source}>
      <figcaption className={styles.sourceCaption}>
        <MessageSquareText aria-hidden />
        {authorName}'s {from}
        {message ? ` · ${dayLabel(message.at)}` : ''}
      </figcaption>
      <blockquote className={styles.quote}>{text ? <HighlightedText text={text} quote={source.quote} /> : `“${source.quote}”`}</blockquote>
      {message && onShowMessage ? (
        <button type="button" className={styles.textButton} onClick={() => onShowMessage(message.id)}>
          Show in chat
        </button>
      ) : null}
    </figure>
  );
}
