import { createContext, useCallback, useContext, useId, useMemo, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import type { AIInfo, Certainty } from '@fairvoyage/shared';
import { useAIInfo } from '../api/hooks';
import { AboutAIOpenerProvider, ButtonLink, Card, Chip, Notice, SectionHeader, Sheet, Skeleton, StatusBadge } from '../design/components';
import { paths } from '../paths';
import styles from './AboutAI.module.css';

// "How FairVoyage's AI works" (SPEC 3.8). The same content is used by the /about-ai page
// and by the sheet that opens from every AI badge.

export function aiModeLabel(info: AIInfo | undefined): string {
  if (!info) return 'AI';
  switch (info.mode) {
    case 'demo':
      return 'Demo AI';
    case 'off':
      return 'AI off';
    default:
      return info.available ? `Live AI · ${info.model ?? info.mode}` : 'Live AI unavailable · demo rules';
  }
}

const DOES = [
  'Reads the trip chat and picks up wishes: budget, dates, pace, diet and must-dos.',
  'Sorts shared links, reels and screenshots into idea cards, and says why each card is in its category.',
  'Spots conflicts between wishes and suggests at most 3 compromises, each with its trade-off.',
  'Breaks ties in a vote with middle-ground options.',
  'Drafts a day-by-day plan and shows what each person gets and gives up.',
];

const DOES_NOT = [
  'Decide for you. Wishes stay "Suggested" until their owner confirms them, and nothing is final until the group approves.',
  'Book or pay for anything.',
  'Pass off a guess as a fact. Prices it works out itself are marked "Estimated", and anything that is not in the source says "Not found".',
  'Send your profile or other trips to an AI provider.',
];

const CERTAINTIES: Certainty[] = ['extracted', 'estimated', 'notFound', 'verified'];

export interface AboutAIContentProps {
  /** Shorter version for the sheet (with a link to the full page). */
  compact?: boolean;
}

export function AboutAIContent({ compact = false }: AboutAIContentProps) {
  const { data: info, loading } = useAIInfo();
  // The page and the sheet can both be on screen, so heading ids must be unique.
  const id = useId();

  return (
    <div className={styles.content}>
      <Card className={styles.mode}>
        <div className={styles.modeLine}>
          <span className={styles.modeIcon}>
            <Sparkles aria-hidden />
          </span>
          <div className={styles.modeText}>
            <p className={styles.modeLabel}>Current mode</p>
            {loading ? <Skeleton width={140} height={18} /> : <p className={styles.modeName}>{aiModeLabel(info)}</p>}
          </div>
        </div>
        {info ? <p className={styles.privacy}>{info.privacyNote}</p> : null}
      </Card>

      <section className={styles.section} aria-labelledby={`${id}-does`}>
        <SectionHeader id={`${id}-does`} title="What it does" as="h3" />
        <Card>
          <ul className={styles.list}>
            {(compact ? DOES.slice(0, 3) : DOES).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>
      </section>

      <section className={styles.section} aria-labelledby={`${id}-doesnt`}>
        <SectionHeader id={`${id}-doesnt`} title="What it never does" as="h3" />
        <Card>
          <ul className={styles.list}>
            {(compact ? DOES_NOT.slice(0, 3) : DOES_NOT).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </Card>
      </section>

      <Notice tone="warning" title="It can be wrong">
        Prices are estimates and places change. Always check before you book.
      </Notice>

      <section className={styles.section} aria-labelledby={`${id}-badges`}>
        <SectionHeader id={`${id}-badges`} title="How sure it is" as="h3" />
        <Card>
          <ul className={styles.badges}>
            {CERTAINTIES.map((status) => (
              <li key={status} className={styles.badgeRow}>
                <StatusBadge status={status} size="md" showHint={false} />
                <span className={styles.badgeHint}>{certaintyExplanation[status]}</span>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      {!compact ? (
        <section className={styles.section} aria-labelledby={`${id}-correct`}>
          <SectionHeader id={`${id}-correct`} title="How to correct it" as="h3" />
          <Card>
            <ul className={styles.list}>
              <li>Tap any chip or card to see the message it came from and why.</li>
              <li>Confirm, edit or dismiss what it picked up. Ignoring a suggestion never accepts it.</li>
              <li>Ask for another suggestion, or keep a conflict flagged for the group.</li>
              <li>Turn AI processing off in Profile → Data permissions.</li>
            </ul>
          </Card>
        </section>
      ) : null}

      <p className={styles.marker}>
        <Chip size="sm" variant="primary" ai>
          AI
        </Chip>
        <span>marks everything the AI made.</span>
      </p>
    </div>
  );
}

const certaintyExplanation: Record<Certainty, string> = {
  extracted: 'Written in the message or link it came from.',
  estimated: 'Inferred, so check it before booking.',
  notFound: 'Not in the source yet. You can add it.',
  verified: 'Confirmed by someone in the group.',
};

interface AboutAIContextValue {
  open: () => void;
  close: () => void;
}

const AboutAIContext = createContext<AboutAIContextValue | null>(null);

/** Provides the About AI sheet; AI badges anywhere in the app open it. */
export function AboutAIProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => ({ open: show, close }), [show, close]);

  return (
    <AboutAIContext.Provider value={value}>
      <AboutAIOpenerProvider value={show}>
        {children}
        <AboutAISheet open={open} onClose={close} />
      </AboutAIOpenerProvider>
    </AboutAIContext.Provider>
  );
}

function AboutAISheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pathname } = useLocation();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="How FairVoyage's AI works"
      icon={<Sparkles />}
      size="tall"
      footer={
        pathname !== paths.aboutAI ? (
          <ButtonLink to={paths.aboutAI} variant="secondary" block onClick={onClose}>
            Open the full page
          </ButtonLink>
        ) : undefined
      }
    >
      <AboutAIContent compact />
    </Sheet>
  );
}

/** Opens or closes the About AI sheet. */
export function useAboutAI(): AboutAIContextValue {
  const value = useContext(AboutAIContext);
  if (!value) throw new Error('useAboutAI must be used inside <AboutAIProvider>.');
  return value;
}
