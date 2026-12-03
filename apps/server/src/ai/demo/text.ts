// Small text helpers for the Demo AI rules: clauses with their exact positions (so
// quotes are always real substrings), money mentions and date ranges.

import { isIsoDate, type Currency, type Money } from '@fairvoyage/shared';

// ---------- clauses ----------

export interface Clause {
  /** The clause as written (trimmed, leading "and"/"but" removed). */
  text: string;
  start: number;
  end: number;
  /** What ended it: '?', '!', '.', ',', ':', ';', 'emoji', 'newline' or 'end'. */
  ender: string;
}

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
// Sentence marks followed by a space, commas before a space, new lines, emoji and flags.
const SEPARATOR_RE =
  /[.!?;:]+(?=\s|$)|,(?=\s)|\n+|(?:\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*)+|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
const LEADING_WORDS = /^(?:(?:and|but|so|also|plus|oh|ok|okay|well|hey|then|or)\b[\s,]*)+/i;

export function urlRanges(text: string): [number, number][] {
  return [...text.matchAll(URL_RE)].map((match) => [match.index ?? 0, (match.index ?? 0) + match[0].length]);
}

export function urlsIn(text: string): string[] {
  return (text.match(URL_RE) ?? []).map((url) => url.replace(/[.,!?)]+$/, ''));
}

function enderOf(separator: string): string {
  if (separator.includes('\n')) return 'newline';
  const mark = /[?!.,:;]/.exec(separator)?.[0];
  if (mark) return separator.includes('?') ? '?' : separator.includes('!') ? '!' : mark;
  return 'emoji';
}

/** Splits a message into clauses at sentence marks, commas, new lines and emoji (never inside a link). */
export function clausesOf(text: string): Clause[] {
  const urls = urlRanges(text);
  const insideUrl = (index: number): boolean => urls.some(([from, to]) => index >= from && index < to);
  const clauses: Clause[] = [];
  let start = 0;
  const push = (end: number, ender: string): void => {
    let from = start;
    let to = end;
    while (from < to && /\s/.test(text[from]!)) from += 1;
    while (to > from && /\s/.test(text[to - 1]!)) to -= 1;
    const lead = LEADING_WORDS.exec(text.slice(from, to));
    if (lead && lead[0].length < to - from) from += lead[0].length;
    if (to > from) clauses.push({ text: text.slice(from, to), start: from, end: to, ender });
  };
  for (const match of text.matchAll(SEPARATOR_RE)) {
    const index = match.index ?? 0;
    if (insideUrl(index)) continue;
    push(index, enderOf(match[0]));
    start = index + match[0].length;
  }
  push(text.length, 'end');
  return clauses;
}

/** The clause that contains a position (or the closest one after it). */
export function clauseAt(clauses: readonly Clause[], index: number): Clause | undefined {
  return clauses.find((clause) => index >= clause.start && index < clause.end) ?? clauses.find((clause) => clause.start >= index);
}

// ---------- words ----------

