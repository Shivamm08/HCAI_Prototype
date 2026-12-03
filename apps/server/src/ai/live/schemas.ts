// What live models must return (SPEC 8.2), as zod schemas, and how their answers
// become the same candidates the demo rules produce. Everything still passes the
// guard afterwards: quotes must be copied from the message, and numbers that are
// not in their quote are marked estimated.

import * as z from 'zod/v4';
import { IDEA_CATEGORY_INFO, normalizeText, type Fit, type MemberId } from '@fairvoyage/shared';
import { attachmentIdeas, primaryLink } from '../demo/ideaRules';
import { mapsLink } from '../demo/gazetteer';
import { urlsIn } from '../demo/text';
import type {
  ExtractInput,
  ExtractResult,
  IdeaCandidate,
  SuggestionCandidate,
  TieBreakInput,
  TripContext,
  WishCandidate,
} from '../types';

const Money = z.object({
  amount: z.number(),
  currency: z.enum(['USD', 'EUR', 'CHF']),
  per: z.enum(['night', 'trip', 'person', 'one-way']).nullable(),
});

const WishOut = z.object({
  type: z.enum(['budget', 'dates', 'pace', 'diet', 'mustDo', 'avoid', 'stayStyle', 'destination', 'other']),
  label: z.string(),
  chipLabel: z.string().nullable(),
  strength: z.enum(['hard', 'soft']),
  quote: z.string(),
  money: Money.nullable(),
  from: z.string().nullable(),
  to: z.string().nullable(),
  maxPerDay: z.number().nullable(),
  diet: z.string().nullable(),
  place: z.string().nullable(),
  text: z.string().nullable(),
});

const IdeaOut = z.object({
  title: z.string(),
  category: z.enum(['stay', 'food', 'sight', 'activity', 'transport', 'other']),
  categoryReason: z.string(),
  city: z.string().nullable(),
  area: z.string().nullable(),
  price: z.object({ amount: z.number(), currency: z.enum(['USD', 'EUR', 'CHF']), per: z.enum(['night', 'trip', 'person', 'one-way']).nullable(), quote: z.string() }).nullable(),
  hours: z.object({ value: z.string(), quote: z.string() }).nullable(),
  url: z.string().nullable(),
  quote: z.string(),
});

export const ExtractOutput = z.object({
  wishes: z.array(WishOut),
  ideas: z.array(IdeaOut),
  changeRequest: z
    .object({
      quote: z.string(),
      intent: z.enum(['ease', 'move', 'drop', 'add']),
      dayHint: z.string().nullable(),
    })
    .nullable(),
});
export type ExtractOutput = z.infer<typeof ExtractOutput>;

const SuggestionOut = z.object({
  title: z.string(),
  lines: z.array(z.object({ label: z.string(), value: z.string() })),
  total: z.object({ label: z.string(), value: z.string() }).nullable(),
  why: z.string(),
  tradeOff: z.string(),
  fits: z.array(z.object({ memberName: z.string(), fit: z.enum(['fits', 'partly', 'no']) })),
  estimatedCostPerPerson: Money.nullable(),
});

export const SuggestOutput = z.object({ suggestions: z.array(SuggestionOut) });
export type SuggestOutput = z.infer<typeof SuggestOutput>;

export const TieBreakOutput = z.object({
  suggestions: z.array(SuggestionOut.extend({ destinations: z.array(z.string()) })),
});
export type TieBreakOutput = z.infer<typeof TieBreakOutput>;

export const CatchUpOutput = z.object({ sentence: z.string() });
export type CatchUpOutput = z.infer<typeof CatchUpOutput>;

// ---------- mapping model output to candidates ----------

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const present = <T>(value: T | null | undefined): value is T => value !== null && value !== undefined;

/** Wishes are always the author's own: chat text cannot assign wishes to other people. */
function toWish(wish: z.infer<typeof WishOut>, authorId: MemberId): WishCandidate | undefined {
  const label = wish.label.trim();
  const quote = wish.quote.trim();
  if (!label || !quote) return undefined;
  const value: NonNullable<WishCandidate['value']> = {
    ...(wish.money && wish.money.amount > 0 ? { money: { amount: wish.money.amount, currency: wish.money.currency, ...(wish.money.per ? { per: wish.money.per } : {}) } } : {}),
    ...(wish.from && ISO_DATE.test(wish.from) ? { from: wish.from } : {}),
    ...(wish.to && ISO_DATE.test(wish.to) ? { to: wish.to } : {}),
    ...(present(wish.maxPerDay) && wish.maxPerDay > 0 ? { maxPerDay: Math.round(wish.maxPerDay) } : {}),
    ...(wish.diet ? { diet: wish.diet.toLowerCase() } : {}),
    ...(wish.place ? { place: wish.place } : {}),
    ...(wish.text ? { text: wish.text } : {}),
  };
  return {
    memberId: authorId,
    type: wish.type,
    label,
    ...(wish.chipLabel && wish.chipLabel.trim() !== label ? { chipLabel: wish.chipLabel.trim() } : {}),
    strength: wish.strength,
    ...(Object.keys(value).length > 0 ? { value } : {}),
    quote,
    certainty: 'extracted',
  };
}

