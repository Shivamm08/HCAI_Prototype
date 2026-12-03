import { useCallback, useEffect, useRef, useState } from 'react';
import { toApiError, type ApiRequestError } from './client';
import { getQueryData, invalidateQueries, setQueryData } from './query';

/** A change to cached data that is shown before the server answers. Create it with optimistic(). */
export interface OptimisticUpdate {
  path: string;
  update: (current: unknown) => unknown;
}

/** Typed helper: optimistic<TripBundle>(apiPaths.trip(id), (bundle) => ({ ...bundle, ... })). */
export function optimistic<T>(path: string, update: (current: T) => T): OptimisticUpdate {
  return { path, update: (current) => update(current as T) };
}

export interface MutationOptions<TInput, TResult> {
  /** Cache changes to show immediately; rolled back if the request fails. */
  optimistic?: (input: TInput) => OptimisticUpdate | OptimisticUpdate[] | undefined;
  /** API paths to refetch when the request settles (default: the optimistic paths). */
  refetch?: string[] | ((input: TInput, result: TResult | undefined) => string[]);
  onSuccess?: (result: TResult, input: TInput) => void;
  onError?: (error: ApiRequestError, input: TInput) => void;
}

export interface MutationResult<TInput, TResult> {
  /** Runs the request; resolves to the result, or undefined when it failed (never throws). */
  mutate: (input: TInput) => Promise<TResult | undefined>;
  /** Like mutate, but rejects with an ApiRequestError when it fails. */
  mutateAsync: (input: TInput) => Promise<TResult>;
  /** True while at least one call is running. */
  pending: boolean;
  /** Error of the last failed call (cleared when a new call starts). */
  error: ApiRequestError | undefined;
  /** Result of the last successful call. */
  data: TResult | undefined;
  reset: () => void;
}

interface MutationState<TResult> {
  pending: number;
  error: ApiRequestError | undefined;
  data: TResult | undefined;
}

function toList(value: OptimisticUpdate | OptimisticUpdate[] | undefined): OptimisticUpdate[] {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Wraps a write request (usually a function from `api`) with pending/error state,
 * optional optimistic cache updates and a refetch afterwards. The server also broadcasts
 * the change over the WebSocket, so other tabs update by themselves.
 */
export function useMutation<TInput = void, TResult = unknown>(
  mutationFn: (input: TInput) => Promise<TResult>,
  options: MutationOptions<TInput, TResult> = {},
): MutationResult<TInput, TResult> {
  const fnRef = useRef(mutationFn);
  const optionsRef = useRef(options);
  const mounted = useRef(false);
  const [state, setState] = useState<MutationState<TResult>>({ pending: 0, error: undefined, data: undefined });

  useEffect(() => {
    fnRef.current = mutationFn;
    optionsRef.current = options;
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const update = useCallback((change: (current: MutationState<TResult>) => MutationState<TResult>) => {
    if (mounted.current) setState(change);
  }, []);

  const mutateAsync = useCallback(
    async (input: TInput): Promise<TResult> => {
      const opts = optionsRef.current;
      const updates = toList(opts.optimistic?.(input));
      const previous = updates.map((change) => ({ path: change.path, data: getQueryData<unknown>(change.path) }));
      for (const change of updates) {
        setQueryData<unknown>(change.path, (current: unknown) => (current === undefined ? undefined : change.update(current)));
      }
      update((current) => ({ ...current, pending: current.pending + 1, error: undefined }));

      let result: TResult | undefined;
      try {
        result = await fnRef.current(input);
        const value = result;
        update((current) => ({ ...current, data: value }));
        opts.onSuccess?.(value, input);
        return value;
      } catch (caught) {
        const error = toApiError(caught);
        for (const before of [...previous].reverse()) {
          if (before.data !== undefined) setQueryData<unknown>(before.path, () => before.data);
        }
        update((current) => ({ ...current, error }));
        opts.onError?.(error, input);
        throw error;
      } finally {
        const paths = typeof opts.refetch === 'function' ? opts.refetch(input, result) : opts.refetch ?? updates.map((change) => change.path);
        for (const path of paths) invalidateQueries(path);
        update((current) => ({ ...current, pending: Math.max(0, current.pending - 1) }));
      }
    },
    [update],
  );

  const mutate = useCallback((input: TInput) => mutateAsync(input).catch(() => undefined), [mutateAsync]);
  const reset = useCallback(() => update(() => ({ pending: 0, error: undefined, data: undefined })), [update]);

  return { mutate, mutateAsync, pending: state.pending > 0, error: state.error, data: state.data, reset };
}
