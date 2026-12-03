// Categories with a reason people can read (SPEC 7.1 step 4 and 8.1):
// "Stay · booking.com link and the word 'ryokan'", "Food · a known market in Kyoto and
// the word 'lunch'". The rules look at the link first, then at a known place, then at
// the words of the idea itself, and say "Other" when nothing is clear.

import { IDEA_CATEGORY_INFO, type IdeaCategory } from '@fairvoyage/shared';
import { GLOSSES, whereOf, type Area, type Place } from './gazetteer';

// ---------- word lists ----------

interface WordList {
  category: IdeaCategory;
  pattern: RegExp;
}

/** Words that name a kind of thing, most specific first inside each list. */
const WORD_LISTS: WordList[] = [
  {
    category: 'stay',
    pattern:
      /(?<![\p{L}\p{N}])(?:ryokans?|hotels?|hostels?|apartments?|flats?|guest\s?houses?|guesthouses?|resorts?|machiya|inns?|b&bs?|airbnbs?|villas?|cabins?|cottages?|campsites?|camping|bungalows?|homestays?|capsule\s+hotels?)(?![\p{L}\p{N}])/giu,
  },
  {
    category: 'transport',
    pattern:
      /(?<![\p{L}\p{N}])(?:shinkansen|bullet\s+train|jr\s+pass|rail\s+pass|interrail|trains?|bus(?:es)?|coach|flights?|ferr(?:y|ies)|car\s+rental|rental\s+cars?|hire\s+car|4x4|campervan|taxi|airport\s+transfer)(?![\p{L}\p{N}])/giu,
  },
  {
    category: 'activity',
    pattern:
      /(?<![\p{L}\p{N}])(?:food\s+walk|walking\s+tour|boat\s+tour|boat\s+trip|glacier\s+hike|wine\s+tasting|cooking\s+class|sunset\s+cruise|tours?|tickets?|class(?:es)?|lessons?|workshops?|cruises?|kayak(?:ing)?|hikes?|hiking|snorkel(?:l?ing)?|surf(?:ing)?|diving|concerts?|flamenco|karaoke|spa|hot\s+springs?|onsen|tasting|boat)(?![\p{L}\p{N}])/giu,
  },
  {
    category: 'sight',
    pattern:
      /(?<![\p{L}\p{N}])(?:viewpoint\s+walk|viewpoints?|miradouro|lookout|shrines?|temples?|taisha|parks?|caves?|museums?|castles?|palaces?|cathedrals?|monaster(?:y|ies)|gardens?|towers?|bridges?|beach(?:es)?|waterfalls?|glaciers?|lagoons?|old\s+town|churche?s?|plaza|squares?|ruins|neighbou?rhoods?)(?![\p{L}\p{N}])/giu,
  },
  {
    category: 'food',
    pattern:
      /(?<![\p{L}\p{N}])(?:street\s+food|food(?!\s+walk)|ramen|sushi|tapas|pintxos|markets?|dinner|lunch|breakfast|brunch|caf[eé]s?|coffee|restaurants?|bars?|bakery|izakaya|past[eé]is|seafood|pizza|yakitori|tempura|francesinha|hot\s+dogs?|tasting\s+menu|soup)(?![\p{L}\p{N}])/giu,
  },
];

/** Words shown with their usual capitals in reasons ("the word 'Shinkansen'"). */
const DISPLAY: Record<string, string> = {
  shinkansen: 'Shinkansen',
  'jr pass': 'JR Pass',
  'rail pass': 'rail pass',
  'b&b': 'B&B',
  airbnb: 'Airbnb',
  '4x4': '4x4',
};

const display = (raw: string): string => {
  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  return DISPLAY[lower] ?? lower;
};

export interface WordMatch {
  category: IdeaCategory;
  /** As shown in a reason. */
  word: string;
  /** As written. */
  raw: string;
  index: number;
}

/** Every category word in a text, in order (each match once). */
export function categoryWords(text: string | undefined, only?: IdeaCategory): WordMatch[] {
  if (!text) return [];
  const found: WordMatch[] = [];
  for (const list of WORD_LISTS) {
    if (only && list.category !== only) continue;
    for (const match of text.matchAll(list.pattern)) {
      found.push({ category: list.category, word: display(match[0]), raw: match[0], index: match.index ?? 0 });
    }
  }
  return found.sort((a, b) => a.index - b.index);
}

