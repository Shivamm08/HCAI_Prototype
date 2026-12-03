// Fairness ring, lowest-member callout, member rows with Gets / Gives up,
// and the "How is this calculated?" sheet (SPEC 3.7 and 7.4, design screen 09).
import { useState } from 'react';
import { Check, ChevronDown, CircleHelp, CircleSlash, Lock, MinusCircle, Sparkles } from 'lucide-react';
import type { Member, MemberId, PlanVersion, Wish } from '@fairvoyage/shared';
import { AIBadge, Avatar, Card, FairnessRing, Sheet, cx } from '../../design/components';
import { picksFor, wishLines, type WishResult } from './planModel';
import styles from './Plan.module.css';

interface FairnessPanelProps {
  plan: PlanVersion;
  members: Member[];
  personaId: MemberId;
  wishes: Wish[];
  /** Smaller ring and no hint, for the approval and version screens. */
  compact?: boolean;
}

const RESULT_TEXT: Record<WishResult, string> = { met: 'Met', partly: 'Partly met', unmet: 'Not met' };

function ResultIcon({ result }: { result: WishResult }) {
  const Icon = result === 'met' ? Check : result === 'partly' ? MinusCircle : CircleSlash;
  return (
    <span className={cx(styles.resultIcon, styles[`result-${result}`])} aria-hidden>
      <Icon />
    </span>
  );
}

