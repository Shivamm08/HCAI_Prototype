// See SPEC 7.6. Change requests: "Friday feels rushed" becomes the next plan version.
import { normalizeText, weekdayIndex, weekdayLong, type ID, type Idea, type MemberId, type PlanDay, type PlanItem, type PlanVersion } from '@fairvoyage/shared';
import { conflict as conflictError } from '../http';
import { store, type TripState } from '../store';
import { postAIMessage } from './activity';
import { fold, isDayTripItem, keywordsOf, mentionsAll, PLAN_KINDS, score, shortName } from './fairness';
import { availabilityOf, isMustDoIdea, mustDoWords, numberItems, storeDraft, strictestPace, templateLunch } from './plan';

export type ChangeIntent = 'ease' | 'move' | 'drop' | 'add';

export interface ParsedChange {
  intent: ChangeIntent;
  /** Index of the day the request is about. */
  dayIndex?: number;
  /** For "move X to Sunday": where it should go. */
  moveToIndex?: number;
  /** Plan items named in the request ("Fushimi Inari"), in the order they appear. */
  itemIds: ID[];
}

export interface ChangeRequestInput {
  by: MemberId;
  text: string;
  messageId?: ID;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** SPEC 7.6 intent words. "Drop" and "move" win over "ease" when both appear. */
function intentOf(text: string): ChangeIntent {
  if (/\b(?:skip|drop|remove|cut)\b/.test(text)) return 'drop';
  if (/\b(?:move|swap|another day|switch|instead)\b/.test(text)) return 'move';
  if (/\b(?:rushed|too much|too many|tired|slower|ease|easier|exhausting|packed|a lot)\b/.test(text)) return 'ease';
  if (/\b(?:add|also)\b/.test(text)) return 'add';
  return 'ease';
}

/** Words of an item title that identify it ("Fushimi Inari Taisha" → fushimi, inari, taisha). */
const titleWords = (title: string): string[] => keywordsOf(title).filter((word) => word.length >= 4);

/** Finds the day ("Friday", "Jun 18", "day 5" or an item such as "Nara"), the items named and the intent. */
export function parseChangeRequest(text: string, plan: Pick<PlanVersion, 'days'>): ParsedChange {
  const lower = normalizeText(text);
  const folded = fold(text);
  const parsed: ParsedChange = { intent: intentOf(lower), itemIds: [] };
  const byWeekday = (weekday: number): number => plan.days.findIndex((day) => weekdayIndex(day.date) === weekday);

  const weekdayHits = WEEKDAYS.map((name, weekday) => ({ weekday, at: lower.search(new RegExp(`\\b${name}\\b`)) }))
    .filter((hit) => hit.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (weekdayHits[0]) {
    const index = byWeekday(weekdayHits[0].weekday);
    if (index !== -1) parsed.dayIndex = index;
    if (weekdayHits[1]) {
      const to = byWeekday(weekdayHits[1].weekday);
      if (to !== -1) parsed.moveToIndex = to;
    }
  }
  if (parsed.dayIndex === undefined) {
    const dayNumber = /\bday\s+(\d+)\b/.exec(lower);
    if (dayNumber && plan.days[Number(dayNumber[1]) - 1]) parsed.dayIndex = Number(dayNumber[1]) - 1;
  }
  if (parsed.dayIndex === undefined) {
    const date = new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})\\b`).exec(lower) ?? new RegExp(`\\b(\\d{1,2})\\s+(${MONTHS.join('|')})[a-z]*\\b`).exec(lower);
    if (date) {
      const [monthWord, dayWord] = /^\d/.test(date[1]!) ? [date[2]!, date[1]!] : [date[1]!, date[2]!];
      const month = String(MONTHS.indexOf(monthWord) + 1).padStart(2, '0');
      const index = plan.days.findIndex((day) => day.date.slice(5) === `${month}-${dayWord.padStart(2, '0')}`);
      if (index !== -1) parsed.dayIndex = index;
    }
  }

  // Items named in the text, earliest mention first.
  const named = plan.days
    .flatMap((day, dayIndex) => day.items.map((item) => ({ item, dayIndex })))
    .filter(({ item }) => PLAN_KINDS.has(item.kind) || item.kind === 'food')
    .map((entry) => {
      const at = Math.min(...titleWords(entry.item.title).map((word) => folded.search(new RegExp(`\\b${word}\\b`))).filter((index) => index >= 0));
      return { ...entry, at };
    })
    .filter((entry) => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at);
  // "Move Senso-ji to Wednesday": the weekday is where the item goes, not where it is.
  const single = weekdayHits.length === 1 ? weekdayHits[0]! : undefined;
  if (parsed.intent === 'move' && single && named[0] && parsed.dayIndex !== undefined && named[0].dayIndex !== parsed.dayIndex) {
    if (new RegExp(`\\b(?:to|until|onto)\\s+${WEEKDAYS[single.weekday]}\\b`).test(lower)) {
      parsed.moveToIndex = parsed.dayIndex;
      parsed.dayIndex = named[0].dayIndex;
    }
  }
  const onDay = parsed.dayIndex === undefined ? named : named.filter((entry) => entry.dayIndex === parsed.dayIndex);
  parsed.itemIds = (onDay.length > 0 ? onDay : named).map((entry) => entry.item.id);
  if (parsed.dayIndex === undefined && named[0]) parsed.dayIndex = named[0].dayIndex;
  return parsed;
}

const isPlanItem = (item: PlanItem): boolean => PLAN_KINDS.has(item.kind);

interface Priorities {
  isMustDo(item: PlanItem): boolean;
  votesOf(item: PlanItem): number;
}

function prioritiesOf(state: TripState): Priorities {
  const words = mustDoWords(state);
  const ideaOf = (item: PlanItem): Idea | undefined => (item.ideaId ? state.ideas.find((idea) => idea.id === item.ideaId) : undefined);
  return {
    isMustDo: (item) => {
      const idea = ideaOf(item);
      if (idea && isMustDoIdea(idea, state.wishes)) return true;
      return words.some((word) => fold(item.title).includes(word));
    },
    // Template suggestions nobody voted for come last.
    votesOf: (item) => ideaOf(item)?.votes.length ?? 0,
  };
}

/** Lowest priority first: fewest votes, then FairVoyage's own picks, then later in the day. */
function byPriority(items: PlanItem[], priorities: Priorities): PlanItem[] {
  return [...items].sort(
    (a, b) =>
      priorities.votesOf(a) - priorities.votesOf(b) ||
      Number(b.source === 'template') - Number(a.source === 'template') ||
      (b.time ?? '').localeCompare(a.time ?? ''),
  );
}

interface Working {
  days: PlanDay[];
  target: PlanDay;
  targetIndex: number;
  notes: string[];
  /** Who can be there on a date (hard date limits); undefined means everyone. */
  presentOn(date: string): MemberId[] | undefined;
}

function presence(state: TripState): (date: string) => MemberId[] | undefined {
  const ranges = availabilityOf(state);
  return (date) => {
    const present = state.trip.memberIds.filter((id) => {
      const range = ranges.get(id);
      return !range || (date >= range.from && date <= range.to);
    });
    return present.length === state.trip.memberIds.length ? undefined : present;
  };
}

/** Moves an item to the next day with room (the request's "to" day first), freeing a slot if needed. */
function moveItem(work: Working, item: PlanItem, priorities: Priorities, maxPerDay: number, moveToIndex?: number): PlanDay | undefined {
  const { days, targetIndex } = work;
  const later = days.map((_, index) => index).filter((index) => index > targetIndex);
  const earlier = days.map((_, index) => index).filter((index) => index < targetIndex).reverse();
  const order = moveToIndex !== undefined ? [moveToIndex] : [...later, ...earlier];
  // A day trip takes the whole day, so it only moves to a day with nothing else planned.
  const dayTrip = isDayTripItem(work.target, item);
  for (const index of order) {
    const day = days[index];
    if (!day || day.locked || index === targetIndex) continue;
    const isFirst = index === 0;
    const isLast = index === days.length - 1;
    // Travel days between cities and arrival or departure days hold one plan at most.
    const cityChange = index > 0 && fold(days[index - 1]!.city) !== fold(day.city);
    const capacity = isFirst || isLast || cityChange ? 1 : maxPerDay;
    // A day trip only moves to a day in the same town you sleep in.
    if (item.city && fold(item.city) !== fold(work.target.city) && fold(day.city) !== fold(work.target.city)) continue;
    // Nothing more fits on a day that already has a day trip.
    if (day.items.some((candidate) => isDayTripItem(day, candidate))) continue;
    const planned = day.items.filter(isPlanItem);
    if (dayTrip && (planned.length > 0 || isFirst || isLast)) continue;
    let removed: PlanItem | undefined;
    if (planned.length >= capacity) {
      removed = byPriority(planned.filter((candidate) => !priorities.isMustDo(candidate)), priorities)[0];
      if (!removed || priorities.votesOf(removed) > priorities.votesOf(item)) continue;
      day.items = day.items.filter((candidate) => candidate !== removed);
    }
    const kept = day.items.filter(isPlanItem);
    const { participants: _participants, ...rest } = item;
    const present = work.presentOn(day.date);
    day.items.push({
      ...rest,
      ...(present ? { participants: present } : {}),
      time: isLast ? '08:00' : kept.length > 0 ? '14:00' : '09:30',
      ...(isLast ? { sub: 'Early, before checking out' } : {}),
    });
    day.change = 'Moved';
    const name = shortName(item.title);
    day.title = isLast
      ? `${name} early · fly home`
      : removed
        ? [...kept.map((candidate) => shortName(candidate.title)), name].join(' & ')
        : `${day.title} + ${name}`;
    return day;
  }
  return undefined;
}

/** The town a day is about: the day trip's place when there is one ("Nara"), else the city. */
function placeOf(day: PlanDay): string {
  return day.items.find((item) => isDayTripItem(day, item))?.city ?? day.city;
}

/**
 * Drafts v(n+1) from a change request with the deterministic engine (SPEC 7.6):
 * "ease" keeps the day's must-dos and moves its lowest-priority other item to the next
 * day with room (dropping a less wanted item there if needed, otherwise dropping it);
 * "move" and "drop" act on the item named; "add" adds a shared idea to the day.
 */
export function draftNextVersion(tripId: ID, plan: PlanVersion, request: ChangeRequestInput): PlanVersion {
  const state = store.requireTripState(tripId);
  const parsed = parseChangeRequest(request.text, plan);
  if (parsed.dayIndex === undefined) {
    throw conflictError('I could not tell which day you mean. Name a day, like "Friday", or a place in the plan.', 'unclear_change');
  }

  const days: PlanDay[] = structuredClone(plan.days).map((day) => {
    const { change: _change, ...rest } = day;
    return rest;
  });
  const target = days[parsed.dayIndex]!;
  if (target.locked) throw conflictError(`${weekdayLong(target.date)} is locked. Unlock it to change it.`, 'day_locked');

  const priorities = prioritiesOf(state);
  const maxPerDay = strictestPace(state);
  const work: Working = { days, target, targetIndex: parsed.dayIndex, notes: [], presentOn: presence(state) };
  const lead = shortName(target.title.split(/\s+[+&·]\s+|,\s+/)[0]!.trim());
  const weekday = weekdayLong(target.date);
  const named = parsed.itemIds.map((id) => target.items.find((item) => item.id === id)).filter((item): item is PlanItem => !!item);
  let summary: string;

  if (parsed.intent === 'add') {
    const idea = state.ideas.find(
      (candidate) =>
        candidate.readable &&
        candidate.status !== 'dropped' &&
        (candidate.category === 'sight' || candidate.category === 'activity' || candidate.category === 'food') &&
        mentionsAll(request.text, titleWords(candidate.title).slice(0, 2)) &&
        !days.some((day) => day.items.some((item) => item.ideaId === candidate.id)),
    );
    if (!idea) throw conflictError('Share it in the chat or add it in Ideas first, then ask again.', 'unsupported_change');
    const planned = target.items.filter(isPlanItem).length;
    if (idea.category !== 'food' && planned >= maxPerDay) {
      throw conflictError(`${weekday} already has ${planned} plans, the group's limit. Ask to move something first.`, 'nothing_to_change');
    }
    target.items.push({
      id: '',
      time: idea.category === 'food' ? '12:30' : planned > 0 ? '14:00' : '09:30',
      kind: idea.category === 'food' ? 'food' : idea.category === 'activity' ? 'activity' : 'sight',
      title: idea.title,
      ...(idea.city ? { sub: idea.area ? `${idea.area}, ${idea.city}` : idea.city } : {}),
      links: structuredClone(idea.links),
      ideaId: idea.id,
      ...(idea.price.value ? { price: structuredClone(idea.price) } : {}),
      source: 'idea',
    });
    target.change = 'Added';
    target.title = `${target.title} + ${shortName(idea.title)}`;
    summary = `${shortName(idea.title)} is added on ${weekday}.`;
  } else {
    const planned = target.items.filter(isPlanItem);
    const leadItem = planned.find((item) => mentionsAll(`${item.title} ${item.sub ?? ''} ${item.city ?? ''}`, keywordsOf(lead))) ?? planned[0];
    const movable = planned.filter((item) => !priorities.isMustDo(item));
    const namedMovable = named.filter((item) => isPlanItem(item) && (parsed.intent === 'drop' || !priorities.isMustDo(item)));
    // "Ease" keeps the day's lead and must-dos and moves the lowest-priority other item;
    // "move"/"drop" act on the item named.
    const pick =
      parsed.intent === 'ease'
        ? byPriority(movable.filter((item) => item !== leadItem), priorities)[0]
        : namedMovable[namedMovable.length - 1] ?? byPriority(parsed.intent === 'drop' ? planned : movable, priorities)[0];

    if (!pick && parsed.intent === 'ease' && leadItem) {
      // Only one thing planned: keep it, start later and add an easy lunch.
      const later = (leadItem.time ?? '') < '10:30';
      if (later) {
        target.items = target.items.map((item) => (item === leadItem ? { ...item, time: '10:30' } : item));
      }
      const hasLunch = target.items.some((item) => item.kind === 'food' && (item.time ?? '') < '16:00');
      const lunch = !hasLunch ? templateLunch(state, placeOf(target), target.city) : undefined;
      if (lunch) target.items.push(lunch);
      if (!later && !lunch) {
        throw conflictError(`${weekday} already has just ${shortName(leadItem.title)}. Ask to move or drop it instead.`, 'nothing_to_change');
      }
      target.change = 'Eased';
      const veggie = lunch && /vegetarian|vegan|shojin/i.test(`${lunch.title} ${lunch.sub ?? ''}`);
      target.title = `${shortName(leadItem.title)}, slow day${lunch ? ` + ${veggie ? 'veggie lunch' : 'lunch'}` : ''}`;
      summary = `${shortName(leadItem.title)} stays, with ${[later ? 'a later start' : '', lunch ? 'an easy lunch' : ''].filter(Boolean).join(' and ')}.`;
    } else {
      if (!pick) throw conflictError(`Nothing on ${weekday} can change without dropping a must-do.`, 'nothing_to_change');
      target.items = target.items.filter((item) => item !== pick);

      if (parsed.intent === 'drop') {
        target.change = 'Dropped';
        summary = `${shortName(pick.title)} is dropped from ${weekday}.`;
      } else {
        target.change = 'Eased';
        const movedTo = moveItem(work, pick, priorities, maxPerDay, parsed.moveToIndex);
        if (!movedTo && parsed.intent === 'move') {
          const where = parsed.moveToIndex !== undefined ? weekdayLong(days[parsed.moveToIndex]!.date) : 'another day';
          throw conflictError(`There is no room for ${shortName(pick.title)} on ${where}. Ask to drop something there first.`, 'nothing_to_change');
        }
        summary = movedTo
          ? `${lead} stays, ${shortName(pick.title)} moves to ${weekdayLong(movedTo.date)}.`
          : `${shortName(pick.title)} is dropped to ease ${weekday}.`;
        if (parsed.intent === 'move' && movedTo) target.change = 'Moved';
      }

      const remaining = target.items.filter(isPlanItem);
      const leadStays = remaining.some((item) => mentionsAll(`${item.title} ${item.sub ?? ''} ${item.city ?? ''}`, keywordsOf(lead)));
      const base = remaining.length === 0 ? `Slow day in ${target.city}` : `${leadStays ? lead : shortName(remaining[0]!.title)}, slow day`;
      // An eased day gets an easy lunch near where the group is, vegetarian when someone needs it.
      const hasLunch = target.items.some((item) => item.kind === 'food' && (item.time ?? '') < '16:00');
      const lunch = !hasLunch ? templateLunch(state, placeOf(target), target.city) : undefined;
      if (lunch) target.items.push(lunch);
      target.title = lunch ? `${base} + ${/vegetarian|vegan|shojin/i.test(`${lunch.title} ${lunch.sub ?? ''}`) ? 'veggie lunch' : 'lunch'}` : base;
    }
  }

  days.forEach((day, index) => {
    if (day.change) numberItems(day, index);
  });

  const next = storeDraft(
    tripId,
    { title: plan.title, summary, days, fairness: score({ days }, state) },
    {
      createdBy: 'fairvoyage',
      basedOn: plan.version,
      changeRequest: { by: request.by, text: request.text, ...(request.messageId ? { messageId: request.messageId } : {}) },
    },
  );
  if (plan.status === 'voting' && state.trip.memberIds.includes(request.by)) {
    plan.approvals[request.by] = 'changeRequested';
    store.markDirty();
  }
  return next;
}

/** Posts "Ken asked to ease Friday. I drafted v2: … [Review v2]" in the chat. */
export function announceNextVersion(tripId: ID, from: PlanVersion, next: PlanVersion, request: ChangeRequestInput): void {
  const parsed = parseChangeRequest(request.text, from);
  const day = parsed.dayIndex !== undefined ? from.days[parsed.dayIndex] : undefined;
  const verb = parsed.intent === 'drop' ? 'drop something on' : parsed.intent === 'move' ? 'move things on' : parsed.intent === 'add' ? 'add something on' : 'ease';
  const what = day ? `${verb} ${weekdayLong(day.date)}` : 'change the plan';
  postAIMessage(tripId, `${store.memberName(request.by)} asked to ${what}. I drafted v${next.version}: ${next.summary}`, {
    label: `Review v${next.version}`,
    to: `/trips/${tripId}/plan/compare/${from.version}/${next.version}`,
  });
}
