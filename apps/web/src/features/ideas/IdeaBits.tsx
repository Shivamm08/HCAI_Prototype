// Small pieces shared by the idea card and the idea sheet.
import { Check, CircleHelp, X } from 'lucide-react';
import { IDEA_CATEGORIES, IDEA_CATEGORY_INFO, IDEA_STATUS_LABELS, type IdeaCategory, type IdeaStatus } from '@fairvoyage/shared';
import { Chip, NamedIcon, cx } from '../../design/components';
import { highlightParts } from './ideaModel';
import styles from './IdeaBits.module.css';

/** Coloured icon tile per category (Stay rose, Food sand, Sight indigo, Activity green, Transport teal). */
export function CategoryTile({ category, size = 'md' }: { category: IdeaCategory; size?: 'sm' | 'md' }) {
  return (
    <span className={cx(styles.tile, styles[size], styles[`tile-${category}`])} aria-hidden>
      <NamedIcon name={IDEA_CATEGORY_INFO[category].icon} />
    </span>
  );
}

/** Shortlisted / Maybe / Dropped (nothing while an idea is still undecided). Icon and text, never colour alone. */
export function IdeaStatusChip({ status, size = 'sm' }: { status: IdeaStatus; size?: 'sm' | 'md' }) {
  if (status === 'new') return null;
  if (status === 'shortlisted') {
    return (
      <Chip variant="green" size={size} icon={<Check aria-hidden />}>
        {IDEA_STATUS_LABELS.shortlisted}
      </Chip>
    );
  }
  if (status === 'maybe') {
    return (
      <Chip variant="neutral" size={size} icon={<CircleHelp aria-hidden />}>
        {IDEA_STATUS_LABELS.maybe}
      </Chip>
    );
  }
  return (
    <Chip variant="rose" size={size} icon={<X aria-hidden />}>
      {IDEA_STATUS_LABELS.dropped}
    </Chip>
  );
}

/** A source text with the quoted words marked (case and spacing do not matter). */
export function Highlighted({ text, quote }: { text: string; quote?: string }) {
  const parts = highlightParts(text, quote);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts.before}
      <mark className={styles.mark}>{parts.match}</mark>
      {parts.after}
    </>
  );
}

/** "New" since the persona's last visit: a dot plus the word, so it is not colour alone. */
export function NewMark() {
  return (
    <span className={styles.new}>
      <span className={styles.newDot} aria-hidden />
      New
    </span>
  );
}

/** Six category chips; the chosen one is pressed. Used for "Change category" and "Add manually". */
export function CategoryPicker({
  value,
  onChange,
  label,
  disabled,
}: {
  value: IdeaCategory | undefined;
  onChange: (category: IdeaCategory) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className={styles.categories}>
      {IDEA_CATEGORIES.map((category) => (
        <Chip
          key={category.id}
          size="lg"
          pressed={value === category.id}
          disabled={disabled}
          icon={<NamedIcon name={category.icon} aria-hidden />}
          onClick={() => onChange(category.id)}
        >
          {category.singular}
        </Chip>
      ))}
    </div>
  );
}
