// The Plan tab (SPEC 3.7): no plan yet, draft, up for approval, or the final plan.
import { useEffect, useRef, useState } from 'react';
import { ChevronRight, GitCompareArrows, Map as MapIcon, Vote } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateRange, plural, type PlanVersion } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, ButtonLink, Card, Chip, EmptyState, Notice, PageHeader, SectionHeader, useToast } from '../../design/components';
import { paths } from '../../paths';
import { Screen } from '../../shell/Screen';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { ApprovalList, HardLimitBanner, VotingFooter } from './ApprovalPanel';
import { ChangeRequestSheet } from './ChangeRequestSheet';
import { FairnessPanel } from './FairnessPanel';
import { ExportIcsButton, FinalPlan } from './FinalPlan';
import { Itinerary } from './Itinerary';
import { PLAN_STATUS_LABELS, approvalCount, daysAndCities } from './planModel';
import styles from './Plan.module.css';

export function PlanPage() {
  const { tripId, bundle } = useTripContext();
  const plan = bundle.plans.find((version) => version.version === bundle.currentPlanVersion);
  if (!plan) return <NoPlan />;
  if (plan.status === 'approved') {
    return (
      <Screen footer={<ExportIcsButton tripId={tripId} plan={plan} />}>
        <FinalPlan tripId={tripId} plan={plan} members={bundle.members} conflicts={bundle.conflicts} />
        <VersionList plans={bundle.plans} current={plan.version} tripId={tripId} />
      </Screen>
    );
  }
  return <OpenPlan plan={plan} />;
}

/** "Sort out N things first", or "Draft plan v1" (SPEC 3.7, no plan yet). */
function NoPlan() {
  const { tripId, bundle } = useTripContext();
  const toast = useToast();
  const draft = useMutation(() => api.draftPlan(tripId), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (created) => toast.success(`Plan v${created.version} drafted`),
    onError: (error) => toast.error(error.message),
  });
  const open = bundle.conflicts.filter((conflict) => conflict.status !== 'resolved').length;
  const destinationVote = bundle.trip.destinationUndecided ? bundle.polls.find((poll) => poll.status !== 'decided') : undefined;

  if (destinationVote) {
    return (
      <Screen>
        <EmptyState
          icon={<Vote aria-hidden />}
          title="Decide where to go first"
          action={<ButtonLink to={paths.poll(tripId, destinationVote.id)}>Open the vote</ButtonLink>}
        >
          The plan needs a destination. “{destinationVote.question}” is still open; FairVoyage drafts the plan once the group has decided.
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <>
          <Button size="lg" block loading={draft.pending} onClick={() => void draft.mutate()}>
            {open > 0 ? 'Draft plan v1 anyway' : 'Draft plan v1'}
          </Button>
          {open > 0 ? (
            <ButtonLink to={`${paths.decide(tripId)}?section=conflicts`} variant="ghost" block>
              Sort out {plural(open, 'thing')} first
            </ButtonLink>
          ) : null}
        </>
      }
    >
      <EmptyState icon={<MapIcon aria-hidden />} title={open > 0 ? `Sort out ${plural(open, 'thing')} first` : 'All sorted. Draft the plan?'}>
        {open > 0
          ? 'You can also draft now. Open conflicts stay flagged in the plan until the group sorts them out.'
          : 'FairVoyage drafts a day-by-day plan from the confirmed wishes, the accepted compromises and the ideas you shortlisted, with a fairness score for everyone.'}
      </EmptyState>
    </Screen>
  );
}

