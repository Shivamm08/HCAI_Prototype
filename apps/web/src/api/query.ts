import { useCallback, useSyncExternalStore } from 'react';
import type { RealtimeEvent } from '@fairvoyage/shared';
import { getPersonaId, subscribePersona } from '../state/personaStore';
import { apiGet, toApiError, type ApiRequestError } from './client';
import { subscribeRealtime } from './realtime';

// A tiny shared cache for GET requests, keyed by API path ("/trips/japan").
// - Components using the same path share one request and one copy of the data.
// - Realtime events mark matching paths stale; paths in use refetch right away.
// - Switching persona clears persona-specific data, so one member never sees another's private wishes.

export interface QueryResult<T> {
  data: T | undefined;
  error: ApiRequestError | undefined;
  /** True until the first answer arrives (no data yet). */
  loading: boolean;
  /** True while a background refetch runs and older data is still shown. */
  refreshing: boolean;
  refetch: () => Promise<void>;
}

interface Snapshot {
  data: unknown;
  error: ApiRequestError | undefined;
  loading: boolean;
  refreshing: boolean;
}

interface Entry {
  path: string;
  data: unknown;
  hasData: boolean;
  error: ApiRequestError | undefined;
  fetching: boolean;
  /** Marked by invalidation; refetched when someone uses it. */
  stale: boolean;
  /** Invalidated while a request was running: fetch once more afterwards. */
  again: boolean;
  promise: Promise<void> | undefined;
  listeners: Set<() => void>;
  snapshot: Snapshot;
}

const cache = new Map<string, Entry>();
const EMPTY_SNAPSHOT: Snapshot = { data: undefined, error: undefined, loading: false, refreshing: false };

/** Paths whose answer is the same for every persona (kept when the persona changes). */
function isPersonaIndependent(path: string): boolean {
  return path === '/members' || path === '/ai/info' || path.startsWith('/demo/');
}

function snapshotOf(entry: Entry): Snapshot {
  return {
    data: entry.data,
    error: entry.error,
    loading: !entry.hasData && (entry.fetching || !entry.error),
    refreshing: entry.fetching && entry.hasData,
  };
}

function notify(entry: Entry): void {
  entry.snapshot = snapshotOf(entry);
  for (const listener of [...entry.listeners]) listener();
}

function entryFor(path: string): Entry {
  let entry = cache.get(path);
  if (!entry) {
    entry = {
      path,
      data: undefined,
      hasData: false,
      error: undefined,
      fetching: false,
      stale: false,
      again: false,
      promise: undefined,
      listeners: new Set(),
      snapshot: EMPTY_SNAPSHOT,
    };
    entry.snapshot = snapshotOf(entry);
    cache.set(path, entry);
  }
  return entry;
}

function fetchEntry(entry: Entry): Promise<void> {
  if (entry.fetching) {
    entry.again = true;
    return entry.promise ?? Promise.resolve();
  }
  entry.fetching = true;
  entry.stale = false;
  entry.again = false;
  if (!entry.hasData) entry.error = undefined;
  const persona = getPersonaId();
  notify(entry);

  const promise = (async () => {
    try {
      const data = await apiGet<unknown>(entry.path);
      // An answer for a persona we are no longer viewing as is thrown away.
      if (persona === getPersonaId() || isPersonaIndependent(entry.path)) {
        entry.data = data;
        entry.hasData = true;
        entry.error = undefined;
      }
    } catch (error) {
      if (persona === getPersonaId() || isPersonaIndependent(entry.path)) entry.error = toApiError(error);
    } finally {
      entry.fetching = false;
      entry.promise = undefined;
      notify(entry);
      if ((entry.again || entry.stale) && entry.listeners.size > 0) void fetchEntry(entry);
    }
  })();
  entry.promise = promise;
  return promise;
}

// ---------- Realtime and persona wiring ----------

/** Which cached paths a realtime event affects. */
export function pathsAffectedBy(event: RealtimeEvent): (path: string) => boolean {
  switch (event.type) {
    case 'trip': {
      const trip = `/trips/${encodeURIComponent(event.tripId)}`;
      const demo = `/demo/${encodeURIComponent(event.tripId)}/`;
      return (path) => path === '/trips' || path === trip || path.startsWith(`${trip}/`) || path.startsWith(demo);
    }
    case 'trips':
      return (path) => path === '/trips' || path === '/members';
    case 'reset':
    case 'hello':
      return () => true;
  }
}

let realtimeAttached = false;

function attachRealtime(): void {
  if (realtimeAttached) return;
  realtimeAttached = true;
  subscribeRealtime((event) => invalidateQueries(pathsAffectedBy(event)));
}

subscribePersona(() => {
  for (const entry of cache.values()) {
    if (isPersonaIndependent(entry.path)) continue;
    entry.data = undefined;
    entry.hasData = false;
    entry.error = undefined;
    entry.stale = true;
    notify(entry);
    if (entry.listeners.size > 0) void fetchEntry(entry);
  }
});

// ---------- Public API ----------

/**
 * Reads an API path through the shared cache. Pass null to skip (for example while an id is missing).
 * The data refetches on matching realtime events and when the persona changes.
 */
export function useQuery<T>(path: string | null): QueryResult<T> {
  const entry = path === null ? null : entryFor(path);

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!entry) return () => undefined;
      attachRealtime();
      entry.listeners.add(onChange);
      if (!entry.fetching && (!entry.hasData || entry.stale || entry.error)) void fetchEntry(entry);
      return () => {
        entry.listeners.delete(onChange);
      };
    },
    [entry],
  );
  const snapshot = useSyncExternalStore(subscribe, () => (entry ? entry.snapshot : EMPTY_SNAPSHOT));
  const refetch = useCallback(() => (entry ? fetchEntry(entry) : Promise.resolve()), [entry]);

  return {
    data: snapshot.data as T | undefined,
    error: snapshot.error,
    loading: snapshot.loading,
    refreshing: snapshot.refreshing,
    refetch,
  };
}

/** Marks matching paths stale; the ones on screen refetch now. Pass a path or a test function. */
export function invalidateQueries(match: string | ((path: string) => boolean)): void {
  const test = typeof match === 'string' ? (path: string) => path === match : match;
  for (const entry of cache.values()) {
    if (!test(entry.path)) continue;
    entry.stale = true;
    if (entry.listeners.size > 0) void fetchEntry(entry);
  }
}

/** Refetches everything on screen (used after "Reset demo"). */
export function invalidateAll(): void {
  invalidateQueries(() => true);
}

/** The cached data for a path, if any. */
export function getQueryData<T>(path: string): T | undefined {
  const entry = cache.get(path);
  return entry?.hasData ? (entry.data as T) : undefined;
}

/** Replaces cached data (optimistic updates); returning undefined from the updater changes nothing. */
export function setQueryData<T>(path: string, updater: T | ((current: T | undefined) => T | undefined)): void {
  const entry = entryFor(path);
  const current = entry.hasData ? (entry.data as T) : undefined;
  const next = typeof updater === 'function' ? (updater as (value: T | undefined) => T | undefined)(current) : updater;
  if (next === undefined) return;
  entry.data = next;
  entry.hasData = true;
  entry.error = undefined;
  notify(entry);
}

/** Loads a path into the cache ahead of time (for example before navigating). */
export function prefetchQuery(path: string): Promise<void> {
  const entry = entryFor(path);
  if (entry.hasData && !entry.stale) return Promise.resolve();
  return fetchEntry(entry);
}
