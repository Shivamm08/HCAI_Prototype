// Pure helpers for the chat screen: counts for the banner and the summary pill,
// how each AI chip should look for the current persona, quote matching and grouping.
import {
  formatDateRange,
  formatMoney,
  plural,
  type Conflict,
  type Digest,
  type ID,
  type Idea,
  type MemberId,
  type Message,
  type MessageChip,
  type PlanVersion,
  type TripBundle,
  type Wish,
} from '@fairvoyage/shared';

/** Messages written by people (not FairVoyage's own messages or grey system lines). */
export function isPersonMessage(message: Message): boolean {
  return message.kind === 'text' && message.authorId !== 'fairvoyage' && message.authorId !== 'system';
}

/** Messages the client added before the server answered (optimistic send). */
export const PENDING_PREFIX = 'pending-';
export const isPending = (message: Message): boolean => message.id.startsWith(PENDING_PREFIX);

// ---------- counts ----------

/** Conflicts still to sort out: open or flagged (flagged ones still need the group). */
export function unsettledConflicts(bundle: Pick<TripBundle, 'conflicts'>): Conflict[] {
  return bundle.conflicts.filter((conflict) => conflict.status !== 'resolved');
}

export interface WishCounts {
  /**
   * Wishes noted for this trip that their owners confirmed. Suggestions are not wishes
   * until confirmed (principle 2), and wishes remembered from profiles are listed in the
   * summary sheet but not counted as "noted" (the seeded Japan chat says "6 wishes noted").
   */
  confirmed: number;
  /** Suggestions waiting for any owner. */
  suggested: number;
  /** Suggestions waiting for the current persona. */
  mine: number;
}

export function wishCounts(wishes: readonly Wish[], personaId: MemberId): WishCounts {
  const counts: WishCounts = { confirmed: 0, suggested: 0, mine: 0 };
  for (const wish of wishes) {
    if (wish.status === 'confirmed' && wish.source.kind !== 'profile') counts.confirmed += 1;
    if (wish.status === 'suggested') {
      counts.suggested += 1;
      if (wish.memberId === personaId) counts.mine += 1;
    }
  }
  return counts;
}

/** The plan the group is looking at: the current version from the bundle. */
export function currentPlanOf(bundle: Pick<TripBundle, 'plans' | 'currentPlanVersion'>): PlanVersion | undefined {
  if (bundle.currentPlanVersion === undefined) return undefined;
  return bundle.plans.find((plan) => plan.version === bundle.currentPlanVersion);
}

/** "No plan yet", "Plan v1 draft", "Plan v2 · vote open", "Plan v2 · 91% fair". */
export function planStatusText(plan: PlanVersion | undefined): string {
  if (!plan) return 'No plan yet';
  if (plan.status === 'draft') return `Plan v${plan.version} draft`;
  if (plan.status === 'voting') return `Plan v${plan.version} · vote open`;
  return `Plan v${plan.version} · ${plan.fairness.group}% fair`;
}

/** Text of the pinned trip banner: "6 wishes · 2 to sort out · No plan yet". */
export function bannerText(bundle: TripBundle, personaId: MemberId): string {
  const { confirmed } = wishCounts(bundle.wishes, personaId);
  const open = unsettledConflicts(bundle).length;
  const polls = bundle.polls.filter((poll) => poll.status !== 'decided');
  const middle =
    open > 0
      ? `${open} to sort out`
      : polls.some((poll) => poll.status === 'tied')
        ? 'Tie-breaker open'
        : polls.length > 0
          ? 'Vote open'
          : bundle.conflicts.length > 0 || bundle.polls.length > 0
            ? 'All sorted'
            : 'Nothing to sort out';
  const wishes = confirmed > 0 ? plural(confirmed, 'wish', 'wishes') : 'No wishes yet';
  return [wishes, middle, planStatusText(currentPlanOf(bundle))].join(' · ');
}

