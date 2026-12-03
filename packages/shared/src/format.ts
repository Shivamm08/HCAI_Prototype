import type { Currency, Money } from './types';

// Pure formatting helpers. Dates are ISO calendar dates (yyyy-mm-dd) and are
// handled in UTC, so weekdays never shift with the viewer's time zone.

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

// ---------- Money ----------

export const CURRENCY_SYMBOLS: Record<Currency, string> = { USD: '$', EUR: '€', CHF: 'CHF ' };

const PER_SUFFIX: Record<NonNullable<Money['per']>, string> = {
  night: '/night',
  trip: '/trip',
  person: '/person',
  'one-way': ' one way',
};

/** "$150", "€1,200", "CHF 90"; cents only when the amount has them. */
export function formatAmount(amount: number, currency: Currency): string {
  const hasCents = Math.round(amount * 100) % 100 !== 0;
  const number = amount.toLocaleString('en-US', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  });
  return `${CURRENCY_SYMBOLS[currency]}${number}`;
}

/** "$150/night", "€400/trip", "$100 one way". Pass `{ per: false }` for the bare amount. */
export function formatMoney(money: Money | undefined, options: { per?: boolean } = {}): string {
  if (!money) return '';
  const base = formatAmount(money.amount, money.currency);
  if (options.per === false || !money.per) return base;
  return `${base}${PER_SUFFIX[money.per]}`;
}

// ---------- Calendar dates ----------

function parts(iso: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) throw new Error(`Not an ISO date: "${iso}"`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

/** UTC midnight of an ISO calendar date. */
export function parseIsoDate(iso: string): Date {
  const { year, month, day } = parts(iso);
  return new Date(Date.UTC(year, month - 1, day));
}

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseIsoDate(value);
  return !Number.isNaN(date.getTime()) && toIsoDate(date) === value;
}

export function addDays(iso: string, days: number): string {
  return toIsoDate(new Date(parseIsoDate(iso).getTime() + days * DAY_MS));
}

/** Whole days from `from` to `to` (also the number of nights). */
export function daysBetween(from: string, to: string): number {
  return Math.round((parseIsoDate(to).getTime() - parseIsoDate(from).getTime()) / DAY_MS);
}

/** Every date from `from` to `to`, both included. */
export function isoDateRange(from: string, to: string): string[] {
  const count = daysBetween(from, to);
  return Array.from({ length: Math.max(0, count + 1) }, (_, index) => addDays(from, index));
}

/** 0 = Sunday … 6 = Saturday. 2027-06-14 is a Monday. */
export function weekdayIndex(iso: string): number {
  return parseIsoDate(iso).getUTCDay();
}

/** "Mon" */
export function weekdayShort(iso: string): string {
  return WEEKDAYS_SHORT[weekdayIndex(iso)]!;
}

/** "Monday" */
export function weekdayLong(iso: string): string {
  return WEEKDAYS_LONG[weekdayIndex(iso)]!;
}

/** "Jun" */
export function monthShort(iso: string): string {
  return MONTHS_SHORT[parts(iso).month - 1]!;
}

export function dayOfMonth(iso: string): number {
  return parts(iso).day;
}

/** "Jun 14" */
export function formatDate(iso: string): string {
  return `${monthShort(iso)} ${dayOfMonth(iso)}`;
}

/** "Mon 14" (itinerary rows) */
export function formatDayShort(iso: string): string {
  return `${weekdayShort(iso)} ${dayOfMonth(iso)}`;
}

/** "Tue · Jun 17" (day sheet headings) */
export function formatDayHeading(iso: string): string {
  return `${weekdayShort(iso)} · ${formatDate(iso)}`;
}

/** "Jun 14–19", "Jun 28 – Jul 3", "Dec 30, 2027 – Jan 2, 2028" */
export function formatDateRange(from: string, to: string): string {
  if (from === to) return formatDate(from);
  const a = parts(from);
  const b = parts(to);
  if (a.year !== b.year) return `${formatDate(from)}, ${a.year} – ${formatDate(to)}, ${b.year}`;
  if (a.month !== b.month) return `${formatDate(from)} – ${formatDate(to)}`;
  return `${monthShort(from)} ${a.day}–${b.day}`;
}

// ---------- Times ----------

/** "10:12" in the viewer's local time (chat bubbles, sync status). */
export function formatClock(isoDateTime: string): string {
  const date = new Date(isoDateTime);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** "just now", "5 min ago", "2h ago", "yesterday", "3d ago", then "Nov 28". */
export function relativeTime(isoDateTime: string, now: Date | number = Date.now()): string {
  const then = new Date(isoDateTime).getTime();
  if (Number.isNaN(then)) return '';
  const nowMs = typeof now === 'number' ? now : now.getTime();
  const seconds = Math.round((nowMs - then) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 2) return 'yesterday';
  if (days < 7) return `${days}d ago`;
  const date = new Date(then);
  return `${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}`;
}

// ---------- Text ----------

/** Lowercase, straight quotes, plain hyphens and single spaces: for comparing and deduping text. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Japan Trip" → "japan-trip" (ASCII, for ids and URLs). */
export function slugify(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

/** First letter of a name, uppercase ("" when there is none). */
export function initialOf(name: string): string {
  const letter = name.trim().match(/\p{L}|\p{N}/u)?.[0] ?? '';
  return letter.toUpperCase();
}

/** "1 wish", "3 wishes" */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** "Alex", "Alex and Sarah", "Alex, Sarah and Ken" */
export function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "90%" */
export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}
