// See SPEC 3.3. "Import & organize": progress while the server stores and organizes the chat, then the result.
import { useEffect, useRef, useState } from 'react';
import { Check, CircleCheck, ImageOff, Lightbulb, MessageCircle, ShieldOff, Sparkles, Swords } from 'lucide-react';
import { plural, type ImportResult } from '@fairvoyage/shared';
import { ButtonLink, Card, Notice, cx } from '../../design/components';
import { paths } from '../../paths';
import { organizedLine } from './newTripModel';
import styles from './NewTripPage.module.css';

const STEPS = ['Saving the messages', 'Finding ideas and links', 'Picking up wishes', 'Checking for conflicts'];
const STEP_MS = 450;

/** Steps tick by while the request runs; all of them are checked once it is done. */
export function ImportProgress({ messages, people, tripName }: { messages: number; people: number; tripName: string }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setStep((current) => Math.min(current + 1, STEPS.length - 1)), STEP_MS);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <Card className={styles.progressCard} role="status" aria-live="polite" aria-busy>
      <span className={styles.progressIcon} aria-hidden>
        <Sparkles />
      </span>
      <h2 className={styles.progressTitle}>Importing {tripName}</h2>
      <p className={styles.progressSub}>
        {plural(messages, 'message')} from {plural(people, 'person', 'people')}
      </p>
      <div className={styles.progressBar} aria-hidden>
        <span className={styles.progressFill} style={{ width: `${((step + 1) / (STEPS.length + 1)) * 100}%` }} />
      </div>
      <ol className={styles.progressSteps}>
        {STEPS.map((label, index) => (
          <li key={label} className={cx(styles.progressStep, index < step && styles.progressStepDone, index === step && styles.progressStepNow)}>
            <span className={styles.progressMark} aria-hidden>
              {index < step ? <Check /> : null}
            </span>
            {label}
            {index === step ? '…' : ''}
          </li>
        ))}
      </ol>
    </Card>
  );
}

export interface ImportDoneProps {
  result: ImportResult;
  /** AI is off on the server, so nothing was organized. */
  aiOff: boolean;
  /** The person's own AI processing is off, so their messages were not read. */
  myAIOff: boolean;
}

/** "Organized 38 messages: 9 ideas, 7 wishes waiting for confirmation." with the way into the new trip. */
export function ImportDone({ result, aiOff, myAIOff }: ImportDoneProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { organized, trip } = result;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const stats = [
    { label: plural(organized.messages ?? 0, 'message'), icon: <MessageCircle aria-hidden /> },
    { label: plural(organized.ideas, 'idea'), icon: <Lightbulb aria-hidden /> },
    { label: `${plural(organized.wishes, 'wish', 'wishes')} to confirm`, icon: <Sparkles aria-hidden /> },
    ...(organized.conflicts > 0 ? [{ label: `${organized.conflicts} to sort out`, icon: <Swords aria-hidden /> }] : []),
  ];

  return (
    <div className={styles.done}>
      <Card className={styles.doneCard}>
        <span className={styles.doneIcon} aria-hidden>
          <CircleCheck />
        </span>
        <h1 ref={headingRef} tabIndex={-1} className={styles.doneTitle}>
          {trip.name} is ready
        </h1>
        <p className={styles.doneLine} role="status">
          {organizedLine(result, aiOff)}
        </p>
        <ul className={styles.doneStats} aria-label="What was imported">
          {stats.map((stat) => (
            <li key={stat.label} className={styles.doneStat}>
              {stat.icon}
              {stat.label}
            </li>
          ))}
        </ul>
      </Card>
      {organized.unreadable ? (
        <Notice tone="warning" icon={<ImageOff aria-hidden />} title={`${plural(organized.unreadable, 'photo')} couldn't be read`}>
          The export has no pictures, so FairVoyage didn&apos;t guess. Find {organized.unreadable === 1 ? 'it' : 'them'} in Ideas to add details or skip.
        </Notice>
      ) : null}
      {myAIOff && !aiOff ? (
        <Notice tone="neutral" icon={<ShieldOff aria-hidden />} title="AI processing is off for you">
          Your own messages were imported but not organized. You can turn it on in Profile → Data permissions.
        </Notice>
      ) : null}
      <p className={styles.doneHint}>Everything picked up from the chat waits for its owner to confirm. Nothing is decided yet.</p>
    </div>
  );
}

/** Footer of the result: into the new trip's chat, or straight to its ideas. */
export function ImportDoneActions({ tripId }: { tripId: string }) {
  return (
    <>
      <ButtonLink to={paths.chat(tripId)} size="lg" block icon={<MessageCircle />}>
        Open chat
      </ButtonLink>
      <ButtonLink to={paths.ideas(tripId)} variant="secondary" block icon={<Lightbulb />}>
        See ideas
      </ButtonLink>
    </>
  );
}
