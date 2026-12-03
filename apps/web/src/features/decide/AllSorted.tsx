// "All sorted. Draft the plan?" (SPEC 3.6): shown when nothing is left to sort out.
import { CircleCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { TripBundle } from '@fairvoyage/shared';
import { api, apiPaths, useMutation } from '../../api/hooks';
import { Button, ButtonLink, cx, useToast } from '../../design/components';
import { paths } from '../../paths';
import { unsettledConflicts } from './decideModel';
import styles from './Decide.module.css';

/**
 * Nothing open or flagged, the destination is known, and something was actually sorted out here
 * (a resolved conflict or a decided vote), so a trip without any conflicts does not claim it.
 */
export function isAllSorted(bundle: Pick<TripBundle, 'conflicts' | 'polls' | 'trip'>): boolean {
  if (bundle.trip.destinationUndecided) return false;
  if (unsettledConflicts(bundle.conflicts).length > 0) return false;
  return bundle.conflicts.length > 0 || bundle.polls.some((poll) => poll.status === 'decided');
}

/** Drafts the next plan version and opens the Plan tab. */
export function useDraftPlan(tripId: string) {
  const navigate = useNavigate();
  const toast = useToast();
  return useMutation(() => api.draftPlan(tripId), {
    refetch: [apiPaths.trip(tripId)],
    onSuccess: (plan) => {
      toast.success(`Plan v${plan.version} drafted`);
      navigate(paths.plan(tripId));
    },
    onError: (error) => toast.error(error.message),
  });
}

export interface AllSortedProps {
  tripId: string;
  /** True once a plan version exists: the button then opens the plan instead of drafting v1. */
  hasPlan: boolean;
  /** 'bar' under the trip tabs; 'card' inside a page. */
  look?: 'bar' | 'card';
  className?: string;
}

export function AllSorted({ tripId, hasPlan, look = 'card', className }: AllSortedProps) {
  const draft = useDraftPlan(tripId);
  return (
    <div className={cx(styles.allSorted, look === 'bar' ? styles.allSortedBar : styles.allSortedCard, className)} role="status">
      <CircleCheck className={styles.allSortedIcon} aria-hidden />
      <p className={styles.allSortedText}>{hasPlan ? 'All sorted. The plan is ready.' : 'All sorted. Draft the plan?'}</p>
      {hasPlan ? (
        <ButtonLink to={paths.plan(tripId)} size="sm" variant="secondary">
          Open plan
        </ButtonLink>
      ) : (
        <Button size="sm" loading={draft.pending} onClick={() => void draft.mutate()}>
          Draft plan v1
        </Button>
      )}
    </div>
  );
}
