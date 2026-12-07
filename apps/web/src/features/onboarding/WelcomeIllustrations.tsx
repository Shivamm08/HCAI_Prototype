// Small, decorative previews of the product for the welcome steps (hidden from screen readers).
import { Check, Sparkles } from 'lucide-react';
import type { MemberColor } from '@fairvoyage/shared';
import { Avatar, Chip } from '../../design/components';
import styles from './WelcomeIllustrations.module.css';

const PEOPLE: Record<'alex' | 'sarah' | 'ken' | 'mia', { name: string; color: MemberColor }> = {
  alex: { name: 'Alex', color: 'indigo' },
  sarah: { name: 'Sarah', color: 'rose' },
  ken: { name: 'Ken', color: 'green' },
  mia: { name: 'Mia', color: 'sand' },
};

/** Step 1: the group chat where ideas, dates and budgets arrive naturally. */
export function ChatPreview() {
  return (
    <div className={styles.panel}>
      <div className={styles.row}>
        <Avatar member={PEOPLE.sarah} size={32} decorative />
        <div className={styles.bubble}>
          <span className={styles.author}>Sarah</span>
          Found our Kyoto stay! I can only do Jun 14–19.
        </div>
      </div>
      <div className={styles.rowMine}>
        <div className={styles.bubbleMine}>Love it, but my max is $150 a night.</div>
      </div>
      <div className={styles.row}>
        <Avatar member={PEOPLE.mia} size={32} decorative />
        <div className={styles.bubble}>
          <span className={styles.author}>Mia</span>
          Vegetarian here, and I&apos;d love a day in Nara!
        </div>
      </div>
    </div>
  );
}

/** Step 2: what FairVoyage picked up, waiting for the owner to confirm. */
export function ChipsPreview() {
  return (
    <div className={styles.panel}>
      <div className={styles.rowMine}>
        <div className={styles.bubbleMine}>Love it, but my max is $150 a night.</div>
      </div>
      <div className={styles.chipsMine}>
        <Chip variant="dashed" ai trailing="Confirm?">
          Suggested from chat · $150/night max
        </Chip>
      </div>
      <div className={styles.row}>
        <Avatar member={PEOPLE.sarah} size={32} decorative />
        <div className={styles.bubble}>
          <span className={styles.author}>Sarah</span>
          Gion Ryokan, Kyoto · $220 / night
        </div>
      </div>
      <div className={styles.chips}>
        <Chip variant="primary" ai>
          Kyoto Ryokan
        </Chip>
        <Chip variant="green" size="sm" icon={<Check aria-hidden />}>
          Price extracted
        </Chip>
      </div>
    </div>
  );
}

const OPTIONS = [
  { title: 'Split the stay', note: 'Fits both', tone: 'green' as const },
  { title: 'One special night', note: 'Only one ryokan night', tone: 'amber' as const },
  { title: 'Different stays for two nights', note: 'The group sleeps apart', tone: 'amber' as const },
];

/** Step 3: at most three options with trade-offs, then everyone approves. */
export function OptionsPreview() {
  return (
    <div className={styles.panel}>
      <ol className={styles.options}>
        {OPTIONS.map((option, index) => (
          <li key={option.title} className={styles.option}>
            <span className={styles.optionNumber}>{index + 1}</span>
            <span className={styles.optionTitle}>{option.title}</span>
            <Chip size="sm" variant={option.tone}>
              {option.note}
            </Chip>
          </li>
        ))}
      </ol>
      <div className={styles.approvals}>
        <span className={styles.avatars}>
          {Object.values(PEOPLE).map((person) => (
            <Avatar key={person.name} member={person} size={24} ring decorative />
          ))}
        </span>
        <span className={styles.approvalText}>
          <Sparkles aria-hidden />
          3 of 4 approved
        </span>
      </div>
    </div>
  );
}
