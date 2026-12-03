// Live AI through any OpenAI-compatible server (SPEC 8.2), for example a local Ollama:
// POST {base}/chat/completions with response_format json_object. The reply is checked
// against the same zod schemas, with the same 8 s budget, one retry and the demo
// rules as the fallback.

import * as z from 'zod/v4';
import type { AIProvider } from '../types';
import { CATCH_UP_SYSTEM, EXTRACT_SYSTEM, SUGGEST_SYSTEM, TIEBREAK_SYSTEM, catchUpPrompt, extractPrompt, suggestPrompt, tieBreakPrompt } from './prompts';
import { LiveOutputError, withOneRetry } from './retry';
import { CatchUpOutput, ExtractOutput, SuggestOutput, TieBreakOutput, toExtractResult, toSuggestions, toTieBreaks } from './schemas';

export interface OpenAICompatibleOptions {
  /** For example http://localhost:11434/v1 for Ollama. */
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** Time for one call including its retry. */
  budgetMs: number;
  fetchImpl?: typeof fetch;
}

/** An HTTP error from the model server. */
export class ModelServerError extends Error {
  constructor(readonly status: number) {
    super(`The model server answered ${status}.`);
    this.name = 'ModelServerError';
  }
}

export function isRetryableServerError(error: unknown): boolean {
  if (error instanceof LiveOutputError) return error.retryable;
  if (error instanceof ModelServerError) return error.status === 408 || error.status === 409 || error.status === 429 || error.status >= 500;
  // fetch() rejects with a TypeError when the server cannot be reached.
  return error instanceof TypeError;
}

/** The schema text the model is asked to follow (json_object mode does not enforce one). */
function schemaNote(schema: z.ZodType): string {
  return `Reply with one JSON object, and nothing else, that matches this JSON Schema:\n${JSON.stringify(z.toJSONSchema(schema))}`;
}

export function createOpenAICompatibleProvider(options: OpenAICompatibleOptions): AIProvider {
  const url = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const send = options.fetchImpl ?? fetch;

  async function ask<S extends z.ZodType>(schema: S, system: string, prompt: string): Promise<z.infer<S>> {
    const body = {
      model: options.model,
      messages: [
        { role: 'system', content: `${system}\n\n${schemaNote(schema)}` },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0,
      stream: false,
    };
    return withOneRetry(
      async (timeoutMs) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await send(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}) },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
          if (!response.ok) throw new ModelServerError(response.status);
          const reply = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
          const content = reply.choices?.[0]?.message?.content;
          if (typeof content !== 'string') throw new LiveOutputError('The model server sent no message.', true);
          let json: unknown;
          try {
            json = JSON.parse(content);
          } catch {
            throw new LiveOutputError('The answer was not JSON.', true);
          }
          const parsed = schema.safeParse(json);
          if (!parsed.success) throw new LiveOutputError('The answer did not match the schema.', true);
          return parsed.data as z.infer<S>;
        } catch (error) {
          if (controller.signal.aborted) throw new Error(`The model server took longer than ${timeoutMs} ms.`);
          throw error;
        } finally {
          clearTimeout(timer);
        }
      },
      options.budgetMs,
      isRetryableServerError,
    );
  }

  return {
    mode: 'openai-compatible',
    model: options.model,
    async extractFromMessage(input) {
      return toExtractResult(await ask(ExtractOutput, EXTRACT_SYSTEM, extractPrompt(input)), input);
    },
    async suggestResolutions(input) {
      return toSuggestions(await ask(SuggestOutput, SUGGEST_SYSTEM, suggestPrompt(input)), input.trip, input.excludeTitles, input.limit);
    },
    async breakTie(input) {
      return toTieBreaks(await ask(TieBreakOutput, TIEBREAK_SYSTEM, tieBreakPrompt(input)), input);
    },
    async summarizeCatchUp(input) {
      return (await ask(CatchUpOutput, CATCH_UP_SYSTEM, catchUpPrompt(input))).sentence.trim();
    },
  };
}
