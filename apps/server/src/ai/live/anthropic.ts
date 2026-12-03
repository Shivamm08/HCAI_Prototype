// Live AI through Anthropic (SPEC 8.2): the official TypeScript SDK with structured
// JSON output (zod schemas), an 8 s budget with one retry, and typed error handling.
// getAI() wraps this provider with the demo rules as the fallback.

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type * as z from 'zod/v4';
import type { AIProvider } from '../types';
import { CATCH_UP_SYSTEM, EXTRACT_SYSTEM, SUGGEST_SYSTEM, TIEBREAK_SYSTEM, catchUpPrompt, extractPrompt, suggestPrompt, tieBreakPrompt } from './prompts';
import { LiveOutputError, withOneRetry } from './retry';
import { CatchUpOutput, ExtractOutput, SuggestOutput, TieBreakOutput, toExtractResult, toSuggestions, toTieBreaks } from './schemas';

/** Used when ANTHROPIC_MODEL is not set. */
export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

/** The part of the SDK client this provider uses (tests pass a stand-in). */
export interface AnthropicMessagesClient {
  beta: { messages: { parse: Anthropic['beta']['messages']['parse'] } };
}

export interface AnthropicProviderOptions {
  apiKey?: string;
  model?: string;
  /** Time for one call including its retry. */
  budgetMs: number;
  client?: AnthropicMessagesClient;
}

/** Rate limits, overload, server errors and dropped connections are worth one more try. */
export function isRetryableAnthropicError(error: unknown): boolean {
  if (error instanceof LiveOutputError) return error.retryable;
  if (error instanceof Anthropic.APIUserAbortError) return false;
  if (error instanceof Anthropic.APIConnectionTimeoutError) return true;
  if (error instanceof Anthropic.APIConnectionError) return true;
  if (error instanceof Anthropic.RateLimitError) return true;
  if (error instanceof Anthropic.InternalServerError) return true;
  if (error instanceof Anthropic.RequestTimeoutError || error instanceof Anthropic.ConflictError) return true;
  // Bad requests, a wrong key, missing permissions or an unknown model will not get better.
  return false;
}

export function createAnthropicProvider(options: AnthropicProviderOptions): AIProvider {
  const model = options.model ?? DEFAULT_ANTHROPIC_MODEL;
  // Retries are counted here (one), not by the SDK, so the 8 s budget holds.
  const client: AnthropicMessagesClient = options.client ?? new Anthropic({ ...(options.apiKey ? { apiKey: options.apiKey } : {}), maxRetries: 0 });

  async function ask<S extends z.ZodType>(schema: S, system: string, prompt: string): Promise<z.infer<S>> {
    return withOneRetry(
      async (timeoutMs) => {
        const response = await client.beta.messages.parse(
          {
            model,
            max_tokens: 16000,
            // If the model declines, the API answers with its default fallback model instead.
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            system,
            messages: [{ role: 'user', content: prompt }],
            // Short structured answers: low effort keeps them inside the time budget.
            output_config: { effort: 'low', format: betaZodOutputFormat(schema) },
          },
          { timeout: timeoutMs, maxRetries: 0 },
        );
        if (response.stop_reason === 'refusal') throw new LiveOutputError('The model declined to answer.', false);
        if (response.stop_reason === 'max_tokens') throw new LiveOutputError('The answer was cut off.', true);
        const parsed = response.parsed_output as z.infer<S> | null;
        if (parsed === null || parsed === undefined) throw new LiveOutputError('The answer did not match the schema.', true);
        return parsed;
      },
      options.budgetMs,
      isRetryableAnthropicError,
    );
  }

  return {
    mode: 'anthropic',
    model,
    async extractFromMessage(input) {
      const output = await ask(ExtractOutput, EXTRACT_SYSTEM, extractPrompt(input));
      return toExtractResult(output, input);
    },
    async suggestResolutions(input) {
      const output = await ask(SuggestOutput, SUGGEST_SYSTEM, suggestPrompt(input));
      return toSuggestions(output, input.trip, input.excludeTitles, input.limit);
    },
    async breakTie(input) {
      const output = await ask(TieBreakOutput, TIEBREAK_SYSTEM, tieBreakPrompt(input));
      return toTieBreaks(output, input);
    },
    async summarizeCatchUp(input) {
      const output = await ask(CatchUpOutput, CATCH_UP_SYSTEM, catchUpPrompt(input));
      return output.sentence.trim();
    },
  };
}
