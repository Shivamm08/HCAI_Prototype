import type { AIInfo, Idea, PlanVersion, Wish } from '@fairvoyage/shared';
import { getConfig, type AIMode } from '../config';
import { store, type TripState } from '../store';
import { createDemoProvider } from './demo';
import { DEFAULT_ANTHROPIC_MODEL, createAnthropicProvider } from './live/anthropic';
import { createOpenAICompatibleProvider } from './live/openaiCompatible';
import type { ActivePlanContext, AIProvider, IdeaSummary, TripContext, WishSummary } from './types';

// Picks the AI provider from AI_MODE: Demo AI by default, live providers when
// configured (with an 8 s timeout and a fallback to the demo rules), or "off".

/** Live calls slower than this fall back to the demo rules (SPEC 7.1). */
export const AI_TIMEOUT_MS = 8000;
/** A live provider's own budget (both attempts), a little under AI_TIMEOUT_MS so its request is cancelled first. */
const LIVE_BUDGET_MS = AI_TIMEOUT_MS - 250;

let demoProvider: AIProvider | undefined;
let override: AIProvider | undefined;
const liveProviders = new Map<AIMode, AIProvider | undefined>();
let warnedNoLive = false;

/** The deterministic rules provider (also the fallback for live providers). */
export function demoAI(): AIProvider {
  demoProvider ??= createDemoProvider();
  return demoProvider;
}

/** Used when AI_MODE=off: nothing is read and nothing is suggested. */
const offProvider: AIProvider = {
  mode: 'off',
  extractFromMessage: async () => ({ wishes: [], ideas: [], engine: 'rule' }),
  suggestResolutions: async () => [],
  breakTie: async () => [],
};

/** The live provider for a mode (SPEC 8.2), or undefined when it is not set up. */
function createLiveProvider(mode: Exclude<AIMode, 'demo' | 'off'>): AIProvider | undefined {
  const config = getConfig();
  try {
    if (mode === 'anthropic') {
      // The SDK also finds other credentials (ANTHROPIC_AUTH_TOKEN, a saved login) when no key is set.
      return createAnthropicProvider({
        ...(config.anthropic.apiKey ? { apiKey: config.anthropic.apiKey } : {}),
        model: config.anthropic.model ?? DEFAULT_ANTHROPIC_MODEL,
        budgetMs: LIVE_BUDGET_MS,
      });
    }
    const { baseUrl, model, apiKey } = config.openaiCompat;
    if (!baseUrl || !model) return undefined;
    return createOpenAICompatibleProvider({ baseUrl, model, ...(apiKey ? { apiKey } : {}), budgetMs: LIVE_BUDGET_MS });
  } catch (error) {
    console.warn(`[ai] Could not set up AI_MODE=${mode} (${(error as Error).message}).`);
    return undefined;
  }
}

export function getAI(): AIProvider {
  if (override) return override;
  const { aiMode } = getConfig();
  if (aiMode === 'off') return offProvider;
  if (aiMode === 'demo') return demoAI();
  if (!liveProviders.has(aiMode)) {
    const live = createLiveProvider(aiMode);
    liveProviders.set(aiMode, live ? withFallback(live, demoAI()) : undefined);
  }
  const provider = liveProviders.get(aiMode);
  if (provider) return provider;
  if (!warnedNoLive) {
    const missing = aiMode === 'openai-compatible' ? ' Set OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_MODEL.' : '';
    console.warn(`[ai] AI_MODE=${aiMode} is not set up.${missing} Using the demo rules.`);
    warnedNoLive = true;
  }
  return demoAI();
}

