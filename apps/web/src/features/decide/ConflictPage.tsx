// Conflict detail (SPEC 3.6, design screens 07 and 08): facts, suggestion carousel and actions.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { BotOff, ChevronLeft, ChevronRight, CircleCheck, Flag, FlagOff, PencilLine, Sparkles } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { MAX_SUGGESTIONS_PER_CONFLICT, type Conflict } from '@fairvoyage/shared';
import { api, apiPaths, useAIInfo, useMutation, useProfile } from '../../api/hooks';
import { Button, ButtonLink, Chip, EmptyState, IconButton, Notice, PageHeader, TopBar, cx, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useTripContext } from '../../shell/TripRoot';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { AllSorted } from './AllSorted';
import { conflictPosition, memberLine, nextUnsettled, orderedConflicts } from './decideModel';
import { SuggestionCard } from './SuggestionCard';
import styles from './Decide.module.css';

const NO_MORE = 'No more options. Edit a wish or keep it flagged.';
const FLAGGED = 'Still flagged. The group gets a reminder before the plan is final.';
const SWIPE_PX = 48;

export function ConflictPage() {
  const { conflictId = '' } = useParams();
  const { tripId, bundle, members, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();
  const { data: profile } = useProfile();
  const { data: aiInfo } = useAIInfo();
  const conflict = bundle.conflicts.find((candidate) => candidate.id === conflictId);
  // New suggestions need AI processing (SPEC 3.8: when it is off, the UI says so).
  const aiOff = aiInfo?.mode === 'off' ? 'everyone' : profile && !profile.permissions.aiProcessing ? 'me' : undefined;
  useDocumentTitle(conflict?.title, bundle.trip.name);

  // The carousel starts at the first suggestion for every conflict.
  const [carousel, setCarousel] = useState({ conflictId, index: 0 });
  const index = carousel.conflictId === conflictId ? carousel.index : 0;
  const setIndex = (next: number) => setCarousel({ conflictId, index: next });

  const refetch = [apiPaths.trip(tripId)];
  const fail = (error: { message: string }) => toast.error(error.message);
  // Every action names the conflict it was made on. "Next conflict" reuses this page for
  // another conflict, and the Undo toast of the previous one must still undo that one.
  const undo = useMutation((id: string) => api.undoConflict(tripId, id), { refetch, onError: fail });
  const resolve = useMutation(({ id, suggestionId }: { id: string; suggestionId: string }) => api.resolveConflict(tripId, id, suggestionId), {
    refetch,
    onSuccess: (_updated, { id }) => toast.undo('Plan updated', () => void undo.mutate(id)),
    onError: fail,
  });
  const more = useMutation((id: string) => api.moreSuggestions(tripId, id), {
    refetch,
    onSuccess: (updated) => setCarousel({ conflictId: updated.id, index: updated.suggestions.length - 1 }),
    onError: (error) => (error.code === 'no_more_suggestions' ? toast.show({ message: NO_MORE }) : fail(error)),
  });
  const unflag = useMutation((id: string) => api.unflagConflict(tripId, id), { refetch, onError: fail });
  const flag = useMutation((id: string) => api.flagConflict(tripId, id), {
    refetch,
    onSuccess: (_updated, id) => toast.undo(FLAGGED, () => void unflag.mutate(id)),
    onError: fail,
  });

  const back = `${paths.decide(tripId)}?section=conflicts`;
  if (!conflict) {
    return (
      <Screen header={<TopBar back={back} backAriaLabel="Back to Decide" />}>
        <EmptyState
          icon={<CircleCheck aria-hidden />}
          tone="green"
          title="This one is gone"
          action={
            <ButtonLink to={back} variant="primary">
              Back to Decide
            </ButtonLink>
          }
        >
          It no longer applies, for example because someone changed a wish, so there is nothing left to pick here.
        </EmptyState>
      </Screen>
    );
  }

  const { index: position, total } = conflictPosition(bundle.conflicts, conflict.id);
  const next = nextUnsettled(bundle.conflicts, conflict.id);
  const hasPlan = bundle.plans.length > 0;
  const suggestions = conflict.suggestions;
  const shown = Math.min(index, Math.max(0, suggestions.length - 1));
  const suggestion = suggestions[shown];
  const accepted = suggestions.find((candidate) => candidate.id === conflict.resolution?.suggestionId);
  const noMore = suggestions.length >= MAX_SUGGESTIONS_PER_CONFLICT;
  const busy = resolve.pending || undo.pending || flag.pending || unflag.pending;
  // People in the conflict first, then everyone else, for the fit row.
  const fitMembers = [
    ...conflict.memberIds.map((id) => members.find((member) => member.id === id)).filter((member) => member !== undefined),
    ...members.filter((member) => !conflict.memberIds.includes(member.id)),
  ];

  const header = (
    <TopBar
      back={back}
      backAriaLabel="Back to Decide"
      right={<ConflictProgress conflicts={bundle.conflicts} position={position} total={total} />}
    />
  );

  if (conflict.status === 'resolved') {
    return (
      <Screen
        header={header}
        footer={
          next ? (
            <ButtonLink to={paths.conflict(tripId, next.id)} size="lg" block>
              Next conflict
            </ButtonLink>
          ) : (
            <AllSorted tripId={tripId} hasPlan={hasPlan} />
          )
        }
      >
        <PageHeader eyebrow={memberLine(conflict.memberIds, nameOf)} eyebrowTone="amber" title={conflict.title} />
        <Facts conflict={conflict} />
        <Notice
          tone="success"
          icon={<CircleCheck aria-hidden />}
          title={accepted ? `Sorted: ${accepted.title}` : 'Sorted'}
          action={
            <Button size="sm" variant="secondary" loading={undo.pending} onClick={() => void undo.mutate(conflict.id)}>
              Reopen
            </Button>
          }
        >
          {conflict.resolution ? `${conflict.resolution.by === personaId ? 'You' : nameOf(conflict.resolution.by)} accepted it. The plan uses it.` : null}
        </Notice>
        {accepted ? (
          <SuggestionCard
            suggestion={accepted}
            members={fitMembers}
            focusIds={conflict.memberIds}
            meId={personaId}
            nameOf={nameOf}
            selected
            header={
              <div className={styles.cardHead}>
                <Chip size="sm" variant="green" icon={<CircleCheck aria-hidden />}>
                  Accepted
                </Chip>
              </div>
            }
          />
        ) : null}
      </Screen>
    );
  }

  const flagged = conflict.status === 'flagged';
  const footer = (
    <>
      {suggestion ? (
        <Button size="lg" block loading={resolve.pending} disabled={busy} onClick={() => void resolve.mutate({ id: conflict.id, suggestionId: suggestion.id })}>
          Accept &amp; update plan
        </Button>
      ) : null}
      <div className={styles.actionsRow}>
        <Button
          variant="secondary"
          size="lg"
          loading={more.pending}
          disabled={noMore || busy || aiOff !== undefined}
          aria-describedby={aiOff ? 'conflict-ai-off' : noMore ? 'conflict-no-more' : undefined}
          onClick={() => void more.mutate(conflict.id)}
        >
          Suggest another
        </Button>
        {flagged ? (
          <Button variant="secondary" size="lg" icon={<FlagOff aria-hidden />} loading={unflag.pending} disabled={busy} onClick={() => void unflag.mutate(conflict.id)}>
            Unflag
          </Button>
        ) : (
          <Button variant="amber" size="lg" icon={<Flag aria-hidden />} loading={flag.pending} disabled={busy} onClick={() => void flag.mutate(conflict.id)}>
            Keep flagged
          </Button>
        )}
      </div>
    </>
  );

  return (
    <Screen header={header} footer={footer}>
      <PageHeader eyebrow={memberLine(conflict.memberIds, nameOf)} eyebrowTone="amber" title={conflict.title} />
      <Facts conflict={conflict} />

      {flagged ? (
        <Notice
          tone="warning"
          icon={<Flag aria-hidden />}
          title={FLAGGED}
          action={
            next ? (
              <ButtonLink to={paths.conflict(tripId, next.id)} size="sm" variant="secondary">
                Next conflict
              </ButtonLink>
            ) : undefined
          }
        />
      ) : null}

      {suggestion ? (
        <Carousel
          count={suggestions.length}
          index={shown}
          onMove={setIndex}
          label={`Suggestions for ${conflict.title}`}
          current={`Suggestion ${shown + 1} of ${suggestions.length}: ${suggestion.title}`}
        >
          <SuggestionCard
            key={suggestion.id}
            suggestion={suggestion}
            members={fitMembers}
            focusIds={conflict.memberIds}
            meId={personaId}
            nameOf={nameOf}
            titleId="conflict-suggestion-title"
            header={<CarouselHead index={shown} count={suggestions.length} onMove={setIndex} />}
          />
        </Carousel>
      ) : (
        <EmptyState compact icon={<Sparkles aria-hidden />} title="No suggestions yet">
          Ask for one with Suggest another, or keep it flagged for now.
        </EmptyState>
      )}

      {aiOff ? (
        <Notice
          tone="neutral"
          icon={<BotOff aria-hidden />}
          title={aiOff === 'me' ? 'AI is off for you' : 'AI is off in this demo'}
          action={
            aiOff === 'me' ? (
              <ButtonLink to={paths.permissions} size="sm" variant="secondary">
                Turn on
              </ButtonLink>
            ) : undefined
          }
        >
          <span id="conflict-ai-off">FairVoyage can't suggest more options while AI processing is off. You can still accept a suggestion shown here, or keep it flagged.</span>
        </Notice>
      ) : null}

      {noMore && !aiOff ? (
        <Notice
          tone="neutral"
          title={NO_MORE}
          action={
            <ButtonLink to={`${paths.decide(tripId)}?section=wishes`} size="sm" variant="secondary" icon={<PencilLine aria-hidden />}>
              Edit a wish
            </ButtonLink>
          }
        >
          <span id="conflict-no-more">FairVoyage showed all {MAX_SUGGESTIONS_PER_CONFLICT} options it has.</span>
        </Notice>
      ) : null}
    </Screen>
  );
}

/** "▬ ▬ 1 of 2" at the top right (design screen 07). */
function ConflictProgress({ conflicts, position, total }: { conflicts: Conflict[]; position: number; total: number }) {
  const ordered = orderedConflicts(conflicts);
  return (
    <div className={styles.progress} role="img" aria-label={`Conflict ${position + 1} of ${total}`}>
      {total <= 6 ? (
        <span className={styles.progressBars} aria-hidden>
          {ordered.map((item, itemIndex) => (
            <span
              key={item.id}
              className={cx(styles.progressBar, (itemIndex <= position || item.status === 'resolved') && styles.progressBarOn)}
            />
          ))}
        </span>
      ) : null}
      <span className={styles.progressText} aria-hidden>
        {position + 1} of {total}
      </span>
    </div>
  );
}

/** Two fact tiles: "$220 · Sarah's Ryokan", "$150 · Your max / night" (labels are persona-relative). */
function Facts({ conflict }: { conflict: Conflict }) {
  if (conflict.facts.length === 0) return null;
  return (
    <dl className={styles.facts}>
      {conflict.facts.map((fact) => (
        <div key={`${fact.label}-${fact.value}`} className={styles.fact}>
          <dt className={styles.factLabel}>{fact.label}</dt>
          <dd className={styles.factValue}>{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

interface CarouselProps {
  count: number;
  index: number;
  onMove: (index: number) => void;
  label: string;
  /** Announced when the shown suggestion changes. */
  current: string;
  children: ReactNode;
}

/** Swipe left or right to move between suggestions; the arrows and dots in the card head do the same for mouse and keyboard. */
function Carousel({ count, index, onMove, label, current, children }: CarouselProps) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const from = start.current;
    start.current = null;
    if (!from || from.id !== event.pointerId) return;
    const dx = event.clientX - from.x;
    const dy = event.clientY - from.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && index < count - 1) onMove(index + 1);
    if (dx > 0 && index > 0) onMove(index - 1);
  };

  return (
    <section
      className={styles.carousel}
      aria-roledescription="carousel"
      aria-label={label}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      <p className="fv-sr-only" aria-live="polite">
        {current}
      </p>
      {children}
    </section>
  );
}

/** "✦ Suggestion 1 of 3" with arrows and dots. */
function CarouselHead({ index, count, onMove }: { index: number; count: number; onMove: (index: number) => void }) {
  return (
    <div className={styles.cardHead}>
      <span className={styles.cardCount}>
        <Sparkles aria-hidden />
        Suggestion {index + 1} of {count}
      </span>
      <span className={styles.pager}>
        <IconButton size="sm" variant="plain" label="Previous suggestion" icon={<ChevronLeft />} disabled={index === 0} onClick={() => onMove(index - 1)} />
        <span className={styles.dots}>
          {Array.from({ length: count }, (_, dot) => (
            <button
              key={dot}
              type="button"
              className={cx(styles.dot, dot === index && styles.dotOn)}
              aria-label={`Show suggestion ${dot + 1}`}
              aria-current={dot === index ? 'true' : undefined}
              onClick={() => onMove(dot)}
            />
          ))}
        </span>
        <IconButton size="sm" variant="plain" label="Next suggestion" icon={<ChevronRight />} disabled={index >= count - 1} onClick={() => onMove(index + 1)} />
      </span>
    </div>
  );
}
