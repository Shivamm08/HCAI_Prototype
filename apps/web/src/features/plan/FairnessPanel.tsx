// Qualitative per-person trade-off breakdown: what each person gets and gives up.
import { Check, MinusCircle } from 'lucide-react';
import type { Member, MemberId, PlanVersion } from '@fairvoyage/shared';
import { Avatar, Card, SectionHeader } from '../../design/components';
import styles from './Plan.module.css';

interface FairnessPanelProps {
  plan: PlanVersion;
  members: Member[];
  personaId: MemberId;
}

export function FairnessPanel({ plan, members, personaId }: FairnessPanelProps) {
  const { fairness } = plan;
  const headingId = `tradeoffs-${plan.version}`;
  const nameFor = (member: Member) => (member.id === personaId ? `${member.name} (you)` : member.name);

  return (
    <section className={styles.fairnessSection} aria-labelledby={headingId}>
      <SectionHeader id={headingId} title="What each person gets & gives up" />

      <Card as="ul" padding="none" aria-labelledby={headingId}>
        {members.map((member) => {
          const result = fairness.perMember[member.id];
          const hasGets = Boolean(result && result.gets.length > 0);
          const hasGivesUp = Boolean(result && result.givesUp.length > 0);
          return (
            <li key={member.id} className={styles.memberRow}>
              <div className={styles.memberHead}>
                <Avatar member={member} size={32} decorative />
                <span className={styles.memberName}>{nameFor(member)}</span>
              </div>
              <div className={styles.memberDetail}>
                {hasGets ? (
                  <p className={styles.gets}>
                    <Check aria-hidden />
                    <span>
                      <strong>Gets:</strong> {result!.gets.join(' · ')}
                    </span>
                  </p>
                ) : null}
                {hasGivesUp ? (
                  <ul className={styles.givesUp}>
                    {result!.givesUp.map((entry) => (
                      <li key={entry.label}>
                        <MinusCircle aria-hidden />
                        <span>
                          <strong>Gives up:</strong> {entry.label}
                          {entry.reason ? <span className={styles.reason}> · {entry.reason}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {!hasGets && !hasGivesUp ? (
                  <p className="fv-meta">No confirmed wishes yet, so nothing is given up.</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </Card>
    </section>
  );
}
