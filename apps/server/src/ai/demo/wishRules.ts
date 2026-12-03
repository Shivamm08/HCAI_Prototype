// Demo AI wish rules (SPEC 8.1): budget, dates, pace, diet, must-do, avoid, stay style,
// destination and interests. Every rule quotes the message word for word, so the guard
// can check it, and returns where its quote starts, so the first wish of a kind wins.

import { formatAmount, formatDate, formatDateRange, normalizeText, type MemberId, type Money, type Wish } from '@fairvoyage/shared';
import type { TripContext, WishCandidate } from '../types';
import { categoryWords } from './categorize';
import { areaNamed, cityNamed, findArea, findCity, findCountry, findPlace, type Area, type City, type Country, type Place } from './gazetteer';
import {
  articleLength,
  capitalize,
  dateRangeIn,
  dayIn,
  lowerFirst,
  moneyIn,
  perAfter,
  shiftDate,
  stripArticle,
  urlRanges,
  type Clause,
} from './text';

export interface RuleContext {
  text: string;
  clauses: Clause[];
  author: MemberId;
  authorName: string;
  trip: TripContext;
  /** Positions of amounts a wish already explains (a budget), so ideas don't take them as prices. */
  usedMoney: Set<number>;
}

/** Something on the idea board that a wish names ("Sushi lunch at Tsukiji"). */
export interface PhraseIdea {
  title: string;
  /** The exact words that name it. */
  quote: string;
  index: number;
  /** What the phrase talks about, for the category reason and links. */
  place?: Place;
  area?: Area;
  city?: City;
  /** "see" or "visit": a named thing someone wants to see is a sight. */
  verb?: string;
  /** For day-trip wishes: the wish label, used in the category reason. */
  fromWish?: string;
}

export interface WishHit {
  wish: WishCandidate;
  /** Where the quote starts in the message. */
  index: number;
  idea?: PhraseIdea;
}

const wordCount = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;
const isInsideUrl = (ctx: RuleContext, index: number): boolean => urlRanges(ctx.text).some(([from, to]) => index >= from && index < to);
const clauseIndexAt = (ctx: RuleContext, index: number): number => ctx.clauses.findIndex((clause) => index >= clause.start && index < clause.end);

function wish(ctx: RuleContext, fields: Omit<WishCandidate, 'memberId' | 'certainty'> & { certainty?: WishCandidate['certainty'] }): WishCandidate {
  return { memberId: ctx.author, certainty: 'extracted', ...fields };
}

/** True when a place is already one of the trip's destinations (or their country). */
function isTripDestination(ctx: RuleContext, name: string): boolean {
  if (ctx.trip.destinationUndecided) return false;
  const wanted = normalizeText(name);
  return ctx.trip.destinations.some((destination) => {
    if (normalizeText(destination) === wanted) return true;
    return normalizeText(cityNamed(destination)?.country ?? '') === wanted;
  });
}

// ---------- budget ----------

const BUDGET_KEYWORD_RE =
  /\b(?:(?:my\s+|our\s+)?(?:max(?:imum)?|budget|limit|cap)(?:\s+(?:is|of|would\s+be))?|up\s+to|no\s+more\s+than|at\s+most|broke|can\s+(?:only\s+)?(?:spend|afford)|under)\b/gi;
const BUDGET_AFTER_RE = /^\s*(?:(?:is|would\s+be)\s+)?(?:my\s+)?(?:max(?:imum)?|tops|limit)\b/i;
const SOFT_BUDGET_RE = /\b(?:ideally|preferably|if\s+possible|roughly|around|about)\b|-ish\b/i;

/** "$150/night max", "€400 all-in"; a hedged amount reads "About $200/night". */
export function budgetLabel(money: Money, soft = false): string {
  const amount = formatAmount(money.amount, money.currency);
  switch (money.per) {
    case 'night':
      return soft ? `About ${amount}/night` : `${amount}/night max`;
    case 'trip':
      return soft ? `About ${amount} all-in` : `${amount} all-in`;
    case 'person':
      return soft ? `About ${amount}/person` : `${amount}/person max`;
    default:
      return soft ? `About ${amount}` : `Max ${amount}`;
  }
}

/** The last budget keyword between two positions. */
function lastKeyword(text: string, from: number, to: number): number | undefined {
  let found: number | undefined;
  for (const match of text.slice(from, to).matchAll(BUDGET_KEYWORD_RE)) found = from + (match.index ?? 0);
  return found;
}

