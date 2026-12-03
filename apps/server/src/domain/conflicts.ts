// See SPEC 7.2 and 3.6
import {
  MAX_SUGGESTIONS_PER_CONFLICT,
  SUGGESTIONS_SHOWN,
  daysBetween,
  formatAmount,
  formatDateRange,
  normalizeText,
  plural,
  slugify,
  type Conflict,
  type Currency,
  type Fit,
  type ID,
  type Idea,
  type MemberId,
  type Money,
  type PollOption,
  type Suggestion,
  type Wish,
} from '@fairvoyage/shared';
import { getAI, ideaSummariesOf, tripContextOf, wishSummariesOf } from '../ai';
import type { SuggestionCandidate } from '../ai/types';
import { conflict as conflictError, notFound } from '../http';
import { store, type TripState } from '../store';
import { announceConflicts, postAIMessage, recordActivity } from './activity';
import { maskPrivateAmounts, privateAmountsHiddenFrom } from './wishes';

// Conflicts are found by deterministic rules over confirmed wishes (SPEC 7.2), get
// up to 5 explained suggestions from the AI layer, and are settled by people:
// Accept, Suggest another or Keep flagged. Accepting is posted back into the chat.

export type DetectedConflict = Pick<Conflict, 'id' | 'kind' | 'title' | 'memberIds' | 'wishIds' | 'facts'>;

/** Conflict kinds that detect() owns; recheck() may remove these when they no longer apply. */
const DETECTED_KINDS: readonly Conflict['kind'][] = ['budget', 'dates', 'pace'];
const STAY_WORD = /\b(ryokan|hostel|hotel|apartment|resort|machiya|guesthouse|villa|inn)\b/i;
/** A day trip to another city means getting there, the visit and getting back. */
const DAY_TRIP_LOAD = 3;
/**
 * Undo within this time is quiet: it removes the "accepted" chat message instead of
 * posting "reopened", and a conflict that comes back after a wish change is undone
 * keeps its suggestions and is not announced again.
 */
export const QUIET_UNDO_MS = 2 * 60 * 1000;

/**
 * Short-lived memory per trip for quiet Undo. Keyed by the trip's state object, so a
 * demo reset (which builds new state objects) never sees entries from before it.
 */
interface UndoMemory {
  /** Chat message posted for each accepted conflict. */
  acceptances: Map<ID, { messageId: ID; at: string }>;
  /** Open or flagged conflicts that recheck() removed, as they were. */
  removed: Map<ID, { conflict: Conflict; at: string }>;
}
const undoMemory = new WeakMap<TripState, UndoMemory>();

function memoryOf(state: TripState): UndoMemory {
  let memory = undoMemory.get(state);
  if (!memory) {
    memory = { acceptances: new Map(), removed: new Map() };
    undoMemory.set(state, memory);
  }
  return memory;
}

const withinQuietUndo = (at: string): boolean => Date.parse(store.now()) - Date.parse(at) <= QUIET_UNDO_MS;

interface Rules {
  state: TripState;
  /** Confirmed wishes of current members: suggested or dismissed wishes never cause conflicts. */
  wishes: Wish[];
  name: (id: MemberId) => string;
}

// ---------- Budget vs. stay ----------

function stayShortName(idea: Idea): string {
  const word = STAY_WORD.exec(idea.title)?.[1];
  return word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : idea.title;
}

/** Who wants this stay: another member's stay or must-do wish about it, else whoever shared it. */
function whoWants(state: TripState, idea: Idea, notMember: MemberId, wishes: Wish[]): { memberId: MemberId; wish?: Wish } | undefined {
  const title = normalizeText(idea.title);
  const wish = wishes.find(
    (candidate) =>
      candidate.memberId !== notMember &&
      (candidate.type === 'stayStyle' || candidate.type === 'mustDo') &&
      ((idea.source.messageId !== undefined && candidate.source.messageId === idea.source.messageId) ||
        [candidate.value?.text, candidate.value?.place, candidate.label].some(
          (text) => text !== undefined && text.length >= 4 && title.includes(normalizeText(text)),
        )),
  );
  if (wish) return { memberId: wish.memberId, wish };
  if (idea.sharedBy !== 'fairvoyage' && idea.sharedBy !== notMember && state.trip.memberIds.includes(idea.sharedBy)) {
    return { memberId: idea.sharedBy };
  }
  return undefined;
}