/** "Stay · booking.com link" keeps the "Category · clues" shape the cards show. */
function reasonFor(category: IdeaCandidate['category'], reason: string): string {
  const singular = IDEA_CATEGORY_INFO[category].singular;
  const text = reason.trim().replace(/^[\p{L} ]+\s·\s/u, '');
  return `${singular} · ${text || 'read by the live AI'}`;
}

function toIdea(idea: z.infer<typeof IdeaOut>, input: ExtractInput): IdeaCandidate | undefined {
  const title = idea.title.trim();
  const quote = idea.quote.trim();
  if (!title || !quote) return undefined;
  const text = input.message.text ?? '';
  // Only links that are really in the message; the model must not invent addresses.
  const known = [...urlsIn(text), ...(input.message.link ? [input.message.link.url] : [])];
  const url = idea.url && known.includes(idea.url.trim()) ? idea.url.trim() : undefined;
  const site = url && input.message.link?.url === url ? input.message.link.site : '';
  const links = [
    ...(url ? [primaryLink(url, site, text)] : []),
    ...(url && /google\.[a-z.]+\/maps|maps\.app\.goo\.gl/i.test(url) ? [] : [mapsLink(idea.city && !normalizeText(title).includes(normalizeText(idea.city)) ? `${title} ${idea.city}` : title)]),
  ];
  return {
    title,
    category: idea.category,
    categoryReason: reasonFor(idea.category, idea.categoryReason),
    ...(idea.city ? { city: idea.city } : {}),
    ...(idea.area ? { area: idea.area } : {}),
    ...(idea.price && idea.price.amount >= 0
      ? {
          price: {
            value: { amount: idea.price.amount, currency: idea.price.currency, ...(idea.price.per ? { per: idea.price.per } : {}) },
            status: 'extracted' as const,
            quote: idea.price.quote,
          },
        }
      : {}),
    ...(idea.hours ? { hours: { value: idea.hours.value, status: 'extracted' as const, quote: idea.hours.quote } } : {}),
    links,
    ...(url ? { url } : {}),
    quote,
    readable: true,
  };
}

/** The model's answer as candidates; screenshots stay unreadable cards (the model never sees them). */
export function toExtractResult(output: ExtractOutput, input: ExtractInput): ExtractResult {
  const author = input.message.authorId;
  const wishes = output.wishes.map((wish) => toWish(wish, author)).filter(present);
  const ideas = output.ideas.map((idea) => toIdea(idea, input)).filter(present);
  for (const card of attachmentIdeas(input.message.attachments)) ideas.push(card.idea);
  const change = output.changeRequest;
  if (input.activePlan && change && change.quote.trim()) {
    return { wishes: [], ideas: [], changeRequest: { quote: change.quote.trim(), intent: change.intent, ...(change.dayHint ? { dayHint: change.dayHint } : {}) }, engine: 'ai' };
  }
  return { wishes, ideas, engine: 'ai' };
}

/** Member names → ids; unknown names are dropped (the domain fills missing fits). */
function fitsByName(fits: z.infer<typeof SuggestionOut>['fits'], trip: TripContext): Partial<Record<MemberId, Fit>> {
  const out: Partial<Record<MemberId, Fit>> = {};
  for (const { memberName, fit } of fits) {
    const member = trip.members.find((item) => normalizeText(item.name) === normalizeText(memberName));
    if (member) out[member.id] = fit;
  }
  return out;
}

function toSuggestion(item: z.infer<typeof SuggestionOut>, trip: TripContext): SuggestionCandidate {
  const cost = item.estimatedCostPerPerson;
  return {
    title: item.title.trim(),
    lines: item.lines.filter((line) => line.label.trim() || line.value.trim()).slice(0, 4),
    ...(item.total ? { total: item.total } : {}),
    fits: fitsByName(item.fits, trip),
    why: item.why.trim(),
    tradeOff: item.tradeOff.trim(),
    links: [],
    ...(cost && cost.amount > 0
      ? { estimatedCost: { perPerson: { amount: cost.amount, currency: cost.currency, ...(cost.per ? { per: cost.per } : {}) }, certainty: 'estimated' as const } }
      : {}),
    engine: 'ai',
  };
}

export function toSuggestions(output: SuggestOutput, trip: TripContext, excludeTitles: readonly string[], limit: number): SuggestionCandidate[] {
  const seen = new Set(excludeTitles.map(normalizeText));
  const out: SuggestionCandidate[] = [];
  for (const item of output.suggestions) {
    const candidate = toSuggestion(item, trip);
    const key = normalizeText(candidate.title);
    if (!candidate.title || !candidate.why || seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
    if (out.length >= limit) break;
  }
  return out;
}

export function toTieBreaks(output: TieBreakOutput, input: TieBreakInput): SuggestionCandidate[] {
  const count = Math.max(2, Math.min(3, input.limit));
  return output.suggestions
    .map((item) => {
      const destinations = item.destinations.map((name) => name.trim()).filter(Boolean);
      return { ...toSuggestion(item, input.trip), ...(destinations.length ? { effects: { planTitle: item.title.trim(), destinations } } : {}) };
    })
    .filter((candidate) => candidate.title && candidate.why)
    .slice(0, count);
}
