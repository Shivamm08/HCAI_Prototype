// See SPEC 7.5 and 3.7. Deterministic plan drafting, plan versions,
// approvals (with deal-breaker protection), bookings and version diffs.
import {
  addDays,
  daysBetween,
  formatAmount,
  formatDate,
  isoDateRange,
  weekdayLong,
  type ApprovalResponse,
  type BookingPatch,
  type Currency,
  type DiffChange,
  type ExternalLink,
  type ID,
  type Idea,
  type MemberId,
  type Money,
  type PlanDay,
  type PlanDiff,
  type PlanItem,
  type PlanVersion,
  type Suggestion,
  type Wish,
} from '@fairvoyage/shared';
import {
  bookingSearchLink,
  cityNamed,
  cityTemplate,
  mapsLink,
  placeNamed,
  transitBetween,
  type TemplateItem,
} from '../ai/demo/gazetteer';
import { conflict as conflictError, notFound } from '../http';
import { store, type TripState } from '../store';
import { postAIMessage, recordActivity } from './activity';
import {
  countedWishes,
  evaluateWish,
  fold,
  keywordsOf,
  mentionsAll,
  plansOn,
  score,
  shortName,
} from './fairness';

export { shortName } from './fairness';

export interface DraftOptions {
  basedOn?: PlanVersion;
  /** Dates of days to copy unchanged from `basedOn`. */
  lockedDays?: string[];
  changeRequest?: PlanVersion['changeRequest'];
}

export interface PlanDraft {
  title: string;
  summary: string;
  days: PlanDay[];
  fairness: PlanVersion['fairness'];
}

// =====================================================================
// City templates come from the demo gazetteer (ai/demo/gazetteer.ts). They fill
// quiet days when the group shared few ideas. Prices there are typical values and
// are always shown as "estimated". Cities the gazetteer does not know get a
// generic template with Maps searches and no prices (nothing invented).
// =====================================================================

interface TemplateSight {
  title: string;
  kind: PlanItem['kind'];
  area?: string;
  /** Where the place is when that differs from the template's city (day trips). */
  city?: string;
  sub?: string;
  price?: Money;
  links: ExternalLink[];
  vegetarian?: boolean;
  /** Interests this place serves ("temples", "beach"), for picks and wish words. */
  tags: string[];
}

interface TemplateCluster {
  /** Day title when the day follows this cluster ("Asakusa & Ueno"). */
  title: string;
  sights: TemplateSight[];
}

interface CityTemplate {
  currency?: Currency;
  /** First evening after arriving ("Shinjuku evening"). */
  evening?: TemplateSight;
  clusters: TemplateCluster[];
  food: TemplateSight[];
  dayTrips: TemplateCluster[];
  hotel: { name: string; price?: number; links?: ExternalLink[] };
  hostel: { name: string; price?: number };
  /** Towns this place is usually visited from as a day trip. */
  dayTripFrom?: string[];
}

/** Interest words a template place serves, read from its gazetteer kind, tags and title. */
const INTEREST_RULES: [RegExp, string[]][] = [
  [/temple|shrine|monastery|cathedral|mosque/i, ['temples', 'culture', 'history']],
  [/museum|gallery/i, ['museums', 'art']],
  [/park|garden|grove|bamboo|waterfall|island|cliffs|national park/i, ['nature', 'parks', 'gardens']],
  [/beach|praia|playa/i, ['beach', 'swimming', 'nature']],
  [/palace|castle|tower|square|bridge|parasol|cathedral|monastery/i, ['architecture', 'history']],
  [/viewpoint|tower|parasol/i, ['views']],
  [/digital art|creative|design/i, ['design', 'art']],
  [/onsen|hot spring|geothermal|spa\b/i, ['onsen']],
  [/flamenco|fado|show/i, ['music', 'nightlife']],
  [/hike|hiking|trail/i, ['hiking']],
];

function interestTags(item: TemplateItem): string[] {
  const place = placeNamed(item.title);
  const text = [item.title, item.sub ?? '', place?.kind ?? '', place?.blurb ?? '', ...(place?.tags ?? [])].join(' ');
  return [...new Set(INTEREST_RULES.flatMap(([pattern, tags]) => (pattern.test(text) ? tags : [])))];
}

function toSight(item: TemplateItem): TemplateSight {
  const city = placeNamed(item.title)?.city;
  return {
    title: item.title,
    kind: item.kind,
    ...(item.area ? { area: item.area } : {}),
    ...(city ? { city } : {}),
    ...(item.sub ? { sub: item.sub } : {}),
    ...(item.price ? { price: item.price } : {}),
    links: item.links,
    ...(item.vegetarian ? { vegetarian: true } : {}),
    tags: interestTags(item),
  };
}

const isPlanKind = (sight: Pick<TemplateSight, 'kind'>): boolean => sight.kind === 'sight' || sight.kind === 'activity';

/** Typical hostel beds per night (estimated); the gazetteer only lists mid-range stays. */
const HOSTEL_NIGHT: Record<string, number> = { Tokyo: 35, Kyoto: 30, Nara: 30, Seville: 28, Lisbon: 30, Porto: 24, Vigo: 25, Lagos: 26, Reykjavik: 45 };

/** Generic, price-free template for cities the gazetteer does not know. */
const GENERIC_TEMPLATE: CityTemplate = {
  evening: { title: 'Evening walk', kind: 'sight', area: 'Centre', links: [], tags: ['nightlife'] },
  clusters: [
    {
      title: 'Old town',
      sights: [
        { title: 'Old town walk', kind: 'sight', area: 'Old town', links: [], tags: ['history', 'architecture', 'culture'] },
        { title: 'Local market', kind: 'activity', area: 'Centre', links: [], tags: ['shopping', 'food'] },
      ],
    },
    {
      title: 'Museums & parks',
      sights: [
        { title: 'City museum', kind: 'sight', area: 'Centre', links: [], tags: ['museums', 'art', 'history'] },
        { title: 'City park', kind: 'sight', area: 'Centre', links: [], tags: ['nature', 'parks'] },
      ],
    },
    { title: 'Viewpoints', sights: [{ title: 'Sunset viewpoint', kind: 'sight', area: 'Centre', links: [], tags: ['views'] }] },
  ],
  food: [],
  dayTrips: [],
  hotel: { name: 'Central hotel' },
  hostel: { name: 'Hostel' },
};

/** Regions the plan treats as the town you stay in ("Algarve" is Lagos). */
const STAY_TOWN_OF: Record<string, string> = { algarve: 'Lagos' };

/** The gazetteer's name for a city ("Sevilla" → "Seville"), else the name as given. */
function canonicalCity(name: string): string {
  return cityNamed(STAY_TOWN_OF[fold(name)] ?? name)?.name ?? name;
}

function templateFor(city: string): CityTemplate {
  const source = cityTemplate(canonicalCity(city));
  const known = cityNamed(canonicalCity(city));
  if (!source) return { ...GENERIC_TEMPLATE, ...(known?.dayTripFrom ? { dayTripFrom: known.dayTripFrom } : {}) };
  const hostel = HOSTEL_NIGHT[source.city];
  return {
    currency: source.currency,
    ...(source.arrival ? { evening: toSight(source.arrival) } : {}),
    clusters: source.days.map((day) => ({ title: day.title, sights: day.items.map(toSight) })),
    food: source.food.map(toSight),
    dayTrips: source.dayTrips.map((day) => ({ title: day.title, sights: day.items.map(toSight) })),
    hotel: source.stay
      ? { name: source.stay.title, price: source.stay.price.amount, links: source.stay.links }
      : { name: `Hotel in ${source.city}` },
    hostel: { name: `Hostel in ${source.city}`, ...(hostel !== undefined ? { price: hostel } : {}) },
    ...(known?.dayTripFrom ? { dayTripFrom: known.dayTripFrom } : {}),
  };
}

/** Same city, also through the gazetteer's spellings ("Sevilla") and regions ("Algarve"). */
function sameCity(a: string | undefined, b: string): boolean {
  if (!a) return false;
  return fold(a) === fold(b) || fold(canonicalCity(a)) === fold(canonicalCity(b));
}

// ---------- links ----------

const hostelSearch = (city: string): ExternalLink => ({
  label: 'Hostelworld',
  url: `https://www.hostelworld.com/search?search_keywords=${encodeURIComponent(city)}`,
  kind: 'booking',
});

// =====================================================================
// Reading the group's decisions
// =====================================================================

interface StayBlock {
  city: string;
  nights: number;
  price?: number;
  stay?: string;
  ideaId?: ID;
  memberId?: MemberId;
}

interface DayTripPlan {
  place: string;
  from?: string;
  ideaId?: ID;
  combineWith?: ID;
  halfDay?: boolean;
  freeAfternoonFor?: MemberId[];
  replaces?: string;
  onTravelDay?: boolean;
  optional?: boolean;
  stayBehind?: MemberId[];
  note?: string;
  conflictId?: ID;
}

