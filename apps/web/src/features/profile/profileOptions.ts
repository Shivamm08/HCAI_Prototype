// See SPEC 3.8. Choices and wording for the Profile and Data permissions screens.
import { CURRENCY_SYMBOLS, formatAmount, normalizeText, type AIInfo, type Currency, type Money, type Pace, type Profile } from '@fairvoyage/shared';

export const STAY_OPTIONS = ['Boutique', 'Business hotel', 'Hostel', 'Resort', 'Ryokan', 'Apartment'] as const;

export const PACE_OPTIONS: { value: Pace; label: string }[] = [
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'packed', label: 'Packed' },
];

export type Diet = Profile['diet'];

export const DIET_OPTIONS: { value: Diet; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'halal', label: 'Halal' },
  { value: 'kosher', label: 'Kosher' },
  { value: 'other', label: 'Other' },
];

/** Offered as one-tap chips next to the person's own interests. */
export const INTEREST_SUGGESTIONS = ['Museums', 'Local food', 'Easy transit', 'Nature', 'Nightlife', 'Shopping', 'Art', 'Beaches', 'Hiking'];

export const MAX_INTERESTS = 20;
export const MAX_INTEREST_LENGTH = 40;

export const CURRENCY_OPTIONS: { value: Currency; label: string }[] = (Object.keys(CURRENCY_SYMBOLS) as Currency[]).map((currency) => ({
  value: currency,
  label: `${currency} (${CURRENCY_SYMBOLS[currency].trim()})`,
}));

export type BudgetPer = 'night' | 'trip';

export const BUDGET_PER_OPTIONS: { value: BudgetPer; label: string }[] = [
  { value: 'night', label: 'Per night' },
  { value: 'trip', label: 'Whole trip' },
];

/** "Usually up to $150/night" or "Usually up to €1,200 for the whole trip" (design screen 15). */
export function budgetLine(budget: Money | undefined): string {
  if (!budget) return 'Not set';
  const amount = formatAmount(budget.amount, budget.currency);
  return budget.per === 'trip' ? `Usually up to ${amount} for the whole trip` : `Usually up to ${amount}/night`;
}

/** "SFO" or undefined; the server accepts three letters (an empty string removes it). */
export function airportError(code: string): string | undefined {
  const trimmed = code.trim();
  if (trimmed === '' || /^[A-Za-z]{3}$/.test(trimmed)) return undefined;
  return 'Use the three-letter airport code, like ZRH or SFO.';
}

/** Parses "150", "1,200" or "1200.50"; undefined when it is not a positive amount. */
export function parseAmount(text: string): number | undefined {
  const cleaned = text.replace(/[\s,’']/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  const amount = Number(cleaned);
  return amount > 0 && amount <= 1_000_000 ? amount : undefined;
}

/** Adds an interest unless it is already there (case and accents ignored). */
export function withInterest(interests: readonly string[], interest: string): string[] {
  const clean = interest.trim().replace(/\s+/g, ' ').slice(0, MAX_INTEREST_LENGTH);
  if (!clean || interests.length >= MAX_INTERESTS) return [...interests];
  if (interests.some((existing) => normalizeText(existing) === normalizeText(clean))) return [...interests];
  return [...interests, clean];
}

export function withoutInterest(interests: readonly string[], interest: string): string[] {
  return interests.filter((existing) => normalizeText(existing) !== normalizeText(interest));
}

/** Suggestions the person does not have yet. */
export function openSuggestions(interests: readonly string[]): string[] {
  const have = new Set(interests.map(normalizeText));
  return INTEREST_SUGGESTIONS.filter((suggestion) => !have.has(normalizeText(suggestion)));
}

/**
 * The "AI processing" line of Data permissions (SPEC 3.8):
 * "Demo AI: rules on this server / Live AI: sends trip chat text to {provider}. Off = no AI."
 */
export function aiProcessingLine(info: AIInfo | undefined): string {
  if (!info) return 'Reads your messages to pick up wishes and ideas. Off = no AI.';
  switch (info.mode) {
    case 'off':
      return 'AI is switched off on this server for everyone right now.';
    case 'demo':
      return 'Demo AI: fixed rules on this server; chat text never leaves it. Off = no AI.';
    case 'anthropic':
      return info.available ? 'Live AI: sends trip chat text to Anthropic. Off = no AI.' : 'Live AI is not reachable, so demo rules are used. Off = no AI.';
    case 'openai-compatible':
      return info.available
        ? `Live AI: sends trip chat text to the model server${info.model ? ` (${info.model})` : ''}. Off = no AI.`
        : 'Live AI is not reachable, so demo rules are used. Off = no AI.';
  }
}
