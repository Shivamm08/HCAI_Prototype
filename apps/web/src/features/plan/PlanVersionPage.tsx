// One plan version (SPEC 3.7): its fairness and days, compare links and "Restore vN".
import { useState } from 'react';
import { GitCompareArrows, RotateCcw } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { formatDateRange } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, ButtonLink, Chip, EmptyState, Notice, PageHeader, SectionHeader, TopBar, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useTripContext } from '../../shell/TripRoot';
import { useDocumentTitle } from '../../shell/useDocumentTitle';
import { usePersona } from '../../state/persona';
import { ApprovalList, HardLimitBanner, VotingFooter } from './ApprovalPanel';
import { ChangeRequestSheet } from './ChangeRequestSheet';
import { FairnessPanel } from './FairnessPanel';
import { Itinerary } from './Itinerary';
import { PLAN_STATUS_LABELS, approvalCount, daysAndCities } from './planModel';
import styles from './Plan.module.css';

export function PlanVersionPage() {
  const { version: rawVersion = '' } = useParams();
  const version = Number(rawVersion);
  const { tripId, bundle, members, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const navigate = useNavigate();
  const toast = useToast();
  const [changeOpen, setChangeOpen] = useState(false);
  const plan = bundle.plans.find((candidate) => candidate.version === version);
  useDocumentTitle(`Plan v${rawVersion}`, bundle.trip.name);

  const restore = useMutation(() => api.restorePlan(tripId, version), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (created) => {
      toast.success(`Restored: v${created.version} is a new draft copied from v${version}`);
      navigate(paths.plan(tripId));
    },
    onError: (error) => toast.error(error.message),
  });

  const back = paths.plan(tripId);
  if (!plan) {
    return (
      <Screen header={<TopBar back={back} backAriaLabel="Back to the plan" title="Plan" />}>
        <EmptyState title={`There is no plan v${rawVersion}`} action={<ButtonLink to={back}>Back to the plan</ButtonLink>}>
          It may have been removed when the demo was reset.
        </EmptyState>
      </Screen>
    );
  }

  const current = plan.version === bundle.currentPlanVersion;
  const newest = Math.max(...bundle.plans.map((candidate) => candidate.version));
  const open = plan.status === 'draft' || plan.status === 'voting';
  const { yes, total } = approvalCount(plan, bundle.trip.memberIds);
  const by = plan.createdBy === 'fairvoyage' ? 'FairVoyage' : nameOf(plan.createdBy);
  const sub = [formatDateRange(bundle.trip.dateWindow.from, bundle.trip.dateWindow.to), `drafted by ${by}`, plan.status === 'voting' ? `${yes} of ${total} approved` : '']
    .filter(Boolean)
    .join(' · ');

  const footer = plan.status === 'voting' ? (
    <VotingFooter tripId={tripId} plan={plan} personaId={personaId} wishes={bundle.wishes} onRequestChange={() => setChangeOpen(true)} />
  ) : current ? (
    <ButtonLink to={back} size="lg" block variant="secondary">
      Open the current plan
    </ButtonLink>
  ) : (
    <Button size="lg" block icon={<RotateCcw aria-hidden />} loading={restore.pending} onClick={() => void restore.mutate()}>
      Restore v{plan.version}
    </Button>
  );

  return (
    <Screen header={<TopBar back={back} backAriaLabel="Back to the plan" title={`Plan v${plan.version}`} sub={bundle.trip.name} />} footer={footer}>
      <PageHeader
        badge={
          <Chip size="sm" variant={plan.status === 'approved' ? 'green' : plan.status === 'superseded' ? 'neutral' : 'primary'}>
            Plan v{plan.version} · {PLAN_STATUS_LABELS[plan.status]}
          </Chip>
        }
        title={plan.title}
        sub={sub}
      />
      {plan.changeRequest ? (
        <p className={styles.requestQuote}>
          {nameOf(plan.changeRequest.by)} asked: “{plan.changeRequest.text}”
        </p>
      ) : null}
      {!current && plan.status === 'voting' ? (
        <Notice tone="info" title={`v${plan.version} is still up for approval`}>
          A newer draft exists. If the group shares it, it replaces v{plan.version} and everyone is asked again.
        </Notice>
      ) : !current ? (
        <Notice tone="neutral" title={plan.status === 'superseded' ? 'An older version' : 'Not the current version'}>
          Restoring v{plan.version} makes a new draft copied from it. Nothing else changes until the group approves it.
        </Notice>
      ) : null}

      <div className={styles.compareLinks}>
        {plan.basedOn !== undefined && bundle.plans.some((candidate) => candidate.version === plan.basedOn) ? (
          <Link className={styles.compareChip} to={paths.compare(tripId, plan.basedOn, plan.version)}>
            <GitCompareArrows aria-hidden /> Compare with v{plan.basedOn}
          </Link>
        ) : null}
        {plan.version !== newest ? (
          <Link className={styles.compareChip} to={paths.compare(tripId, plan.version, newest)}>
            <GitCompareArrows aria-hidden /> Compare with v{newest}
          </Link>
        ) : null}
      </div>

      <HardLimitBanner
        tripId={tripId}
        plan={plan}
        members={members}
        personaId={personaId}
        wishes={bundle.wishes}
        onRequestChange={plan.status === 'voting' ? () => setChangeOpen(true) : undefined}
      />
      {plan.status === 'voting' || plan.status === 'approved' ? <ApprovalList plan={plan} members={members} personaId={personaId} /> : null}
      <FairnessPanel plan={plan} members={members} personaId={personaId} wishes={bundle.wishes} compact />

      <section className={styles.section} aria-labelledby="version-days">
        <SectionHeader id="version-days" title={daysAndCities(plan)} />
        <Itinerary tripId={tripId} plan={plan} members={members} conflicts={bundle.conflicts} canLock={open} headingId="version-days" />
      </section>

      {plan.status === 'voting' ? (
        <ChangeRequestSheet open={changeOpen} onClose={() => setChangeOpen(false)} tripId={tripId} version={plan.version} />
      ) : null}
    </Screen>
  );
}
