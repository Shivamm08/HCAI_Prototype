// "Since you were here: 5 messages · 3 new ideas · 1 wish to confirm · 1 new conflict"
// (SPEC 3.4 and 7.7). Answers the peer feedback "you have to scroll up every time".
import type { ReactNode } from 'react';
import { ArrowLeftRight, CalendarCheck, CheckCheck, Lightbulb, ListChecks, MessagesSquare, Vote } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Digest, DigestItem } from '@fairvoyage/shared';
import { Button } from '../../design/components';
import { shortWhen } from './chatModel';
import styles from './CatchUpCard.module.css';

export interface CatchUpCardProps {
  digest: Digest;
  /** Scrolls to a message in this chat (the "5 messages" item). */
  onJumpToMessage: (messageId: string) => void;
  onMarkRead: () => void;
  marking: boolean;
}

function iconFor(item: DigestItem): ReactNode {
  if (item.to.includes('/chat')) return <MessagesSquare aria-hidden />;
  if (item.to.includes('/ideas')) return <Lightbulb aria-hidden />;
  if (item.to.includes('section=wishes')) return <ListChecks aria-hidden />;
  if (item.to.includes('/conflicts')) return <ArrowLeftRight aria-hidden />;
  if (item.to.includes('/polls')) return <Vote aria-hidden />;
  return <CalendarCheck aria-hidden />;
}

/** The message id in a "/trips/:id/chat?message=<id>" digest link. */
function messageIdOf(item: DigestItem): string | undefined {
  const query = item.to.split('?')[1];
  if (!item.to.includes('/chat') || !query) return undefined;
  return new URLSearchParams(query).get('message') ?? undefined;
}

export function CatchUpCard({ digest, onJumpToMessage, onMarkRead, marking }: CatchUpCardProps) {
  return (
    <section className={styles.card} aria-labelledby="catch-up-title">
      <div className={styles.header}>
        <h2 id="catch-up-title" className={styles.title}>
          Since you were here
          {digest.since ? (
            <span className={styles.since}>
              <span className="fv-sr-only">. </span>Last here {shortWhen(digest.since)}
            </span>
          ) : null}
        </h2>
        <Button size="sm" variant="ghost" icon={<CheckCheck />} loading={marking} onClick={onMarkRead} className={styles.markRead}>
          Mark as read
        </Button>
      </div>
      <ul className={styles.items}>
        {digest.items.map((item) => {
          const messageId = messageIdOf(item);
          return (
            <li key={`${item.label}-${item.to}`}>
              {messageId ? (
                <button type="button" className={styles.item} onClick={() => onJumpToMessage(messageId)}>
                  {iconFor(item)}
                  {item.label}
                </button>
              ) : (
                <Link to={item.to} className={styles.item}>
                  {iconFor(item)}
                  {item.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