interface Frame {
  blocks: StayBlock[];
  separate: StayBlock[];
  /** Conflicts whose accepted suggestion shaped the stays. */
  solvedBy: ID[];
  title?: string;
  dayTrips: DayTripPlan[];
  hostelFor: MemberId[];
}

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(asRecord).filter((item): item is Record<string, unknown> => !!item) : [];
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const text = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value : undefined);

function parseBlocks(value: unknown): StayBlock[] {
  return records(value)
    .filter((block) => typeof block.city === 'string' && typeof block.nights === 'number' && block.nights > 0)
    .map((block) => ({
      city: block.city as string,
      nights: Math.round(block.nights as number),
      ...(typeof block.price === 'number' ? { price: block.price } : {}),
      ...(text(block.stay) ? { stay: block.stay as string } : {}),
      ...(text(block.ideaId) ? { ideaId: block.ideaId as string } : {}),
      ...(text(block.memberId) ? { memberId: block.memberId as string } : {}),
    }));
}

function parseDayTrip(value: Record<string, unknown>, conflictId?: ID): DayTripPlan {
  return {
    place: value.place as string,
    ...(text(value.from) ? { from: value.from as string } : {}),
    ...(text(value.ideaId) ? { ideaId: value.ideaId as string } : {}),
    ...(text(value.combineWith) ? { combineWith: value.combineWith as string } : {}),
    ...(value.halfDay === true ? { halfDay: true } : {}),
    ...(strings(value.freeAfternoonFor).length ? { freeAfternoonFor: strings(value.freeAfternoonFor) } : {}),
    ...(text(value.replaces) ? { replaces: value.replaces as string } : {}),
    ...(value.onTravelDay === true ? { onTravelDay: true } : {}),
    ...(value.optional === true ? { optional: true } : {}),
    ...(strings(value.stayBehind).length ? { stayBehind: strings(value.stayBehind) } : {}),
    ...(text(value.note) ? { note: value.note as string } : {}),
    ...(conflictId ? { conflictId } : {}),
  };
}

function acceptedSuggestions(state: TripState): { conflictId: ID; suggestion: Suggestion }[] {
  return state.conflicts.flatMap((item) => {
    if (item.status !== 'resolved' || !item.resolution) return [];
    const suggestion = item.suggestions.find((candidate) => candidate.id === item.resolution!.suggestionId);
    return suggestion ? [{ conflictId: item.id, suggestion }] : [];
  });
}

function decidedTieBreak(state: TripState): Suggestion | undefined {
  for (const poll of state.polls) {
    if (poll.status !== 'decided' || !poll.decidedSuggestionId) continue;
    const suggestion = poll.tieBreaker?.suggestions.find((candidate) => candidate.id === poll.decidedSuggestionId);
    if (suggestion) return suggestion;
  }
  return undefined;
}

/** Plan titles for the seeded compromises ("Split the stay" → "Balanced Split-Stay"). */
const PLAN_TITLES: Record<string, string> = {
  'split the stay': 'Balanced Split-Stay',
  'one special night': 'One Special Night',
  'different stays for two nights': 'Split Stays, Shared Days',
  'two ryokan nights, simpler tokyo': 'Ryokan Nights',
  'ryokan near kyoto station': 'Station Ryokan',
};

const isPlanCity = (idea: Idea): boolean => idea.category !== 'transport' && !!idea.city;

/** Nights per destination, in proportion to the ideas the group shared for each (at least one each). */
function proportionalBlocks(state: TripState, nights: number): StayBlock[] {
  const cities = state.trip.destinations;
  if (cities.length === 0 || nights === 0) return cities.length ? [{ city: cities[0]!, nights }] : [];
  if (nights < cities.length) return cities.slice(0, Math.max(1, nights)).map((city) => ({ city, nights: 1 }));
  const weights = cities.map(
    (city) => 1 + state.ideas.filter((idea) => idea.readable && idea.status !== 'dropped' && isPlanCity(idea) && sameCity(idea.city, city)).length,
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const spare = nights - cities.length;
  const raw = weights.map((weight) => (spare * weight) / total);
  const counts = raw.map((value) => 1 + Math.floor(value));
  let left = nights - counts.reduce((sum, count) => sum + count, 0);
  const order = raw.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of order) {
    if (left <= 0) break;
    counts[index]! += 1;
    left -= 1;
  }
  return cities.map((city, index) => ({ city, nights: counts[index]! }));
}

function frameOf(state: TripState, nights: number): Frame {
  const frame: Frame = { blocks: [], separate: [], solvedBy: [], dayTrips: [], hostelFor: [] };
  for (const { conflictId, suggestion } of acceptedSuggestions(state)) {
    const effects = suggestion.effects ?? {};
    const split = parseBlocks(effects.split);
    if (split.length > 0 && frame.blocks.length === 0) {
      frame.blocks = split;
      frame.separate = parseBlocks(effects.separateStays);
      frame.solvedBy.push(conflictId);
      frame.title = PLAN_TITLES[fold(suggestion.title)] ?? suggestion.title;
    }
    const dayTrip = asRecord(effects.dayTrip);
    if (dayTrip && typeof dayTrip.place === 'string') frame.dayTrips.push(parseDayTrip(dayTrip, conflictId));
  }
  const tieBreak = decidedTieBreak(state);
  if (tieBreak) {
    const effects = tieBreak.effects ?? {};
    const cities = parseBlocks(effects.cities);
    if (frame.blocks.length === 0 && cities.length > 0) frame.blocks = cities;
    frame.title ??= text(effects.planTitle) ?? tieBreak.title;
    for (const dayTrip of records(effects.dayTrips)) if (typeof dayTrip.place === 'string') frame.dayTrips.push(parseDayTrip(dayTrip));
    frame.hostelFor.push(...strings(effects.hostelFor));
  }
  if (frame.blocks.length === 0) frame.blocks = proportionalBlocks(state, nights);
  // The nights must add up to the trip window: the last city absorbs the difference.
  const total = frame.blocks.reduce((sum, block) => sum + block.nights, 0);
  const last = frame.blocks[frame.blocks.length - 1];
  if (last) last.nights = Math.max(0, last.nights + nights - total);
  frame.blocks = frame.blocks.filter((block) => block.nights > 0);
  return frame;
}

// =====================================================================
// Who the plan is for
// =====================================================================

/** The strictest hard "max plans per day" in the group (3 when nobody set one). */
export function strictestPace(state: Pick<TripState, 'wishes'>): number {
  const limits = state.wishes
    .filter((wish) => wish.type === 'pace' && wish.strength === 'hard' && wish.status === 'confirmed' && wish.value?.maxPerDay !== undefined)
    .map((wish) => wish.value!.maxPerDay!);
  return limits.length > 0 ? Math.min(...limits) : 3;
}

/** Normalized words of everyone's must-dos (place, text and label). */
export function mustDoWords(state: Pick<TripState, 'wishes'>): string[] {
  return state.wishes
    .filter((wish) => wish.type === 'mustDo' && wish.status !== 'dismissed')
    .flatMap((wish) => [wish.value?.place, wish.value?.text, wish.label])
    .filter((word): word is string => !!word && word.length >= 4)
    .map(fold);
}

/** Is this idea something a member asked for? (by the message it came from, or by its words) */
export function isMustDoIdea(idea: Pick<Idea, 'id' | 'title' | 'city' | 'source'>, wishes: readonly Wish[]): boolean {
  return wishes.some((wish) => {
    if (wish.type !== 'mustDo' || wish.status === 'dismissed') return false;
    if (wish.source.messageId && idea.source.messageId === wish.source.messageId) return true;
    const words = keywordsOf(wish.value?.place ?? wish.value?.text ?? wish.label);
    return words.length > 0 && mentionsAll(`${idea.title} ${idea.city ?? ''}`, words);
  });
}

/** Hard date limits: members only travel inside their range. */
export function availabilityOf(state: TripState): Map<MemberId, { from: string; to: string }> {
  const ranges = new Map<MemberId, { from: string; to: string }>();
  for (const wish of state.wishes) {
    if (wish.type !== 'dates' || wish.strength !== 'hard' || wish.status !== 'confirmed') continue;
    if (!state.trip.memberIds.includes(wish.memberId)) continue;
    const { from, to } = wish.value ?? {};
    if (from && to) ranges.set(wish.memberId, { from, to });
  }
  return ranges;
}

const INTEREST_SYNONYMS: Record<string, string> = {
  'local food': 'food',
  'cheap eats': 'food',
  museum: 'museums',
  temple: 'temples',
  beaches: 'beach',
  hike: 'hiking',
  garden: 'gardens',
  park: 'parks',
};

/** Profile interests, only for members who let FairVoyage use their profile in every trip. */
function interestsOf(memberId: MemberId): { tag: string; label: string }[] {
  const profile = store.getProfile(memberId);
  if (!profile?.useInEveryTrip) return [];
  return profile.interests.map((interest) => {
    const label = fold(interest);
    return { tag: INTEREST_SYNONYMS[label] ?? label, label };
  });
}

// =====================================================================
// Drafting
// =====================================================================

type DayRole = 'arrival' | 'travel' | 'full' | 'departure' | 'single';

