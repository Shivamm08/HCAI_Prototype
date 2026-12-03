// Demo AI idea rules (SPEC 8.1): link previews, links pasted as text, unreadable
// attachments, things a wish names ("Sushi lunch at Tsukiji"), train or bus routes and
// plain mentions of known places. Prices and hours are only taken from the message or
// its preview; a guessed price is worse than "Not found".

import { IDEA_CATEGORY_INFO, normalizeText, type ExternalLink, type IdeaCategory, type Message, type Money } from '@fairvoyage/shared';
import type { DetailCandidate, IdeaCandidate } from '../types';
import { categorize, categoryWords, hostOf, MAPS_SITES, TICKET_SITES } from './categorize';
import {
  areaNamed,
  cityNamed,
  findArea,
  findCity,
  findPlace,
  findPlaces,
  mapsLink,
  mapsQueryOf,
  placeForHost,
  placeInArea,
  transitBetween,
  type Area,
  type City,
  type Place,
} from './gazetteer';
import { capitalize, clauseAt, escapeRegExp, HEDGE_RE, moneyIn, perAfter, stripArticle, urlRanges, urlsIn, type Clause } from './text';
import { shapePhrase, stayStyleOf, type PhraseIdea, type Proposal, type RuleContext } from './wishRules';

export interface IdeaContext extends RuleContext {
  /** The message text with links blanked out (same length), for word searches. */
  masked: string;
}

export interface IdeaHit {
  idea: IdeaCandidate;
  /** Where the message names the idea, used to avoid two ideas for the same words. */
  span?: [number, number];
}

type LinkPreview = NonNullable<Message['link']>;
type Attachment = NonNullable<Message['attachments']>[number];

export function maskUrls(text: string): string {
  let masked = text;
  for (const [from, to] of urlRanges(text)) masked = masked.slice(0, from) + ' '.repeat(to - from) + masked.slice(to);
  return masked;
}

// ---------- small helpers ----------

const singular = (category: IdeaCategory): string => IDEA_CATEGORY_INFO[category].singular;

/** A city or area that is the whole text ("Kyoto", "Alfama"), not just part of it. */
function exactCity(text: string | undefined): City | undefined {
  if (!text) return undefined;
  const found = findCity(text.trim());
  return found && found.index === 0 && found.raw.length === text.trim().length ? found.item : undefined;
}

/** Case- and space-insensitive search for a name outside links; -1 when missing. */
function indexOfName(masked: string, name: string): { index: number; length: number } | undefined {
  const trimmed = name.trim();
  if (trimmed.length < 3) return undefined;
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'iu');
  const match = pattern.exec(masked);
  return match ? { index: match.index, length: match[0].length } : undefined;
}

function cityCurrency(city: string | undefined): Money['currency'] {
  return cityNamed(city)?.currency ?? 'EUR';
}

function placeFields(place?: Place, area?: Area, city?: City): { city?: string; area?: string } {
  const cityName = place?.city ?? area?.city ?? city?.name;
  const areaName = place?.area ?? area?.name;
  return { ...(cityName ? { city: cityName } : {}), ...(areaName ? { area: areaName } : {}) };
}

/** "Gion, Kyoto": Extracted when the preview names both, otherwise Estimated from the guide. */
function locationOf(areaName: string | undefined, stated?: string): DetailCandidate<string> | undefined {
  const area = areaNamed(areaName);
  if (!area) return undefined;
  const value = `${area.name}, ${area.city}`;
  const city = cityNamed(area.city);
  if (stated && area.match.test(stated) && city?.match.test(stated)) return { value, status: 'extracted', quote: stated };
  return { value, status: 'estimated' };
}

