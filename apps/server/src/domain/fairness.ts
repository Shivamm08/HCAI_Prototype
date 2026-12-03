// See SPEC 7.4. Explainable fairness of a plan version.
import {
  daysBetween,
  formatAmount,
  formatMoney,
  formatDate,
  listNames,
  normalizeText,
  weekdayLong,
  type Currency,
  type Fairness,
  type ID,
  type Idea,
  type MemberFairness,
  type MemberId,
  type PlanDay,
  type PlanItem,
  type PlanVersion,
  type Wish,
} from '@fairvoyage/shared';
import type { TripState } from '../store';

// Each confirmed wish is checked against the plan and counts met (1), partly met (½)
// or unmet (0), weighted hard 2 and soft 1. A member's score is the weighted share;
// the group score is the mean of the member scores. When FairVoyage fills a free slot
// for someone's profile interest ("picked for you"), that item counts like a met
// nice-to-have for them, so the least served members are lifted first.

export type WishResult = MemberFairness['wishResults'][number]['result'];
export interface WishEvaluation {
  result: WishResult;
  /** Why the wish is only partly met or not met (empty when met). */
  reason: string;
}

const VALUE: Record<WishResult, number> = { met: 1, partly: 0.5, unmet: 0 };
const WEIGHT = { hard: 2, soft: 1 } as const;
/** A FairVoyage pick for someone's interest weighs like a nice-to-have. */
const PICK_WEIGHT = 1;

export const FAIRNESS_METHOD_TEXT =
  "We check each person's confirmed wishes against the plan. A wish that is met counts fully, a partly met wish counts half and an unmet wish counts nothing. " +
  'Hard limits weigh twice as much as nice-to-haves. ' +
  'When a day has room, FairVoyage adds a sight for whoever gets least from the plan so far, based on the interests in their profile; that pick counts like a met nice-to-have. ' +
  "Your score is the weighted share of all this. The group score is the average of everyone's scores, and we always show the lowest score too, so nobody is left behind. " +
  'A hard limit that is not met is never hidden: the plan can only be approved once that person says they accept it.';

/** Items that count towards a "max plans per day" limit (food, transit, stays and free time do not). */
export const PLAN_KINDS: ReadonlySet<PlanItem['kind']> = new Set(['sight', 'activity']);

// ---------- small text helpers (shared with plan.ts and changeRequest.ts) ----------

/** Lower case without accents: "Tōdai-ji" → "todai-ji", "Cádiz" → "cadiz". */
export function fold(text: string): string {
  return normalizeText(text).normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'or', 'the', 'of', 'in', 'at', 'to', 'for', 'on', 'with', 'from', 'by', 'is', 'it', 'my', 'our',
  'day', 'days', 'trip', 'visit', 'see', 'do', 'one', 'some', 'please', 'must', 'lots', 'more', 'time', 'only', 'max', 'fine', 'nice',
]);