interface DraftDay {
  day: PlanDay;
  role: DayRole;
  /** How many sights and activities fit this day. */
  capacity: number;
  /** Template cluster the day follows ("Asakusa & Ueno"). */
  cluster?: TemplateCluster;
  /** Title fixed by an earlier step (day trips, locked days). */
  fixedTitle?: string;
  /** The template evening on an arrival day ("Shinjuku evening"). */
  evening?: string;
}

interface DraftContext {
  state: TripState;
  memberIds: MemberId[];
  currency: Currency;
  maxPerDay: number;
  frame: Frame;
  days: DraftDay[];
  /** Night index → stay block. */
  nightBlocks: StayBlock[];
  usedIdeas: Set<ID>;
  usedTitles: Set<string>;
  blockedTitles: Set<string>;
  availability: Map<MemberId, { from: string; to: string }>;
}

const TEMPLATE_LIMIT = 2;
const TIME = {
  dayTripMorning: '09:00',
  morning: '09:30',
  lunch: '12:30',
  afternoon: '14:00',
  dayTripAfternoon: '14:30',
  late: '16:30',
  arrive: '15:00',
  checkIn: '16:00',
  travel: '10:30',
  checkInAfterTravel: '15:00',
  evening: '19:00',
  dinner: '19:30',
  flyHome: '16:00',
} as const;

const blank = (kind: PlanItem['kind'], title: string, extra: Partial<PlanItem> = {}): PlanItem => ({
  id: '',
  kind,
  title,
  links: [],
  source: 'template',
  ...extra,
});

const available = (ctx: DraftContext, memberId: MemberId, date: string): boolean => {
  const range = ctx.availability.get(memberId);
  return !range || (date >= range.from && date <= range.to);
};

const membersOn = (ctx: DraftContext, date: string): MemberId[] => ctx.memberIds.filter((id) => available(ctx, id, date));

function estimatedPrice(amount: number | undefined, currency: Currency | undefined, ctx: DraftContext, per: 'night' | 'one-way'): Partial<PlanItem> {
  if (amount === undefined || (currency && currency !== ctx.currency)) return {};
  return { price: { value: { amount, currency: ctx.currency, per }, status: 'estimated' } };
}

function ideaItem(idea: Idea, time: string, kind: PlanItem['kind'], extra: Partial<PlanItem> = {}): PlanItem {
  return {
    id: '',
    time,
    kind,
    title: idea.title,
    ...(idea.area ? { sub: idea.city ? `${idea.area}, ${idea.city}` : idea.area } : idea.city ? { sub: idea.city } : {}),
    links: idea.links.length > 0 ? structuredClone(idea.links) : [mapsLink(`${idea.title} ${idea.city ?? ''}`.trim())],
    ideaId: idea.id,
    ...(idea.price.value ? { price: structuredClone(idea.price) } : {}),
    ...(idea.warnings.length > 0 ? { note: idea.warnings.map((warning) => warning.text).join(' ') } : {}),
    source: 'idea',
    ...extra,
  };
}

/** A FairVoyage suggestion from the city template ("Suggested by FairVoyage"); its price is always estimated. */
function templateItem(ctx: DraftContext, sight: TemplateSight, city: string, time: string, extra: Partial<PlanItem> = {}): PlanItem {
  const where = sight.area ? `${sight.area}, ${city}` : city;
  const price = sight.price && sight.price.currency === ctx.currency ? { price: { value: { ...sight.price }, status: 'estimated' as const } } : {};
  return blank(sight.kind, sight.title, {
    time,
    sub: sight.sub ? `${where} · ${sight.sub}` : where,
    links: sight.links.length > 0 ? structuredClone(sight.links) : [mapsLink(`${sight.title} ${city}`)],
    ...price,
    ...extra,
  });
}

/** Stay item for a block of nights (the group's, or a separate one for some members). */
function stayItem(ctx: DraftContext, block: StayBlock, nights: number, time: string, extra: Partial<PlanItem> = {}): PlanItem {
  const { state } = ctx;
  const idea = block.ideaId ? state.ideas.find((candidate) => candidate.id === block.ideaId) : undefined;
  const template = templateFor(block.city);
  const name = block.stay ?? idea?.title ?? template.hotel.name;
  const fromIdeaPrice = idea?.price.value?.per === 'night' && idea.price.value.currency === ctx.currency ? idea.price.value.amount : undefined;
  const nightly = block.price ?? fromIdeaPrice ?? (template.currency === ctx.currency ? template.hotel.price : undefined);
  const title = fold(name).includes(fold(block.city)) ? name : `${name}, ${block.city}`;
  const priceStatus = block.price !== undefined || fromIdeaPrice === undefined ? 'estimated' : idea!.price.status;
  return {
    id: '',
    time,
    kind: 'stay',
    title,
    sub: `${nights} ${nights === 1 ? 'night' : 'nights'}${nightly !== undefined ? ` · ${formatAmount(nightly, ctx.currency)}/night` : ''}`,
    links: idea?.links.length ? structuredClone(idea.links) : !block.stay && template.hotel.links ? structuredClone(template.hotel.links) : [bookingSearchLink(`${name} ${block.city}`)],
    ...(idea ? { ideaId: idea.id } : {}),
    ...(ctx.frame.solvedBy.length > 0 ? { solvedBy: [...ctx.frame.solvedBy] } : {}),
    ...(nightly !== undefined ? { price: { value: { amount: nightly, currency: ctx.currency, per: 'night' as const }, status: priceStatus } } : {}),
    booking: { status: 'todo' },
    source: ctx.frame.solvedBy.length > 0 ? 'resolution' : idea ? 'idea' : 'template',
    ...extra,
  };
}

function hostelItem(ctx: DraftContext, city: string, nights: number, time: string, memberIds: MemberId[]): PlanItem {
  const idea = ctx.state.ideas.find(
    (candidate) => candidate.category === 'stay' && candidate.status !== 'dropped' && sameCity(candidate.city, city) && /hostel/i.test(`${candidate.title} ${candidate.tags.join(' ')}`),
  );
  const template = templateFor(city);
  const ideaPrice = idea?.price.value?.per === 'night' && idea.price.value.currency === ctx.currency ? idea.price.value.amount : undefined;
  const nightly = ideaPrice ?? (template.currency === ctx.currency ? template.hostel.price : undefined);
  const name = idea?.title ?? template.hostel.name;
  return {
    id: '',
    time,
    kind: 'stay',
    title: fold(name).includes(fold(city)) ? name : `${name}, ${city}`,
    sub: `${nights} ${nights === 1 ? 'night' : 'nights'}${nightly !== undefined ? ` · ${formatAmount(nightly, ctx.currency)}/night` : ''}`,
    links: idea?.links.length ? structuredClone(idea.links) : [hostelSearch(city)],
    ...(idea ? { ideaId: idea.id } : {}),
    participants: [...memberIds],
    ...(nightly !== undefined ? { price: { value: { amount: nightly, currency: ctx.currency, per: 'night' as const }, status: ideaPrice !== undefined ? idea!.price.status : 'estimated' } } : {}),
    booking: { status: 'todo', ...(memberIds.length === 1 ? { assigneeId: memberIds[0]! } : {}) },
    source: idea ? 'idea' : 'template',
  };
}

/** The usual stay for a city: an accepted block, else the group's shortlisted stay there, else a template hotel. */
function groupStayBlock(ctx: DraftContext, block: StayBlock): StayBlock {
  if (block.stay || block.ideaId) return block;
  const shortlisted = ctx.state.ideas
    .filter((idea) => idea.category === 'stay' && idea.readable && idea.status === 'shortlisted' && sameCity(idea.city, block.city))
    .sort((a, b) => b.votes.length - a.votes.length);
  const pick = shortlisted[0];
  return pick ? { ...block, ideaId: pick.id } : block;
}

/** Members who sleep in hostels: the accepted compromise says so, or a hard budget would not cover the group's stays. */
function hostelMembers(ctx: DraftContext, blocks: StayBlock[]): MemberId[] {
  const chosen = new Set(ctx.frame.hostelFor.filter((id) => ctx.memberIds.includes(id)));
  for (const memberId of ctx.memberIds) {
    const wishes = countedWishes(ctx.state, memberId);
    const okWithHostel = wishes.some((wish) => wish.type === 'stayStyle' && /hostel/i.test(`${wish.label} ${wish.value?.text ?? ''}`));
    const budget = wishes.find((wish) => wish.type === 'budget' && wish.strength === 'hard' && wish.value?.money);
    if (!okWithHostel || !budget) continue;
    const limit = budget.value!.money!;
    const prices = blocks.map((block) => ({ nights: block.nights, price: stayItem(ctx, block, block.nights, '').price?.value?.amount }));
    if (prices.some((entry) => entry.price === undefined)) continue;
    const total = prices.reduce((sum, entry) => sum + entry.nights * entry.price!, 0);
    const nights = prices.reduce((sum, entry) => sum + entry.nights, 0);
    const over = limit.per === 'night' ? total / Math.max(1, nights) > limit.amount : total > limit.amount;
    if (over) chosen.add(memberId);
  }
  return [...chosen];
}