const HOURS_RE = /\bopen\s+(?:24\s?h(?:ours)?|24\/7|\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*[-–]\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/i;

function hoursFrom(...texts: (string | undefined)[]): DetailCandidate<string> | undefined {
  for (const text of texts) {
    const match = text ? HOURS_RE.exec(text) : null;
    if (match) return { value: capitalize(match[0]), status: 'extracted', quote: match[0] };
  }
  return undefined;
}

/** Tickets, entries and meals are usually per person; stays and rides say their unit. */
function defaultPer(category: IdeaCategory): Money['per'] | undefined {
  return category === 'activity' || category === 'sight' || category === 'food' ? 'person' : undefined;
}

/** A price stated in the preview ("$220 / night"): Extracted, quoted as written. */
function priceFromPreview(priceText: string | undefined, category: IdeaCategory): DetailCandidate<Money> | undefined {
  if (!priceText) return undefined;
  const mention = moneyIn(priceText)[0];
  if (!mention) return undefined;
  const per = perAfter(priceText, mention.end);
  if (per.unsupported) return undefined;
  const unit = per.per ?? (/\bnight\b/i.test(priceText) ? 'night' : defaultPer(category));
  return {
    value: { amount: mention.amount, currency: mention.currency, ...(unit ? { per: unit } : {}) },
    status: HEDGE_RE.test(priceText) ? 'estimated' : 'extracted',
    quote: priceText,
  };
}

/**
 * A price written in the message: the amount in the idea's own clause or, for a link or
 * a route, the only amount in the message. "About $100 one way I think" is Estimated,
 * quoted in full.
 */
function priceFromMessage(ctx: IdeaContext, category: IdeaCategory, clause: Clause | undefined, anywhere: boolean): DetailCandidate<Money> | undefined {
  const free = moneyIn(ctx.text).filter((mention) => !ctx.usedMoney.has(mention.index) && ctx.masked.slice(mention.index, mention.end).trim() !== '');
  const inClause = clause ? free.filter((mention) => mention.index >= clause.start && mention.index < clause.end) : [];
  const mention = inClause[0] ?? (anywhere && free.length === 1 ? free[0] : undefined);
  if (!mention) return undefined;
  const per = perAfter(ctx.text, mention.end);
  if (per.unsupported) return undefined;
  const unit = per.per ?? defaultPer(category);
  const value: Money = { amount: mention.amount, currency: mention.currency, ...(unit ? { per: unit } : {}) };
  const around = clauseAt(ctx.clauses, mention.index);
  if (around && HEDGE_RE.test(around.text)) return { value, status: 'estimated', quote: around.text };
  return { value, status: 'extracted', quote: ctx.text.slice(mention.index, mention.end + per.raw.length) };
}

const GO_EARLY_RE = /\bgo\s+early\b/i;
const BOOK_AHEAD_RE = /\bbook\s+(?:ahead|early)\b|\bsells?\s+out\b/i;
const VEGGIE_RE = /\b(?:vegetarian|vegan|veggie)\b/i;

function tagsFor(fields: { category: IdeaCategory; title: string; place?: Place; extra?: string[]; texts: (string | undefined)[] }): string[] {
  const tags = [...(fields.place?.tags ?? []), ...(fields.extra ?? [])];
  const all = fields.texts.filter(Boolean).join(' ');
  if (GO_EARLY_RE.test(all)) tags.push('go early');
  if (BOOK_AHEAD_RE.test(all)) tags.push('book ahead');
  if (fields.category === 'stay') {
    const style = stayStyleOf(fields.title);
    if (style) tags.push(style.toLowerCase());
  }
  if (fields.category === 'food') {
    if (VEGGIE_RE.test(all)) tags.push('vegetarian');
    const word = categoryWords(fields.title, 'food')[0]?.word;
    if (word && !fields.place && !/^(?:food|dinner|lunch|breakfast|brunch)$/.test(word)) tags.push(word);
  }
  return [...new Set(tags.map((tag) => tag.toLowerCase()))].slice(0, 3);
}

// ---------- links ----------

export function primaryLink(url: string, site: string, context: string): ExternalLink {
  const where = `${site} ${url}`;
  if (/booking\.com/i.test(where)) return { label: 'Booking.com', url, kind: 'booking' };
  if (/hostelworld/i.test(where)) return { label: 'Hostelworld', url, kind: 'booking' };
  if (/airbnb/i.test(where)) return { label: 'Airbnb', url, kind: 'booking' };
  if (/agoda|expedia|hotels\.com|vrbo/i.test(where)) return { label: hostOf(url), url, kind: 'booking' };
  if (MAPS_SITES.test(where)) return { label: 'Maps', url, kind: 'maps' };
  if (/instagram/i.test(where)) return { label: 'Instagram', url, kind: 'social' };
  if (/tiktok/i.test(where)) return { label: 'TikTok', url, kind: 'social' };
  if (/youtube|youtu\.be/i.test(where)) return { label: 'YouTube', url, kind: 'social' };
  if (TICKET_SITES.test(where) || /\btickets?\b/i.test(context)) return { label: 'Tickets', url, kind: 'tickets' };
  return { label: 'Website', url, kind: 'website' };
}

/** Search results ("Porto hostels") have no single place to show on a map. */
const GENERIC_PLURAL_RE = /\b(?:hostels|hotels|apartments|flats|ryokans|guesthouses|restaurants|bars|tours|stays)$/i;

function mapsQueryFor(title: string, place?: Place, cityName?: string): string {
  if (place && normalizeText(place.name) === normalizeText(title)) return mapsQueryOf(place);
  if (cityName && !normalizeText(title).includes(normalizeText(cityName))) return `${title} ${cityName}`;
  return title;
}

function linksFor(main: ExternalLink, title: string, place?: Place, cityName?: string): ExternalLink[] {
  if (main.kind === 'maps' || GENERIC_PLURAL_RE.test(title)) return [main];
  return [main, mapsLink(mapsQueryFor(title, place, cityName))];
}

interface CleanTitle {
  base: string;
  city?: City;
  tags: string[];
}

/** "Gion Ryokan, Kyoto" → Gion Ryokan in Kyoto; "teamLab Planets TOKYO"; "X with river view". */
function cleanLinkTitle(raw: string): CleanTitle {
  let base = raw.trim();
  const tags: string[] = [];
  const withTail = /^(.{3,}?)\s+with\s+(.+)$/i.exec(base);
  if (withTail) {
    base = withTail[1]!;
    tags.push(withTail[2]!.toLowerCase());
  }
  let city: City | undefined;
  const comma = /^(.*?),\s*([^,]+)$/.exec(base);
  if (comma && (exactCity(comma[2]) || areaNamed(comma[2]))) {
    base = comma[1]!;
    city = exactCity(comma[2]) ?? cityNamed(areaNamed(comma[2])?.city);
  }
  const upper = /^(.+?)\s+(\p{Lu}{3,})$/u.exec(base);
  if (upper && exactCity(upper[2])) {
    base = upper[1]!;
    city ??= exactCity(upper[2]);
  }
  return { base: base.trim(), ...(city ? { city } : {}), tags };
}

/** "Benagil cave" + " boat tour": the message names the linked place more precisely. */
function extendedTitle(ctx: IdeaContext, mention: { index: number; length: number }, clause: Clause): string | undefined {
  const after = ctx.text.slice(mention.index + mention.length, clause.end);
  const cut = /\s+(?:in|at|near)\s+.+$/i.exec(after);
  const extra = cut ? after.slice(0, cut.index) : after;
  if (!/^\s+\S/.test(extra) || extra.trim().split(/\s+/).length > 4) return undefined;
  if (categoryWords(extra).length === 0) return undefined;
  return capitalize(ctx.text.slice(mention.index, mention.index + mention.length + extra.length).trim());
}

/** The idea behind a link preview. */
export function linkIdea(ctx: IdeaContext, link: LinkPreview): IdeaHit {
  const clean = cleanLinkTitle(link.title);
  const place = findPlace(link.title)?.item ?? (link.caption ? findPlace(link.caption)?.item : undefined);
  const byName = indexOfName(ctx.masked, clean.base);
  const byPlace = !byName && place ? place.match.exec(ctx.masked) : null;
  const mention = byName ?? (byPlace ? { index: byPlace.index, length: byPlace[0].length } : undefined);
  const clause = mention ? clauseAt(ctx.clauses, mention.index) : undefined;

  const extended = byName && clause ? extendedTitle(ctx, byName, clause) : undefined;
  const title = extended ?? place?.name ?? clean.base;
  const isPlace = !!place && title === place.name;
  const area = place ? areaNamed(place.area) : (findArea(link.title)?.item ?? (clause ? findArea(clause.text)?.item : undefined));
  const city = clean.city ?? (place ? cityNamed(place.city) : undefined) ?? cityNamed(area?.city) ?? findCity(link.title)?.item;
  const fields = placeFields(place, area, city);

  const { category, reason } = categorize({
    url: link.url,
    site: link.site,
    title,
    caption: link.caption,
    clause: clause?.text,
    text: ctx.masked,
    ...(isPlace ? { place } : {}),
    ...(area ? { area } : {}),
  });
  const price = priceFromPreview(link.priceText, category) ?? priceFromMessage(ctx, category, clause, true) ?? freePrice(isPlace || extended ? place : undefined);
  const main = primaryLink(link.url, link.site, `${link.title} ${ctx.masked}`);
  const idea: IdeaCandidate = {
    title,
    category,
    categoryReason: reason,
    ...fields,
    price,
    hours: hoursFrom(link.caption, link.title, clause?.text),
    location: locationOf(fields.area, link.title),
    links: linksFor(main, title, isPlace ? place : undefined, fields.city),
    url: link.url,
    quote: clause?.text ?? link.title,
    readable: true,
    tags: tagsFor({ category, title, ...(place ? { place } : {}), extra: clean.tags, texts: [link.caption, link.title, ctx.masked] }),
  };
  return { idea, ...(clause ? { span: [clause.start, clause.end] as [number, number] } : {}) };
}

function freePrice(place: Place | undefined): DetailCandidate<Money> | undefined {
  if (!place?.free) return undefined;
  return { value: { amount: 0, currency: cityCurrency(place.city) }, status: 'estimated' };
}

// ---------- links written in the text ----------

const SLUG_SKIP = new Set(['hotel', 'hotels', 'place', 'maps', 'search', 'book', 'www', 'reel', 'p', 'e', 'car-rental', 'hostels', 'europe', 'en', 'en-gb', 'en-us']);
const SMALL_WORDS = new Set(['de', 'da', 'do', 'of', 'the', 'and', 'in', 'at', 'la', 'el', 'del']);

function titleCase(words: string[]): string {
  return words
    .map((word, index) => (index > 0 && SMALL_WORDS.has(word.toLowerCase()) ? word.toLowerCase() : /\d/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

/** A readable name from a link: "…/hotel/is/vik-black-beach-guesthouse.html" → "Vik Black Beach Guesthouse". */
export function titleFromUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const query = parsed.searchParams.get('ss') ?? parsed.searchParams.get('query') ?? parsed.searchParams.get('q');
    if (query) return titleCase(query.trim().split(/\s+/));
    const segments = parsed.pathname
      .split('/')
      .map((segment) => decodeURIComponent(segment))
      .filter(Boolean);
    for (let index = segments.length - 1; index >= 0; index -= 1) {
      const segment = segments[index]!.replace(/\.(?:html?|php|aspx?)$/i, '');
      if (SLUG_SKIP.has(segment.toLowerCase()) || /^[a-z]{2}$/i.test(segment) || /^\d+$/.test(segment)) continue;
      let words = segment.split(/[-_+\s]+/).filter(Boolean);
      // Demo links are named "fv-demo-…"; the rest is the place.
      if (words[0]?.toLowerCase() === 'fv' && words[1]?.toLowerCase() === 'demo') words = words.slice(2);
      if (words.length > 0) return titleCase(words);
    }
  } catch {
    // not a valid URL
  }
  return undefined;
}

const FOUND_START_RE = /\b(?:found|this|that|check\s+out|here['’]?s)\s+(?:a\s+|an\s+|the\s+|this\s+|that\s+|our\s+)?/gi;
const PHRASE_STOP_RE = /\s+(?:looks?|is|are|was|seems|sounds|for|with|which|that|we|i|you|it|has|have|could|would|might|will|should)\b/i;

/** "This guesthouse in Vík looks perfect" → "guesthouse in Vík". */
function foundPhrase(ctx: IdeaContext, clause: Clause): { text: string; index: number } | undefined {
  const text = ctx.masked.slice(clause.start, clause.end);
  for (const match of text.matchAll(FOUND_START_RE)) {
    const from = (match.index ?? 0) + match[0].length;
    let rest = text.slice(from);
    const stop = PHRASE_STOP_RE.exec(rest);
    if (stop) rest = rest.slice(0, stop.index);
    rest = rest.replace(/[\s,.!?]+$/, '');
    if (rest === '' || rest.split(/\s+/).length > 6 || categoryWords(rest).length === 0) continue;
    return { text: rest, index: clause.start + from };
  }
  return undefined;
}

/** Ideas for links pasted into the text (not the one already shown as a preview). */
export function urlIdeas(ctx: IdeaContext, previewUrl?: string): IdeaHit[] {
  const hits: IdeaHit[] = [];
  const preview = previewUrl ? normalizeText(previewUrl) : undefined;
  for (const url of urlsIn(ctx.text)) {
    if (preview && normalizeText(url) === preview) continue;
    const site = hostOf(url);
    const at = ctx.text.indexOf(url);
    const clauseIndex = ctx.clauses.findIndex((clause) => at >= clause.start && at < clause.end);
    const nearby = clauseIndex >= 0 ? [ctx.clauses[clauseIndex]!, ...ctx.clauses.slice(0, clauseIndex).reverse()] : [];
    const phrase = nearby.map((clause) => foundPhrase(ctx, clause)).find(Boolean);
    const place = placeForHost(site) ?? findPlace(titleFromUrl(url) ?? '')?.item;
    const slug = titleFromUrl(url);
    const isHotelPage = /booking\.com\/hotel\//i.test(url);
    const title = place?.name ?? (isHotelPage && slug ? slug : phrase ? capitalize(stripArticle(phrase.text)) : (slug ?? site));
    const clause = clauseIndex >= 0 ? ctx.clauses[clauseIndex] : undefined;
    const area = place ? areaNamed(place.area) : (findArea(title)?.item ?? (phrase ? findArea(phrase.text)?.item : undefined));
    const city = (place ? cityNamed(place.city) : undefined) ?? cityNamed(area?.city) ?? findCity(title)?.item ?? (phrase ? findCity(phrase.text)?.item : undefined);
    const fields = placeFields(place, area, city);
    const { category, reason } = categorize({
      url,
      site,
      title,
      clause: phrase?.text ?? clause?.text,
      text: ctx.masked,
      ...(place && place.name === title ? { place } : {}),
      ...(area ? { area } : {}),
    });
    const main = primaryLink(url, site, ctx.masked);
    const idea: IdeaCandidate = {
      title,
      category,
      categoryReason: reason,
      ...fields,
      price: priceFromMessage(ctx, category, clause, true),
      location: locationOf(fields.area),
      links: linksFor(main, title, place, fields.city),
      url,
      quote: phrase?.text ?? url,
      readable: true,
      tags: tagsFor({ category, title, ...(place ? { place } : {}), texts: [undefined, title, ctx.masked] }),
    };
    hits.push({ idea, ...(phrase ? { span: [phrase.index, phrase.index + phrase.text.length] as [number, number] } : {}) });
  }
  return hits;
}

// ---------- attachments ----------

/** Screenshots that could not be read become cards to check, never guesses. */
export function attachmentIdeas(attachments: readonly Attachment[] | undefined): IdeaHit[] {
  return (attachments ?? [])
    .filter((attachment) => !attachment.readable)
    .map((attachment) => ({
      idea: {
        title: attachment.name,
        category: 'other' as const,
        categoryReason: "Couldn't read this screenshot, so it isn't sorted yet.",
        links: [],
        quote: attachment.name,
        readable: false,
        attachmentName: attachment.name,
      },
    }));
}

// ---------- things a wish or a question names ----------

/** "Sushi lunch at Tsukiji", "Alfama viewpoint walk", or the day-trip idea behind "a day in Nara". */
export function phraseIdea(ctx: IdeaContext, phrase: PhraseIdea): IdeaHit {
  const span: [number, number] = [phrase.index, phrase.index + phrase.quote.length];
  if (phrase.fromWish && phrase.place) {
    const place = phrase.place;
    const about = place.blurb ?? place.kind;
    const idea: IdeaCandidate = {
      title: place.name,
      category: place.category,
      categoryReason: `${singular(place.category)} · added from ${ctx.authorName}'s wish '${phrase.fromWish}' (${about})`,
      ...placeFields(place),
      price: freePrice(place),
      links: [mapsLink(mapsQueryOf(place))],
      quote: phrase.quote,
      readable: true,
      tags: [...(place.tags ?? [])].slice(0, 3),
    };
    return { idea, span };
  }
  const clause = clauseAt(ctx.clauses, phrase.index);
  let { category, reason } = categorize({ title: phrase.title, clause: phrase.quote, text: ctx.masked });
  if (category === 'other' && phrase.verb && /^(?:see|visit)$/i.test(phrase.verb)) {
    category = 'sight';
    reason = `Sight · ${ctx.authorName} would love to ${phrase.verb.toLowerCase()} it`;
  }
  const area = phrase.area ?? areaNamed(phrase.place?.area);
  const city = phrase.city ?? cityNamed(phrase.place?.city ?? area?.city);
  const fields = placeFields(undefined, area, city);
  // A viewpoint walk in Alfama → the viewpoint there; otherwise search for the phrase.
  const inArea = area
    ? phrase.title
        .split(/\s+/)
        .filter((word) => word.length >= 4)
        .map((word) => placeInArea(area.name, word))
        .find(Boolean)
    : undefined;
  const query = inArea ? mapsQueryOf(inArea) : mapsQueryFor(phrase.title, undefined, area ? undefined : fields.city);
  const idea: IdeaCandidate = {
    title: phrase.title,
    category,
    categoryReason: reason,
    ...fields,
    price: priceFromMessage(ctx, category, clause, false),
    links: [mapsLink(query)],
    quote: phrase.quote,
    readable: true,
    tags: tagsFor({ category, title: phrase.title, texts: [undefined, phrase.title, clause?.text] }),
  };
  return { idea, span };
}

/** A meal proposed as a question, when it names something: "Golden Gai bars?". */
export function proposalIdea(ctx: IdeaContext, proposal: Proposal): IdeaHit {
  const { clause, shaped } = proposal;
  return phraseIdea(ctx, {
    title: shaped.title,
    quote: clause.text,
    index: clause.start,
    ...(shaped.place ? { place: shaped.place } : {}),
    ...(shaped.area ? { area: shaped.area } : {}),
    ...(shaped.city ? { city: shaped.city } : {}),
  });
}

// ---------- routes ----------

const MODES: Record<string, string> = {
  shinkansen: 'Shinkansen',
  'bullet train': 'Shinkansen',
  train: 'Train',
  bus: 'Bus',
  coach: 'Bus',
  flight: 'Flight',
  plane: 'Flight',
  ferry: 'Ferry',
};
const ROUTE_RE =
  /\b(?:(?:a|an|one|the|two|2)\s+)?(shinkansen|bullet\s+train|train|bus|coach|flight|plane|ferry)(?:\s+(?:ticket|tickets|ride|pass|connection))?\s+(?:from\s+)?([\p{L}]+)\s*(?:→|->|–|—|-|to)\s*([\p{L}]+)/giu;

/** "one Shinkansen ticket Tokyo→Kyoto" → Shinkansen Tokyo→Kyoto. */
export function routeIdeas(ctx: IdeaContext): IdeaHit[] {
  const hits: IdeaHit[] = [];
  for (const match of ctx.masked.matchAll(ROUTE_RE)) {
    const from = exactCity(match[2]);
    const to = exactCity(match[3]);
    if (!from || !to || from.name === to.name) continue;
    const mode = MODES[match[1]!.toLowerCase().replace(/\s+/g, ' ')] ?? capitalize(match[1]!);
    const title = `${mode} ${from.name}→${to.name}`;
    const index = match.index ?? 0;
    const quote = ctx.text.slice(index, index + match[0].length);
    const clause = clauseAt(ctx.clauses, index);
    const { category, reason } = categorize({ title, clause: quote, text: ctx.masked });
    const transit = transitBetween(from.name, to.name);
    hits.push({
      idea: {
        title,
        category,
        categoryReason: reason,
        city: `${from.name}→${to.name}`,
        price: priceFromMessage(ctx, category, clause, true),
        links: transit?.links ?? [mapsLink(`${from.name} to ${to.name}`)],
        quote,
        readable: true,
      },
      span: [index, index + match[0].length],
    });
  }
  return hits;
}

// ---------- known places ----------

const MEAL_TAIL_RE = /^\s+for\s+(?:lunch|dinner|breakfast|brunch|drinks|coffee|a\s+snack)\b/i;

/** Plain mentions of places the guide knows: "Nishiki Market for lunch one day". */
export function placeIdeas(ctx: IdeaContext, taken: readonly IdeaHit[]): IdeaHit[] {
  const hits: IdeaHit[] = [];
  const overlaps = (from: number, to: number): boolean =>
    [...taken, ...hits].some((hit) => hit.span !== undefined && from < hit.span[1] && to > hit.span[0]);
  for (const found of findPlaces(ctx.masked)) {
    const place = found.item;
    const end = found.index + found.raw.length;
    if (overlaps(found.index, end)) continue;
    if ([...taken, ...hits].some((hit) => normalizeText(hit.idea.title) === normalizeText(place.name))) continue;
    const meal = MEAL_TAIL_RE.exec(ctx.text.slice(end));
    const quote = ctx.text.slice(found.index, end + (meal ? meal[0].length : 0));
    const clause = clauseAt(ctx.clauses, found.index);
    const { category, reason } = categorize({ place, clause: clause?.text, text: ctx.masked });
    hits.push({
      idea: {
        title: place.name,
        category,
        categoryReason: reason,
        ...placeFields(place),
        price: freePrice(place),
        location: locationOf(place.area),
        links: [mapsLink(mapsQueryOf(place))],
        quote,
        readable: true,
        tags: [...(place.tags ?? [])].slice(0, 3),
      },
      span: [found.index, end],
    });
  }
  return hits;
}