/** Meaningful words of a text, accents folded ("Nara day trip" → ["nara"]). */
export function keywordsOf(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

/** True when every word occurs in the text (as a word start, so "inn" does not match "dinner"). */
export function mentionsAll(text: string, words: readonly string[]): boolean {
  const haystack = fold(text);
  return words.length > 0 && words.every((word) => new RegExp(`(^|[^\\p{L}])${escapeRegExp(word)}`, 'u').test(haystack));
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Fushimi Inari Taisha" → "Fushimi Inari"; "Nara deer park & Tōdai-ji" → "Nara deer park". */
export const shortName = (title: string): string => title.replace(/\s+(Taisha|Shrine)$/i, '').split(' & ')[0]!.trim();

// ---------- places ----------

const COUNTRY_OF: Record<string, string> = {
  tokyo: 'Japan', kyoto: 'Japan', nara: 'Japan', osaka: 'Japan', hiroshima: 'Japan',
  seville: 'Spain', sevilla: 'Spain', cadiz: 'Spain', madrid: 'Spain', barcelona: 'Spain', granada: 'Spain', malaga: 'Spain', vigo: 'Spain', santiago: 'Spain', 'santiago de compostela': 'Spain',
  lisbon: 'Portugal', lisboa: 'Portugal', porto: 'Portugal', lagos: 'Portugal', faro: 'Portugal', sintra: 'Portugal', algarve: 'Portugal', matosinhos: 'Portugal',
  reykjavik: 'Iceland', zurich: 'Switzerland', paris: 'France', rome: 'Italy', london: 'United Kingdom',
};

/** Country of a known city ("Seville" → "Spain"), undefined when unknown. */
export function countryOf(city: string): string | undefined {
  return COUNTRY_OF[fold(city)];
}

const isCountry = (place: string): boolean => Object.values(COUNTRY_OF).some((country) => fold(country) === fold(place));

// ---------- reading a plan from one member's point of view ----------

/** Items without participants are for everyone. */
export const joins = (item: PlanItem, memberId: MemberId): boolean => !item.participants || item.participants.includes(memberId);

/** Sights and activities the member does that day. */
export function plansOn(day: PlanDay, memberId?: MemberId): PlanItem[] {
  return day.items.filter((item) => PLAN_KINDS.has(item.kind) && (!memberId || joins(item, memberId)));
}

/** A sight in another town than the one you sleep in (a day trip). */
export const isDayTripItem = (day: PlanDay, item: PlanItem): boolean =>
  PLAN_KINDS.has(item.kind) && !!item.city && fold(item.city) !== fold(day.city);

/** "3 nights · $125/night" → 3. */
export function stayNights(item: PlanItem): number {
  const match = /(\d+)\s+nights?/i.exec(item.sub ?? '');
  return match ? Math.max(1, Number(match[1])) : 1;
}

/**
 * Days that are long because of travel: a day trip plus another stop, or a
 * travel day between cities with sightseeing on top.
 */
export function longTravelDays(days: readonly PlanDay[], memberId?: MemberId): PlanDay[] {
  return days.filter((day, index) => {
    const plans = plansOn(day, memberId);
    const dayTrip = plans.some((item) => isDayTripItem(day, item));
    const cityChange = index > 0 && fold(days[index - 1]!.city) !== fold(day.city);
    return (dayTrip && plans.length >= 2) || (cityChange && plans.length >= 1);
  });
}

function itemText(item: PlanItem, ideas: readonly Idea[]): string {
  const idea = item.ideaId ? ideas.find((candidate) => candidate.id === item.ideaId) : undefined;
  return [item.title, item.sub ?? '', item.city ?? '', ...(idea ? [idea.title, ...idea.tags, idea.area ?? ''] : [])].join(' ');
}

interface Joined {
  day: PlanDay;
  item: PlanItem;
}

function joinedItems(days: readonly PlanDay[], memberId: MemberId): Joined[] {
  return days.flatMap((day) => day.items.filter((item) => joins(item, memberId)).map((item) => ({ day, item })));
}

// ---------- evaluating one wish ----------

const MET: WishEvaluation = { result: 'met', reason: '' };

function evaluateBudget(wish: Wish, joined: Joined[], currency: Currency): WishEvaluation {
  const limit = wish.value?.money;
  if (!limit) return MET;
  if (limit.currency !== currency) return MET;
  let nights = 0;
  let stayTotal = 0;
  let otherTotal = 0;
  for (const { item } of joined) {
    const money = item.price?.value;
    if (!money || money.currency !== currency) continue;
    if (item.kind === 'stay') {
      const count = stayNights(item);
      nights += count;
      stayTotal += money.per === 'night' ? money.amount * count : money.amount;
    } else if (money.per !== 'night') {
      otherTotal += money.amount;
    }
  }
  const perTrip = limit.per === 'trip' || limit.per === 'person';
  if (perTrip) {
    const total = Math.round(stayTotal + otherTotal);
    if (total === 0) return MET;
    if (total <= limit.amount) return MET;
    const text = `About ${formatAmount(total, currency)} in total`;
    if (total <= limit.amount * 1.1) return { result: 'partly', reason: `${text}, a little over ${formatMoney(limit, { per: false })}` };
    return { result: 'unmet', reason: `${text}, over ${formatMoney(limit, { per: false })}` };
  }
  if (nights === 0) return MET;
  const average = Math.round(stayTotal / nights);
  if (average <= limit.amount) return MET;
  const text = `Avg. ${formatAmount(average, currency)}/night`;
  if (average <= limit.amount * 1.1) return { result: 'partly', reason: `${text}, a little over ${formatMoney(limit, { per: false })}` };
  return { result: 'unmet', reason: `${text}, over ${formatMoney(limit, { per: false })}` };
}

function evaluateDates(wish: Wish, days: readonly PlanDay[], memberId: MemberId): WishEvaluation {
  const { from, to } = wish.value ?? {};
  if (!from || !to || days.length === 0) return MET;
  const outside = days.filter((day) => day.date < from || day.date > to);
  if (outside.length === 0) return MET;
  const joinedOutside = outside.filter((day) => day.items.some((item) => joins(item, memberId)));
  const first = days[0]!.date;
  const last = days[days.length - 1]!.date;
  if (joinedOutside.length === 0) {
    const parts = [first < from ? `joins on ${formatDate(from)}` : '', last > to ? `leaves on ${formatDate(to)}` : ''].filter(Boolean);
    const text = parts.join(' and ');
    return { result: 'partly', reason: `${text.charAt(0).toUpperCase()}${text.slice(1)}, so misses ${outside.length === 1 ? 'a day' : `${outside.length} days`}` };
  }
  return { result: 'unmet', reason: `The plan has ${outside.length === 1 ? 'a day' : `${outside.length} days`} outside ${formatDate(from)}–${formatDate(to)}` };
}

function evaluatePace(wish: Wish, days: readonly PlanDay[], memberId: MemberId): WishEvaluation {
  const max = wish.value?.maxPerDay;
  if (max === undefined) return MET;
  const busy = days.filter((day) => plansOn(day, memberId).length > max);
  if (busy.length === 0) return MET;
  if (busy.length === 1) {
    const day = busy[0]!;
    return { result: 'partly', reason: `${weekdayLong(day.date)} has ${plansOn(day, memberId).length} plans` };
  }
  return { result: 'unmet', reason: `${busy.length} days have more than ${max} plans` };
}

/** Food items that an idea warning says may not suit this member. */
function unsuitableFood(joined: Joined[], memberId: MemberId, ideas: readonly Idea[]): PlanItem[] {
  return joined
    .map(({ item }) => item)
    .filter((item) => item.kind === 'food' && !!item.ideaId)
    .filter((item) => ideas.find((idea) => idea.id === item.ideaId)?.warnings.some((warning) => warning.aboutMemberId === memberId));
}

function evaluateDiet(joined: Joined[], memberId: MemberId, ideas: readonly Idea[]): WishEvaluation {
  const flagged = unsuitableFood(joined, memberId, ideas);
  if (flagged.length === 0) return MET;
  return { result: 'partly', reason: `${listNames(flagged.map((item) => item.title))} may not suit this diet; check the menu` };
}

/** Ideas that came from the same message as the wish (Sarah's "Kyoto Ryokan" → Gion Ryokan). */
function linkedIdeas(wish: Wish, ideas: readonly Idea[]): Idea[] {
  const messageId = wish.source.messageId;
  if (!messageId) return [];
  return ideas.filter((idea) => idea.source.messageId === messageId);
}

function matchesWish(wish: Wish, item: PlanItem, ideas: readonly Idea[]): boolean {
  const place = wish.value?.place;
  const text = wish.value?.text;
  const haystack = itemText(item, ideas);
  if (place && text) return mentionsAll(haystack, keywordsOf(place)) && mentionsAll(haystack, keywordsOf(text));
  if (place) return mentionsAll(haystack, keywordsOf(place));
  return mentionsAll(haystack, keywordsOf(text ?? wish.label));
}

function evaluateMustDo(wish: Wish, joined: Joined[], ideas: readonly Idea[]): WishEvaluation {
  const linked = new Set(linkedIdeas(wish, ideas).filter((idea) => idea.category !== 'stay').map((idea) => idea.id));
  const hit = joined.find(({ item }) => (item.ideaId && linked.has(item.ideaId)) || (item.kind !== 'stay' && item.kind !== 'transit' && matchesWish(wish, item, ideas)));
  if (!hit) return { result: 'unmet', reason: 'Not in this plan' };
  if (/half[- ]day/i.test(`${hit.item.title} ${hit.item.sub ?? ''}`)) return { result: 'partly', reason: 'Only a half day' };
  return MET;
}

const STAY_WORDS = ['ryokan', 'boutique', 'hostel', 'hotel', 'apartment', 'flat', 'resort', 'machiya', 'guesthouse', 'inn', 'camping'];

function evaluateStayStyle(wish: Wish, joined: Joined[], ideas: readonly Idea[]): WishEvaluation {
  const stays = joined.filter(({ item }) => item.kind === 'stay');
  if (stays.length === 0) return { result: 'unmet', reason: 'No stay in the plan yet' };
  const linkedStay = linkedIdeas(wish, ideas).find((idea) => idea.category === 'stay');
  if (linkedStay && stays.some(({ item }) => item.ideaId === linkedStay.id)) return MET;
  const words = keywordsOf(wish.value?.text ?? wish.label);
  const styleWords = words.filter((word) => STAY_WORDS.includes(word));
  const place = wish.value?.place;
  const matching = stays.filter(({ item, day }) => {
    const text = `${itemText(item, ideas)} ${day.city}`;
    const styleOk = (styleWords.length > 0 ? styleWords : words).some((word) => mentionsAll(text, [word]));
    return styleOk && (!place || mentionsAll(text, keywordsOf(place)));
  });
  if (matching.length > 0) {
    return linkedStay ? { result: 'partly', reason: `${matching[0]!.item.title} instead of ${linkedStay.title}` } : MET;
  }
  const titles = [...new Set(stays.map(({ item }) => item.title))];
  return { result: 'partly', reason: `${listNames(titles)} instead` };
}

function evaluateDestination(wish: Wish, joined: Joined[]): WishEvaluation {
  const place = (wish.value?.place ?? wish.label).replace(/\(.*?\)/g, '').trim();
  const cities = [...new Set(joined.flatMap(({ day, item }) => [day.city, item.city ?? '']).filter(Boolean))];
  if (cities.some((city) => fold(city) === fold(place))) return MET;
  const countries = new Set(cities.map(countryOf).filter((country): country is string => !!country));
  if (isCountry(place)) return [...countries].some((country) => fold(country) === fold(place)) ? MET : { result: 'unmet', reason: 'Not in this plan' };
  const wantedCountry = countryOf(place);
  const similar = wantedCountry ? cities.find((city) => countryOf(city) === wantedCountry) : undefined;
  if (similar) return { result: 'partly', reason: `${similar} instead of ${place}` };
  return { result: 'unmet', reason: 'Not in this plan' };
}

function evaluateAvoid(wish: Wish, joined: Joined[], ideas: readonly Idea[]): WishEvaluation {
  const words = keywordsOf(wish.value?.text ?? wish.value?.place ?? wish.label).filter((word) => word !== 'no' && word !== 'not');
  const hit = joined.find(({ item }) => words.some((word) => mentionsAll(itemText(item, ideas), [word])));
  return hit ? { result: 'unmet', reason: `${hit.item.title} is in the plan` } : MET;
}

const TRANSIT_WORDS = /\b(transit|transfers?|travel|trains?|commute|journeys?|connections?)\b/i;

function evaluateOther(wish: Wish, days: readonly PlanDay[], joined: Joined[], memberId: MemberId, ideas: readonly Idea[]): WishEvaluation {
  const text = wish.value?.text ?? wish.label;
  if (TRANSIT_WORDS.test(text)) {
    const long = longTravelDays(days, memberId);
    if (long.length === 0) return MET;
    const day = long[0]!;
    const trip = plansOn(day, memberId).find((item) => isDayTripItem(day, item));
    const others = plansOn(day, memberId).filter((item) => item !== trip).map((item) => shortName(item.title));
    const what = trip ? `a trip to ${trip.city} plus ${listNames(others)}` : `travel plus ${listNames(others)}`;
    if (long.length === 1) return { result: 'partly', reason: `${weekdayLong(day.date)} is a long day: ${what}` };
    return { result: 'unmet', reason: `${long.length} long travel days` };
  }
  const parts = text
    .split(/\s*(?:\+|&|,|\/|\band\b)\s*/i)
    .map((part) => keywordsOf(part))
    .filter((words) => words.length > 0);
  if (parts.length === 0) return MET;
  const haystacks = joined.map(({ item }) => itemText(item, ideas));
  const missing = parts.filter((words) => !haystacks.some((haystack) => words.some((word) => mentionsAll(haystack, [word]))));
  if (missing.length === 0) return MET;
  if (missing.length < parts.length) return { result: 'partly', reason: `No ${listNames(missing.map((words) => words.join(' ')))} yet` };
  return { result: 'unmet', reason: 'Not in this plan' };
}

/** How the plan does on one wish, from the wish owner's point of view. */
export function evaluateWish(wish: Wish, days: readonly PlanDay[], state: Pick<TripState, 'ideas' | 'trip'>): WishEvaluation {
  const memberId = wish.memberId;
  const joined = joinedItems(days, memberId);
  switch (wish.type) {
    case 'budget':
      return evaluateBudget(wish, joined, state.trip.currency);
    case 'dates':
      return evaluateDates(wish, days, memberId);
    case 'pace':
      return evaluatePace(wish, days, memberId);
    case 'diet':
      return evaluateDiet(joined, memberId, state.ideas);
    case 'mustDo':
      return evaluateMustDo(wish, joined, state.ideas);
    case 'stayStyle':
      return evaluateStayStyle(wish, joined, state.ideas);
    case 'destination':
      return evaluateDestination(wish, joined);
    case 'avoid':
      return evaluateAvoid(wish, joined, state.ideas);
    case 'other':
      return evaluateOther(wish, days, joined, memberId, state.ideas);
  }
}

/** Items FairVoyage picked for this member's interests (and that they join). */
export function picksFor(days: readonly PlanDay[], memberId: MemberId): PlanItem[] {
  return days.flatMap((day) => day.items).filter((item) => item.pickedFor?.memberId === memberId && joins(item, memberId));
}

/** The wishes that count: confirmed, of a trip member. */
export const countedWishes = (state: Pick<TripState, 'wishes'>, memberId: MemberId): Wish[] =>
  state.wishes.filter((wish) => wish.memberId === memberId && wish.status === 'confirmed');

function scoreMember(memberId: MemberId, days: readonly PlanDay[], state: Pick<TripState, 'wishes' | 'ideas' | 'trip'>): {
  member: MemberFairness;
  breaks: { memberId: MemberId; wishId: ID }[];
} {
  const member: MemberFairness = { score: 100, gets: [], givesUp: [], wishResults: [] };
  const breaks: { memberId: MemberId; wishId: ID }[] = [];
  let weighted = 0;
  let weights = 0;
  for (const wish of countedWishes(state, memberId)) {
    const { result, reason } = evaluateWish(wish, days, state);
    weighted += WEIGHT[wish.strength] * VALUE[result];
    weights += WEIGHT[wish.strength];
    member.wishResults.push({ wishId: wish.id, result });
    if (result === 'met') member.gets.push(wish.label);
    else member.givesUp.push({ label: wish.label, reason });
    if (result === 'unmet' && wish.strength === 'hard') breaks.push({ memberId, wishId: wish.id });
  }
  for (const pick of picksFor(days, memberId)) {
    weighted += PICK_WEIGHT;
    weights += PICK_WEIGHT;
    member.gets.push(`${pick.title} (${pick.pickedFor!.interest})`);
  }
  member.score = weights === 0 ? 100 : Math.round((100 * weighted) / weights);
  return { member, breaks };
}

/** Explainable fairness (SPEC 7.4) of a plan's days for the trip's members. */
export function score(plan: Pick<PlanVersion, 'days'>, state: Pick<TripState, 'wishes' | 'ideas' | 'trip'>): Fairness {
  const perMember: Record<MemberId, MemberFairness> = {};
  const breaksHardLimit: Fairness['breaksHardLimit'] = [];
  for (const memberId of state.trip.memberIds) {
    const { member, breaks } = scoreMember(memberId, plan.days, state);
    perMember[memberId] = member;
    breaksHardLimit.push(...breaks);
  }
  const scores = state.trip.memberIds.map((id) => perMember[id]!.score);
  const group = scores.length === 0 ? 100 : Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
  // Ties go to whoever comes first in the member list, so the callout is stable.
  const firstId = state.trip.memberIds[0] ?? state.trip.createdBy;
  let lowest = { memberId: firstId, score: perMember[firstId]?.score ?? 100 };
  for (const memberId of state.trip.memberIds) {
    const value = perMember[memberId]!.score;
    if (value < lowest.score) lowest = { memberId, score: value };
  }
  return { group, lowest, perMember, method: FAIRNESS_METHOD_TEXT, breaksHardLimit };
}

/** Days in the trip window (used when a plan has no days yet). */
export function tripLength(state: Pick<TripState, 'trip'>): number {
  return daysBetween(state.trip.dateWindow.from, state.trip.dateWindow.to) + 1;
}