/** The first category (in list order) with a word in the text. */
function firstCategory(text: string | undefined): IdeaCategory | undefined {
  if (!text) return undefined;
  for (const list of WORD_LISTS) {
    list.pattern.lastIndex = 0;
    if (list.pattern.test(text)) {
      list.pattern.lastIndex = 0;
      return list.category;
    }
  }
  return undefined;
}

/** "the word 'x'", "the words 'food walk'" or "the words 'a' and 'b'". */
export function wordsPhrase(words: readonly string[]): string {
  const [first, second] = words;
  if (!first) return '';
  if (second) return `the words '${first}' and '${second}'`;
  return /\s/.test(first) ? `the words '${first}'` : `the word '${first}'`;
}

// ---------- links ----------

export const STAY_SITES = /booking\.com|hostelworld|airbnb|agoda|hotels\.com|expedia|vrbo|trivago/i;
export const SOCIAL_SITES = /instagram|tiktok|youtube|youtu\.be|facebook|pinterest/i;
export const MAPS_SITES = /google\.[a-z.]+\/maps|maps\.google|goo\.gl\/maps|maps\.app\.goo\.gl|maps\.apple\.com|google\.com\/maps/i;
export const TICKET_SITES = /teamlab\.art|getyourguide|viator|tiqets|klook|ticketmaster|eventbrite|bluelagoon\.(?:com|is)|civitatis/i;
export const TRANSPORT_SITES = /rentalcars|europcar|hertz|sixt|avis|omio|trainline|rome2rio|flixbus|alsa\.|cp\.pt|renfe|skyscanner|ryanair|easyjet|jrpass|japan-?rail|smartevo|klook\.com\/.*(?:rail|train)/i;

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** "Instagram reel", "TikTok video": how a social link is called in reasons. */
export function socialLabel(where: string): string {
  if (/tiktok/i.test(where)) return 'TikTok video';
  if (/youtube|youtu\.be/i.test(where)) return 'YouTube video';
  if (/pinterest/i.test(where)) return 'Pinterest pin';
  if (/facebook/i.test(where)) return 'Facebook post';
  if (/instagram\.com\/p\//i.test(where)) return 'Instagram post';
  return 'Instagram reel';
}

// ---------- glosses ----------

const GLOSS_CATEGORY: Record<string, IdeaCategory> = {
  shrine: 'sight',
  temple: 'sight',
  viewpoint: 'sight',
  beach: 'sight',
  waterfall: 'sight',
  'Japanese inn': 'stay',
  townhouse: 'stay',
  'hot spring': 'activity',
};

interface Gloss {
  raw: string;
  meaning: string;
  category: IdeaCategory;
}

/** A non-English kind word ("Taisha", "Miradouro"), as written, with what it means. */
function findGloss(text: string | undefined): Gloss | undefined {
  if (!text) return undefined;
  for (const [word, meaning] of Object.entries(GLOSSES)) {
    // "-dera" and "-ji" are suffixes ("Kiyomizu-dera"); the rest are whole words.
    const pattern = word === 'dera' || word === 'ji' ? new RegExp(`-(${word})(?![\\p{L}])`, 'iu') : new RegExp(`(?<![\\p{L}])(${word})(?![\\p{L}])`, 'iu');
    const match = pattern.exec(text);
    const category = GLOSS_CATEGORY[meaning];
    if (match && category) return { raw: match[1]!, meaning, category };
  }
  return undefined;
}

const article = (noun: string): string => (/^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`);

// ---------- categorize ----------

export interface CategoryInput {
  /** The link the idea comes from, if any. */
  url?: string;
  site?: string;
  /** The idea's title, after cleaning ("Benagil cave boat tour"). */
  title?: string;
  /** A social post's caption. */
  caption?: string;
  /** The words of the message about this idea ("Ichiran ramen is a must"). */
  clause?: string;
  /** The rest of the message, links removed. */
  text?: string;
  /** A known place the idea is (not just mentions). */
  place?: Place;
  /** A known area the idea is in, for Maps links without other clues. */
  area?: Area;
}

export interface CategoryResult {
  category: IdeaCategory;
  reason: string;
}

const singular = (category: IdeaCategory): string => IDEA_CATEGORY_INFO[category].singular;

function result(category: IdeaCategory, clue: string): CategoryResult {
  return { category, reason: `${singular(category)} · ${clue}` };
}

/** Category words of one kind across texts, in the order given, without repeats. */
function collect(texts: readonly (string | undefined)[], category: IdeaCategory, limit = 2): string[] {
  const words: string[] = [];
  for (const text of texts) {
    for (const match of categoryWords(text, category)) {
      if (!words.includes(match.word)) words.push(match.word);
      if (words.length >= limit) return words;
    }
  }
  return words;
}

/** The category of the first text (in order) that has a category word, with up to two of its words. */
function byWords(texts: readonly (string | undefined)[]): { category: IdeaCategory; words: string[] } | undefined {
  for (const text of texts) {
    const category = firstCategory(text);
    if (category) return { category, words: collect(texts, category) };
  }
  return undefined;
}

/** A known place's own reason: "a known market in Kyoto and the word 'lunch'". */
function placeReason(place: Place, texts: readonly (string | undefined)[]): CategoryResult {
  const others = texts.map((text) => (text ? text.replace(place.match, ' ') : text));
  const extra = collect(others, place.category, 1).filter((word) => !place.name.toLowerCase().includes(word));
  const clue = `a known ${place.kind} in ${whereOf(place)}${extra.length > 0 ? ` and ${wordsPhrase(extra)}` : ''}`;
  return result(place.category, clue);
}

/** Picks a category and says why. Never guesses: without clues the answer is "Other". */
export function categorize(input: CategoryInput): CategoryResult {
  const site = input.site ?? (input.url ? hostOf(input.url) : undefined);
  const where = `${site ?? ''} ${input.url ?? ''}`;
  const own = [input.title, input.caption, input.clause];
  const all = [...own, input.text];

  if (site && STAY_SITES.test(where)) {
    // The sender's own word first ("Found this flat"), then the listing's.
    const words = collect([input.text, input.clause, input.title, input.caption], 'stay', 1);
    return result('stay', `${site} link${words.length > 0 ? ` and ${wordsPhrase(words)}` : ''}`);
  }

  if (site && SOCIAL_SITES.test(where)) {
    const label = socialLabel(where);
    const gloss = findGloss(input.title) ?? findGloss(input.caption) ?? findGloss(input.clause);
    if (gloss) return result(gloss.category, `${label} about ${article(gloss.meaning)} ('${gloss.raw}')`);
    if (input.place) return result(input.place.category, `${label} about ${article(input.place.kind)} in ${whereOf(input.place)}`);
    const found = byWords(all);
    if (found) return result(found.category, `${label} and ${wordsPhrase(found.words)}`);
    return result('other', `${label} without clear clues yet`);
  }

  if (site && MAPS_SITES.test(where)) {
    const food = collect(all, 'food');
    if (food.length > 0) return result('food', `Maps link and ${wordsPhrase(food)}`);
    const found = byWords(own);
    if (found) return result(found.category, wordsPhrase(found.words));
    if (input.place) return result(input.place.category, `Maps link to ${article(input.place.kind)} in ${whereOf(input.place)}`);
    if (input.area) return result('sight', `Maps link to ${input.area.description} in ${input.area.city}`);
    const later = byWords([input.text]);
    if (later) return result(later.category, `Maps link and ${wordsPhrase(later.words)}`);
    return result('sight', 'Maps link to a place');
  }

  if (site) {
    const found = byWords(all);
    const preferred = TICKET_SITES.test(where) ? 'activity' : TRANSPORT_SITES.test(where) ? 'transport' : undefined;
    if (preferred && (!found || found.category !== preferred)) {
      const words = collect(all, preferred);
      if (words.length > 0) return result(preferred, `${site} link and ${wordsPhrase(words)}`);
    }
    if (found) return result(found.category, `${site} link and ${wordsPhrase(found.words)}`);
    if (input.place) return result(input.place.category, `${site} link to ${article(input.place.kind)} in ${whereOf(input.place)}`);
    if (preferred) return result(preferred, `${site} link`);
    return result('other', `${site} link without clear clues yet`);
  }

  if (input.place) return placeReason(input.place, all);
  const found = byWords(all);
  if (found) return result(found.category, wordsPhrase(found.words));
  return result('other', 'no clear clues yet');
}

/** True when the text names a kind of thing (so a short phrase can be an idea). */
export const hasCategoryWord = (text: string): boolean => firstCategory(text) !== undefined;