export function FairnessPanel({ plan, members, personaId, wishes, compact = false }: FairnessPanelProps) {
  const [expanded, setExpanded] = useState<MemberId | null>(null);
  const [howOpen, setHowOpen] = useState(false);
  const { fairness } = plan;
  const lowest = members.find((member) => member.id === fairness.lowest.memberId);
  const nameFor = (member: Member) => (member.id === personaId ? `${member.name} (you)` : member.name);

  return (
    <section className={styles.fairnessSection} aria-labelledby={`fairness-${plan.version}`}>
      <div className={styles.ringRow}>
        <FairnessRing value={fairness.group} size={compact ? 96 : 120} thickness={compact ? 11 : 14} />
        <div className={styles.ringText}>
          <h2 id={`fairness-${plan.version}`} className="fv-title-card">
            ≈ {fairness.group}% group fairness
          </h2>
          {lowest ? (
            <p className={styles.lowest}>
              Lowest: {lowest.id === personaId ? 'you' : lowest.name} {fairness.lowest.score}%
            </p>
          ) : null}
          {!compact ? <p className="fv-meta">Tap a name to see what they get and give up.</p> : null}
          <button type="button" className={styles.textButton} onClick={() => setHowOpen(true)}>
            <CircleHelp aria-hidden />
            How is this calculated?
          </button>
        </div>
      </div>

      <Card as="ul" padding="none" aria-label="Fairness per person">
        {members.map((member) => {
          const result = fairness.perMember[member.id];
          const score = result?.score ?? 100;
          const open = expanded === member.id;
          const regionId = `fair-${plan.version}-${member.id}`;
          return (
            <li key={member.id} className={styles.memberRow}>
              <button
                type="button"
                className={styles.memberButton}
                aria-expanded={open}
                aria-controls={regionId}
                onClick={() => setExpanded(open ? null : member.id)}
              >
                <Avatar member={member} size={40} decorative />
                <span className={styles.memberName}>{nameFor(member)}</span>
                <span className={styles.bar} aria-hidden>
                  <span style={{ width: `${score}%` }} />
                </span>
                <span className={cx(styles.score, 'fv-num')}>{score}%</span>
                <ChevronDown className={cx(styles.chevron, open && styles.chevronOpen)} aria-hidden />
              </button>
              <div id={regionId} className={styles.memberDetail} hidden={!open}>
                {result && result.gets.length > 0 ? (
                  <p className={styles.gets}>
                    <Check aria-hidden />
                    <span>
                      <strong>Gets:</strong> {result.gets.join(' · ')}
                    </span>
                  </p>
                ) : null}
                {result && result.givesUp.length > 0 ? (
                  <ul className={styles.givesUp}>
                    {result.givesUp.map((entry) => (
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
                {result && result.gets.length === 0 && result.givesUp.length === 0 ? (
                  <p className="fv-meta">No confirmed wishes yet, so nothing is given up.</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </Card>

      <HowCalculatedSheet open={howOpen} onClose={() => setHowOpen(false)} plan={plan} members={members} personaId={personaId} wishes={wishes} />
    </section>
  );
}

interface HowCalculatedSheetProps {
  open: boolean;
  onClose: () => void;
  plan: PlanVersion;
  members: Member[];
  personaId: MemberId;
  wishes: Wish[];
}

/** The method in plain language and every member's wishes marked met, partly met or not met (SPEC 7.4). */
export function HowCalculatedSheet({ open, onClose, plan, members, personaId, wishes }: HowCalculatedSheetProps) {
  const { fairness } = plan;
  const scores = members.map((member) => fairness.perMember[member.id]?.score ?? 100);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="How is this calculated?"
      description={`Plan v${plan.version} · ≈ ${fairness.group}% group fairness`}
      icon={<CircleHelp />}
      size="tall"
    >
      <p className={styles.method}>{fairness.method}</p>
      <ul className={styles.legend} aria-label="What the marks mean">
        <li>
          <ResultIcon result="met" /> Met counts fully
        </li>
        <li>
          <ResultIcon result="partly" /> Partly met counts half
        </li>
        <li>
          <ResultIcon result="unmet" /> Not met counts nothing
        </li>
        <li>
          <span className={styles.hardIcon} aria-hidden>
            <Lock />
          </span>
          Hard limits count twice
        </li>
      </ul>

      {members.map((member) => {
        const lines = wishLines(plan, member.id, wishes);
        const picks = picksFor(plan, member.id);
        const score = fairness.perMember[member.id]?.score ?? 100;
        return (
          <section key={member.id} className={styles.howMember} aria-labelledby={`how-${member.id}`}>
            <div className={styles.howHead}>
              <Avatar member={member} size={32} decorative />
              <h3 id={`how-${member.id}`} className={styles.howName}>
                {member.id === personaId ? `${member.name} (you)` : member.name}
              </h3>
              <span className={cx(styles.score, 'fv-num')}>{score}%</span>
            </div>
            {lines.length === 0 && picks.length === 0 ? <p className="fv-meta">No confirmed wishes yet.</p> : null}
            <ul className={styles.howList}>
              {lines.map((line) => (
                <li key={line.wishId}>
                  <ResultIcon result={line.result} />
                  <span className={styles.howText}>
                    <span className={styles.howLabel}>
                      {line.label}
                      {line.hard ? (
                        <span className={styles.hardTag}>
                          <Lock aria-hidden /> Hard limit
                        </span>
                      ) : null}
                    </span>
                    <span className={styles.howMeta}>
                      {RESULT_TEXT[line.result]}
                      {line.reason ? ` · ${line.reason}` : ''}
                    </span>
                  </span>
                </li>
              ))}
              {picks.map((item) => (
                <li key={item.id}>
                  <ResultIcon result="met" />
                  <span className={styles.howText}>
                    <span className={styles.howLabel}>
                      {item.title}
                      <span className={styles.pickTag}>
                        <Sparkles aria-hidden /> Picked for {item.pickedFor!.interest}
                      </span>
                    </span>
                    <span className={styles.howMeta}>Met · counts like a nice-to-have</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <p className={styles.howTotal}>
        Group score = average of {scores.map((value) => `${value}%`).join(', ')} ≈ <strong>{fairness.group}%</strong>. These numbers are estimates
        from the wishes people confirmed, not a verdict. <AIBadge size="sm" />
      </p>
    </Sheet>
  );
}