export const capitalize = (text: string): string => {
  // Keep names with inner capitals as they are ("teamLab", "iPhone").
  const first = text.split(/\s+/)[0] ?? '';
  if (/^\p{Ll}+\p{Lu}/u.test(first)) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const lowerFirst = (text: string): string => {
  const first = text.split(/\s+/)[0] ?? '';
  // "Food walk" → "food walk", but names stay ("Golden Circle").
  if (/^\p{Lu}\p{Ll}*$/u.test(first) && !/\s\p{Lu}/u.test(text)) return text.charAt(0).toLowerCase() + text.slice(1);
  return text;
};

const ARTICLE_RE = /^(?:a|an|the|some)\s+/i;
export const stripArticle = (text: string): string => text.replace(ARTICLE_RE, '');
export const articleLength = (text: string): number => ARTICLE_RE.exec(text)?.[0].length ?? 0;

/** "x" and "y", for readable lists: "beach, tapas". */
export const joinWords = (items: readonly string[]): string => items.join(', ');

/** Escapes text for use inside a RegExp. */
export const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- money ----------

export interface MoneyMention {
  amount: number;
  currency: Currency;
  raw: string;
  index: number;
  end: number;
}

const CURRENCY_TOKENS: Record<string, Currency> = {
  $: 'USD',
  us$: 'USD',
  usd: 'USD',
  dollar: 'USD',
  dollars: 'USD',
  '€': 'EUR',
  eur: 'EUR',
  euro: 'EUR',
  euros: 'EUR',
  chf: 'CHF',
  franc: 'CHF',
  francs: 'CHF',
};

const AMOUNT = "(\\d{1,3}(?:[,'’]\\d{3})+|\\d+)(?:\\.\\d{1,2})?";
const MONEY_RE = new RegExp(
  `(US\\$|\\$|€|CHF|USD|EUR)\\s?${AMOUNT}(?![\\d])|(?<![\\p{L}\\p{N}.,])${AMOUNT}\\s?(€|\\$|CHF|USD|EUR|euros?|dollars?|francs?)(?![\\p{L}])`,
  'giu',
);

/** Every amount with a currency: "$150", "€1,200", "90 CHF", "40 euros". */
export function moneyIn(text: string): MoneyMention[] {
  const found: MoneyMention[] = [];
  for (const match of text.matchAll(MONEY_RE)) {
    const token = (match[1] ?? match[4] ?? '').toLowerCase();
    const digits = (match[2] ?? match[3] ?? '').replace(/[,'’]/g, '');
    const currency = CURRENCY_TOKENS[token];
    const amount = Number(digits);
    if (!currency || !Number.isFinite(amount)) continue;
    const index = match.index ?? 0;
    found.push({ amount, currency, raw: match[0], index, end: index + match[0].length });
  }
  return found;
}

export interface PerPhrase {
  per?: Money['per'];
  raw: string;
  /** "a day", "per hour": a unit Money cannot hold, so the price is left out. */
  unsupported?: boolean;
}

const PER_RULES: [RegExp, Money['per'] | 'unsupported'][] = [
  [/^\s*(?:\/\s*(?:night|nt)\b|(?:a|per|each)\s+night\b|nightly\b)/i, 'night'],
  [/^\s*(?:all[-\s]in\b|in\s+total\b|total\b|for\s+the\s+(?:whole\s+)?trip\b|for\s+everything\b)/i, 'trip'],
  [/^\s*(?:(?:per|a)\s+(?:person|head)\b|\/\s*person\b|pp\b|p\.p\.|each\b)/i, 'person'],
  [/^\s*one[-\s]way\b/i, 'one-way'],
  [/^\s*(?:\/\s*(?:day|h|hour|week)\b|(?:a|per)\s+(?:day|hour|week)\b|an\s+hour\b)/i, 'unsupported'],
];

/** The unit right after an amount: "$150 a night" → night, "€400 all-in" → trip. */
export function perAfter(text: string, end: number): PerPhrase {
  const rest = text.slice(end, end + 30);
  for (const [pattern, per] of PER_RULES) {
    const match = pattern.exec(rest);
    if (!match) continue;
    if (per === 'unsupported') return { raw: match[0], unsupported: true };
    return { per, raw: match[0].replace(/\s+$/, '') };
  }
  return { raw: '' };
}

/** "about", "around", "I think": the writer is not sure, so the value is Estimated. */
export const HEDGE_RE = /\b(?:about|around|approx(?:imately)?|roughly|maybe|probably|i\s+think|i\s+guess|ish)\b|~|\bca\./i;

// ---------- dates ----------

export const MONTH_PATTERN =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DASH = '\\s*(?:[-–—]|to|until|till|through)\\s*';
const ORD = '(?:st|nd|rd|th)?';

const RANGE_MONTH_FIRST = new RegExp(
  `\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})${ORD}${DASH}(?:(${MONTH_PATTERN})\\.?\\s+)?(\\d{1,2})${ORD}(?![\\d])`,
  'i',
);
const RANGE_DAY_FIRST = new RegExp(`\\b(\\d{1,2})${ORD}${DASH}(\\d{1,2})${ORD}\\s+(?:of\\s+)?(${MONTH_PATTERN})\\b`, 'i');
const DAY_MONTH_FIRST = new RegExp(`\\b(${MONTH_PATTERN})\\.?\\s+(\\d{1,2})${ORD}(?![\\d])`, 'i');
const DAY_ORDINAL = new RegExp(`\\b(?:the\\s+)?(\\d{1,2})(st|nd|rd|th)(?:\\s+of\\s+(${MONTH_PATTERN}))?\\b`, 'i');
const DAY_FIRST = new RegExp(`\\b(\\d{1,2})${ORD}\\s+(?:of\\s+)?(${MONTH_PATTERN})\\b`, 'i');

export const monthIndex = (name: string): number => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/** A real calendar date as YYYY-MM-DD, or undefined ("Feb 30"). */
export function isoDate(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return undefined;
  const iso = date.toISOString().slice(0, 10);
  return isIsoDate(iso) ? iso : undefined;
}

/** The year the trip is in; a date long before the trip window means the next year. */
function yearFor(month: number, day: number, window: { from: string; to: string }): number {
  const base = Number(window.from.slice(0, 4));
  const candidate = isoDate(base, month, day);
  if (!candidate) return base;
  const startMs = Date.parse(`${window.from}T00:00:00Z`);
  return Date.parse(`${candidate}T00:00:00Z`) < startMs - 180 * 86_400_000 ? base + 1 : base;
}

export interface DateRangeMention {
  from: string;
  to: string;
  raw: string;
  index: number;
  end: number;
}

/** "Jun 14–19", "Jun 28 – Jul 3", "14–19 June", "Aug 9-15". */
export function dateRangeIn(text: string, window: { from: string; to: string }): DateRangeMention | undefined {
  const monthFirst = RANGE_MONTH_FIRST.exec(text);
  const dayFirst = RANGE_DAY_FIRST.exec(text);
  const match = monthFirst && (!dayFirst || monthFirst.index <= dayFirst.index) ? monthFirst : dayFirst;
  if (!match) return undefined;
  let m1: number;
  let m2: number;
  let d1: number;
  let d2: number;
  if (match === monthFirst) {
    m1 = monthIndex(match[1]!);
    m2 = match[3] ? monthIndex(match[3]) : m1;
    d1 = Number(match[2]);
    d2 = Number(match[4]);
  } else {
    m1 = m2 = monthIndex(match[3]!);
    d1 = Number(match[1]);
    d2 = Number(match[2]);
  }
  const year = yearFor(m1, d1, window);
  const from = isoDate(year, m1, d1);
  const to = isoDate(m2 < m1 ? year + 1 : year, m2, d2);
  if (!from || !to || from > to) return undefined;
  const index = match.index;
  return { from, to, raw: match[0], index, end: index + match[0].length };
}

export interface DayMention {
  date: string;
  raw: string;
  index: number;
  end: number;
}

/** One day: "Jun 20", "20 June", "the 20th" (month taken from the trip window). */
export function dayIn(text: string, window: { from: string; to: string }): DayMention | undefined {
  const tryMatch = (pattern: RegExp, read: (match: RegExpExecArray) => { month?: number; day: number } | undefined): DayMention | undefined => {
    const match = pattern.exec(text);
    if (!match) return undefined;
    const parts = read(match);
    if (!parts) return undefined;
    const months = parts.month !== undefined ? [parts.month] : [...new Set([Number(window.from.slice(5, 7)) - 1, Number(window.to.slice(5, 7)) - 1])];
    for (const month of months) {
      const date = isoDate(yearFor(month, parts.day, window), month, parts.day);
      if (date) return { date, raw: match[0], index: match.index, end: match.index + match[0].length };
    }
    return undefined;
  };
  return (
    tryMatch(DAY_MONTH_FIRST, (match) => ({ month: monthIndex(match[1]!), day: Number(match[2]) })) ??
    tryMatch(DAY_FIRST, (match) => ({ month: monthIndex(match[2]!), day: Number(match[1]) })) ??
    tryMatch(DAY_ORDINAL, (match) => ({ ...(match[3] ? { month: monthIndex(match[3]) } : {}), day: Number(match[1]) }))
  );
}

/** Adds days to a YYYY-MM-DD date. */
export function shiftDate(date: string, days: number): string {
  const time = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}