/** Arrival, stays, travel between cities and the flight home. */
function buildSkeleton(ctx: DraftContext, dates: string[]): void {
  const { frame } = ctx;
  const blocks = frame.blocks.map((block) => groupStayBlock(ctx, block));
  ctx.nightBlocks = blocks.flatMap((block) => Array.from({ length: block.nights }, () => block));
  const hostel = hostelMembers(ctx, blocks);
  const groupOnly = (ids: MemberId[]): Partial<PlanItem> =>
    ids.length > 0 ? { participants: ctx.memberIds.filter((id) => !ids.includes(id)) } : {};

  ctx.days = dates.map((date, index) => {
    const block = ctx.nightBlocks[index];
    const previous = index > 0 ? ctx.nightBlocks[index - 1] : undefined;
    const city = (block ?? previous ?? blocks[0])?.city ?? ctx.state.trip.destinations[0] ?? 'Your destination';
    const single = dates.length === 1;
    const isFirst = index === 0;
    const isLast = index === dates.length - 1 && !single;
    const cityChange = !isFirst && !!block && !!previous && fold(block.city) !== fold(previous.city);
    const newStay = !!block && (isFirst || block !== previous);
    const role: DayRole = single ? 'single' : isFirst ? 'arrival' : isLast ? 'departure' : cityChange ? 'travel' : 'full';
    const items: PlanItem[] = [];

    if (isFirst) {
      items.push(blank('transit', `Arrive in ${city}`, { time: TIME.arrive, sub: 'Fly in and check in', links: [mapsLink(`${city} airport`)], booking: { status: 'todo' } }));
    }
    if (cityChange) {
      const transport = ctx.state.ideas.find(
        (idea) =>
          idea.category === 'transport' &&
          idea.status !== 'dropped' &&
          mentionsAll(`${idea.title} ${idea.city ?? ''}`, keywordsOf(previous!.city)) &&
          mentionsAll(`${idea.title} ${idea.city ?? ''}`, keywordsOf(block!.city)),
      );
      const route = transitBetween(canonicalCity(previous!.city), canonicalCity(block!.city));
      const ideaMode = transport ? /shinkansen|train|bus|flight|ferry/i.exec(transport.title)?.[0] : undefined;
      const routeMode = route?.title.split(' ')[0];
      const mode = ideaMode ? ideaMode.charAt(0).toUpperCase() + ideaMode.slice(1).toLowerCase() : routeMode ?? 'Travel';
      items.push({
        id: '',
        time: TIME.travel,
        kind: 'transit',
        title: `${mode} to ${block!.city}`,
        sub: route ? `${route.duration.charAt(0).toUpperCase()}${route.duration.slice(1)} from ${previous!.city}` : `From ${previous!.city}`,
        links: transport?.links.length ? structuredClone(transport.links) : route ? structuredClone(route.links) : [mapsLink(`${previous!.city} to ${block!.city}`)],
        ...(transport ? { ideaId: transport.id } : {}),
        ...(transport?.price.value ? { price: structuredClone(transport.price) } : estimatedPrice(route?.price?.amount, route?.price?.currency, ctx, 'one-way')),
        booking: { status: 'todo' },
        source: transport ? 'idea' : 'template',
      });
      ctx.usedIdeas.add(transport?.id ?? '');
    }
    if (newStay && block) {
      const nightsLeft = ctx.nightBlocks.slice(index).findIndex((candidate) => candidate !== block);
      const count = nightsLeft === -1 ? ctx.nightBlocks.length - index : nightsLeft;
      const time = isFirst ? TIME.checkIn : TIME.checkInAfterTravel;
      items.push(stayItem(ctx, block, count, time, groupOnly(hostel)));
      if (block.ideaId) ctx.usedIdeas.add(block.ideaId);
      if (hostel.length > 0) items.push(hostelItem(ctx, block.city, count, time, hostel));
      for (const separate of frame.separate.filter((stay) => fold(stay.city) === fold(block.city))) {
        items.push(
          stayItem(ctx, separate, separate.nights, time, {
            ...(separate.memberId ? { participants: [separate.memberId], booking: { status: 'todo', assigneeId: separate.memberId } } : {}),
          }),
        );
        if (separate.ideaId) ctx.usedIdeas.add(separate.ideaId);
      }
    }
    if (isLast) {
      items.push(blank('transit', 'Fly home', { time: TIME.flyHome, sub: `Check out in ${city} and travel to the airport`, links: [mapsLink(`airports near ${city}`)], booking: { status: 'todo' } }));
    }
    const capacity = role === 'travel' ? 0 : role === 'full' ? ctx.maxPerDay : 1;
    return { day: { date, city, title: '', locked: false, items }, role, capacity };
  });
  // A member with a hard budget may not join the group stay: give them a separate bed if they have none.
  ctx.usedIdeas.delete('');
}

/** Where a day trip starts: the stay city it is usually visited from, else the city with the most full days. */
function originOf(ctx: DraftContext, plan: DayTripPlan): string | undefined {
  const stayCities = [...new Set(ctx.days.map((entry) => entry.day.city))];
  if (plan.from && stayCities.some((city) => sameCity(plan.from, city))) return stayCities.find((city) => sameCity(plan.from, city));
  const fromTemplate = templateFor(plan.place).dayTripFrom?.find((city) => stayCities.some((stay) => sameCity(city, stay)));
  if (fromTemplate) return stayCities.find((stay) => sameCity(fromTemplate, stay));
  const fullDays = (city: string) => ctx.days.filter((entry) => entry.role === 'full' && sameCity(entry.day.city, city)).length;
  return [...stayCities].sort((a, b) => fullDays(b) - fullDays(a))[0];
}

function placeDayTrip(ctx: DraftContext, plan: DayTripPlan): void {
  const origin = originOf(ctx, plan);
  if (!origin) return;
  const inOrigin = ctx.days.map((entry, index) => ({ entry, index })).filter(({ entry }) => sameCity(entry.day.city, origin) && !entry.day.locked);
  const free = (entry: DraftDay) => !entry.fixedTitle && plansOn(entry.day).length === 0;
  let target: { entry: DraftDay; index: number } | undefined;
  if (plan.onTravelDay) target = inOrigin.find(({ entry }) => entry.role === 'travel' && free(entry));
  if (!target && plan.replaces) target = [...inOrigin].reverse().find(({ entry }) => free(entry));
  target ??= [...inOrigin].reverse().find(({ entry }) => entry.role === 'full' && free(entry));
  target ??= [...inOrigin].reverse().find(({ entry }) => free(entry) && entry.role !== 'arrival');
  if (!target) return;

  const { entry } = target;
  const day = entry.day;
  const solvedBy = plan.conflictId ? { solvedBy: [plan.conflictId] } : {};
  const stayBehind = plan.optional ? plan.stayBehind ?? [] : [];
  const going = stayBehind.length > 0 ? { participants: ctx.memberIds.filter((id) => !stayBehind.includes(id)) } : {};
  const idea =
    (plan.ideaId ? ctx.state.ideas.find((candidate) => candidate.id === plan.ideaId && candidate.readable) : undefined) ??
    ctx.state.ideas.find((candidate) => candidate.readable && candidate.status !== 'dropped' && sameCity(candidate.city, plan.place) && (candidate.category === 'sight' || candidate.category === 'activity'));
  const time = entry.role === 'travel' ? TIME.afternoon : TIME.dayTripMorning;
  const sub = plan.halfDay ? `Half day · back in ${origin} by lunch` : `Day trip from ${origin}`;
  if (idea) {
    day.items.push(ideaItem(idea, time, idea.category === 'activity' ? 'activity' : 'sight', { city: plan.place, sub, ...solvedBy, ...going }));
    ctx.usedIdeas.add(idea.id);
  } else {
    // The origin's template knows its day trips ("Cádiz beach day" from Seville); else the place's own template.
    const fromOrigin = templateFor(origin).dayTrips.flatMap((cluster) => cluster.sights).filter((sight) => isPlanKind(sight) && sameCity(sight.city, plan.place));
    const own = cityTemplate(canonicalCity(plan.place)) ? templateFor(plan.place).clusters.flatMap((cluster) => cluster.sights).filter(isPlanKind) : [];
    const sights = [...fromOrigin, ...own];
    const wantBeach = /beach/i.test(plan.note ?? '');
    const sight = (wantBeach ? sights.find((candidate) => candidate.tags.includes('beach')) : undefined) ?? sights[0];
    if (sight) {
      const where = sight.area ? `${sight.area}, ${plan.place}` : plan.place;
      day.items.push(templateItem(ctx, sight, plan.place, time, { city: plan.place, sub: `${where} · ${sub.charAt(0).toLowerCase()}${sub.slice(1)}`, ...solvedBy, ...going }));
      ctx.usedTitles.add(fold(sight.title));
    } else {
      day.items.push(blank('sight', `${plan.place} day trip`, { time, city: plan.place, sub, links: [mapsLink(plan.place)], ...solvedBy, ...going }));
    }
  }
  const combined = plan.combineWith ? ctx.state.ideas.find((candidate) => candidate.id === plan.combineWith && candidate.readable) : undefined;
  if (combined && !plan.halfDay) {
    day.items.push(ideaItem(combined, TIME.dayTripAfternoon, combined.category === 'activity' ? 'activity' : 'sight', { sub: `On the way back to ${origin}`, ...solvedBy, ...going }));
    ctx.usedIdeas.add(combined.id);
  }
  for (const memberId of plan.halfDay ? plan.freeAfternoonFor ?? [] : []) {
    day.items.push(blank('free', `Free afternoon in ${origin}`, { time: TIME.afternoon, participants: [memberId], sub: 'Rest, or wander at your own pace', source: 'resolution', ...solvedBy }));
  }
  for (const memberId of stayBehind) {
    day.items.push(blank('free', `Slow day in ${origin}`, { time: TIME.morning, participants: [memberId], sub: 'Stays behind and takes it easy', source: 'resolution', ...solvedBy }));
  }
  if (plan.replaces) ctx.blockedTitles.add(fold(plan.replaces));
  const place = plan.place;
  entry.fixedTitle = combined && !plan.halfDay
    ? `${place} + ${shortName(combined.title)}`
    : plan.halfDay
      ? `Half-day ${place} · free afternoon`
      : plan.optional
        ? `${place} (optional) · slow day`
        : /beach/i.test(plan.note ?? '')
          ? `${place} beach day`
          : `${place} day trip`;
  entry.capacity = 0;
}