/** "my max is $150 a night", "max €400 all-in", "no more than $120 a night". */
export function budgetWish(ctx: RuleContext): WishHit | undefined {
  for (const mention of moneyIn(ctx.text)) {
    if (isInsideUrl(ctx, mention.index)) continue;
    const at = clauseIndexAt(ctx, mention.index);
    const clause = ctx.clauses[at];
    if (!clause) continue;
    let start = lastKeyword(ctx.text, clause.start, mention.index);
    // "My budget: €100 a night" (the colon splits the clause).
    const previous = ctx.clauses[at - 1];
    if (start === undefined && previous?.ender === ':' && wordCount(previous.text) <= 4) start = lastKeyword(ctx.text, previous.start, previous.end);
    const per = perAfter(ctx.text, mention.end);
    if (per.unsupported) continue;
    let end = mention.end + per.raw.length;
    if (start === undefined) {
      const after = BUDGET_AFTER_RE.exec(ctx.text.slice(end, clause.end));
      if (!after) continue;
      start = mention.index;
      end += after[0].length;
    }
    const money: Money = { amount: mention.amount, currency: mention.currency, ...(per.per ? { per: per.per } : {}) };
    ctx.usedMoney.add(mention.index);
    const soft = SOFT_BUDGET_RE.test(clause.text);
    return {
      index: start,
      wish: wish(ctx, {
        type: 'budget',
        label: budgetLabel(money, soft),
        strength: soft ? 'soft' : 'hard',
        value: { money },
        quote: ctx.text.slice(start, end).trim(),
      }),
    };
  }
  return undefined;
}

// ---------- dates ----------

