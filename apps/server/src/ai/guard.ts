import { normalizeText, type Certainty, type Detail, type Message, type Money, type WishValue } from '@fairvoyage/shared';
import type { DetailCandidate, ExtractResult, IdeaCandidate, WishCandidate } from './types';

// The guard keeps AI output honest (SPEC 7.1 step 2):
// - a candidate survives only if its quote really occurs in the message, its link
//   preview or an attachment name (case- and whitespace-insensitive);
// - a value counts as "extracted" only if it occurs inside its quote; otherwise it
//   is downgraded to "estimated";
// - a missing value stays "notFound", and providers can never claim "verified".

type GuardSource = Pick<Message, 'text' | 'link' | 'attachments'>;

/** Every piece of text a quote may come from. */
export function sourceTextsOf(message: GuardSource): string[] {
  const texts = [message.text];
  if (message.link) {
    const { url, site, title, priceText, caption } = message.link;
    texts.push(url, site, title, priceText ?? '', caption ?? '');
  }
  for (const attachment of message.attachments ?? []) texts.push(attachment.name);
  return texts.filter((text) => text.trim() !== '');
}

/** True when the quote occurs in one of the sources (ignoring case, quotes, dashes and spacing). */
export function quoteMatches(quote: string | undefined, sources: readonly string[]): boolean {
  if (!quote) return false;
  const wanted = normalizeText(quote);
  if (wanted === '') return false;
  return sources.some((source) => normalizeText(source).includes(wanted));
}

/** Numbers in a text, without thousands separators: "€1,200 for 14–19" → ["1200", "14", "19"]. */
export function numbersIn(text: string): string[] {
  return (text.match(/\d[\d,.']*/g) ?? []).map((raw) => raw.replace(/[,']/g, '').replace(/\.$/, ''));
}

function numberInQuote(value: number, quote: string): boolean {
  return numbersIn(quote).some((found) => Number(found) === value);
}

function textInQuote(value: string, quote: string): boolean {
  const digits = numbersIn(value);
  if (digits.length > 0) return digits.every((digit) => numberInQuote(Number(digit), quote));
  const haystack = normalizeText(quote);
  const needle = normalizeText(value);
  if (haystack.includes(needle)) return true;
  // "Gion, Kyoto" in "Gion Ryokan, Kyoto": every meaningful word must appear.
  const words = needle.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3);
  return words.length > 0 && words.every((word) => haystack.includes(word));
}

function isMoney(value: unknown): value is Money {
  return typeof value === 'object' && value !== null && typeof (value as Money).amount === 'number' && 'currency' in value;
}

/** Does the value (or every stated part of it) occur inside the quote? */
export function valueInQuote(value: unknown, quote: string | undefined): boolean {
  if (!quote || value === undefined || value === null) return false;
  if (typeof value === 'number') return numberInQuote(value, quote);
  if (typeof value === 'string') return textInQuote(value, quote);
  if (isMoney(value)) return numberInQuote(value.amount, quote);
  if (typeof value === 'object') {
    const wishValue = value as WishValue;
    const checks: boolean[] = [];
    if (wishValue.money) checks.push(numberInQuote(wishValue.money.amount, quote));
    if (wishValue.from) checks.push(numberInQuote(Number(wishValue.from.slice(8, 10)), quote));
    if (wishValue.to) checks.push(numberInQuote(Number(wishValue.to.slice(8, 10)), quote));
    if (wishValue.maxPerDay !== undefined) checks.push(numberInQuote(wishValue.maxPerDay, quote));
    if (wishValue.diet) checks.push(textInQuote(wishValue.diet, quote));
    if (wishValue.place) checks.push(textInQuote(wishValue.place, quote));
    if (wishValue.text) checks.push(textInQuote(wishValue.text, quote));
    return checks.length > 0 && checks.every(Boolean);
  }
  return false;
}

/** Turns a provider's detail into a stored Detail with an honest status. */
export function guardDetail<T>(candidate: DetailCandidate<T> | undefined, sources: readonly string[]): Detail<T> {
  if (!candidate || candidate.value === undefined || candidate.status === 'notFound') return { status: 'notFound' };
  const quoteOk = quoteMatches(candidate.quote, sources);
  const extracted = quoteOk && valueInQuote(candidate.value, candidate.quote);
  const status: Certainty = extracted && candidate.status !== 'estimated' ? 'extracted' : 'estimated';
  return {
    value: candidate.value,
    status,
    ...(quoteOk && candidate.quote ? { sourceQuote: candidate.quote } : {}),
  };
}

export function guardWish(candidate: WishCandidate, sources: readonly string[]): WishCandidate | undefined {
  if (!quoteMatches(candidate.quote, sources) || candidate.label.trim() === '') return undefined;
  const stated = candidate.value !== undefined && valueInQuote(candidate.value, candidate.quote);
  const certainty: Certainty =
    candidate.value === undefined ? 'extracted' : stated && candidate.certainty !== 'estimated' ? 'extracted' : 'estimated';
  return { ...candidate, certainty };
}

/** Same as guardDetail, but keeps the candidate shape (undefined when nothing was found). */
function guardDetailCandidate<T>(detail: DetailCandidate<T> | undefined, sources: readonly string[]): DetailCandidate<T> | undefined {
  const result = guardDetail(detail, sources);
  if (result.status === 'notFound') return undefined;
  return { value: result.value, status: result.status, ...(result.sourceQuote ? { quote: result.sourceQuote } : {}) };
}

export function guardIdea(candidate: IdeaCandidate, sources: readonly string[]): IdeaCandidate | undefined {
  if (!quoteMatches(candidate.quote, sources) || candidate.title.trim() === '') return undefined;
  // An unreadable item never carries details: "Couldn't read this screenshot" instead of guessing.
  if (!candidate.readable) {
    const { price: _price, hours: _hours, location: _location, ...rest } = candidate;
    return rest;
  }
  return {
    ...candidate,
    price: guardDetailCandidate(candidate.price, sources),
    hours: guardDetailCandidate(candidate.hours, sources),
    location: guardDetailCandidate(candidate.location, sources),
  };
}

/** Applies the guard to a whole extraction result for one message. */
export function guardExtraction(result: ExtractResult, message: GuardSource): ExtractResult {
  const sources = sourceTextsOf(message);
  const wishes = result.wishes.map((wish) => guardWish(wish, sources)).filter((wish): wish is WishCandidate => !!wish);
  const ideas = result.ideas.map((idea) => guardIdea(idea, sources)).filter((idea): idea is IdeaCandidate => !!idea);
  const changeRequest =
    result.changeRequest && quoteMatches(result.changeRequest.quote, sources) ? result.changeRequest : undefined;
  return { wishes, ideas, ...(changeRequest ? { changeRequest } : {}), engine: result.engine };
}
