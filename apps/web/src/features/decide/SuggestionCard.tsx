// The suggestion card shared by conflict suggestions and tie-breaker compromises (SPEC 3.6).
import type { ReactNode } from 'react';
import { formatMoney, type Member, type MemberId, type Suggestion } from '@fairvoyage/shared';
import { AIBadge, Card, Chip, ExternalLinkButton, FitRow, StatusBadge, cx } from '../../design/components';
import { fitSummary } from './decideModel';
import styles from './SuggestionCard.module.css';

export interface SuggestionCardProps {
  suggestion: Suggestion;
  /** Members for the fit row, in display order. */
  members: Member[];
  /** Whose fit the summary chip next to the total describes (the people in the conflict). */
  focusIds: MemberId[];
  meId: MemberId;
  nameOf: (id: MemberId) => string;
  /** 'conflict': "Fits both" next to the total (design screen 07). 'compromise': the "Estimated" badge there instead. */
  variant?: 'conflict' | 'compromise';
  /** Top line: "Suggestion 1 of 3" with the carousel controls, or "Compromise 2". */
  header?: ReactNode;
  /** Bottom part inside the card (pick button, who picked it). */
  children?: ReactNode;
  /** Highlighted border (the persona's pick, or the decided compromise). */
  selected?: boolean;
  titleAs?: 'h2' | 'h3';
  /** Id of the title element, for aria-labelledby on the surrounding region. */
  titleId?: string;
  className?: string;
}

/**
 * Title with the AI badge, line items, the total with a fit chip, the per-member fit row, "Why"
 * and the amber trade-off, plus links. Every suggestion shows its reasons and its cost to someone (principle 3).
 */
export function SuggestionCard({
  suggestion,
  members,
  focusIds,
  meId,
  nameOf,
  variant = 'conflict',
  header,
  children,
  selected = false,
  titleAs: Title = 'h2',
  titleId,
  className,
}: SuggestionCardProps) {
  const summary = fitSummary(suggestion.fits, focusIds, nameOf, meId);
  const cost = suggestion.estimatedCost;
  const total = suggestion.total ?? (cost ? { label: 'Est. per person', value: formatMoney(cost.perPerson, { per: false }) } : undefined);

  return (
    <Card as="article" className={cx(styles.card, selected && styles.selected, className)} aria-labelledby={titleId}>
      {header}
      <div className={styles.titleRow}>
        <Title id={titleId} className={styles.title}>
          {suggestion.title}
        </Title>
        <AIBadge />
      </div>

      {suggestion.lines.length > 0 || total ? (
        <dl className={styles.lines}>
          {suggestion.lines.map((line, index) => (
            <div key={`${line.label}-${index}`} className={styles.line}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
          {total ? (
            <div className={cx(styles.line, styles.total)}>
              <dt>{total.label}</dt>
              <dd>
                <span className="fv-num">{total.value}</span>
                {variant === 'compromise' && cost ? (
                  <StatusBadge status={cost.certainty} />
                ) : summary ? (
                  <Chip size="sm" variant={summary.tone}>
                    {summary.label}
                  </Chip>
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {!total && summary && variant === 'conflict' ? (
        <p>
          <Chip size="sm" variant={summary.tone}>
            {summary.label}
          </Chip>
        </p>
      ) : null}

      <FitRow fits={suggestion.fits} members={members} meId={meId} />

      <p className={styles.why}>
        <span className={styles.whyLabel}>{variant === 'compromise' ? 'Why this works: ' : 'Why: '}</span>
        {suggestion.why}
      </p>
      <p className={styles.tradeOff}>Trade-off: {suggestion.tradeOff}</p>

      {suggestion.links.length > 0 ? (
        <div className={styles.links}>
          {suggestion.links.map((link) => (
            <ExternalLinkButton key={link.url} href={link.url} size="sm">
              {link.label}
            </ExternalLinkButton>
          ))}
        </div>
      ) : null}

      {children}
    </Card>
  );
}
