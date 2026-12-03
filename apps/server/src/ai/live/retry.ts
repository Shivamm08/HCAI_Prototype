// One call to a live model within a time budget (SPEC 7.1 and 8.2): each attempt gets
// what is left of the budget, a failed attempt is retried once when retrying can help,
// and the caller falls back to the demo rules when both fail.

/** The model answered, but not with something usable (refusal, cut off, not matching the schema). */
export class LiveOutputError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'LiveOutputError';
  }
}

/** An attempt shorter than this is not worth starting. */
const MIN_ATTEMPT_MS = 1000;

/**
 * Runs `attempt` with the time left in `budgetMs`. A retryable failure gets one more
 * attempt if at least a second is left; anything else is thrown to the caller.
 */
export async function withOneRetry<T>(
  attempt: (timeoutMs: number) => Promise<T>,
  budgetMs: number,
  retryable: (error: unknown) => boolean,
): Promise<T> {
  const deadline = Date.now() + budgetMs;
  let lastError: unknown = new Error(`No time left for a live AI call (budget ${budgetMs} ms).`);
  for (let tries = 0; tries < 2; tries += 1) {
    const left = deadline - Date.now();
    if (left < MIN_ATTEMPT_MS) break;
    try {
      return await attempt(left);
    } catch (error) {
      lastError = error;
      if (!retryable(error)) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