/**
 * Members' hard per-night budgets are below the price of a stay another member wants.
 * One conflict per stay: everyone over budget is in it, and the tile shows the lowest limit.
 */
function budgetVsStay({ state, wishes, name }: Rules): DetectedConflict[] {
  const budgets = wishes.filter(
    (wish) => wish.type === 'budget' && wish.strength === 'hard' && wish.value?.money !== undefined && wish.value.money.per === 'night',
  );
  const order = state.trip.memberIds;
  const found: DetectedConflict[] = [];
  const usedIds = new Set<ID>();
  for (const idea of state.ideas) {
    const price = idea.price.value;
    if (idea.category !== 'stay' || idea.status === 'dropped' || !idea.readable || !price) continue;
    if (price.per && price.per !== 'night') continue;
    const over = budgets.filter((budget) => budget.value!.money!.currency === price.currency && price.amount > budget.value!.money!.amount);
    const lowest = [...over].sort((a, b) => a.value!.money!.amount - b.value!.money!.amount)[0];
    if (!lowest) continue;
    const wanter = whoWants(state, idea, lowest.memberId, wishes);
    if (!wanter) continue;
    const limited = over.filter((budget) => budget.memberId !== wanter.memberId);
    if (limited.length === 0) continue;
    const short = stayShortName(idea);
    // Two different stays with the same short name ("Ryokan") get the full title in the id.
    let id = `c-budget-${slugify(short)}`;
    if (usedIds.has(id)) id = `c-budget-${slugify(idea.title)}`;
    usedIds.add(id);
    const limit = lowest.value!.money!;
    const members = [...new Set(limited.map((budget) => budget.memberId))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    found.push({
      id,
      kind: 'budget',
      title: `Budget vs. ${short}`,
      memberIds: [...members, wanter.memberId],
      wishIds: [...limited.map((budget) => budget.id), ...(wanter.wish ? [wanter.wish.id] : [])],
      facts: [
        { value: formatAmount(price.amount, price.currency), label: `${name(wanter.memberId)}'s ${short}`, ownerId: wanter.memberId },
        { value: formatAmount(limit.amount, limit.currency), label: `${name(lowest.memberId)}'s max / night`, ownerId: lowest.memberId },
      ],
    });
  }
  return found;
}

// ---------- Dates ----------

/**
 * Two members' hard date ranges leave less than the trip together: one starts
 * later and a different one ends earlier, or they do not overlap at all.
 * One person's narrower dates alone are not a conflict: the plan has that
 * person join later (SPEC 7.4 "member joins Jul 12").
 */
function datesDontOverlap({ state, wishes, name }: Rules): DetectedConflict[] {
  const latest = new Map<MemberId, Wish>();
  for (const wish of wishes) {
    if (wish.type === 'dates' && wish.strength === 'hard' && wish.value?.from && wish.value.to && wish.value.from <= wish.value.to) {
      latest.set(wish.memberId, wish);
    }
  }
  const order = state.trip.memberIds;
  const ranges = [...latest.values()].sort((a, b) => order.indexOf(a.memberId) - order.indexOf(b.memberId));
  if (ranges.length < 2) return [];

  const from = (wish: Wish): string => wish.value!.from!;
  const to = (wish: Wish): string => wish.value!.to!;
  const start = ranges.map(from).sort().at(-1)!;
  const end = ranges.map(to).sort()[0]!;
  const window = state.trip.dateWindow;

  let pair: [Wish, Wish] | undefined;
  if (start > end) {
    // No shared day at all: the one who ends first and the one who starts last.
    pair = [ranges.find((wish) => to(wish) === end)!, ranges.find((wish) => from(wish) === start)!];
  } else {
    const startsLate = start > window.from ? ranges.filter((wish) => from(wish) === start) : [];
    const endsEarly = end < window.to ? ranges.filter((wish) => to(wish) === end) : [];
    for (const late of startsLate) {
      const early = endsEarly.find((wish) => wish.memberId !== late.memberId);
      if (early) {
        pair = [late, early];
        break;
      }
    }
  }
  if (!pair) return [];
  const [a, b] = pair.sort((x, y) => order.indexOf(x.memberId) - order.indexOf(y.memberId));
  return [
    {
      id: 'c-dates',
      kind: 'dates',
      title: "Dates don't overlap",
      memberIds: [a.memberId, b.memberId],
      wishIds: [a.id, b.id],
      facts: [a, b].map((wish) => ({
        value: formatDateRange(from(wish), to(wish)),
        label: `${name(wish.memberId)}'s dates`,
        ownerId: wish.memberId,
      })),
    },
  ];
}

// ---------- Pace vs. must-do ----------

/**
 * Whether a must-do adds a day trip to another city: its place is not one of the
 * destinations and not an area inside one (per the ideas list), and either an idea
 * puts it in its own city or the wish itself speaks of a day there.
 */
function addsDayTrip(state: TripState, mustDo: Wish): boolean {
  const place = mustDo.value?.place;
  const destinations = state.trip.destinations.map(normalizeText);
  if (!place || state.trip.destinationUndecided || destinations.length === 0) return false;
  const wanted = normalizeText(place);
  if (destinations.includes(wanted)) return false;
  const about = state.ideas.filter(
    (idea) =>
      idea.readable &&
      idea.status !== 'dropped' &&
      [idea.title, idea.city, idea.area].some((text) => text !== undefined && normalizeText(text).includes(wanted)),
  );
  if (about.some((idea) => idea.city !== undefined && destinations.includes(normalizeText(idea.city)))) return false;
  if (about.some((idea) => idea.city !== undefined && normalizeText(idea.city) === wanted)) return true;
  return /\bday\b|\btrip\b/i.test(`${mustDo.label} ${mustDo.value?.text ?? ''}`);
}

/** A hard "max plans per day" below what a day trip to another city takes. */
function paceVsMustDo({ state, wishes, name }: Rules): DetectedConflict[] {
  const found: DetectedConflict[] = [];
  for (const pace of wishes) {
    const max = pace.value?.maxPerDay;
    if (pace.type !== 'pace' || pace.strength !== 'hard' || max === undefined || max >= DAY_TRIP_LOAD) continue;
    for (const mustDo of wishes) {
      if (mustDo.type !== 'mustDo' || mustDo.memberId === pace.memberId || !addsDayTrip(state, mustDo)) continue;
      const place = mustDo.value!.place!;
      found.push({
        id: `c-pace-${slugify(place)}`,
        kind: 'pace',
        title: `Pace vs. ${place} day`,
        memberIds: [pace.memberId, mustDo.memberId],
        wishIds: [pace.id, mustDo.id],
        facts: [
          { value: `${max} / day`, label: `${name(pace.memberId)}'s max plans`, ownerId: pace.memberId },
          { value: '+1 city', label: `${name(mustDo.memberId)}'s ${place} trip`, ownerId: mustDo.memberId },
        ],
      });
    }
  }
  return found;
}

// ---------- Budget vs. destination ----------

const COST_IN_TEXT =
  /(€|\$|CHF\s?)\s?(\d{1,3}(?:[,.]\d{3})+|\d+)\s*(?:per person|pp\b|p\.p\.|each|a head|all-in|in total|total)/i;
const CURRENCY_OF: Record<string, Currency> = { '€': 'EUR', $: 'USD', CHF: 'CHF' };

/** A per-person cost written in an option, like "Porto & Lisbon · about €450 per person". */
export function costFromText(text: string | undefined): Money | undefined {
  const match = text ? COST_IN_TEXT.exec(text) : null;
  if (!match) return undefined;
  const currency = CURRENCY_OF[match[1]!.trim()];
  const amount = Number(match[2]!.replace(/[,.](?=\d{3}\b)/g, ''));
  return currency && Number.isFinite(amount) ? { amount, currency, per: 'person' } : undefined;
}

export function optionCost(option: PollOption): Money | undefined {
  return costFromText(option.description) ?? costFromText(option.label);
}

/** Destinations with a known cost per person: options still being voted on, and decided ones. */
function destinationCosts(state: TripState): { label: string; cost: Money }[] {
  const costs: { label: string; cost: Money }[] = [];
  for (const poll of state.polls) {
    if (poll.status !== 'decided') {
      for (const option of poll.options) {
        const cost = optionCost(option);
        if (cost) costs.push({ label: option.label, cost });
      }
      continue;
    }
    const suggestion = poll.tieBreaker?.suggestions.find((item) => item.id === poll.decidedSuggestionId);
    const perPerson = suggestion?.estimatedCost?.perPerson;
    if (suggestion && perPerson && perPerson.per !== 'night') {
      const planTitle = suggestion.effects?.planTitle;
      costs.push({ label: typeof planTitle === 'string' ? planTitle : suggestion.title, cost: perPerson });
      continue;
    }
    const option = poll.options.find((item) => item.id === poll.decidedOptionId);
    const cost = option ? optionCost(option) : undefined;
    if (option && cost) costs.push({ label: option.label, cost });
  }
  return costs;
}

/** Hard per-trip budgets below the estimated cost per person of a destination (only once a cost is known). */
function budgetVsDestination({ state, wishes, name }: Rules): DetectedConflict[] {
  const budgets = wishes
    .filter((wish) => wish.type === 'budget' && wish.strength === 'hard' && (wish.value?.money?.per === 'trip' || wish.value?.money?.per === 'person'))
    .sort((a, b) => a.value!.money!.amount - b.value!.money!.amount);
  const found: DetectedConflict[] = [];
  for (const { label, cost } of destinationCosts(state)) {
    const over = budgets.filter((wish) => wish.value!.money!.currency === cost.currency && wish.value!.money!.amount < cost.amount);
    const lowest = over[0];
    if (!lowest) continue;
    const limit = lowest.value!.money!;
    found.push({
      id: `c-cost-${slugify(label)}`,
      kind: 'budget',
      title: `Budget vs. ${label}`,
      memberIds: [...new Set(over.map((wish) => wish.memberId))],
      wishIds: over.map((wish) => wish.id),
      facts: [
        { value: formatAmount(cost.amount, cost.currency), label: `${label} · est. per person` },
        { value: formatAmount(limit.amount, limit.currency), label: `${name(lowest.memberId)}'s max / trip`, ownerId: lowest.memberId },
      ],
    });
  }
  return found;
}

/**
 * Deterministic conflict rules (SPEC 7.2) over confirmed wishes. Ids are stable,
 * so the two seeded Japan conflicts come out as c-budget-ryokan and c-pace-nara.
 * Food-versus-diet mismatches are idea warnings, not conflicts.
 */
export function detect(state: TripState): DetectedConflict[] {
  const rules: Rules = {
    state,
    wishes: state.wishes.filter((wish) => wish.status === 'confirmed' && state.trip.memberIds.includes(wish.memberId)),
    name: (id) => store.memberName(id),
  };
  const found = new Map<ID, DetectedConflict>();
  for (const item of [...budgetVsStay(rules), ...datesDontOverlap(rules), ...paceVsMustDo(rules), ...budgetVsDestination(rules)]) {
    if (!found.has(item.id)) found.set(item.id, item);
  }
  return [...found.values()];
}

// ---------- Suggestions ----------

const FIT_RANK: Record<Fit, number> = { no: 0, partly: 1, fits: 2 };
const worseFit = (a: Fit, b: Fit): Fit => (FIT_RANK[a] <= FIT_RANK[b] ? a : b);

/** Per night with per night; a per-person or per-trip cost with a per-trip budget. */
function comparableMoney(cost: Money, limit: Money): boolean {
  if (cost.currency !== limit.currency) return false;
  if (limit.per === 'night') return cost.per === 'night';
  if (limit.per === 'trip' || limit.per === 'person') return cost.per === 'trip' || cost.per === 'person';
  return false;
}

/**
 * The best fit an estimated cost allows for a member's confirmed budgets (SPEC 7.4:
 * up to 10% over a hard limit is "partly"; more is "doesn't fit"; a soft budget is at worst "partly").
 */
export function budgetFit(memberId: MemberId, cost: Money | undefined, wishes: readonly Wish[]): Fit {
  if (!cost) return 'fits';
  let fit: Fit = 'fits';
  for (const wish of wishes) {
    const limit = wish.value?.money;
    if (wish.memberId !== memberId || wish.type !== 'budget' || wish.status !== 'confirmed' || !limit) continue;
    if (!comparableMoney(cost, limit) || cost.amount <= limit.amount) continue;
    fit = worseFit(fit, wish.strength === 'soft' || cost.amount <= limit.amount * 1.1 ? 'partly' : 'no');
  }
  return fit;
}

/**
 * Gives a provider's candidate an id and a fit for every member. Unknown fits are
 * "partly" for the people in the conflict and "fits" for everyone else; the domain
 * then lowers any fit that an estimated cost rules out (never raises it).
 */
export function toSuggestion(
  conflict: Pick<Conflict, 'id' | 'memberIds'>,
  candidate: SuggestionCandidate,
  index: number,
  memberIds: readonly MemberId[],
  wishes: readonly Wish[] = [],
): Suggestion {
  const cost = candidate.estimatedCost?.perPerson;
  const fits: Record<MemberId, Fit> = {};
  for (const memberId of memberIds) {
    const given = candidate.fits?.[memberId] ?? (conflict.memberIds.includes(memberId) ? 'partly' : 'fits');
    fits[memberId] = worseFit(given, budgetFit(memberId, cost, wishes));
  }
  return {
    ...candidate,
    id: `${conflict.id}-s${index + 1}`,
    fits,
    links: candidate.links ?? [],
    engine: candidate.engine ?? 'rule',
  };
}

async function generateSuggestions(state: TripState, conflict: Conflict, limit: number): Promise<Suggestion[]> {
  const candidates = await getAI().suggestResolutions({
    trip: tripContextOf(state),
    conflict: { id: conflict.id, kind: conflict.kind, title: conflict.title, memberIds: conflict.memberIds, wishIds: conflict.wishIds, facts: conflict.facts },
    wishes: wishSummariesOf(state.wishes),
    ideas: ideaSummariesOf(state.ideas),
    excludeTitles: conflict.suggestions.map((suggestion) => suggestion.title),
    limit,
  });
  return candidates
    .slice(0, limit)
    .map((candidate, offset) => toSuggestion(conflict, candidate, conflict.suggestions.length + offset, state.trip.memberIds, state.wishes));
}

// ---------- Keeping conflicts in step with the wishes ----------

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export interface RecheckResult {
  /** New conflicts, each with its first 3 suggestions. */
  created: Conflict[];
  /** Open or flagged conflicts that no longer apply. */
  removed: ID[];
  /** Open or flagged conflicts whose facts, title or members changed (a wish was edited). */
  updated: ID[];
  /** Conflicts that came back soon after being removed (an Undo): same id, status and suggestions. */
  restored: ID[];
}

/**
 * Re-runs detect(): new conflicts get their first 3 suggestions, conflicts that no
 * longer apply are removed (resolved ones stay as history), and unresolved ones get
 * fresh facts. Ids, statuses, suggestions and resolutions stay stable. A conflict
 * that returns within QUIET_UNDO_MS of its removal (the wish change was undone) is
 * restored as it was instead of being created again.
 */
export async function recheck(tripId: ID): Promise<RecheckResult> {
  const state = store.requireTripState(tripId);
  const memory = memoryOf(state);
  const detected = new Map(detect(state).map((item) => [item.id, item]));
  const result: RecheckResult = { created: [], removed: [], updated: [], restored: [] };

  for (const existing of [...state.conflicts]) {
    if (existing.status === 'resolved' || !DETECTED_KINDS.includes(existing.kind)) continue;
    const fresh = detected.get(existing.id);
    if (!fresh) {
      memory.removed.set(existing.id, { conflict: structuredClone(existing), at: store.now() });
      store.removeConflict(tripId, existing.id);
      result.removed.push(existing.id);
      continue;
    }
    const { id: _id, kind: _kind, ...fields } = fresh;
    if (!sameJson(fields, { title: existing.title, memberIds: existing.memberIds, wishIds: existing.wishIds, facts: existing.facts })) {
      store.updateConflict(tripId, existing.id, fields);
      result.updated.push(existing.id);
    }
  }
  for (const item of detected.values()) {
    if (store.getConflict(tripId, item.id)) continue;
    const earlier = memory.removed.get(item.id);
    memory.removed.delete(item.id);
    // Only the very same situation comes back quietly; a different stay at another price is a new conflict.
    const same = earlier !== undefined && sameJson([earlier.conflict.memberIds, earlier.conflict.wishIds, earlier.conflict.facts], [item.memberIds, item.wishIds, item.facts]);
    if (earlier && same && withinQuietUndo(earlier.at)) {
      store.addConflict(tripId, { ...earlier.conflict, ...item });
      result.restored.push(item.id);
      continue;
    }
    const added = store.addConflict(tripId, { ...item, status: 'open', suggestions: [] });
    added.suggestions = await generateSuggestions(state, added, SUGGESTIONS_SHOWN);
    recordActivity(tripId, 'conflict', `New conflict: ${added.title}`, { refId: added.id, actorId: 'fairvoyage' });
    result.created.push(added);
  }
  // A restored conflict goes back to its place, so "1 of 2" keeps meaning the same conflict.
  if (result.restored.length > 0) state.conflicts.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  store.markDirty();
  return result;
}

/** recheck(), then tells the chat about new conflicts ("1 thing to sort out: …"), as the organizer does. */
export async function recheckAndAnnounce(tripId: ID): Promise<RecheckResult> {
  const result = await recheck(tripId);
  announceConflicts(tripId, result.created);
  return result;
}

// ---------- People decide: accept, suggest another, keep flagged, undo ----------

const conflictPath = (tripId: ID, conflictId: ID): string => `/trips/${tripId}/decide/conflicts/${conflictId}`;
const unresolved = (state: TripState): Conflict[] => state.conflicts.filter((item) => item.status !== 'resolved');

/** "Suggest another": one more suggestion, up to 5 in total; then "No more options". */
export async function moreSuggestions(tripId: ID, conflictId: ID): Promise<Conflict> {
  const state = store.requireTripState(tripId);
  const item = store.requireConflict(tripId, conflictId);
  const noMore = (): Error => conflictError('No more options. Edit a wish or keep it flagged.', 'no_more_suggestions');
  if (item.suggestions.length >= MAX_SUGGESTIONS_PER_CONFLICT) throw noMore();
  const more = await generateSuggestions(state, item, 1);
  if (more.length === 0) throw noMore();
  item.suggestions.push(...more);
  store.markDirty();
  return item;
}

/** Removes the "accepted" message when the Undo comes soon after; false when it is too late for that. */
function retractAcceptanceMessage(state: TripState, conflictId: ID): boolean {
  const { acceptances } = memoryOf(state);
  const posted = acceptances.get(conflictId);
  acceptances.delete(conflictId);
  if (!posted || !withinQuietUndo(posted.at)) return false;
  const message = store.getMessage(state.trip.id, posted.messageId);
  if (!message || message.authorId !== 'fairvoyage') return false;
  store.removeMessage(state.trip.id, posted.messageId);
  return true;
}

/**
 * "Accept & update plan": the conflict is resolved with this suggestion and the
 * decision goes into the chat, so members who only read the chat see it too.
 * Private amounts never appear in that message (everyone reads the chat).
 */
export function resolve(tripId: ID, conflictId: ID, suggestionId: ID, actorId: MemberId): Conflict {
  const state = store.requireTripState(tripId);
  const item = store.requireConflict(tripId, conflictId);
  const suggestion = item.suggestions.find((candidate) => candidate.id === suggestionId);
  if (!suggestion) throw notFound('That suggestion does not exist.', 'suggestion_not_found');
  if (item.status === 'resolved' && item.resolution?.suggestionId === suggestionId) return item;
  retractAcceptanceMessage(state, conflictId);

  const actor = store.memberName(actorId);
  store.updateConflict(tripId, conflictId, { status: 'resolved', resolution: { suggestionId, by: actorId, at: store.now() } });
  recordActivity(tripId, 'conflict', `${actor} accepted "${suggestion.title}" for ${item.title}`, { refId: conflictId, actorId });

  const left = unresolved(state).length;
  const hasPlan = state.plans.length > 0;
  const next = left === 0 ? (hasPlan ? ' All sorted.' : ' All sorted, so we can draft the plan.') : ` ${plural(left, 'thing')} left to sort out.`;
  const text = maskPrivateAmounts(
    `${actor} picked “${suggestion.title}” for ${item.title}. Trade-off: ${suggestion.tradeOff}${next}`,
    privateAmountsHiddenFrom(state.wishes, null),
  );
  const action =
    left === 0 && !hasPlan
      ? { label: 'Draft the plan', to: `/trips/${tripId}/plan` }
      : { label: 'See the options', to: conflictPath(tripId, conflictId) };
  const message = postAIMessage(tripId, text, action);
  memoryOf(state).acceptances.set(conflictId, { messageId: message.id, at: message.at });
  return item;
}

/** "Keep flagged": stays visible and is raised again before the plan is final. */
export function flag(tripId: ID, conflictId: ID): Conflict {
  const item = store.requireConflict(tripId, conflictId);
  if (item.status === 'resolved') throw conflictError('This one is already sorted. Reopen it first.', 'conflict_resolved');
  return store.updateConflict(tripId, conflictId, { status: 'flagged' });
}

export function unflag(tripId: ID, conflictId: ID): Conflict {
  const item = store.requireConflict(tripId, conflictId);
  if (item.status !== 'flagged') return item;
  return store.updateConflict(tripId, conflictId, { status: 'open' });
}

/**
 * Undo of Accept or Keep flagged: back to open. A quick Undo of an accept removes
 * its chat message; a later one tells the chat that the conflict is open again.
 */
export function undo(tripId: ID, conflictId: ID, actorId?: MemberId): Conflict {
  const state = store.requireTripState(tripId);
  const item = store.requireConflict(tripId, conflictId);
  const wasResolved = item.status === 'resolved';
  store.updateConflict(tripId, conflictId, { status: 'open', resolution: undefined });
  if (wasResolved) {
    const actor = actorId ? store.memberName(actorId) : 'Someone';
    recordActivity(tripId, 'conflict', `${actor} reopened ${item.title}`, { refId: conflictId, ...(actorId ? { actorId } : {}) });
    if (!retractAcceptanceMessage(state, conflictId)) {
      postAIMessage(tripId, `${actor} reopened ${item.title}, so it is back on the list to sort out.`, {
        label: 'See the options',
        to: conflictPath(tripId, conflictId),
      });
    }
  }
  return item;
}