/** A draft, or a version that is up for approval. */
function OpenPlan({ plan }: { plan: PlanVersion }) {
  const { tripId, bundle, members, memberById } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();
  const [changeOpen, setChangeOpen] = useState(false);
  const refetch = [apiPaths.trip(tripId)];
  // A draft that becomes "up for approval" (or a newer version) starts again at the top.
  const scrollRef = useRef<HTMLElement>(null);
  const stateKey = `${plan.version}:${plan.status}`;
  const shownKey = useRef(stateKey);
  useEffect(() => {
    if (shownKey.current === stateKey) return;
    shownKey.current = stateKey;
    scrollRef.current?.scrollTo({ top: 0 });
  }, [stateKey]);

  const share = useMutation(() => api.sharePlan(tripId, plan.version), {
    refetch,
    onSuccess: (shared) => toast.success(`v${shared.version} is shared. The group can approve it now.`),
    onError: (error) => toast.error(error.message),
  });
  const voting = plan.status === 'voting';
  const { yes, total } = approvalCount(plan, bundle.trip.memberIds);
  const openConflicts = bundle.conflicts.filter((conflict) => conflict.status !== 'resolved');
  const otherVoting = !voting ? bundle.plans.find((other) => other.status === 'voting' && other.version !== plan.version) : undefined;
  const previous = plan.basedOn !== undefined ? bundle.plans.find((other) => other.version === plan.basedOn) : undefined;
  const requester = plan.changeRequest ? memberById(plan.changeRequest.by) : undefined;
  const dates = formatDateRange(bundle.trip.dateWindow.from, bundle.trip.dateWindow.to);

  const footer = voting ? (
    <VotingFooter tripId={tripId} plan={plan} personaId={personaId} wishes={bundle.wishes} onRequestChange={() => setChangeOpen(true)} />
  ) : (
    <>
      <Button size="lg" block loading={share.pending} onClick={() => void share.mutate()}>
        Share v{plan.version} with the group
      </Button>
      <Button variant="ghost" block onClick={() => setChangeOpen(true)}>
        Request a change
      </Button>
    </>
  );

  return (
    <Screen footer={footer} scrollRef={scrollRef}>
      {voting ? (
        <PageHeader
          badge={
            <Chip size="sm" variant="primary">
              Plan v{plan.version} · {plan.fairness.group}% fair
            </Chip>
          }
          title="Ready to approve?"
          sub={`${yes} of ${total} approved`}
        />
      ) : (
        <PageHeader
          badge={
            <Chip size="sm" variant="primary">
              Plan v{plan.version} · {PLAN_STATUS_LABELS[plan.status]}
            </Chip>
          }
          title={plan.title}
          sub={requester ? `${dates} · requested by ${requester.id === personaId ? 'you' : requester.name}` : dates}
        />
      )}

      {otherVoting ? (
        <Notice
          tone="info"
          title={`v${otherVoting.version} is still up for approval`}
          action={
            <ButtonLink size="sm" variant="secondary" to={paths.planVersion(tripId, otherVoting.version)}>
              Open v{otherVoting.version}
            </ButtonLink>
          }
        >
          Sharing v{plan.version} replaces it, and everyone is asked again.
        </Notice>
      ) : null}

      {!voting && previous ? (
        <Link className={styles.compareLink} to={paths.compare(tripId, previous.version, plan.version)}>
          <GitCompareArrows aria-hidden />
          <span>
            What changed since v{previous.version}
            {plan.changeRequest ? <span className={styles.compareQuote}>“{plan.changeRequest.text}”</span> : null}
          </span>
          <ChevronRight aria-hidden />
        </Link>
      ) : null}

      <HardLimitBanner tripId={tripId} plan={plan} members={members} personaId={personaId} wishes={bundle.wishes} onRequestChange={() => setChangeOpen(true)} />

      {openConflicts.length > 0 ? (
        <Notice
          tone="warning"
          title={`${plural(openConflicts.length, 'thing')} still flagged`}
          action={
            <ButtonLink size="sm" variant="secondary" to={`${paths.decide(tripId)}?section=conflicts`}>
              Open Decide
            </ButtonLink>
          }
        >
          {openConflicts.map((conflict) => conflict.title).join(' · ')}. They stay flagged in this plan until the group sorts them out.
        </Notice>
      ) : null}

      {voting ? (
        <section className={styles.section} aria-labelledby="plan-approvals">
          <SectionHeader id="plan-approvals" title="Responses" />
          <ApprovalList plan={plan} members={members} personaId={personaId} />
        </section>
      ) : null}

      {voting ? (
        <SectionHeader as="h2" variant="title" title={plan.title} sub={`${dates} · ${daysAndCities(plan)}`} className={styles.planHeading} />
      ) : null}
      <FairnessPanel plan={plan} members={members} personaId={personaId} wishes={bundle.wishes} compact={voting} />

      <section className={styles.section} aria-labelledby="plan-days">
        <SectionHeader id="plan-days" title={`Plan v${plan.version} · ${daysAndCities(plan)}`} sub={voting ? undefined : 'Tap a day to see the plan, links and what it solves.'} />
        <Itinerary tripId={tripId} plan={plan} members={members} conflicts={bundle.conflicts} canLock headingId="plan-days" />
      </section>

      <VersionList plans={bundle.plans} current={plan.version} tripId={tripId} />

      <ChangeRequestSheet open={changeOpen} onClose={() => setChangeOpen(false)} tripId={tripId} version={plan.version} />
    </Screen>
  );
}

/** Older versions stay viewable and restorable (SPEC 3.7). */
function VersionList({ plans, current, tripId }: { plans: PlanVersion[]; current: number; tripId: string }) {
  if (plans.length < 2) return null;
  const ordered = [...plans].sort((a, b) => b.version - a.version);
  return (
    <section className={styles.section} aria-labelledby="plan-versions">
      <SectionHeader id="plan-versions" title="Versions" />
      <Card as="ul" padding="none">
        {ordered.map((version) => (
          <li key={version.version}>
            <Link className={styles.versionRow} to={paths.planVersion(tripId, version.version)}>
              <span className={styles.versionName}>
                v{version.version}
                {version.version === current ? <span className={styles.currentTag}>Current</span> : null}
              </span>
              <span className={styles.versionMeta}>
                {PLAN_STATUS_LABELS[version.status]} · {version.fairness.group}% fair
              </span>
              <ChevronRight aria-hidden className={styles.dayChevron} />
            </Link>
          </li>
        ))}
      </Card>
    </section>
  );
}
