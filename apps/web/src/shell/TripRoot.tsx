import { createContext, useContext, useMemo } from 'react';
import { CloudOff, MapPinOff } from 'lucide-react';
import { Navigate, Outlet, useParams } from 'react-router-dom';
import type { Member, MemberId, Trip, TripBundle } from '@fairvoyage/shared';
import { useTrip } from '../api/hooks';
import { Button, ButtonLink, EmptyState, Skeleton } from '../design/components';
import { paths } from '../paths';
import { usePersona } from '../state/persona';
import styles from './Layout.module.css';

export interface TripContextValue {
  tripId: string;
  /** The whole trip as the current persona may see it (always loaded inside trip routes). */
  bundle: TripBundle;
  trip: Trip;
  members: Member[];
  /** A trip member by id ("fairvoyage" and "system" are not members). */
  memberById: (id: MemberId) => Member | undefined;
  /** The current persona as a member of this trip. */
  me: Member | undefined;
  /** Display name for any author id: member name, "FairVoyage" or "" for system lines. */
  nameOf: (id: string) => string;
  /** Refetches the bundle (it also refetches by itself on realtime events). */
  refetch: () => Promise<void>;
  /** True while a background refetch runs. */
  refreshing: boolean;
}

const TripContext = createContext<TripContextValue | null>(null);

/** Trip data for every route under /trips/:tripId. Only usable inside those routes. */
export function useTripContext(): TripContextValue {
  const value = useContext(TripContext);
  if (!value) throw new Error('useTripContext must be used inside a /trips/:tripId route.');
  return value;
}

/**
 * Loads the trip for /trips/:tripId/* and provides it to the screens below.
 * Shows a skeleton while loading, "Trip not found" for unknown trips, and sends
 * people who are not members back to the trips list.
 */
export function TripRoot() {
  const { tripId = '' } = useParams();
  const { personaId } = usePersona();
  const { data, error, refetch, refreshing } = useTrip(tripId);

  const value = useMemo<TripContextValue | null>(() => {
    if (!data) return null;
    const byId = new Map(data.members.map((member) => [member.id, member]));
    return {
      tripId,
      bundle: data,
      trip: data.trip,
      members: data.members,
      memberById: (id) => byId.get(id),
      me: byId.get(personaId),
      nameOf: (id) => (id === 'fairvoyage' ? 'FairVoyage' : id === 'system' ? '' : byId.get(id)?.name ?? 'Someone'),
      refetch,
      refreshing,
    };
  }, [data, tripId, personaId, refetch, refreshing]);

  if (error?.code === 'not_member') return <Navigate to={paths.trips} replace />;
  if (error?.status === 404) {
    return (
      <div className={styles.center}>
        <EmptyState
          icon={<MapPinOff />}
          tone="neutral"
          title="Trip not found"
          action={
            <ButtonLink to={paths.trips} variant="primary">
              Go to trips
            </ButtonLink>
          }
        >
          It may have been removed when the demo was reset.
        </EmptyState>
      </div>
    );
  }
  if (value) {
    return (
      <TripContext.Provider value={value}>
        <Outlet />
      </TripContext.Provider>
    );
  }
  if (error) {
    return (
      <div className={styles.center}>
        <EmptyState
          icon={<CloudOff />}
          tone="amber"
          title="Couldn't load this trip"
          action={
            <>
              <Button variant="primary" onClick={() => void refetch()}>
                Try again
              </Button>
              <ButtonLink to={paths.trips} variant="secondary">
                Go to trips
              </ButtonLink>
            </>
          }
        >
          {error.message}
        </EmptyState>
      </div>
    );
  }
  return <TripSkeleton />;
}

function TripSkeleton() {
  return (
    <div className={styles.layout} aria-busy="true" aria-label="Loading trip">
      <div className={styles.skeletonHeader}>
        <div className={styles.skeletonTitle}>
          <Skeleton circle height={32} />
          <div className={styles.skeletonLines}>
            <Skeleton width="45%" height={16} />
            <Skeleton width="60%" height={12} />
          </div>
        </div>
        <Skeleton height={40} radius={14} />
      </div>
      <div className={styles.skeletonBody}>
        {[70, 55, 80, 45].map((width, index) => (
          <div key={width} className={index % 2 ? `${styles.skeletonBubble} ${styles.skeletonBubbleMine}` : styles.skeletonBubble}>
            {index % 2 ? null : <Skeleton circle height={28} />}
            <Skeleton width={`${width}%`} height={52} radius={20} />
          </div>
        ))}
      </div>
    </div>
  );
}