/** Replaces the provider (tests). Pass nothing to go back to AI_MODE (live providers are set up again). */
export function setAIProviderForTests(provider?: AIProvider): void {
  override = provider;
  liveProviders.clear();
  warnedNoLive = false;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/** Wraps a live provider: on an error or after `timeoutMs`, the fallback answers instead (its results say engine 'rule'). */
export function withFallback(primary: AIProvider, fallback: AIProvider, timeoutMs = AI_TIMEOUT_MS): AIProvider {
  const warned = new Set<string>();
  const run = async <T>(task: string, call: (provider: AIProvider) => Promise<T>): Promise<T> => {
    try {
      return await withTimeout(call(primary), timeoutMs);
    } catch (error) {
      // Once per kind of failure, so a wrong key does not flood the log during a sync.
      const reason = `${task}: ${(error as Error).message}`;
      if (!warned.has(reason)) {
        warned.add(reason);
        console.warn(`[ai] ${task} failed (${(error as Error).message}). Using the demo rules.`);
      }
      return call(fallback);
    }
  };
  return {
    mode: primary.mode,
    model: primary.model,
    extractFromMessage: (input) => run('extract', (provider) => provider.extractFromMessage(input)),
    suggestResolutions: (input) => run('suggest', (provider) => provider.suggestResolutions(input)),
    breakTie: (input) => run('tie-break', (provider) => provider.breakTie(input)),
    summarizeCatchUp: (input) =>
      run('catch-up', (provider) => (provider.summarizeCatchUp ? provider.summarizeCatchUp(input) : Promise.resolve(''))),
  };
}

/** GET /api/ai/info */
export function aiInfo(): AIInfo {
  const config = getConfig();
  switch (config.aiMode) {
    case 'off':
      return {
        mode: 'off',
        available: false,
        privacyNote: 'AI is off. FairVoyage does not read chat text, so chips and suggestions are turned off.',
      };
    case 'demo':
      return {
        mode: 'demo',
        available: true,
        privacyNote: 'Demo AI uses fixed rules on this server. Chat text never leaves it.',
      };
    case 'anthropic': {
      const live = getAI();
      const available = live.mode === 'anthropic';
      return {
        mode: 'anthropic',
        model: config.anthropic.model ?? DEFAULT_ANTHROPIC_MODEL,
        available,
        privacyNote: available
          ? 'Live AI sends the message text, member names and trip basics to Anthropic. Profiles, other trips and private limits are never sent. If it fails or takes over 8 seconds, the demo rules answer instead.'
          : 'Live AI is not set up, so the demo rules on this server answer and chat text does not leave it.',
      };
    }
    case 'openai-compatible': {
      const live = getAI();
      let host = 'the configured model server';
      try {
        if (config.openaiCompat.baseUrl) host = new URL(config.openaiCompat.baseUrl).host;
      } catch {
        // keep the generic wording
      }
      const available = live.mode === 'openai-compatible';
      return {
        mode: 'openai-compatible',
        ...(config.openaiCompat.model ? { model: config.openaiCompat.model } : {}),
        available,
        privacyNote: available
          ? `Live AI sends the message text, member names and trip basics to ${host}. With a local model such as Ollama, chat text stays on your machine. Profiles, other trips and private limits are never sent.`
          : 'Live AI is not set up (it needs OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_MODEL), so the demo rules on this server answer and chat text does not leave it.',
      };
    }
  }
}

// ---------- inputs for providers (only what SPEC 8.2 allows) ----------

export function tripContextOf(state: TripState): TripContext {
  const { trip } = state;
  return {
    id: trip.id,
    name: trip.name,
    destinations: [...trip.destinations],
    destinationUndecided: trip.destinationUndecided,
    dateWindow: { ...trip.dateWindow },
    currency: trip.currency,
    members: store.tripMembers(trip.id).map((member) => ({ id: member.id, name: member.name })),
  };
}

/** The plan the group is reacting to: the newest shared (voting) or approved version. */
export function activePlanOf(state: TripState): PlanVersion | undefined {
  return [...state.plans]
    .sort((a, b) => b.version - a.version)
    .find((plan) => plan.status === 'voting' || plan.status === 'approved');
}

export function activePlanContextOf(state: TripState): ActivePlanContext | undefined {
  const plan = activePlanOf(state);
  if (!plan) return undefined;
  return {
    version: plan.version,
    status: plan.status,
    days: plan.days.map((day) => ({ date: day.date, city: day.city, title: day.title, items: day.items.map((item) => item.title) })),
  };
}

/** Wish summaries for providers; private wishes never include their value. */
export function wishSummariesOf(wishes: readonly Wish[]): WishSummary[] {
  return wishes
    .filter((wish) => wish.status !== 'dismissed')
    .map((wish) => ({
      id: wish.id,
      memberId: wish.memberId,
      type: wish.type,
      label: wish.visibility === 'private' ? 'Private limit' : wish.label,
      strength: wish.strength,
      ...(wish.visibility === 'private' || !wish.value ? {} : { value: wish.value }),
      private: wish.visibility === 'private',
    }));
}

export function ideaSummariesOf(ideas: readonly Idea[]): IdeaSummary[] {
  return ideas
    .filter((idea) => idea.readable && idea.status !== 'dropped')
    .map((idea) => ({
      id: idea.id,
      title: idea.title,
      category: idea.category,
      ...(idea.city ? { city: idea.city } : {}),
      ...(idea.price.value ? { price: idea.price.value } : {}),
    }));
}
