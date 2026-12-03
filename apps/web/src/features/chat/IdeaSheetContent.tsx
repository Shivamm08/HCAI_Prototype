// The idea part of the chip sheet: why FairVoyage filed it where it did, the source,
// and each detail with an honest certainty badge (SPEC 3.5 and principle 4).
import { ImageOff, TriangleAlert } from 'lucide-react';
import { IDEA_CATEGORY_INFO, formatMoney, type Detail, type Idea, type Message, type Money } from '@fairvoyage/shared';
import { NamedIcon, Notice, StatusBadge } from '../../design/components';
import { EngineNote } from './EngineNote';
import { SourceQuote } from './SourceQuote';
import styles from './ChatSheet.module.css';

export interface IdeaDetailsProps {
  idea: Idea;
  message: Message | undefined;
  sharedByName: string;
  onShowMessage?: (messageId: string) => void;
}

function detailText<T>(detail: Detail<T>, format: (value: T) => string): string {
  if (detail.status === 'notFound' || detail.value === undefined) return 'Not found';
  return format(detail.value);
}

const priceText = (money: Money): string => (money.amount === 0 ? 'Free' : formatMoney(money).replace('/', ' / '));

export function IdeaDetails({ idea, message, sharedByName, onShowMessage }: IdeaDetailsProps) {
  const category = IDEA_CATEGORY_INFO[idea.category];
  if (!idea.readable) {
    const file = message?.attachments?.find((attachment) => !attachment.readable)?.name ?? 'This file';
    return (
      <div className={styles.content}>
        <Notice tone="warning" icon={<ImageOff aria-hidden />} title="Couldn't read this screenshot">
          {file} from {sharedByName}. FairVoyage doesn't guess what's in it. Add it by hand in Ideas, or skip it.
        </Notice>
      </div>
    );
  }

  const rows: { label: string; detail: Detail<unknown>; text: string }[] = [
    { label: 'Price', detail: idea.price, text: detailText(idea.price, priceText) },
    { label: 'Hours', detail: idea.hours, text: detailText(idea.hours, String) },
    { label: 'Location', detail: idea.location, text: detailText(idea.location, String) },
  ];

  return (
    <div className={styles.content}>
      <SourceQuote source={idea.source} message={message} authorName={sharedByName} onShowMessage={onShowMessage} />
      <div className={styles.why}>
        <span className={styles.whyIcon} aria-hidden>
          <NamedIcon name={category.icon} />
        </span>
        <p>
          <span className={styles.whyLabel}>Why it's in {category.label}</span>
          {idea.categoryReason}
        </p>
      </div>
      <dl className={styles.facts}>
        {rows.map((row) => (
          <div key={row.label} className={styles.fact}>
            <dt>{row.label}</dt>
            <dd className={styles.detail}>
              {/* "Not found" is said once, by the badge. */}
              {row.detail.status === 'notFound' ? null : <span>{row.text}</span>}
              <StatusBadge status={row.detail.status} />
            </dd>
          </div>
        ))}
      </dl>
      {idea.warnings.map((warning) => (
        <Notice key={warning.text} tone="warning" icon={<TriangleAlert aria-hidden />}>
          {warning.text} <StatusBadge status={warning.certainty} showHint={false} />
        </Notice>
      ))}
      <EngineNote engine={idea.source.engine} hint="Prices and hours can be wrong, so check before booking." />
    </div>
  );
}