/** Text of the "What FairVoyage picked up" pill at the end of the chat, or undefined when there is nothing yet. */
export function summaryPillText(bundle: TripBundle, personaId: MemberId): string | undefined {
  const counts = wishCounts(bundle.wishes, personaId);
  const open = unsettledConflicts(bundle).length;
  const parts: string[] = [];
  if (counts.confirmed > 0) parts.push(`${plural(counts.confirmed, 'wish', 'wishes')} noted`);
  if (counts.mine > 0) parts.push(`${counts.mine} to confirm`);
  if (open > 0) parts.push(`${open} to sort out`);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/** The digest has news since the read marker (waiting items alone don't show the catch-up card). */
export function digestHasNews(digest: Digest): boolean {
  return digest.newMessages + digest.newIdeas + digest.newConflicts + digest.planEvents > 0;
}

// ---------- chips ----------

export type ChipState =
  /** The persona's own suggestion: dotted, with a tiny "Confirm?". */
  | 'confirm'
  /** Someone else's suggestion: dotted, waiting for its owner. */
  | 'suggested'
  | 'confirmed'
  /** Someone else's private wish: "Private limit". */
  | 'private'
  | 'idea'
  /** A screenshot or file FairVoyage couldn't read. */
  | 'unreadable'
  /** A change request that drafted a plan version. */
  | 'plan';

export interface ChipView {
  chip: MessageChip;
  state: ChipState;
  label: string;
  wish?: Wish;
  idea?: Idea;
  plan?: PlanVersion;
}

/**
 * How a chip under a message looks for this persona. Dismissed wishes, ideas that
 * were deleted and unknown references are left out (undefined).
 */
export function chipView(chip: MessageChip, bundle: TripBundle, personaId: MemberId): ChipView | undefined {
  if (chip.kind === 'wish') {
    const wish = bundle.wishes.find((item) => item.id === chip.refId);
    if (!wish || wish.status === 'dismissed') return undefined;
    const isPrivate = wish.visibility === 'private' && wish.memberId !== personaId;
    const state: ChipState = isPrivate
      ? 'private'
      : wish.status === 'suggested'
        ? wish.memberId === personaId
          ? 'confirm'
          : 'suggested'
        : 'confirmed';
    return { chip, state, label: isPrivate ? wish.label : chip.label, wish };
  }
  if (chip.kind === 'idea') {
    const idea = bundle.ideas.find((item) => item.id === chip.refId);
    if (!idea) return undefined;
    return { chip, state: idea.readable ? 'idea' : 'unreadable', label: idea.readable ? idea.title : chip.label, idea };
  }
  const plan = bundle.plans.find((item) => item.id === chip.refId);
  if (!plan) return undefined;
  return { chip, state: 'plan', label: chip.label, plan };
}

// ---------- wishes ----------

/** "$150 / night", "Jun 14–19", "Max 2 plans a day", or undefined when the label says it all. */
export function wishValueText(wish: Wish): string | undefined {
  const value = wish.value;
  if (!value) return undefined;
  if (value.money) return formatMoney(value.money).replace('/', ' / ');
  if (value.from && value.to) return formatDateRange(value.from, value.to);
  if (value.maxPerDay !== undefined) return `Max ${plural(value.maxPerDay, 'plan')} a day`;
  return value.place ?? value.diet ?? value.text;
}

export interface MemberWishes {
  memberId: MemberId;
  wishes: Wish[];
}

/** Wishes that are not dismissed, grouped by member in trip order (the persona first). */
export function wishesByMember(bundle: TripBundle, personaId: MemberId): MemberWishes[] {
  const order = [personaId, ...bundle.trip.memberIds.filter((id) => id !== personaId)];
  return order
    .map((memberId) => ({ memberId, wishes: bundle.wishes.filter((wish) => wish.memberId === memberId && wish.status !== 'dismissed') }))
    .filter((group) => group.wishes.length > 0);
}

// ---------- quotes ----------

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Typographic variants that should match plain ones ("I'd" and "I’d", "–" and "-"). */
function charClass(char: string): string {
  if (/['‘’ʼ]/.test(char)) return "['‘’ʼ]";
  if (/["“”]/.test(char)) return '["“”]';
  if (/[-‐-―−]/.test(char)) return '[-‐-―−]';
  return escapeRegExp(char);
}

/**
 * Where `quote` occurs in `text`, ignoring case, spacing and typographic quotes
 * (the same rule the server's guard uses). Returns [start, end) or undefined.
 */
export function findQuote(text: string, quote: string | undefined): [number, number] | undefined {
  const words = quote?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length === 0) return undefined;
  const pattern = words.map((word) => Array.from(word, charClass).join('')).join('\\s+');
  const match = new RegExp(pattern, 'iu').exec(text);
  return match ? [match.index, match.index + match[0].length] : undefined;
}

/** The text a quote was taken from: the message, or one line of its link preview. */
export function sourceTextFor(message: Message | undefined, quote: string | undefined): string | undefined {
  if (!message) return undefined;
  const candidates = [
    message.text,
    message.link?.title,
    message.link?.priceText,
    message.link?.caption,
    ...(message.attachments ?? []).map((attachment) => attachment.name),
  ].filter((text): text is string => Boolean(text && text.trim()));
  return candidates.find((text) => findQuote(text, quote)) ?? candidates[0];
}

// ---------- message list ----------

const GROUP_GAP_MS = 10 * 60 * 1000;

export interface MessageRow {
  message: Message;
  /** First message of a new calendar day: show a date divider before it. */
  dayStart: boolean;
  /** Same author as the previous message, shortly after: no name above it. */
  continued: boolean;
  /** The next message is by the same author: the avatar goes on that one. */
  followed: boolean;
}

function sameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function joins(previous: Message | undefined, message: Message): boolean {
  return (
    previous !== undefined &&
    isPersonMessage(previous) &&
    isPersonMessage(message) &&
    previous.authorId === message.authorId &&
    sameDay(previous.at, message.at) &&
    Date.parse(message.at) - Date.parse(previous.at) < GROUP_GAP_MS
  );
}

/** Adds day dividers and groups consecutive messages by the same person. */
export function toRows(messages: readonly Message[]): MessageRow[] {
  return messages.map((message, index) => {
    const previous = messages[index - 1];
    const next = messages[index + 1];
    return {
      message,
      dayStart: !previous || !sameDay(previous.at, message.at),
      continued: joins(previous, message),
      followed: next !== undefined && joins(message, next),
    };
  });
}

/** "Today", "Yesterday" or "Sat, Nov 28" in the viewer's time zone. */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** "today 09:12", "yesterday 19:40", "Sun 19:40" (this week) or "Nov 29": when the persona was last here. */
export function shortWhen(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const clock = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  const label = dayLabel(iso, now);
  if (label === 'Today' || label === 'Yesterday') return `${label.toLowerCase()} ${clock}`;
  if (now.getTime() - date.getTime() < 6 * 24 * 60 * 60 * 1000) return `${date.toLocaleDateString('en-US', { weekday: 'short' })} ${clock}`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "Nov 28, 09:12" for tooltips and screen readers. */
export function fullTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

/** A message stays "reading" only briefly; an old 'reading' state (server restarted) is ignored. */
const READING_STALE_MS = 60_000;
export function isReading(message: Message, now = Date.now()): boolean {
  return message.organizer === 'reading' && now - Date.parse(message.at) < READING_STALE_MS;
}

/** The id the client uses for a message element (scroll targets). */
export const messageElementId = (id: ID): string => `msg-${id}`;
