import type { AIInfo, DemoAction, Member, PlanDiff, Profile, TripBundle, TripSummary } from '@fairvoyage/shared';
import { apiPaths } from './endpoints';
import { useQuery, type QueryResult } from './query';

// Data hooks. Each returns { data, loading, error, refreshing, refetch } and refetches
// by itself on matching WebSocket events and when the persona changes.

/** Trip summaries for the trips list (refetches on any trip change). */
export function useTrips(): QueryResult<TripSummary[]> {
  return useQuery<TripSummary[]>(apiPaths.trips);
}

/** Everything about one trip, as the current persona may see it (private wishes masked). */
export function useTrip(tripId: string | null | undefined): QueryResult<TripBundle> {
  return useQuery<TripBundle>(tripId ? apiPaths.trip(tripId) : null);
}

/** The current persona's profile. */
export function useProfile(): QueryResult<Profile> {
  return useQuery<Profile>(apiPaths.profile);
}

/** All members (seeded and created). */
export function useMembers(): QueryResult<Member[]> {
  return useQuery<Member[]>(apiPaths.members);
}

/** AI mode for badges and the About AI page: {mode, model, available, privacyNote}. */
export function useAIInfo(): QueryResult<AIInfo> {
  return useQuery<AIInfo>(apiPaths.aiInfo);
}

/** Demo toolbar actions of a trip, with whether each can run now. */
export function useDemoActions(tripId: string | null | undefined): QueryResult<DemoAction[]> {
  return useQuery<DemoAction[]>(tripId ? apiPaths.demoActions(tripId) : null);
}

/** Diff between two plan versions (refetches when the trip changes). */
export function usePlanDiff(tripId: string | null | undefined, from: number | undefined, to: number | undefined): QueryResult<PlanDiff> {
  const ready = Boolean(tripId) && Number.isInteger(from) && Number.isInteger(to);
  return useQuery<PlanDiff>(ready ? apiPaths.compare(tripId as string, from as number, to as number) : null);
}

export { api, apiPaths } from './endpoints';
export { useQuery, invalidateQueries, invalidateAll, getQueryData, setQueryData, prefetchQuery, type QueryResult } from './query';
export { useMutation, optimistic, type MutationOptions, type MutationResult, type OptimisticUpdate } from './mutation';
export { ApiRequestError, isApiError, toApiError, onApiError, downloadBlob, type ApiErrorEvent } from './client';
export { useRealtimeEvents, useRealtimeStatus, subscribeRealtime, type RealtimeStatus } from './realtime';
