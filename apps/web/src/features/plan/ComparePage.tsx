// Version diff (SPEC 3.7, design screen 12): Before / After, changed days with badges,
// fairness deltas, what was dropped, and "Send vN for a vote" or "Edit again".
import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import type { DiffChange, PlanDiff, PlanVersion } from '@fairvoyage/shared';
import { api, apiPaths, useMutation, usePlanDiff } from '../../api/hooks';
import { Button, ButtonLink, Card, Chip, EmptyState, Notice, PageHeader, SkeletonText, Tabs, TopBar, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useTripContext } from '../../shell/TripRoot';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { ChangeRequestSheet } from './ChangeRequestSheet';
import { PLAN_STATUS_LABELS, deltaChips } from './planModel';
import { DayBlock } from './planParts';
import { PlanItemRow } from './PlanItemRow';
import styles from './Plan.module.css';

type Side = 'before' | 'after';

const CHANGE_TONE: Record<Exclude<DiffChange, 'Same'>, 'primary' | 'amber' | 'green'> = {
  Eased: 'primary',
  Moved: 'primary',
  Added: 'green',
  Dropped: 'amber',
};

export function ComparePage() {
  const params = useParams();
  const from = Number(params.from);
  const to = Number(params.to);
  const { tripId, bundle, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: diff, loading, error } = usePlanDiff(tripId, from, to);
  const [side, setSide] = useState<Side>('after');
  const [editOpen, setEditOpen] = useState(false);
  useDocumentTitle(`v${from} → v${to}`, bundle.trip.name);

  const before = bundle.plans.find((plan) => plan.version === from);
  const after = bundle.plans.find((plan) => plan.version === to);
  const back = paths.plan(tripId);
  const share = useMutation(() => api.sharePlan(tripId, to), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: () => {
      toast.success(`v${to} is up for a vote`);
      navigate(back);
    },
    onError: (error) => toast.error(error.message),
  });

  const requestedBy = after?.changeRequest ? (after.changeRequest.by === personaId ? 'you' : nameOf(after.changeRequest.by)) : undefined;
  const footer =
    after && diff ? (
      after.status === 'draft' ? (
        <>
          <Button size="lg" block loading={share.pending} onClick={() => void share.mutate()}>
            Send v{to} for a vote
          </Button>
          {after.changeRequest && before ? (
            <Button variant="ghost" block onClick={() => setEditOpen(true)}>
              Edit again
            </Button>
          ) : null}
        </>
      ) : (
        <ButtonLink to={after.status === 'superseded' ? paths.planVersion(tripId, to) : back} size="lg" block variant="secondary">
          {after.status === 'superseded' ? `Open v${to}` : 'Open the plan'}
        </ButtonLink>
      )
    ) : undefined;

  return (
    <Screen header={<TopBar back={back} backAriaLabel="Back to the plan" />} footer={footer}>
      <PageHeader eyebrow={requestedBy ? `Requested by ${requestedBy}` : `v${from} → v${to}`} title="What changed" />
      {after?.changeRequest ? <p className={styles.requestQuote}>“{after.changeRequest.text}”</p> : null}
      {after && after.status !== 'draft' ? (
        <Notice tone="neutral">
          v{to} is {PLAN_STATUS_LABELS[after.status].toLowerCase()}.
        </Notice>
      ) : null}

      {loading ? (
        <Card>
          <SkeletonText lines={3} />
        </Card>
      ) : error || !diff || !before || !after ? (
        <EmptyState title="These versions can't be compared" action={<ButtonLink to={back}>Back to the plan</ButtonLink>}>
          {error?.message ?? `There is no v${from} or v${to} in this trip.`}
        </EmptyState>
      ) : (
        <DiffBody diff={diff} before={before} after={after} side={side} onSide={setSide} />
      )}

      {before && after?.changeRequest ? (
        <ChangeRequestSheet open={editOpen} onClose={() => setEditOpen(false)} tripId={tripId} version={before.version} initialText={after.changeRequest.text} />
      ) : null}
    </Screen>
  );
}

interface DiffBodyProps {
  diff: PlanDiff;
  before: PlanVersion;
  after: PlanVersion;
  side: Side;
  onSide: (side: Side) => void;
}

function DiffBody({ diff, before, after, side, onSide }: DiffBodyProps) {
  const { bundle, members } = useTripContext();
  const changed = diff.days.filter((day) => day.change !== 'Same');
  const chips = deltaChips(diff.fairnessDelta.perMember, members);
  const panelId = 'diff-days';

  return (
    <>
      <Tabs
        label="Show the plan before or after the change"
        value={side}
        onChange={(value) => onSide(value as Side)}
        items={[
          { label: `v${before.version} · Before`, value: 'before', controls: panelId },
          { label: `v${after.version} · After`, value: 'after', controls: panelId },
        ]}
      />

      <div id={panelId} role="tabpanel" aria-label={side === 'before' ? `v${before.version}, before` : `v${after.version}, after`}>
        {changed.length === 0 ? (
          <Card padding="md">
            <p className="fv-body">No day changed between these versions.</p>
          </Card>
        ) : (
          <Card as="ul" padding="none" aria-label="Changed days">
            {changed.map((entry) => {
              const day = side === 'before' ? entry.before : entry.after;
              const tone = CHANGE_TONE[entry.change as Exclude<DiffChange, 'Same'>];
              return (
                <li key={entry.date} className={styles.diffRow}>
                  <details className={styles.diffDetails}>
                    <summary className={styles.diffSummary}>
                      <DayBlock date={entry.date} />
                      <span className={styles.dayText}>
                        <span className={styles.dayTitle}>{day ? day.title : side === 'before' ? 'Not in this version yet' : 'Removed in this version'}</span>
                      </span>
                      <Chip size="sm" variant={tone}>
                        {entry.change}
                      </Chip>
                    </summary>
                    {day ? (
                      <ul className={styles.itemList}>
                        {day.items.map((item) => (
                          <PlanItemRow key={item.id} item={item} members={members} conflicts={bundle.conflicts} />
                        ))}
                      </ul>
                    ) : null}
                  </details>
                </li>
              );
            })}
          </Card>
        )}
      </div>

      <Card padding="md" className={styles.deltaCard} aria-labelledby="diff-fairness">
        <div className={styles.deltaHead}>
          <h2 id="diff-fairness" className="fv-title-card">
            Group fairness
          </h2>
          <p className={styles.deltaScore} aria-label={`From about ${before.fairness.group}% to about ${after.fairness.group}%`}>
            <span className={styles.deltaBefore}>{before.fairness.group}%</span>
            <ArrowRight aria-hidden />
            <span>{after.fairness.group}%</span>
          </p>
        </div>
        <div className={styles.deltaChips}>
          {chips.map((chip) => (
            <Chip key={chip.label} size="md" variant={chip.tone}>
              {chip.label}
            </Chip>
          ))}
        </div>
        {diff.notes.length > 0 ? (
          <ul className={styles.notes}>
            {diff.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        ) : null}
        {after.fairness.breaksHardLimit.length === 0 ? (
          <p className={styles.noLimits}>
            <Check aria-hidden /> No hard limit is broken in v{after.version}.
          </p>
        ) : (
          <p className={styles.limitWarn}>v{after.version} breaks a hard limit. The person affected must accept it before it can be approved.</p>
        )}
      </Card>
    </>
  );
}
