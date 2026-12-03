// The pinned trip banner under the trip tabs: "8 wishes · 2 to sort out · No plan yet".
// It jumps into Decide, or into the plan once one exists (the PRD's "trip banner jumps into planner").
import { ChevronRight, ClipboardList } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TripBundle } from '@fairvoyage/shared';
import { paths } from '../../paths';
import { bannerText, currentPlanOf, unsettledConflicts } from './chatModel';
import styles from './TripBanner.module.css';

export function TripBanner({ bundle, personaId }: { bundle: TripBundle; personaId: string }) {
  const tripId = bundle.trip.id;
  const plan = currentPlanOf(bundle);
  const text = bannerText(bundle, personaId);
  const target = plan
    ? paths.plan(tripId)
    : unsettledConflicts(bundle).length > 0
      ? `${paths.decide(tripId)}?section=conflicts`
      : paths.decide(tripId);

  return (
    <Link to={target} className={styles.banner} aria-label={`${text}. ${plan ? 'Open the plan' : 'Open Decide'}`}>
      <ClipboardList className={styles.icon} aria-hidden />
      <span className={styles.text}>{text}</span>
      <ChevronRight className={styles.chevron} aria-hidden />
    </Link>
  );
}