/** Must-do sights in a town the group does not sleep in become day trips (Mia's Nara). */
function implicitDayTrips(ctx: DraftContext): DayTripPlan[] {
  const stayCities = new Set(ctx.days.map((entry) => fold(entry.day.city)));
  const covered = new Set(ctx.frame.dayTrips.map((plan) => fold(plan.place)));
  return ctx.state.ideas
    .filter((idea) => idea.readable && idea.status !== 'dropped' && (idea.category === 'sight' || idea.category === 'activity') && idea.city)
    .filter((idea) => !stayCities.has(fold(idea.city!)) && !covered.has(fold(idea.city!)) && isMustDoIdea(idea, ctx.state.wishes))
    .filter((idea) => ctx.days.some((entry) => templateFor(idea.city!).dayTripFrom?.some((city) => sameCity(city, entry.day.city))))
    .map((idea) => ({ place: idea.city!, ideaId: idea.id }));
}

const areaOf = (item: PlanItem): string | undefined => item.sub?.split(',')[0]?.trim();

/** Shortlisted, well-liked or asked-for sights and activities, must-dos first, clustered by area. */
function placeIdeas(ctx: DraftContext): void {
  const wishes = ctx.state.wishes;
  const candidates = ctx.state.ideas
    .filter((idea) => idea.readable && idea.status !== 'dropped' && (idea.category === 'sight' || idea.category === 'activity') && !ctx.usedIdeas.has(idea.id))
    .filter((idea) => idea.status === 'shortlisted' || idea.votes.length >= 2 || isMustDoIdea(idea, wishes))
    .sort(
      (a, b) =>
        Number(isMustDoIdea(b, wishes)) - Number(isMustDoIdea(a, wishes)) ||
        b.votes.length - a.votes.length ||
        Number(b.status === 'shortlisted') - Number(a.status === 'shortlisted') ||
        a.createdAt.localeCompare(b.createdAt),
    );
  for (const idea of candidates) {
    const open = ctx.days.filter((entry) => !entry.day.locked && sameCity(idea.city, entry.day.city) && plansOn(entry.day).length < entry.capacity);
    const inner = open.filter((entry) => entry.role === 'full');
    const pool = inner.length > 0 ? inner : open;
    const sameArea = pool.find((entry) => !!idea.area && entry.day.items.some((item) => fold(areaOf(item) ?? '') === fold(idea.area!)));
    // Otherwise the latest free day, so FairVoyage's own suggestions fill the earlier ones.
    const target = sameArea ?? pool[pool.length - 1];
    if (!target) continue;
    const count = plansOn(target.day).length;
    const kind = idea.category === 'activity' ? 'activity' : 'sight';
    target.day.items.push(ideaItem(idea, count === 0 ? TIME.morning : count === 1 ? TIME.afternoon : TIME.late, kind));
    ctx.usedIdeas.add(idea.id);
  }
}

type Meal = 'lunch' | 'dinner';
const DINNER_WORDS = /\b(dinner|supper|izakaya|tapas|bar|evening|night)\b/i;
const LUNCH_WORDS = /\b(lunch|market|breakfast|brunch|cafe|café|bakery|pastéis|pasteis)\b/i;
const MEAT_DISH = /\b(ramen|sushi|bbq|barbecue|steak|burger|tapas|grill)\b/i;

const mealSlots = (entry: DraftDay): Meal[] =>
  entry.role === 'arrival' ? ['dinner'] : entry.role === 'departure' ? ['lunch'] : ['lunch', 'dinner'];

const mealTaken = (entry: DraftDay, meal: Meal): boolean => entry.day.items.some((item) => item.kind === 'food' && item.time === (meal === 'lunch' ? TIME.lunch : TIME.dinner));

/** The diet each member has as a confirmed wish ("vegetarian"). */
function dietsOf(ctx: DraftContext): Map<MemberId, string> {
  const diets = new Map<MemberId, string>();
  for (const wish of ctx.state.wishes) {
    if (wish.type !== 'diet' || wish.status !== 'confirmed' || !ctx.memberIds.includes(wish.memberId)) continue;
    diets.set(wish.memberId, fold(wish.value?.diet ?? wish.label));
  }
  return diets;
}

/** Food ideas into lunch and dinner slots: vegetarian-friendly first; dishes that may not suit someone get an alternative for them. */
function placeFood(ctx: DraftContext): void {
  const diets = dietsOf(ctx);
  const plantBased = [...diets.values()].some((diet) => /vegetarian|vegan/.test(diet));
  const wishes = ctx.state.wishes;
  const suits = (idea: Idea) => idea.tags.some((tag) => /vegetarian|vegan|veggie/i.test(tag)) || /vegetarian|vegan|shojin/i.test(idea.title);
  const candidates = ctx.state.ideas
    .filter((idea) => idea.readable && idea.status !== 'dropped' && idea.category === 'food' && !ctx.usedIdeas.has(idea.id))
    .filter((idea) => ctx.days.some((entry) => sameCity(idea.city, entry.day.city)))
    .sort(
      (a, b) =>
        Number(isMustDoIdea(b, wishes)) - Number(isMustDoIdea(a, wishes)) ||
        (plantBased ? Number(suits(b)) - Number(suits(a)) : 0) ||
        b.votes.length - a.votes.length ||
        Number(b.status === 'shortlisted') - Number(a.status === 'shortlisted') ||
        a.createdAt.localeCompare(b.createdAt),
    );
  for (const idea of candidates) {
    const label = `${idea.title} ${idea.tags.join(' ')}`;
    const prefer: Meal[] = DINNER_WORDS.test(label) ? ['dinner', 'lunch'] : LUNCH_WORDS.test(label) ? ['lunch', 'dinner'] : ['lunch', 'dinner'];
    const days = ctx.days.filter((entry) => !entry.day.locked && sameCity(idea.city, entry.day.city));
    const sameArea = days.filter((entry) => !!idea.area && entry.day.items.some((item) => PLAN_ITEM_KINDS_WITH_AREA.has(item.kind) && fold(areaOf(item) ?? '') === fold(idea.area!)));
    let placed: { entry: DraftDay; meal: Meal } | undefined;
    for (const pool of [sameArea, days]) {
      for (const meal of prefer) {
        const entry = pool.find((candidate) => mealSlots(candidate).includes(meal) && !mealTaken(candidate, meal));
        if (entry) {
          placed = { entry, meal };
          break;
        }
      }
      if (placed) break;
    }
    if (!placed) continue;
    const time = placed.meal === 'lunch' ? TIME.lunch : TIME.dinner;
    const affected = [...new Set(idea.warnings.map((warning) => warning.aboutMemberId).filter((id): id is MemberId => !!id && ctx.memberIds.includes(id)))];
    if (affected.length === 0) {
      placed.entry.day.items.push(ideaItem(idea, time, 'food'));
    } else {
      placed.entry.day.items.push(ideaItem(idea, time, 'food', { participants: ctx.memberIds.filter((id) => !affected.includes(id)) }));
      const diet = diets.get(affected[0]!) ?? 'vegetarian';
      const dietWord = diet.charAt(0).toUpperCase() + diet.slice(1);
      const dish = MEAT_DISH.exec(label)?.[0]?.toLowerCase() ?? placed.meal;
      const where = idea.area ?? idea.city ?? placed.entry.day.city;
      placed.entry.day.items.push(
        blank('food', `${dietWord} ${dish} nearby`, {
          time,
          sub: `For ${affected.map((id) => store.memberName(id)).join(' and ')} · a Maps search, check the menu`,
          links: [mapsLink(`${diet} ${dish} ${where} ${placed.entry.day.city}`, `${dietWord} options`)],
          participants: affected,
        }),
      );
    }
    ctx.usedIdeas.add(idea.id);
  }
}