const ONLY_BEFORE_RE =
  /(?:\b(?:i|i['’]m|i\s+am|we)\s+)?(?:can\s+)?only\s+(?:do|be\s+free|free|go|make(?:\s+it)?|be\s+there|travel|available|come|join)\s*(?:on\s+|from\s+|between\s+)?$/i;
const ONLY_AFTER_RE = /^\s*only\b/i;
const AVAILABLE_RE =
  /\b(?:works?(?:\s+for\s+me)?|suits?\s+me|i['’]?m\s+(?:free|available|in)|i\s+can\s+(?:do|make|come)|free\s+(?:on|from)|available|it\s+is\s+then|how\s+about|what\s+about|good\s+for\s+me|fine\s+(?:for|with)\s+me)\b/i;
const CANT_BEFORE_RE = /(?:\b(?:i|we)\s+)?(?:can['’]?t|cannot|can\s+not|won['’]?t\s+be\s+able\s+to)\s+(?:do|make(?:\s+it)?|come|go|travel|join)(?:\s+on)?\s*$/i;

/** "I can only do Jun 14–19" (hard), "Aug 9-15 works for me" (soft), "I can't do the 20th" (hard). */
export function datesWish(ctx: RuleContext): WishHit | undefined {
  const window = ctx.trip.dateWindow;
  for (const clause of ctx.clauses) {
    const range = dateRangeIn(clause.text, window);
    if (range) {
      const at = clause.start + range.index;
      const only = ONLY_BEFORE_RE.exec(ctx.text.slice(clause.start, at));
      const onlyAfter = ONLY_AFTER_RE.exec(ctx.text.slice(clause.start + range.end, clause.end));
      const label = formatDateRange(range.from, range.to);
      const value = { from: range.from, to: range.to };
      if (only || onlyAfter) {
        const start = only ? clause.start + only.index : at;
        const end = clause.start + range.end + (onlyAfter ? onlyAfter[0].length : 0);
        return {
          index: start,
          wish: wish(ctx, { type: 'dates', label: `${label} only`, chipLabel: label, strength: 'hard', value, quote: ctx.text.slice(start, end).trim() }),
        };
      }
      if (AVAILABLE_RE.test(clause.text)) {
        return { index: clause.start, wish: wish(ctx, { type: 'dates', label, strength: 'soft', value, quote: clause.text }) };
      }
      continue;
    }
    const day = dayIn(clause.text, window);
    if (!day) continue;
    const cant = CANT_BEFORE_RE.exec(ctx.text.slice(clause.start, clause.start + day.index));
    if (!cant) continue;
    const start = clause.start + cant.index;
    const dayLabel = formatDate(day.date);
    // A missing first or last day still leaves one stretch of days; otherwise the label says it.
    const value: Wish['value'] =
      day.date === window.to && window.from < window.to
        ? { from: window.from, to: shiftDate(day.date, -1) }
        : day.date === window.from && window.from < window.to
          ? { from: shiftDate(day.date, 1), to: window.to }
          : { text: `Not ${dayLabel}` };
    return {
      index: start,
      wish: wish(ctx, {
        type: 'dates',
        label: `Can't do ${dayLabel}`,
        chipLabel: `Not ${dayLabel}`,
        strength: 'hard',
        value,
        quote: ctx.text.slice(start, clause.start + day.end).trim(),
      }),
    };
  }
  return undefined;
}

// ---------- pace ----------

const PACE_HARD_RE = /\b(?:nothing|not)\s+too\s+(?:rushed|packed|busy|hectic)\b|\bno\s+rushing\b|\bdon['’]?t\s+(?:want\s+to\s+)?rush\b/i;
const PACE_SOFT_RE = /\b(?:relaxed|slow|easy|chill(?:ed)?|calm)\s+(?:pace|trip|days?|travel)\b|\btake\s+it\s+(?:slow|easy)\b|\bslow\s+mornings?\b/i;
const PACE_COUNT_RE = /\b(max(?:imum)?|no\s+more\s+than|at\s+most|up\s+to)\s+(\d)\s+(?:things|plans|sights|activities|stops|places)\s+(?:a|per)\s+day\b/i;
const PACE_PACKED_RE = /\bpacked\s+(?:days?|schedule|itinerary|trip)\b|\bsee\s+everything\b|\bas\s+much\s+as\s+possible\b|\bpack\s+it\s+(?:all\s+)?in\b|\bbusy\s+days\b/i;

function paceLabel(max: number): string {
  if (max <= 2) return `Relaxed pace · max ${max} plans/day`;
  if (max === 3) return 'Balanced pace · max 3 plans/day';
  return `Packed days · up to ${max} plans/day`;
}

/** "nothing too rushed" (hard, max 2 a day), "relaxed pace" (soft), "packed days". */
export function paceWish(ctx: RuleContext): WishHit | undefined {
  const count = PACE_COUNT_RE.exec(ctx.text);
  if (count) {
    const max = Number(count[2]);
    return {
      index: count.index,
      wish: wish(ctx, { type: 'pace', label: paceLabel(max), strength: /^up\s+to$/i.test(count[1]!) ? 'soft' : 'hard', value: { maxPerDay: max }, quote: count[0] }),
    };
  }
  const relaxed = PACE_HARD_RE.exec(ctx.text) ?? PACE_SOFT_RE.exec(ctx.text);
  if (relaxed) {
    return {
      index: relaxed.index,
      wish: wish(ctx, {
        type: 'pace',
        label: paceLabel(2),
        chipLabel: 'Relaxed pace',
        strength: PACE_HARD_RE.test(relaxed[0]) ? 'hard' : 'soft',
        value: { maxPerDay: 2 },
        quote: relaxed[0],
      }),
    };
  }
  const packed = PACE_PACKED_RE.exec(ctx.text);
  if (!packed) return undefined;
  return { index: packed.index, wish: wish(ctx, { type: 'pace', label: 'Packed days', strength: 'soft', value: { maxPerDay: 4 }, quote: packed[0] }) };
}

// ---------- diet ----------

const DIETS = 'vegetarian|vegan|halal|kosher|gluten[- ]free|pescatarian|coeliac|celiac';
const DIET_RE = new RegExp(
  `\\b(?:i['’]?m(?:\\s+a)?|i\\s+am(?:\\s+a)?|i\\s+(?:only\\s+)?eat|i\\s+keep)\\s+(${DIETS})\\b|\\b(${DIETS})\\s+(?:here|as\\s+always|for\\s+me|myself)\\b`,
  'i',
);
const DIET_ALONE_RE = new RegExp(`^(${DIETS})$`, 'i');

function dietName(raw: string): string {
  const lower = raw.toLowerCase().replace(/\s+/g, '-');
  return lower === 'coeliac' || lower === 'celiac' ? 'gluten-free' : lower;
}

/** First person only: "Vegetarian here", "I'm vegan" (not "it's all vegetarian"). */
export function dietWish(ctx: RuleContext): WishHit | undefined {
  const match = DIET_RE.exec(ctx.text);
  let raw: string | undefined;
  let quote: string | undefined;
  let index = 0;
  if (match) {
    raw = match[1] ?? match[2];
    quote = match[0];
    index = match.index;
  } else {
    const alone = ctx.clauses.find((clause) => DIET_ALONE_RE.test(clause.text) && clause.ender !== '?');
    if (alone) {
      raw = alone.text;
      quote = alone.text;
      index = alone.start;
    }
  }
  if (!raw || !quote) return undefined;
  const diet = dietName(raw);
  const label = diet.charAt(0).toUpperCase() + diet.slice(1);
  return { index, wish: wish(ctx, { type: 'diet', label, strength: 'hard', value: { diet }, quote }) };
}

// ---------- must-do ----------

const NOT_A_THING_RE =
  /^(?:it|that|this|them|those|these|something|anything|everything|nothing|more|less|fewer|both|either|one|two|three|the\s+same|faster|slower|earlier|later|instead|again|without|monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|tonight|day\s+\d|what|which|whatever|you|we|me|us|our|my)\b/i;
const QUESTION_START_RE =
  /^(?:is|are|do|does|did|can|could|should|would|will|shall|what|which|who|whom|where|when|why|how|any|anyone|anybody|has|have|was|were|i|we|you|they|it|this|that|there|not|maybe|yes|no|ok|okay|same|sure|let['’]?s|so|wait)\b/i;
const LOVE_RE =
  /\b(?:i['’]?d\s+(?:really\s+)?love|i\s+would\s+(?:really\s+)?love|i\s+(?:really\s+)?want|we\s+(?:have|need|got)\s+to|we\s+(?:must|should))\s+(a\s+day\s+(?:in|at)|(?:to\s+)?(?:see|visit|do|try|go\s+to|explore))\s+/gi;
const MUST_RE = /^(.{2,60}?)\s+(?:is|are)\s+(?:a\s+|an\s+|my\s+)?(?:absolute\s+|total\s+)?(?:must(?:[- ](?:do|see|have))?|non[- ]negotiable|essential)\b/i;
const MUST_SEE_RE = /\bmust[- ]see\s+(?:is\s+)?/gi;
const CAN_WE_RE =
  /\b(?:can|could|shall)\s+we\s+(?:please\s+)?(?:also\s+)?(?:do|add|visit|see|try|go\s+to|fit\s+in|book|include|squeeze\s+in|check\s+out)\s+|\blet['’]?s\s+(?:also\s+)?(?:do|add|visit|see|try|go\s+to|book|check\s+out)\s+/i;
const TRAILING_FILLER_RE = /(?:\s+(?:too|as\s+well|please|pls|maybe|then|again|one\s+day|sometime|at\s+some\s+point))+$/i;
const PROPER_RE = /^(?:the\s+)?(\p{Lu}[\p{L}\p{N}'’-]*(?:\s+(?:de|da|do|dos|das|del|la|las|los|of|the|\p{Lu}[\p{L}\p{N}'’-]*))*)/u;

/** "Shibuya food walk" from "food walk in Shibuya"; "Sushi lunch at Tsukiji" stays as written. */
export interface ShapedPhrase {
  title: string;
  /** The "what" part, for the wish value ("food walk"). */
  thing: string;
  place?: Place;
  area?: Area;
  city?: City;
}

export function shapePhrase(phrase: string): ShapedPhrase {
  const clean = stripArticle(phrase.trim());
  const split = /^(.+?)\s+(in|at|near|around)\s+(.+)$/i.exec(clean);
  if (split && split[2]!.toLowerCase() === 'in') {
    const [, thing, , tail] = split as unknown as [string, string, string, string];
    const area = areaNamed(tail);
    if (area && normalizeText(area.name) === normalizeText(tail)) {
      return { title: `${area.name} ${lowerFirst(stripArticle(thing))}`, thing: lowerFirst(stripArticle(thing)), area, city: cityNamed(area.city) };
    }
    const city = cityNamed(tail);
    if (city && normalizeText(city.name) === normalizeText(tail)) {
      return { title: capitalize(stripArticle(thing)), thing: lowerFirst(stripArticle(thing)), city };
    }
  }
  const place = findPlace(clean)?.item;
  const area = place ? areaNamed(place.area) : findArea(clean)?.item;
  const city = cityNamed(place?.city ?? area?.city) ?? findCity(clean)?.item;
  return { title: capitalize(clean), thing: lowerFirst(clean), ...(place ? { place } : {}), ...(area ? { area } : {}), ...(city ? { city } : {}) };
}

function placeValue(place: Place): Wish['value'] {
  return { place: place.area ?? place.near ?? place.city, text: place.name };
}

interface Target {
  label: string;
  chipLabel?: string;
  value: Wish['value'];
  /** End of the target in the message. */
  end: number;
  idea?: Omit<PhraseIdea, 'quote' | 'index'>;
}

/** What a must-do verb points at: a known place, a city (day trip), a name, or a short phrase. */
function targetAt(ctx: RuleContext, index: number, clauseEnd: number, verb: string): Target | undefined {
  const rest = ctx.text.slice(index, clauseEnd);
  const skip = articleLength(rest);
  const after = rest.slice(skip);
  const dayTrip = /^a\s+day/i.test(verb);

  const place = findPlace(after);
  if (place && place.index === 0 && !dayTrip) {
    const chip = place.raw.length < place.item.name.length ? place.raw : undefined;
    return { label: place.item.name, ...(chip ? { chipLabel: chip } : {}), value: placeValue(place.item), end: index + skip + place.raw.length };
  }
  const city = findCity(after);
  if (city && city.index === 0) {
    if (!dayTrip && (ctx.trip.destinationUndecided || isTripDestination(ctx, city.item.name))) return undefined;
    const highlight = city.item.highlight ? findPlace(city.item.highlight)?.item : undefined;
    const label = `${city.item.name} day trip`;
    return {
      label,
      chipLabel: `${city.item.name} day`,
      value: { place: city.item.name },
      end: index + skip + city.raw.length,
      ...(highlight ? { idea: { title: highlight.name, place: highlight, city: city.item, fromWish: label } } : {}),
    };
  }
  if (findCountry(after)?.index === 0) return undefined;
  const proper = PROPER_RE.exec(after);
  if (proper) {
    const name = proper[1]!.replace(/\s+(?:de|da|do|dos|das|del|la|las|los|of|the)$/i, '');
    if (NOT_A_THING_RE.test(name)) return undefined;
    const end = index + skip + (proper[0].length - (proper[1]!.length - name.length));
    return { label: name, value: { text: name }, end, idea: { title: name, verb: verb.replace(/^to\s+/i, '') } };
  }
  // "I'd love to try a cooking class": a short lowercase phrase.
  if (!/^(?:to\s+)?(?:do|try|explore)$/i.test(verb)) return undefined;
  const phrase = after.replace(TRAILING_FILLER_RE, '').trim();
  if (phrase === '' || wordCount(phrase) > 5 || NOT_A_THING_RE.test(phrase)) return undefined;
  const shaped = shapePhrase(phrase);
  return {
    label: shaped.title,
    value: { ...(shaped.area || shaped.city ? { place: shaped.area?.name ?? shaped.city!.name } : {}), text: shaped.thing },
    end: index + skip + phrase.length,
    idea: { title: shaped.title, ...pickPlaceFields(shaped) },
  };
}

const pickPlaceFields = (shaped: ShapedPhrase): Pick<PhraseIdea, 'place' | 'area' | 'city'> => ({
  ...(shaped.place ? { place: shaped.place } : {}),
  ...(shaped.area ? { area: shaped.area } : {}),
  ...(shaped.city ? { city: shaped.city } : {}),
});

function mustDoFromTarget(ctx: RuleContext, start: number, target: Target, ideaQuote?: { text: string; index: number }): WishHit {
  const quote = ctx.text.slice(start, target.end).trim();
  return {
    index: start,
    wish: wish(ctx, { type: 'mustDo', label: target.label, ...(target.chipLabel ? { chipLabel: target.chipLabel } : {}), strength: 'soft', value: target.value, quote }),
    ...(target.idea ? { idea: { ...target.idea, quote: ideaQuote?.text ?? quote, index: ideaQuote?.index ?? start } } : {}),
  };
}

/** "I'd love a day in Nara", "I'd love to see Jökulsárlón", "we have to try X". */
function loveMustDo(ctx: RuleContext): WishHit | undefined {
  for (const match of ctx.text.matchAll(LOVE_RE)) {
    const index = match.index ?? 0;
    const clause = ctx.clauses[clauseIndexAt(ctx, index)];
    if (!clause) continue;
    const target = targetAt(ctx, index + match[0].length, clause.end, match[1]!);
    if (target) return mustDoFromTarget(ctx, index, target);
  }
  return undefined;
}

/** "Golden Circle is a must", "Pastéis de Belém is non-negotiable". */
function mustMustDo(ctx: RuleContext): WishHit | undefined {
  for (const clause of ctx.clauses) {
    const match = MUST_RE.exec(clause.text);
    if (!match) continue;
    const subject = match[1]!.trim();
    if (NOT_A_THING_RE.test(subject) || wordCount(subject) > 6) continue;
    const end = clause.start + match[0].length;
    const place = findPlace(subject);
    if (place) {
      return mustDoFromTarget(ctx, clause.start, { label: place.item.name, value: placeValue(place.item), end });
    }
    const city = findCity(subject);
    if (city && city.raw.length === subject.length) {
      if (ctx.trip.destinationUndecided || isTripDestination(ctx, city.item.name)) continue;
      return mustDoFromTarget(ctx, clause.start, { label: `${city.item.name} day trip`, chipLabel: `${city.item.name} day`, value: { place: city.item.name }, end });
    }
    const shaped = shapePhrase(subject);
    const thing = { text: stripArticle(subject), index: clause.start + articleLength(subject) };
    return mustDoFromTarget(
      ctx,
      clause.start,
      {
        label: shaped.title,
        value: { ...(shaped.area || shaped.city ? { place: shaped.area?.name ?? shaped.city!.name } : {}), text: shaped.thing },
        end,
        idea: { title: shaped.title, ...pickPlaceFields(shaped) },
      },
      thing,
    );
  }
  return undefined;
}

/** "must-see Kinkaku-ji". */
function mustSeeMustDo(ctx: RuleContext): WishHit | undefined {
  for (const match of ctx.text.matchAll(MUST_SEE_RE)) {
    const index = match.index ?? 0;
    const clause = ctx.clauses[clauseIndexAt(ctx, index)];
    if (!clause) continue;
    const target = targetAt(ctx, index + match[0].length, clause.end, 'see');
    if (target) return mustDoFromTarget(ctx, index, target);
  }
  return undefined;
}

/** "Can we add a sushi lunch at Tsukiji?", "Can we do a viewpoint walk in Alfama?". */
function canWeMustDo(ctx: RuleContext): WishHit | undefined {
  for (const clause of ctx.clauses) {
    const match = CAN_WE_RE.exec(clause.text);
    if (!match) continue;
    const phraseStart = clause.start + match.index + match[0].length;
    let phrase = ctx.text.slice(phraseStart, clause.end).replace(TRAILING_FILLER_RE, '');
    const or = /\s+(?:or|and\s+then)\s+/i.exec(phrase);
    if (or) phrase = phrase.slice(0, or.index);
    phrase = phrase.trim();
    if (phrase === '' || NOT_A_THING_RE.test(stripArticle(phrase)) || wordCount(phrase) > 7) continue;
    const start = clause.start + match.index;
    const end = phraseStart + phrase.length;

    const place = findPlace(stripArticle(phrase));
    if (place && place.index === 0 && place.raw.length >= stripArticle(phrase).length - 1) {
      return mustDoFromTarget(ctx, start, { label: place.item.name, value: placeValue(place.item), end });
    }
    const city = findCity(stripArticle(phrase));
    if (city && city.index === 0 && city.raw.length === stripArticle(phrase).length) {
      if (ctx.trip.destinationUndecided || isTripDestination(ctx, city.item.name)) continue;
      return mustDoFromTarget(ctx, start, { label: `${city.item.name} day trip`, chipLabel: `${city.item.name} day`, value: { place: city.item.name }, end });
    }
    const shaped = shapePhrase(phrase);
    const skip = articleLength(phrase);
    return mustDoFromTarget(
      ctx,
      start,
      {
        label: shaped.title,
        value: { ...(shaped.area || shaped.city || shaped.place ? { place: shaped.area?.name ?? shaped.place?.area ?? shaped.city!.name } : {}), text: shaped.thing },
        end,
        idea: { title: shaped.title, ...pickPlaceFields(shaped), verb: match[0].trim().split(/\s+/).pop()! },
      },
      { text: phrase.slice(skip), index: phraseStart + skip },
    );
  }
  return undefined;
}

/** A short question that proposes an activity or a meal: "Food walk in Shibuya?". */
export interface Proposal {
  clause: Clause;
  shaped: ShapedPhrase;
  kind: 'activity' | 'food';
}

export function proposalsOf(ctx: RuleContext): Proposal[] {
  const found: Proposal[] = [];
  for (const clause of ctx.clauses) {
    if (clause.ender !== '?' || QUESTION_START_RE.test(clause.text) || CAN_WE_RE.test(clause.text)) continue;
    if (wordCount(clause.text) > 6 || /\d/.test(clause.text)) continue;
    const activity = categoryWords(clause.text, 'activity').length > 0;
    const food = categoryWords(clause.text, 'food').length > 0;
    if (!activity && !food) continue;
    const shaped = shapePhrase(clause.text);
    // A meal is an idea only when it names something ("Golden Gai bars?", "Shojin ryori dinner in Kyoto?").
    const specific = Boolean(shaped.place || shaped.area || shaped.city) || /\s\p{Lu}|^\p{Lu}\p{Ll}+\s+\p{Lu}/u.test(clause.text);
    if (!activity && !specific) continue;
    found.push({ clause, shaped, kind: activity ? 'activity' : 'food' });
  }
  return found;
}

/** An activity proposed as a question is a must-do of the person who asks. */
function proposalMustDo(ctx: RuleContext): WishHit | undefined {
  const proposal = proposalsOf(ctx).find((item) => item.kind === 'activity');
  if (!proposal) return undefined;
  const { clause, shaped } = proposal;
  return mustDoFromTarget(ctx, clause.start, {
    label: shaped.title,
    value: { ...(shaped.area || shaped.city || shaped.place ? { place: shaped.area?.name ?? shaped.place?.area ?? shaped.city!.name } : {}), text: shaped.thing },
    end: clause.end,
    idea: { title: shaped.title, ...pickPlaceFields(shaped) },
  });
}

/** The first must-do in the message (a message rarely holds two). */
export function mustDoWish(ctx: RuleContext): WishHit | undefined {
  const hits = [loveMustDo(ctx), mustMustDo(ctx), mustSeeMustDo(ctx), canWeMustDo(ctx), proposalMustDo(ctx)].filter((hit): hit is WishHit => !!hit);
  return hits.sort((a, b) => a.index - b.index)[0];
}

// ---------- avoid ----------

const AVOID_RULES: RegExp[] = [
  /\b(?:i\s+)?(?:hate|can['’]?t\s+stand|really\s+dislike)\s+(.{3,40})$/i,
  /\bno\s+(.{3,30}?)\s+(?:please|pls|for\s+me)\b/i,
  /\bplease\s+no\s+(.{3,30})$/i,
  /\bnot\s+a\s+(?:big\s+)?fan\s+of\s+(.{3,40})$/i,
  /\bi\s+(?:don['’]?t|do\s+not)\s+(?:do|like|want)\s+(?!to\b)(.{3,40})$/i,
  /\b(?:let['’]?s|please)\s+avoid\s+(.{3,40})$/i,
];
const NOT_AVOIDABLE_RE = /^(?:more|less|worries|worry|problem|problems|idea|way|rush|rushing|stress|pressure|need|one|thanks|clue|pun|offense|offence|it|that|this|you|him|her|them)\b|[\d$€£]/i;

/** "No hostels please", "I hate long bus rides", "not a fan of museums". */
export function avoidWish(ctx: RuleContext): WishHit | undefined {
  for (const clause of ctx.clauses) {
    for (const rule of AVOID_RULES) {
      const match = rule.exec(clause.text);
      if (!match) continue;
      const thing = stripArticle(match[1]!.replace(TRAILING_FILLER_RE, '').trim());
      if (thing === '' || NOT_AVOIDABLE_RE.test(thing) || wordCount(thing) > 5) continue;
      const start = clause.start + match.index;
      return {
        index: start,
        wish: wish(ctx, { type: 'avoid', label: `No ${lowerFirst(thing)}`, strength: 'soft', value: { text: lowerFirst(thing) }, quote: match[0].trim() }),
      };
    }
  }
  return undefined;
}

// ---------- stay style ----------

const STAY_STYLES: [RegExp, string][] = [
  [/ryokans?/i, 'Ryokan'],
  [/boutique(?:\s+hotels?)?/i, 'Boutique'],
  [/business\s+hotels?/i, 'Business hotel'],
  [/capsule\s+hotels?/i, 'Capsule hotel'],
  [/hostels?/i, 'Hostel'],
  [/apartments?|flats?|airbnbs?/i, 'Apartment'],
  [/resorts?/i, 'Resort'],
  [/guest\s?houses?/i, 'Guesthouse'],
  [/machiya/i, 'Machiya'],
  [/campsites?|camping/i, 'Camping'],
  [/villas?/i, 'Villa'],
  [/hotels?/i, 'Hotel'],
];
const STAY_WORD = 'ryokans?|boutique(?:\\s+hotels?)?|business\\s+hotels?|capsule\\s+hotels?|hostels?|apartments?|flats?|airbnbs?|resorts?|guest\\s?houses?|machiya|campsites?|camping|villas?|hotels?';

/** "Ryokan" for "ryokans", "Boutique" for "a boutique hotel". */
export function stayStyleOf(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const found = new RegExp(`(?<![\\p{L}])(?:${STAY_WORD})(?![\\p{L}])`, 'iu').exec(text);
  if (!found) return undefined;
  return STAY_STYLES.find(([pattern]) => pattern.test(found[0]))?.[1];
}

const STAY_FINE_RE = new RegExp(
  `\\b(?:(?:happy|fine|ok(?:ay)?|good)\\s+(?:to\\s+(?:sleep|stay)\\s+in|with)|(?:don['’]?t|do\\s+not)\\s+mind)\\s+(?:a\\s+|an\\s+|the\\s+)?(${STAY_WORD})\\b|\\b(${STAY_WORD})\\s+(?:is|are)\\s+fine(?:\\s+(?:for|with)\\s+me)?`,
  'i',
);
const STAY_PREFER_RE = new RegExp(
  `\\b(?:i['’]?d\\s+(?:really\\s+)?(?:prefer|like|love)|i\\s+(?:really\\s+)?(?:want|need|prefer)|i['’]?d\\s+rather)\\s+(?:to\\s+)?(?:stay\\s+in\\s+|sleep\\s+in\\s+|have\\s+)?(?:a\\s+|an\\s+|the\\s+|some\\s+)?(?:nice\\s+|proper\\s+|real\\s+|traditional\\s+)?(${STAY_WORD})\\b`,
  'i',
);
const FOUND_OUR_STAY_RE = /\bfound\s+(?:our|my)\s+(?:(\p{Lu}[\p{L}'’-]+)\s+)?(stay|place|home|base|accommodation)\b/iu;

/**
 * "Happy to sleep in a hostel" → "Hostel is fine"; "I'd prefer a ryokan" → "Ryokan stays";
 * "Found our Kyoto stay!" with a ryokan link → "Kyoto Ryokan".
 */
export function stayStyleWish(ctx: RuleContext, linkedStay?: { title: string; city?: string }): WishHit | undefined {
  const fine = STAY_FINE_RE.exec(ctx.text);
  if (fine) {
    const style = stayStyleOf(fine[1] ?? fine[2]);
    if (style) return { index: fine.index, wish: wish(ctx, { type: 'stayStyle', label: `${style} is fine`, strength: 'soft', value: { text: style }, quote: fine[0] }) };
  }
  const prefer = STAY_PREFER_RE.exec(ctx.text);
  if (prefer) {
    const style = stayStyleOf(prefer[1]);
    if (style) return { index: prefer.index, wish: wish(ctx, { type: 'stayStyle', label: `${style} stays`, strength: 'soft', value: { text: style }, quote: prefer[0] }) };
  }
  const found = FOUND_OUR_STAY_RE.exec(ctx.text);
  const style = linkedStay ? stayStyleOf(linkedStay.title) : undefined;
  if (found && style) {
    const city = cityNamed(found[1]) ?? cityNamed(linkedStay?.city);
    const label = city ? `${city.name} ${style}` : `${style} stays`;
    return {
      index: found.index,
      wish: wish(ctx, { type: 'stayStyle', label, strength: 'soft', value: { ...(city ? { place: city.name } : {}), text: style }, quote: found[0] }),
    };
  }
  return undefined;
}

// ---------- destination preference ----------

const PRAISE_RE =
  /^\s+(?:looks|seems|sounds)\s+(?:so\s+|really\s+|absolutely\s+)?(?:amazing|great|nice|beautiful|good|incredible|perfect|lovely|fun|awesome|stunning|gorgeous|cool|dreamy|unreal)\b/i;
const LISTED_RE = /^\s+(?:has\s+(?:always\s+)?been|is|was)\s+on\s+my\s+(?:bucket\s+)?list\b/i;
const BETTER_RE = /^\s+(?:is|would\s+be)\s+(?:way\s+|much\s+|a\s+lot\s+|so\s+much\s+)?(cheaper|closer|warmer|easier|quieter|nicer|prettier|sunnier)\b/i;
const PLEASE_RE = /^\s+(?:please|pls|for\s+me|all\s+the\s+way)\b/i;
const PREFER_RE =
  /\b(?:i\s+vote(?:\s+for)?|my\s+vote\s+(?:is|goes\s+to)|i['’]?d\s+(?:rather|prefer\s+to)\s+go\s+to|i\s+(?:prefer|really\s+want\s+to\s+go\s+to|want\s+to\s+go\s+to)|(?:how|what)\s+about|let['’]?s\s+(?:go\s+to|do))\s+/i;

type PlaceName = { name: string; raw: string; index: number };

/** A city or country at the very start of a text. */
function placeNameAt(text: string): PlaceName | undefined {
  const found: { item: City | Country; raw: string; index: number }[] = [];
  const city = findCity(text);
  const country = findCountry(text);
  if (city) found.push(city);
  if (country) found.push(country);
  const best = found.find((item) => item.index === 0);
  return best ? { name: best.item.name, raw: best.raw, index: 0 } : undefined;
}

/** "Spain 🙌", "Seville looks amazing", "Porto has been on my list", "Portugal is cheaper". */
export function destinationWish(ctx: RuleContext): WishHit | undefined {
  for (const clause of ctx.clauses) {
    const named = placeNameAt(clause.text);
    if (named && !isTripDestination(ctx, named.name)) {
      const rest = clause.text.slice(named.raw.length);
      const destination = (label: string, quote: string, start: number): WishHit => ({
        index: start,
        wish: wish(ctx, { type: 'destination', label, ...(label !== named.name ? { chipLabel: named.name } : {}), strength: 'soft', value: { place: named.name }, quote }),
      });
      if (rest.trim() === '' && clause.ender !== '?') return destination(`Prefers ${named.name}`, named.raw, clause.start);
      if (PRAISE_RE.test(rest) || LISTED_RE.test(rest)) return destination(named.name, clause.text, clause.start);
      const better = BETTER_RE.exec(rest);
      if (better) return destination(`${named.name} (${better[1]!.toLowerCase()})`, clause.text, clause.start);
      if (PLEASE_RE.test(rest)) return destination(`Prefers ${named.name}`, clause.text, clause.start);
    }
    const prefer = PREFER_RE.exec(clause.text);
    if (prefer) {
      const after = clause.text.slice(prefer.index + prefer[0].length);
      const target = placeNameAt(after);
      if (target && !isTripDestination(ctx, target.name)) {
        const start = clause.start + prefer.index;
        const end = clause.start + prefer.index + prefer[0].length + target.raw.length;
        return {
          index: start,
          wish: wish(ctx, { type: 'destination', label: target.name, strength: 'soft', value: { place: target.name }, quote: ctx.text.slice(start, end) }),
        };
      }
    }
  }
  return undefined;
}

// ---------- interests ("other") ----------

const INTEREST =
  "(?:beach(?:es)?|tapas|hiking|hikes|museums?|nightlife|hot\\s+springs|onsens?|nature|temples|shopping|design|architecture|wine|surf(?:ing)?|art|history|street\\s+food|local\\s+food|markets|caf[eé]s|culture|snorkell?ing|diving|sunsets|views|live\\s+music|bars)";
const INTEREST_LIST = `${INTEREST}(?:\\s*(?:\\+|&|and|,)\\s*${INTEREST})*`;
const INTEREST_PLEASE_RE = new RegExp(`^(${INTEREST_LIST})\\s+(?:please|pls|for\\s+me|is\\s+all\\s+i\\s+(?:need|want))\\b`, 'i');
const INTEREST_WANT_RE = new RegExp(
  `\\bi(?:\\s+(?:want|need|would\\s+love)|['’]d\\s+love)\\s+(?:some\\s+)?(?:time\\s+for\\s+|more\\s+)?(?:the\\s+)?(${INTEREST_LIST})\\b`,
  'i',
);

/** "Beach + tapas please!", "I want time for the hot springs". */
export function interestWish(ctx: RuleContext): WishHit | undefined {
  const fromList = (list: string, quote: string, index: number): WishHit => {
    const items = list
      .split(/\s*(?:\+|&|\band\b|,)\s*/i)
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    return { index, wish: wish(ctx, { type: 'other', label: capitalize(list.trim()), strength: 'soft', value: { text: items.join(', ') }, quote }) };
  };
  for (const clause of ctx.clauses) {
    const please = INTEREST_PLEASE_RE.exec(clause.text);
    if (please) return fromList(please[1]!, please[0], clause.start);
  }
  const want = INTEREST_WANT_RE.exec(ctx.text);
  if (want) return fromList(want[1]!, want[0], want.index);
  return undefined;
}

/** True for words that cannot name a thing to do ("it", "Friday", "more"). */
export const isNotAThing = (text: string): boolean => NOT_A_THING_RE.test(text);
