// "To sort out" in Decide (SPEC 3.6, design screen 05): open, flagged and sorted conflicts.
import { CircleCheck, Flag } from 'lucide-react';
import { Card, Dot, EmptyState, InsetRow, SectionHeader } from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import { memberLine, orderedConflicts, sectionId, unsettledConflicts } from './decideModel';
import styles from './Decide.module.css';

export function ConflictsSection() {
  const { tripId, bundle, nameOf } = useTripContext();
  const unsettled = unsettledConflicts(bundle.conflicts);
  const sorted = orderedConflicts(bundle.conflicts).filter((conflict) => conflict.status === 'resolved');

  return (
    <section id={sectionId('conflicts')} tabIndex={-1} className={styles.section} aria-labelledby="decide-conflicts-title">
      <SectionHeader
        id="decide-conflicts-title"
        variant="title"
        title={`To sort out (${unsettled.length})`}
        sub={unsettled.length > 0 ? "Everyone's wishes are saved. Let's find a fair middle." : undefined}
      />
      {bundle.conflicts.length === 0 ? (
        <EmptyState compact icon={<CircleCheck aria-hidden />} tone="green" title="Nothing to sort out">
          FairVoyage checks every confirmed wish against the others and lists clashes here.
        </EmptyState>
      ) : (
        <Card padding="sm" className={styles.conflictCard}>
          <ul className={styles.conflictList} aria-label="Conflicts">
            {unsettled.map((conflict) => (
              <li key={conflict.id}>
                <InsetRow
                  leading={
                    conflict.status === 'flagged' ? <Flag className={styles.flagIcon} aria-hidden /> : <Dot tone="amber" label="Open" />
                  }
                  title={conflict.title}
                  meta={memberLine(conflict.memberIds, nameOf)}
                  sub={conflict.status === 'flagged' ? 'Still flagged · reminder before the plan is final' : undefined}
                  to={paths.conflict(tripId, conflict.id)}
                />
              </li>
            ))}
            {sorted.map((conflict) => {
              const accepted = conflict.suggestions.find((suggestion) => suggestion.id === conflict.resolution?.suggestionId);
              return (
                <li key={conflict.id}>
                  <InsetRow
                    leading={<CircleCheck className={styles.sortedIcon} aria-hidden />}
                    title={conflict.title}
                    meta={memberLine(conflict.memberIds, nameOf)}
                    sub={accepted ? `Sorted: ${accepted.title}` : 'Sorted'}
                    to={paths.conflict(tripId, conflict.id)}
                  />
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}