const PLAN_ITEM_KINDS_WITH_AREA: ReadonlySet<PlanItem['kind']> = new Set(['sight', 'activity', 'food']);

/** Provisional member scores of the plan so far (who gets least right now?). */
function provisionalScores(ctx: DraftContext): Record<MemberId, number> {
  applyAvailability(ctx);
  const fairness = score({ days: ctx.days.map((entry) => entry.day) }, ctx.state);
  return Object.fromEntries(Object.entries(fairness.perMember).map(([id, member]) => [id, member.score]));
}

/** Words of confirmed must-do and "other" wishes the plan does not meet yet ("beach"). */
function unmetWishWords(ctx: DraftContext, date: string): string[] {
  const days = ctx.days.map((entry) => entry.day);
  return membersOn(ctx, date).flatMap((memberId) =>
    countedWishes(ctx.state, memberId)
      .filter((wish) => (wish.type === 'mustDo' || wish.type === 'other') && !/transit|transfer|travel|train/i.test(wish.label))
      .filter((wish) => evaluateWish(wish, days, ctx.state).result !== 'met')
      .flatMap((wish) => keywordsOf(wish.value?.text ?? wish.value?.place ?? wish.label)),
  );
}

interface Choice {
  sight: TemplateSight;
  cluster: TemplateCluster;
  pickedFor?: { memberId: MemberId; interest: string };
}

/** Which template to add next: one a wish asks for, else one for whoever gets least so far, else the first one. */
function chooseSight(ctx: DraftContext, entry: DraftDay, pool: { sight: TemplateSight; cluster: TemplateCluster }[]): Choice | undefined {
  if (pool.length === 0) return undefined;
  const words = unmetWishWords(ctx, entry.day.date);
  const forWish = pool.find(({ sight }) => words.some((word) => sight.tags.includes(word) || mentionsAll(sight.title, [word])));
  if (forWish) return forWish;
  const scores = provisionalScores(ctx);
  const ranking = membersOn(ctx, entry.day.date)
    .map((memberId, order) => ({ memberId, order, score: scores[memberId] ?? 100 }))
    .sort((a, b) => a.score - b.score || a.order - b.order);
  for (const { memberId } of ranking) {
    const interests = interestsOf(memberId);
    for (const candidate of pool) {
      const interest = interests.find((item) => candidate.sight.tags.includes(item.tag));
      if (interest) return { ...candidate, pickedFor: { memberId, interest: interest.label } };
    }
  }
  return pool[0];
}

/** FairVoyage's own suggestions fill quiet days, picked for the members who get least from the plan so far. */
function fillWithTemplates(ctx: DraftContext): void {
  for (const entry of ctx.days) {
    if (entry.day.locked || entry.fixedTitle) continue;
    const { day } = entry;
    const template = templateFor(day.city);
    const taken = () => new Set([...ctx.usedTitles, ...ctx.days.flatMap((other) => other.day.items.map((item) => fold(item.title)))]);
    if (entry.role === 'arrival' || entry.role === 'single') {
      const evening = template.evening;
      if (evening && !taken().has(fold(evening.title))) {
        // The first evening is either a dinner ("Shinjuku evening" food alleys) or a walk.
        const isFood = evening.kind === 'food';
        const free = isFood ? !mealTaken(entry, 'dinner') : plansOn(day).length === 0;
        if (free) {
          day.items.push(templateItem(ctx, evening, day.city, isFood ? TIME.dinner : TIME.evening));
          entry.evening = evening.title;
        }
      }
      continue;
    }
    let room = Math.min(entry.capacity, TEMPLATE_LIMIT) - plansOn(day).length;
    while (room > 0) {
      const used = taken();
      const fresh = (sight: TemplateSight) => !used.has(fold(sight.title)) && !ctx.blockedTitles.has(fold(sight.title));
      const inCluster = entry.cluster ? entry.cluster.sights.filter((sight) => isPlanKind(sight) && fresh(sight)).map((sight) => ({ sight, cluster: entry.cluster! })) : [];
      const pool = inCluster.length > 0 ? inCluster : template.clusters.flatMap((cluster) => cluster.sights.filter((sight) => isPlanKind(sight) && fresh(sight)).map((sight) => ({ sight, cluster })));
      const choice = chooseSight(ctx, entry, pool);
      if (!choice) break;
      const count = plansOn(day).length;
      const time = entry.role === 'departure' ? TIME.morning : count === 0 ? TIME.morning : TIME.afternoon;
      // A template place the group already shared as an idea keeps the idea's links and votes.
      const idea = ctx.state.ideas.find(
        (candidate) => candidate.readable && candidate.status !== 'dropped' && !ctx.usedIdeas.has(candidate.id) && fold(candidate.title) === fold(choice.sight.title),
      );
      const picked = choice.pickedFor ? { pickedFor: choice.pickedFor } : {};
      day.items.push(
        idea
          ? ideaItem(idea, time, idea.category === 'activity' ? 'activity' : 'sight', picked)
          : templateItem(ctx, choice.sight, day.city, time, picked),
      );
      if (idea) ctx.usedIdeas.add(idea.id);
      ctx.usedTitles.add(fold(choice.sight.title));
      entry.cluster ??= choice.cluster;
      room -= 1;
    }
  }
}

/** Hard date limits: a member only takes part on the days they can travel, and the plan says when they join or leave. */
function applyAvailability(ctx: DraftContext): void {
  for (const [memberId, range] of ctx.availability) {
    const days = ctx.days.filter((entry) => !entry.day.locked);
    for (const entry of days) {
      if (entry.day.date >= range.from && entry.day.date <= range.to) continue;
      for (const item of entry.day.items) {
        const current = item.participants ?? ctx.memberIds;
        if (current.includes(memberId)) item.participants = current.filter((id) => id !== memberId);
      }
      entry.day.items = entry.day.items.filter((item) => !item.participants || item.participants.length > 0);
    }
    const name = store.memberName(memberId);
    const joinDay = days.find((entry) => entry.day.date === range.from);
    if (joinDay && joinDay !== ctx.days[0] && !joinDay.day.items.some((item) => item.title === `${name} joins in ${joinDay.day.city}`)) {
      joinDay.day.items.push(blank('transit', `${name} joins in ${joinDay.day.city}`, {
        time: TIME.morning,
        sub: `Can travel from ${formatDate(range.from)}`,
        participants: [memberId],
        links: [mapsLink(`${joinDay.day.city} airport`)],
        booking: { status: 'todo', assigneeId: memberId },
      }));
      // A bed for the nights left in the stay the group already checked into.
      const index = ctx.days.indexOf(joinDay);
      const block = ctx.nightBlocks[index];
      const startedEarlier = block && index > 0 && ctx.nightBlocks[index - 1] === block;
      if (block && startedEarlier) {
        const nightsLeft = ctx.nightBlocks.slice(index).findIndex((candidate) => candidate !== block);
        const count = nightsLeft === -1 ? ctx.nightBlocks.length - index : nightsLeft;
        joinDay.day.items.push(stayItem(ctx, block, count, TIME.checkInAfterTravel, { participants: [memberId], booking: { status: 'todo', assigneeId: memberId } }));
      }
    }
    const leaveDay = days.find((entry) => entry.day.date === range.to);
    const lastDate = ctx.days[ctx.days.length - 1]?.day.date;
    if (leaveDay && lastDate && range.to < lastDate && !leaveDay.day.items.some((item) => item.title === `${name} heads home`)) {
      leaveDay.day.items.push(blank('transit', `${name} heads home`, {
        time: TIME.flyHome,
        sub: `Can travel until ${formatDate(range.to)}`,
        participants: [memberId],
        links: [mapsLink(`${leaveDay.day.city} airport`)],
        booking: { status: 'todo', assigneeId: memberId },
      }));
    }
  }
}

const STAY_WORD = /ryokan|hostel|hotel|machiya|apartment|guesthouse|inn|resort/i;

function titleFor(entry: DraftDay, index: number, ctx: DraftContext): string {
  if (entry.fixedTitle) return entry.fixedTitle;
  const { day } = entry;
  const plans = plansOn(day).filter((item) => !item.participants || item.participants.length >= Math.ceil(ctx.memberIds.length / 2));
  if (entry.role === 'arrival' || entry.role === 'single') {
    return `Arrive · ${plans[0]?.title ?? entry.evening ?? `${day.city} evening`}`;
  }
  if (entry.role === 'travel') {
    const transit = day.items.find((item) => item.kind === 'transit' && / to /.test(item.title));
    const stay = day.items.find((item) => item.kind === 'stay' && !item.participants) ?? day.items.find((item) => item.kind === 'stay');
    const mode = transit ? transit.title.split(' to ')[0] : 'Travel';
    const word = stay ? STAY_WORD.exec(stay.title)?.[0] : undefined;
    return `${mode} · ${word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : 'Hotel'} check-in`;
  }
  if (entry.role === 'departure') return plans[0] ? `${shortName(plans[0].title)} · fly home` : 'Fly home';
  if (plans.length === 0) return `Free day in ${day.city}`;
  const allTemplates = plans.every((item) => item.source === 'template');
  if (allTemplates && entry.cluster) return entry.cluster.title;
  void index;
  return [...new Set(plans.slice(0, 2).map((item) => shortName(item.title)))].join(' & ');
}

