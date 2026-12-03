// Decide (SPEC 3.6): Wishes · Votes · To sort out on one page, with sticky section chips.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ButtonLink, CountBadge, cx } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { PinnedBanner } from '../../shell/TripLayout';
import { useTripContext } from '../../shell/TripRoot';
import { AllSorted, isAllSorted } from './AllSorted';
import { ConflictsSection } from './ConflictsSection';
import { DECIDE_SECTIONS, isDecideSection, sectionId, unsettledConflicts, type DecideSection } from './decideModel';
import { VotesSection } from './VotesSection';
import { WishesSection } from './WishesSection';
import styles from './Decide.module.css';

const SECTION_LABELS: Record<DecideSection, string> = { wishes: 'Wishes', votes: 'Votes', conflicts: 'To sort out' };

export function DecidePage() {
  const { tripId, bundle } = useTripContext();
  const [params] = useSearchParams();
  const scrollRef = useRef<HTMLElement>(null);
  const chipsRef = useRef<HTMLElement>(null);
  const [active, setActive] = useState<DecideSection>('wishes');
  const unsettled = unsettledConflicts(bundle.conflicts);
  const firstToReview = unsettled.find((conflict) => conflict.status === 'open') ?? unsettled[0];

  const jumpTo = useCallback((section: DecideSection, smooth: boolean) => {
    const target = document.getElementById(sectionId(section));
    if (!target) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'start', behavior: smooth && !reduceMotion ? 'smooth' : 'auto' });
    target.focus({ preventScroll: true });
    setActive(section);
  }, []);

  // Links such as "?section=conflicts" (digest items, Back from a conflict) open at that section.
  const requested = params.get('section');
  useEffect(() => {
    if (!isDecideSection(requested)) return;
    const frame = requestAnimationFrame(() => jumpTo(requested, false));
    return () => cancelAnimationFrame(frame);
  }, [requested, jumpTo]);

  // The chip of the section at the top of the scroll area is the active one.
  useEffect(() => {
    const root = scrollRef.current;
    if (!root) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = root.getBoundingClientRect().top + (chipsRef.current?.offsetHeight ?? 0) + 24;
      let current: DecideSection = 'wishes';
      for (const section of DECIDE_SECTIONS) {
        const element = document.getElementById(sectionId(section));
        if (element && element.getBoundingClientRect().top <= top) current = section;
      }
      // Scrolled to the end: the last section counts even when it is too short to reach the top.
      if (root.scrollTop > 0 && root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = 'conflicts';
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      root.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const footer = firstToReview ? (
    <ButtonLink to={paths.conflict(tripId, firstToReview.id)} size="lg" block>
      {unsettled.length === 1 ? 'Review 1 conflict' : `Review ${unsettled.length} conflicts`}
    </ButtonLink>
  ) : undefined;

  return (
    <>
      {isAllSorted(bundle) ? (
        <PinnedBanner>
          <AllSorted tripId={tripId} hasPlan={bundle.plans.length > 0} look="bar" />
        </PinnedBanner>
      ) : null}
      <Screen scrollRef={scrollRef} footer={footer} label="Decide">
        <nav ref={chipsRef} className={styles.sectionChips} aria-label="Sections">
          {DECIDE_SECTIONS.map((section) => (
            <button
              key={section}
              type="button"
              className={cx(styles.sectionChip, active === section && styles.sectionChipOn)}
              aria-current={active === section ? 'true' : undefined}
              onClick={() => jumpTo(section, true)}
            >
              {SECTION_LABELS[section]}
              {section === 'conflicts' ? (
                <CountBadge count={unsettled.length} label={`${unsettled.length} to sort out`} tone="amber" />
              ) : null}
            </button>
          ))}
        </nav>
        <WishesSection />
        <VotesSection />
        <ConflictsSection />
      </Screen>
    </>
  );
}
