// See SPEC 3.1. Three swipeable steps, then the demo persona and a short consent card.
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight, Plane, ShieldCheck } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Button, Card, cx } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { markOnboarded } from '../../state/onboarding';
import { usePersona } from '../../state/persona';
import { ChatPreview, ChipsPreview, OptionsPreview } from './WelcomeIllustrations';
import styles from './WelcomePage.module.css';

interface Step {
  title: string;
  text: string;
  Illustration: () => JSX.Element;
}

const STEPS: readonly Step[] = [
  { title: 'Plan in the chat you already use.', text: 'Start a trip chat in FairVoyage, or import your WhatsApp group chat.', Illustration: ChatPreview },
  { title: 'FairVoyage keeps track for you.', text: "Wishes and ideas are picked up from the chat. You confirm what's right.", Illustration: ChipsPreview },
  { title: 'Fair options, everyone agrees.', text: 'At most 3 options, each with its trade-offs. Nothing is final until the group approves.', Illustration: OptionsPreview },
];

/** The last screen comes after the three steps; "Skip" goes straight to it, so consent is never skipped. */
const READY = STEPS.length;
const SWIPE_PX = 48;

/** Only in-app paths that are not the welcome itself (the first-run redirect passes where the person was going). */
function returnPath(state: unknown): string {
  const from = (state as { from?: unknown } | null)?.from;
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || from.startsWith(paths.welcome)) return paths.trips;
  return from;
}

export function WelcomePage() {
  useDocumentTitle('Welcome');
  const navigate = useNavigate();
  const location = useLocation();
  const { persona } = usePersona();
  const [step, setStep] = useState(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const ready = step === READY;

  const goTo = (next: number) => setStep(Math.max(0, Math.min(READY, next)));

  function finish(to: string) {
    markOnboarded();
    navigate(to, { replace: true });
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    swipe.current = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    goTo(dx < 0 ? step + 1 : step - 1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowRight') goTo(step + 1);
    else if (event.key === 'ArrowLeft') goTo(step - 1);
    else return;
    event.preventDefault();
  }

  const name = persona?.name ?? 'Alex';

  return (
    <Screen
      header={
        <div className={styles.topBar}>
          {step > 0 ? (
            <button type="button" className={styles.textButton} onClick={() => goTo(step - 1)}>
              <ChevronLeft aria-hidden />
              Back
            </button>
          ) : (
            <span />
          )}
          {!ready ? (
            <button type="button" className={styles.textButton} onClick={() => goTo(READY)}>
              Skip
            </button>
          ) : null}
        </div>
      }
      footer={
        ready ? (
          <>
            <Button size="lg" block onClick={() => finish(returnPath(location.state))}>
              Get started
            </Button>
            <Button variant="ghost" block icon={<ShieldCheck />} onClick={() => finish(paths.permissions)}>
              Review permissions
            </Button>
          </>
        ) : (
          <div className={styles.stepControls}>
            <div className={styles.dots} role="group" aria-label="Steps">
              {STEPS.map((item, index) => (
                <button
                  key={item.title}
                  type="button"
                  className={cx(styles.dot, index === step && styles.dotActive)}
                  aria-label={`Step ${index + 1} of ${STEPS.length}: ${item.title}`}
                  aria-current={index === step ? 'step' : undefined}
                  onClick={() => goTo(index)}
                />
              ))}
            </div>
            <Button size="lg" iconAfter={<ChevronRight />} onClick={() => goTo(step + 1)} className={styles.next}>
              Next
            </Button>
          </div>
        )
      }
    >
      <div className={styles.brand}>
        <span className={styles.logo}>
          <Plane aria-hidden />
        </span>
        <span className={styles.brandName}>FairVoyage</span>
      </div>

      {ready ? (
        <div className={styles.ready}>
          <h1 className={styles.title}>You&apos;re all set</h1>
          <Card className={styles.persona}>
            <Avatar member={persona ?? { name }} size={48} decorative />
            <p className={styles.personaText}>
              <span>
                You&apos;ll be <strong>{name}</strong> in this demo.
              </span>
              <span className={styles.personaHint}>Switch people any time with “Viewing as” above the phone.</span>
            </p>
          </Card>
          <Card className={styles.consent} aria-labelledby="welcome-consent">
            <span className={styles.consentIcon}>
              <ShieldCheck aria-hidden />
            </span>
            <p id="welcome-consent">
              FairVoyage can read your trip chats and the links you share. You can change this anytime in Profile → Data permissions.
            </p>
          </Card>
        </div>
      ) : (
        <div
          className={styles.carousel}
          role="region"
          aria-roledescription="carousel"
          aria-label="How FairVoyage works"
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (swipe.current = null)}
        >
          <div className={styles.track} style={{ transform: `translateX(${-step * 100}%)` }}>
            {STEPS.map(({ title, text, Illustration }, index) => (
              <section
                key={title}
                className={styles.slide}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${STEPS.length}`}
                aria-hidden={index !== step}
              >
                {index === step ? <h1 className={styles.title}>{title}</h1> : <h2 className={styles.title}>{title}</h2>}
                <p className={styles.lead}>{text}</p>
                <div className={styles.illustration} aria-hidden>
                  <Illustration />
                </div>
              </section>
            ))}
          </div>
          <p className="fv-sr-only" aria-live="polite">
            {`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]?.title ?? ''}`}
          </p>
        </div>
      )}
    </Screen>
  );
}