/** Times in order, stable item ids ("d3-i2") and day titles. */
function finish(ctx: DraftContext): PlanDay[] {
  return ctx.days.map((entry, index) => {
    if (entry.day.locked) return entry.day;
    numberItems(entry.day, index);
    entry.day.title = titleFor(entry, index, ctx);
    return entry.day;
  });
}

/** Thrown when the plan cannot be drafted yet (no destination). */
function requireDestination(state: TripState): void {
  const decided = state.polls.some((poll) => poll.status === 'decided');
  if (state.trip.destinationUndecided && !decided) {
    throw conflictError('Decide where to go first: the destination vote is still open.', 'destination_undecided');
  }
  if (state.trip.destinations.length === 0 && !decidedTieBreak(state)) {
    throw conflictError('Add a destination to the trip first.', 'no_destination');
  }
}

/** Deterministic plan drafting (SPEC 7.5) from accepted decisions, shortlisted ideas, wishes and templates. */
export function draft(state: TripState, options: DraftOptions = {}): PlanDraft {
  const { trip } = state;
  const dates = isoDateRange(trip.dateWindow.from, trip.dateWindow.to);
  const nights = Math.max(0, dates.length - 1);
  const ctx: DraftContext = {
    state,
    memberIds: [...trip.memberIds],
    currency: trip.currency,
    maxPerDay: strictestPace(state),
    frame: frameOf(state, nights),
    days: [],
    nightBlocks: [],
    usedIdeas: new Set(),
    usedTitles: new Set(),
    // FairVoyage never suggests what the group dropped.
    blockedTitles: new Set(state.ideas.filter((idea) => idea.status === 'dropped').map((idea) => fold(idea.title))),
    availability: availabilityOf(state),
  };
  buildSkeleton(ctx, dates);

  // Locked days stay exactly as they were, and what they hold is not planned twice.
  const lockedDates = new Set(options.basedOn ? options.lockedDays ?? [] : []);
  for (const entry of ctx.days) {
    const locked = options.basedOn?.days.find((day) => day.date === entry.day.date);
    if (!locked || !lockedDates.has(entry.day.date)) continue;
    entry.day = structuredClone(locked);
    delete entry.day.change;
    entry.day.locked = true;
    entry.capacity = 0;
    for (const item of entry.day.items) {
      if (item.ideaId) ctx.usedIdeas.add(item.ideaId);
      ctx.usedTitles.add(fold(item.title));
    }
  }

  for (const plan of [...ctx.frame.dayTrips, ...implicitDayTrips(ctx)]) placeDayTrip(ctx, plan);
  placeIdeas(ctx);
  placeFood(ctx);
  applyAvailability(ctx);
  fillWithTemplates(ctx);
  applyAvailability(ctx);
  const days = finish(ctx);

  const cities = [...new Set(ctx.frame.blocks.map((block) => block.city))];
  const title = ctx.frame.title ?? (cities.length > 0 ? `${cities.join(' & ')} trip` : `${trip.name} plan`);
  const summary = `${dates.length} ${dates.length === 1 ? 'day' : 'days'}, ${cities.length} ${cities.length === 1 ? 'city' : 'cities'}: ${cities.join(' → ')}`;
  return { title, summary, days, fairness: score({ days }, state) };
}

/** Does anyone in the trip eat plant-based (a confirmed vegetarian or vegan diet wish)? */
export function hasPlantBasedDiet(state: Pick<TripState, 'wishes' | 'trip'>): boolean {
  return state.wishes.some(
    (wish) =>
      wish.type === 'diet' &&
      wish.status === 'confirmed' &&
      state.trip.memberIds.includes(wish.memberId) &&
      /vegetarian|vegan/i.test(`${wish.value?.diet ?? ''} ${wish.label}`),
  );
}

/**
 * A lunch from the city template for an eased day ("veggie lunch" in Nara), vegetarian first
 * when someone in the group eats plant-based. Undefined when the gazetteer knows no food there.
 */
export function templateLunch(state: Pick<TripState, 'wishes' | 'trip'>, place: string, dayCity: string): PlanItem | undefined {
  const foods = templateFor(place).food.filter((food) => food.kind === 'food');
  const plantBased = hasPlantBasedDiet(state);
  const food = (plantBased ? foods.find((candidate) => candidate.vegetarian) : undefined) ?? (plantBased ? undefined : foods[0]);
  if (!food) return undefined;
  const where = food.area ? `${food.area}, ${place}` : place;
  return {
    id: '',
    time: TIME.lunch,
    kind: 'food',
    title: food.title,
    sub: food.sub ? `${where} · ${food.sub}` : where,
    links: food.links.length > 0 ? structuredClone(food.links) : [mapsLink(`${food.title} ${place}`)],
    ...(food.price && food.price.currency === state.trip.currency ? { price: { value: { ...food.price }, status: 'estimated' as const } } : {}),
    ...(sameCity(place, dayCity) ? {} : { city: place }),
    source: 'template',
  };
}

/** Item ids are "d<day>-i<n>" in time order. */
export function numberItems(day: PlanDay, dayIndex: number): void {
  day.items.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  day.items.forEach((item, itemIndex) => {
    item.id = `d${dayIndex + 1}-i${itemIndex + 1}`;
  });
}

// =====================================================================
// Versions
// =====================================================================

const pendingFor = (memberIds: readonly MemberId[]): Record<MemberId, ApprovalResponse> =>
  Object.fromEntries(memberIds.map((id) => [id, 'pending' as ApprovalResponse]));

/** The version people look at: the newest one that is not superseded. */
export function currentPlan(state: Pick<TripState, 'plans'>): PlanVersion | undefined {
  const plans = [...state.plans].sort((a, b) => b.version - a.version);
  return plans.find((plan) => plan.status !== 'superseded') ?? plans[0];
}

function supersedeDrafts(state: TripState): void {
  for (const plan of state.plans) if (plan.status === 'draft') plan.status = 'superseded';
}

/** Stores a draft as the next version (older drafts are superseded). */
export function storeDraft(
  tripId: ID,
  planDraft: PlanDraft,
  meta: { createdBy: MemberId | 'fairvoyage'; basedOn?: number; changeRequest?: PlanVersion['changeRequest'] },
): PlanVersion {
  const state = store.requireTripState(tripId);
  supersedeDrafts(state);
  const version = store.nextPlanVersion(tripId);
  const plan = store.addPlan(tripId, {
    version,
    title: planDraft.title,
    summary: planDraft.summary,
    days: planDraft.days,
    fairness: planDraft.fairness,
    status: 'draft',
    ...(meta.basedOn !== undefined ? { basedOn: meta.basedOn } : {}),
    ...(meta.changeRequest ? { changeRequest: meta.changeRequest } : {}),
    approvals: pendingFor(state.trip.memberIds),
    createdBy: meta.createdBy,
  });
  const by = meta.createdBy === 'fairvoyage' ? 'FairVoyage' : store.memberName(meta.createdBy);
  recordActivity(tripId, 'plan', `${by} drafted Plan v${version}`, { refId: plan.id, actorId: meta.createdBy });
  return plan;
}

/** POST /plans: drafts the next version from the current decisions; locked days of the newest version are kept. */
export function createDraft(tripId: ID, actorId: MemberId): PlanVersion {
  const state = store.requireTripState(tripId);
  requireDestination(state);
  const latest = currentPlan(state);
  const lockedDays = latest?.days.filter((day) => day.locked).map((day) => day.date) ?? [];
  const planDraft = draft(state, { ...(latest ? { basedOn: latest } : {}), lockedDays });
  return storeDraft(tripId, planDraft, { createdBy: actorId, ...(latest ? { basedOn: latest.version } : {}) });
}

function requireOpen(plan: PlanVersion): void {
  if (plan.status === 'superseded') throw conflictError(`A newer version replaced v${plan.version}. Restore it first.`, 'plan_superseded');
}

/** "Share vN with the group": voting starts and the chat hears about it. */
export function sharePlan(tripId: ID, version: number, actorId: MemberId): PlanVersion {
  const state = store.requireTripState(tripId);
  const plan = store.requirePlan(tripId, version);
  requireOpen(plan);
  if (plan.status === 'approved') throw conflictError('Everyone already agreed on this version.', 'plan_approved');
  if (plan.status === 'voting') throw conflictError(`v${version} is already up for approval.`, 'already_voting');
  for (const other of state.plans) if (other !== plan && other.status !== 'superseded') other.status = 'superseded';
  plan.status = 'voting';
  plan.approvals = pendingFor(state.trip.memberIds);
  store.markDirty();
  const name = store.memberName(actorId);
  recordActivity(tripId, 'plan', `${name} shared Plan v${version}`, { refId: plan.id, actorId });
  postAIMessage(tripId, `${name} shared Plan v${version} · ${plan.title} · ${plan.fairness.group}% fair`, {
    label: 'Open plan',
    to: `/trips/${tripId}/plan`,
  });
  return plan;
}

const agreedText = (version: number): string => `Everyone agreed on v${version} 🎉`;

/** Hard limits this member has not accepted yet on this version. */
export function unacceptedLimits(plan: PlanVersion, memberId: MemberId): PlanVersion['fairness']['breaksHardLimit'] {
  return plan.fairness.breaksHardLimit.filter((item) => item.memberId === memberId && !item.acceptedAt);
}

/** Approve, "I can live with it", request a change, or take the response back ("pending"). */
export function respond(tripId: ID, version: number, actorId: MemberId, response: ApprovalResponse): PlanVersion {
  const state = store.requireTripState(tripId);
  const plan = store.requirePlan(tripId, version);
  const undoAfterAgreement = plan.status === 'approved' && response === 'pending';
  if (plan.status !== 'voting' && !undoAfterAgreement) throw conflictError('This version is not up for approval.', 'not_voting');
  if ((response === 'approved' || response === 'canLiveWith') && unacceptedLimits(plan, actorId).length > 0) {
    throw conflictError('This plan breaks one of your hard limits. Tap "I accept this" first if you are OK with it.', 'limit_not_accepted');
  }
  plan.approvals[actorId] = response;
  if (undoAfterAgreement) {
    plan.status = 'voting';
    for (const message of state.messages.filter((item) => item.kind === 'ai' && item.text === agreedText(version))) {
      store.removeMessage(tripId, message.id);
    }
    recordActivity(tripId, 'plan', `${store.memberName(actorId)} took back their approval of Plan v${version}`, { refId: plan.id, actorId });
  } else if (state.trip.memberIds.every((id) => plan.approvals[id] === 'approved' || plan.approvals[id] === 'canLiveWith')) {
    plan.status = 'approved';
    recordActivity(tripId, 'plan', `Everyone agreed on Plan v${version}`, { refId: plan.id, actorId: 'fairvoyage' });
    postAIMessage(tripId, agreedText(version), { label: 'Open final plan', to: `/trips/${tripId}/plan` });
  }
  store.markDirty();
  return plan;
}

/** "I accept this": the member agrees to a plan that breaks one of their hard limits (deal-breaker protection). */
export function acceptHardLimits(tripId: ID, version: number, actorId: MemberId, accepted: boolean): PlanVersion {
  const plan = store.requirePlan(tripId, version);
  requireOpen(plan);
  if (plan.status === 'approved') throw conflictError('Everyone already agreed on this version.', 'plan_approved');
  const mine = plan.fairness.breaksHardLimit.filter((item) => item.memberId === actorId);
  if (mine.length === 0) throw conflictError('This plan breaks none of your hard limits.', 'no_broken_limit');
  const at = store.now();
  for (const item of mine) {
    if (accepted) item.acceptedAt ??= at;
    else delete item.acceptedAt;
  }
  // Taking the acceptance back also takes back an approval that depended on it.
  if (!accepted && (plan.approvals[actorId] === 'approved' || plan.approvals[actorId] === 'canLiveWith')) plan.approvals[actorId] = 'pending';
  store.markDirty();
  recordActivity(tripId, 'plan', `${store.memberName(actorId)} ${accepted ? 'accepted' : 'no longer accepts'} a broken hard limit in Plan v${version}`, {
    refId: plan.id,
    actorId,
  });
  return plan;
}

export function lockDay(tripId: ID, version: number, date: string, locked: boolean): PlanVersion {
  const plan = store.requirePlan(tripId, version);
  requireOpen(plan);
  const day = plan.days.find((candidate) => candidate.date === date);
  if (!day) throw notFound('That day is not in this plan.', 'day_not_found');
  day.locked = locked;
  store.markDirty();
  return plan;
}

/** "Restore vN" and "Reopen": a new draft copied from an older (or the final) version. */
export function restore(tripId: ID, version: number, actorId: MemberId): PlanVersion {
  const state = store.requireTripState(tripId);
  const source = store.requirePlan(tripId, version);
  const days = structuredClone(source.days).map((day) => {
    const { change: _change, ...rest } = day;
    return rest;
  });
  const reopening = source.status === 'approved';
  const next = storeDraft(
    tripId,
    { title: source.title, summary: reopening ? `Reopened from the final v${version}.` : `A copy of v${version}.`, days, fairness: score({ days }, state) },
    { createdBy: actorId, basedOn: version },
  );
  if (reopening) {
    postAIMessage(tripId, `${store.memberName(actorId)} reopened the plan. v${next.version} is a new draft based on the final v${version}.`, {
      label: `Open v${next.version}`,
      to: `/trips/${tripId}/plan`,
    });
  }
  return next;
}

/** Booking task of a stay or transit item: who books, status and confirmation link. */
export function updateBooking(tripId: ID, version: number, itemId: ID, patch: BookingPatch): PlanVersion {
  const plan = store.requirePlan(tripId, version);
  requireOpen(plan);
  const item = plan.days.flatMap((day) => day.items).find((candidate) => candidate.id === itemId);
  if (!item) throw notFound('That item is not in this plan.', 'item_not_found');
  if (item.kind !== 'stay' && item.kind !== 'transit') throw conflictError('Only stays and transport have a booking task.', 'not_bookable');
  const booking = { ...(item.booking ?? { status: 'todo' as const }) };
  if (patch.status) booking.status = patch.status;
  if (patch.assigneeId === null) delete booking.assigneeId;
  else if (patch.assigneeId !== undefined) booking.assigneeId = patch.assigneeId;
  if (patch.confirmationUrl === null || patch.confirmationUrl === '') delete booking.confirmationUrl;
  else if (patch.confirmationUrl !== undefined) booking.confirmationUrl = patch.confirmationUrl;
  item.booking = booking;
  store.markDirty();
  return plan;
}

// =====================================================================
// Comparing versions
// =====================================================================

const fingerprint = (day: PlanDay): string =>
  [day.title, ...day.items.map((item) => `${item.time ?? ''} ${item.title} ${(item.participants ?? []).join(',')}`)].map(fold).join('|');

const PLAN_KIND = (item: PlanItem): boolean => item.kind === 'sight' || item.kind === 'activity';

export function diffPlans(before: PlanVersion, after: PlanVersion): PlanDiff {
  const dates = [...new Set([...before.days, ...after.days].map((day) => day.date))].sort();
  const days = dates.map((date) => {
    const b = before.days.find((day) => day.date === date);
    const a = after.days.find((day) => day.date === date);
    let change: DiffChange;
    if (!b) change = 'Added';
    else if (!a) change = 'Dropped';
    else if (fingerprint(a) === fingerprint(b)) change = 'Same';
    else {
      const planned = (day: PlanDay) => day.items.filter(PLAN_KIND).length;
      change = a.change ?? (planned(a) < planned(b) ? 'Eased' : planned(a) > planned(b) ? 'Added' : 'Moved');
    }
    return { date, ...(b ? { before: b } : {}), ...(a ? { after: a } : {}), change };
  });

  const perMember: Record<MemberId, number> = {};
  for (const id of new Set([...Object.keys(before.fairness.perMember), ...Object.keys(after.fairness.perMember)])) {
    perMember[id] = (after.fairness.perMember[id]?.score ?? 0) - (before.fairness.perMember[id]?.score ?? 0);
  }

  // Plain-language notes for what disappeared or appeared.
  const afterTitles = new Set(after.days.flatMap((day) => day.items.map((item) => fold(item.title))));
  const beforeTitles = new Set(before.days.flatMap((day) => day.items.map((item) => fold(item.title))));
  const notes: string[] = [];
  for (const day of before.days) {
    for (const item of day.items.filter(PLAN_KIND)) {
      if (afterTitles.has(fold(item.title))) continue;
      const sameDay = days.find((entry) => entry.date === day.date);
      notes.push(
        sameDay?.change === 'Moved'
          ? `${item.title} is dropped to free up ${weekdayLong(day.date)}.`
          : `${item.title} is dropped from ${weekdayLong(day.date)}.`,
      );
    }
  }
  for (const day of after.days) {
    for (const item of day.items.filter(PLAN_KIND)) {
      if (!beforeTitles.has(fold(item.title))) notes.push(`${item.title} is added on ${weekdayLong(day.date)}.`);
    }
  }

  return {
    from: before.version,
    to: after.version,
    days,
    fairnessDelta: { group: after.fairness.group - before.fairness.group, perMember },
    notes,
  };
}

export function compare(tripId: ID, from: number, to: number): PlanDiff {
  return diffPlans(store.requirePlan(tripId, from), store.requirePlan(tripId, to));
}

/** Number of nights in a plan (for summaries). */
export function nightsOf(plan: Pick<PlanVersion, 'days'>): number {
  const first = plan.days[0];
  const last = plan.days[plan.days.length - 1];
  return first && last ? daysBetween(first.date, last.date) : 0;
}

/** The day after `date` (for messages such as "moves to Saturday"). */
export const nextDate = (date: string): string => addDays(date, 1);
