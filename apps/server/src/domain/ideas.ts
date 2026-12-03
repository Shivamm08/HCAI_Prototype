// The ideas organizer (SPEC 3.5 and 7.1 step 4): dedupe by link or title,
// manual adds through the same extraction, edits that become "Verified", votes,
// statuses, deletes that the organizer never undoes, a short Undo for every change,
// and diet warnings on food ideas.
import {
  IDEA_CATEGORY_INFO,
  normalizeText,
  plural,
  type Detail,
  type ExternalLink,
  type ID,
  type Idea,
  type IdeaCategory,
  type IdeaPatch,
  type IdeaWarning,
  type MemberId,
  type MessageChip,
  type SourceRef,
  type Wish,
} from '@fairvoyage/shared';
import { getAI, tripContextOf } from '../ai';
import { guardExtraction } from '../ai/guard';
import type { DetailCandidate, Engine, IdeaCandidate } from '../ai/types';
import { conflict } from '../http';
import { store, type TripState } from '../store';
import { postAIMessage, recordActivity } from './activity';
import { recheck } from './conflicts';

// ---------- dedupe keys ----------

/** Query parameters that only track the click and do not change the page a link opens. */
const TRACKING_PARAM = /^(utm_\w+|fbclid|gclid|igsh|igshid|si|ref|ref_src|mc_\w+|aid|label|sid)$/i;

/** Titles too generic to identify a place ("Searchresults" from a booking.com search link). */
const GENERIC_TITLES = new Set([
  'search', 'searchresults', 'results', 'index', 'home', 'page', 'link', 'website', 'maps', 'map', 'place',
  'hotel', 'hotels', 'hostel', 'hostels', 'restaurant', 'dinner', 'lunch', 'breakfast', 'tickets', 'tour',
  'reel', 'video', 'photo', 'image', 'screenshot', 'idea',
]);

function decodeSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** "https://www.booking.com/x.html?ss=Gion%20ryokan&aid=1#top" → "booking.com/x.html?ss=gion ryokan". */
export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    const host = url.hostname.toLowerCase().replace(/^(?:www|m)\./, '');
    const pathname = decodeSafe(url.pathname).toLowerCase().replace(/\/+$/, '');
    const params = [...url.searchParams.entries()]
      .filter(([key]) => !TRACKING_PARAM.test(key))
      .map(([key, value]) => `${key.toLowerCase()}=${normalizeText(value)}`)
      .sort();
    return `${host}${pathname}${params.length > 0 ? `?${params.join('&')}` : ''}`;
  } catch {
    return normalizeText(trimmed).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#]+$/, '');
  }
}

/** "Nara deer park & Tōdai-ji" → "nara deer park and todai ji": no accents, no punctuation. */
export function titleKey(title: string): string {
  return normalizeText(title)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

interface KeySource {
  title: string;
  links: { url: string }[];
  url?: string;
  readable?: boolean;
  messageId?: ID;
}

/** Dedupe keys: normalized links and a specific title; unreadable files are keyed by message and file name. */
export function ideaKeys(idea: KeySource): string[] {
  if (idea.readable === false) return [`file:${idea.messageId ?? ''}:${titleKey(idea.title)}`];
  const keys = new Set<string>();
  const title = titleKey(idea.title);
  if (title.length >= 3 && !GENERIC_TITLES.has(title)) keys.add(`title:${title}`);
  for (const link of idea.links) keys.add(`url:${normalizeUrl(link.url)}`);
  if (idea.url) keys.add(`url:${normalizeUrl(idea.url)}`);
  return [...keys];
}

const keysOfIdea = (idea: Idea): string[] =>
  ideaKeys({ title: idea.title, links: idea.links, url: idea.source.url, readable: idea.readable, messageId: idea.source.messageId });

const STOP_WORDS = new Set(['the', 'and', 'for', 'with', 'from', 'day', 'trip']);

/** Meaningful words of a title: "Viewpoint walk in Alfama" → viewpoint, walk, alfama. */
function titleWords(title: string): string[] {
  return titleKey(title)
    .split(' ')
    .filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

/** True when every meaningful word of the shorter title appears in the longer one. */
function sameWords(a: string, b: string): boolean {
  const [shorter, longer] = [titleWords(a), titleWords(b)].sort((x, y) => x.length - y.length) as [string[], string[]];
  return shorter.length > 0 && shorter.every((word) => longer.includes(word));
}

/** An existing idea for the same link, title or file (or a similarly worded title from the same message). */
export function findDuplicateIdea(tripId: ID, candidate: IdeaCandidate, messageId?: ID): Idea | undefined {
  const wanted = new Set(ideaKeys({ ...candidate, messageId }));
  return store.listIdeas(tripId).find((idea) => {
    if (keysOfIdea(idea).some((key) => wanted.has(key))) return true;
    if (!messageId || idea.source.messageId !== messageId || idea.category !== candidate.category) return false;
    return sameWords(idea.title, candidate.title);
  });
}

// ---------- diet warnings (SPEC 7.2: food versus diet is a warning on the card, not a conflict) ----------

type DietName = 'vegetarian' | 'vegan' | 'pescatarian' | 'halal' | 'kosher' | 'gluten-free';

interface DietRule {
  pattern: RegExp;
  reason: (word: string) => string;
  notFor: readonly DietName[];
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Conservative keyword rules. Every warning is "Estimated" and asks people to check the menu. */
const DIET_RULES: readonly DietRule[] = [
  {
    pattern: /\b(ramen|tonkotsu)\b/i,
    reason: () => 'Ramen broth is often pork-based',
    notFor: ['vegetarian', 'vegan', 'pescatarian', 'halal', 'kosher'],
  },
  {
    pattern: /\b(pork|tonkatsu|bacon|ham|jam[oó]n|chorizo|chashu|bifana|leit[aã]o|sausages?)\b/i,
    reason: (word) => `${capitalize(word)} is pork`,
    notFor: ['vegetarian', 'vegan', 'pescatarian', 'halal', 'kosher'],
  },
  {
    pattern: /\b(yakitori|yakiniku|bbq|barbecue|steak(?:house)?|burgers?|wagyu|beef|chicken|kebabs?|churrasco|prego|gyudon|sukiyaki)\b/i,
    reason: (word) => `${capitalize(word)} is usually meat`,
    notFor: ['vegetarian', 'vegan', 'pescatarian'],
  },
  {
    pattern: /\b(sushi|sashimi|seafood|fish|takoyaki|tuna|sardines?|bacalhau|unagi)\b/i,
    reason: (word) => `${capitalize(word)} is usually fish or seafood`,
    notFor: ['vegetarian', 'vegan'],
  },
  {
    pattern: /\b(shellfish|shrimps?|prawns?|clams?|oysters?|octopus|squid|crab|lobster)\b/i,
    reason: (word) => `${capitalize(word)} is shellfish`,
    notFor: ['vegetarian', 'vegan', 'kosher'],
  },
  {
    pattern: /\b(cheese|gelato|ice cream|custard|past[eé]is|dairy|butter)\b/i,
    reason: (word) => `${capitalize(word)} usually has dairy or eggs`,
    notFor: ['vegan'],
  },
  {
    pattern: /\b(izakaya|sake|wine|beer|cocktails?|pub)\b/i,
    reason: (word) => `It is mainly about drinks ('${word}')`,
    notFor: ['halal'],
  },
  {
    pattern: /\b(ramen|udon|soba|tempura|gyoza|bakery|pastr(?:y|ies)|pizza|pasta|bread)\b/i,
    reason: (word) => `${capitalize(word)} usually has wheat`,
    notFor: ['gluten-free'],
  },
];

/** Words that say a place suits the diet ("It's all vegetarian", "shojin ryori"). */
const DIET_FRIENDLY: Record<DietName, RegExp> = {
  vegetarian: /\b(vegetarian|veggie|vegan|plant[- ]based|shojin)\b/i,
  vegan: /\b(vegan|plant[- ]based|shojin)\b/i,
  pescatarian: /\b(vegetarian|veggie|vegan|pescatarian|plant[- ]based|shojin)\b/i,
  halal: /\bhalal\b/i,
  kosher: /\bkosher\b/i,
  'gluten-free': /\bgluten[- ]free\b/i,
};

/** The diet a wish asks for, when the rules know it. */
function dietOf(wish: Pick<Wish, 'label' | 'value'>): DietName | undefined {
  const text = normalizeText(wish.value?.diet ?? wish.label);
  if (/gluten/.test(text)) return 'gluten-free';
  return (['vegan', 'pescatarian', 'vegetarian', 'halal', 'kosher'] as const).find((diet) => text.includes(diet));
}

/** Diet wishes that still count: not dismissed, and their owner is still in the trip. */
function dietWishesOf(state: TripState): Wish[] {
  return state.wishes.filter((wish) => wish.type === 'diet' && wish.status !== 'dismissed' && state.trip.memberIds.includes(wish.memberId));
}

/** Food ideas, and anything with a food word in its title ("Shibuya food walk"). */
function dietCheckApplies(idea: Pick<Idea, 'readable' | 'category' | 'title'>): boolean {
  return idea.readable && (idea.category === 'food' || /\b(food|dinner|lunch|breakfast|brunch|tasting)\b/i.test(idea.title));
}

/** The idea's own words: its title, the quote it came from, its tags and the caption of its link. */
function dietTextOf(idea: Idea, state: TripState): string {
  const message = idea.source.messageId ? state.messages.find((item) => item.id === idea.source.messageId) : undefined;
  const caption = message?.link && message.link.url === idea.source.url ? message.link.caption ?? '' : '';
  return [idea.title, idea.source.quote ?? '', idea.tags.join(' '), caption].join(' · ');
}

/** Warnings for the given diet wishes ("Sushi is usually fish or seafood; may not suit Mia's vegetarian diet. Check the menu."). */
function dietWarnings(text: string, wishes: readonly Wish[]): IdeaWarning[] {
  const warnings: IdeaWarning[] = [];
  for (const wish of wishes) {
    const diet = dietOf(wish);
    if (!diet || DIET_FRIENDLY[diet].test(text)) continue;
    const rule = DIET_RULES.find((candidate) => candidate.notFor.includes(diet) && candidate.pattern.test(text));
    const word = rule?.pattern.exec(text)?.[1];
    if (!rule || !word) continue;
    warnings.push({
      text: `${rule.reason(word.toLowerCase())}; may not suit ${store.memberName(wish.memberId)}'s ${diet} diet. Check the menu.`,
      certainty: 'estimated',
      aboutMemberId: wish.memberId,
    });
  }
  return warnings;
}

/** Diet warnings the idea should carry for wishes it has no warning about yet. */
function missingDietWarnings(idea: Idea, state: TripState, wishes: readonly Wish[]): IdeaWarning[] {
  if (!dietCheckApplies(idea)) return [];
  const covered = new Set(idea.warnings.map((warning) => warning.aboutMemberId).filter(Boolean));
  return dietWarnings(
    dietTextOf(idea, state),
    wishes.filter((wish) => !covered.has(wish.memberId)),
  );
}

/**
 * Stores warnings for group-visible diet wishes on the trip's food ideas (the plan copies them
 * into item notes). Private diets are never written into stored text; ideaFor() adds them for
 * their owner only. Returns how many warnings were added.
 */
export function refreshDietWarnings(tripId: ID, ideaIds?: readonly ID[]): number {
  const state = store.requireTripState(tripId);
  const wishes = dietWishesOf(state).filter((wish) => wish.visibility === 'group');
  let added = 0;
  for (const idea of state.ideas) {
    if (ideaIds && !ideaIds.includes(idea.id)) continue;
    const missing = missingDietWarnings(idea, state, wishes);
    if (missing.length === 0) continue;
    idea.warnings = [...idea.warnings, ...missing];
    added += missing.length;
  }
  if (added > 0) store.markDirty();
  return added;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What a persona sees of an idea. Warnings follow the current diet wishes, a warning about
 * someone's private diet only says "private limit", and warnings about the viewer say "your".
 */
export function ideaFor(idea: Idea, state: TripState, viewerId: MemberId): Idea {
  const copy = structuredClone(idea);
  const diets = dietWishesOf(state);
  const hidden = new Set(diets.filter((wish) => wish.visibility === 'private' && wish.memberId !== viewerId).map((wish) => wish.memberId));
  const warnings = [...idea.warnings, ...missingDietWarnings(idea, state, diets)];
  copy.warnings = warnings.map((warning) => {
    const about = warning.aboutMemberId;
    if (!about) return { ...warning };
    const name = store.memberName(about);
    if (hidden.has(about)) return { text: `May not suit ${name}'s private limit. Check the menu.`, certainty: warning.certainty, aboutMemberId: about };
    if (about !== viewerId) return { ...warning };
    return { ...warning, text: warning.text.replace(new RegExp(`\\b${escapeRegExp(name)}['’]s\\b`, 'g'), 'your') };
  });
  return copy;
}

// ---------- Undo (SPEC principle 7: every change can be undone for a few seconds) ----------

interface RemovedChip {
  messageId: ID;
  index: number;
  chip: MessageChip;
}

type UndoEntry = { state: TripState; at: number } & (
  | { kind: 'update'; before: Partial<Idea>; after: Partial<Idea> }
  | { kind: 'delete'; idea: Idea; chips: RemovedChip[]; keys: string[] }
  | { kind: 'create'; messageId?: ID }
);

/** Long enough for the 6 s Undo toast, short enough that old changes are not undone by surprise. */
const UNDO_WINDOW_MS = 2 * 60_000;
const undoEntries = new Map<string, UndoEntry>();
const undoKey = (tripId: ID, ideaId: ID, actorId: MemberId): string => `${tripId}\u0000${ideaId}\u0000${actorId}`;

function rememberUndo(tripId: ID, ideaId: ID, actorId: MemberId, entry: UndoEntry): void {
  const now = Date.now();
  for (const [key, old] of undoEntries) if (now - old.at > UNDO_WINDOW_MS) undoEntries.delete(key);
  undoEntries.set(undoKey(tripId, ideaId, actorId), entry);
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Keeps the chips under chat messages in step with the idea's title. */
function syncChipLabels(tripId: ID, idea: Idea): void {
  const label = idea.readable ? idea.title : 'Screenshot to check';
  for (const message of store.listMessages(tripId)) {
    if (!message.chips?.some((chip) => chip.refId === idea.id && chip.label !== label)) continue;
    message.chips = message.chips.map((chip) => (chip.refId === idea.id ? { ...chip, label } : chip));
    store.markDirty();
  }
}

// ---------- organizer upserts ----------

function toDetail<T>(candidate: DetailCandidate<T> | undefined): Detail<T> {
  if (!candidate || candidate.value === undefined || candidate.status === 'notFound') return { status: 'notFound' };
  return { value: candidate.value, status: candidate.status, ...(candidate.quote ? { sourceQuote: candidate.quote } : {}) };
}

export interface IdeaUpsertContext {
  messageId?: ID;
  sharedBy: MemberId | 'fairvoyage';
  sourceKind?: SourceRef['kind'];
  engine: Engine;
  at?: string;
}

interface CreateContext extends Omit<IdeaUpsertContext, 'engine'> {
  quote: string;
  /** Missing when no extraction was involved (a plain manual add). */
  engine?: Engine;
}

function createIdea(tripId: ID, candidate: IdeaCandidate, context: CreateContext): Idea {
  const idea = store.addIdea(tripId, {
    title: candidate.title,
    category: candidate.category,
    categoryReason: candidate.categoryReason,
    ...(candidate.city ? { city: candidate.city } : {}),
    ...(candidate.area ? { area: candidate.area } : {}),
    price: toDetail(candidate.price),
    hours: toDetail(candidate.hours),
    location: toDetail(candidate.location),
    links: candidate.links,
    sharedBy: context.sharedBy,
    source: {
      kind: context.sourceKind ?? 'chat',
      ...(context.messageId ? { messageId: context.messageId } : {}),
      quote: context.quote,
      ...(candidate.url ? { url: candidate.url } : {}),
      ...(context.engine ? { engine: context.engine } : {}),
    },
    status: 'new',
    votes: [],
    readable: candidate.readable,
    warnings: candidate.warnings ?? [],
    tags: candidate.tags ?? [],
    ...(context.at ? { createdAt: context.at } : {}),
  });
  refreshDietWarnings(tripId, [idea.id]);
  return idea;
}

/** Stores an idea the organizer found, unless it exists already or someone deleted it before. */
export function upsertIdeaFromCandidate(
  tripId: ID,
  candidate: IdeaCandidate,
  context: IdeaUpsertContext,
): { idea: Idea; created: boolean } | undefined {
  const duplicate = findDuplicateIdea(tripId, candidate, context.messageId);
  if (duplicate) return { idea: duplicate, created: false };
  const deleted = store.requireTripState(tripId).deletedIdeaKeys;
  if (ideaKeys({ ...candidate, messageId: context.messageId }).some((key) => deleted.includes(key))) return undefined;
  const message = context.messageId ? store.getMessage(tripId, context.messageId) : undefined;
  const sourceKind = context.sourceKind ?? (message?.source === 'import' ? 'import' : 'chat');
  return { idea: createIdea(tripId, candidate, { ...context, sourceKind, quote: candidate.quote }), created: true };
}

// ---------- manual adds ("Add idea") ----------

const mapsSearch = (query: string): ExternalLink => ({
  label: 'Maps',
  url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
  kind: 'maps',
});

/** An idea from the person's own words when the extraction found nothing: no invented details. */
function plainCandidate(text: string, reason: string): IdeaCandidate {
  // A pasted link, alone or with a few words ("https://… cheap hotel"): the words name the
  // idea, or else the site does, and the link stays as a Website button.
  const link = /https?:\/\/\S+/i.exec(text)?.[0];
  if (link) {
    let host = link;
    try {
      host = new URL(link).hostname.replace(/^www\./, '');
    } catch {
      // keep the link as the name
    }
    const words = text.replace(link, ' ').replace(/\s+/g, ' ').trim();
    const title = words ? capitalize(words.slice(0, 80)) : host;
    return { title, category: 'other', categoryReason: reason, links: [{ label: 'Website', url: link, kind: 'website' }], url: link, quote: text, readable: true };
  }
  const title = capitalize(text.slice(0, 80));
  return { title, category: 'other', categoryReason: reason, links: [mapsSearch(title)], quote: text, readable: true };
}

export interface AddIdeaResult {
  idea: Idea;
  /** false when the link or name was already an idea (the existing one is returned). */
  created: boolean;
}

/** "Add idea": a pasted link or a typed name, run through the same extraction as chat messages. */
export async function addIdeaFromText(tripId: ID, actorId: MemberId, rawText: string): Promise<AddIdeaResult> {
  const state = store.requireTripState(tripId);
  const text = rawText.trim().replace(/\s+/g, ' ');
  const name = store.memberName(actorId);
  const aiAllowed = getAI().mode !== 'off' && store.getProfile(actorId).permissions.aiProcessing;

  let candidate: IdeaCandidate | undefined;
  let engine: Engine | undefined;
  if (aiAllowed) {
    const message = { id: `manual-${actorId}`, authorId: actorId, text, at: store.now() };
    const extracted = guardExtraction(await getAI().extractFromMessage({ message, trip: tripContextOf(state) }), message);
    candidate = extracted.ideas.find((idea) => idea.readable);
    if (candidate) engine = extracted.engine;
  }
  candidate ??= plainCandidate(
    text,
    aiAllowed ? `Other · added by ${name}. FairVoyage could not tell what it is yet, so pick a category.` : `Other · added by ${name}. AI is off, so pick a category.`,
  );

  const duplicate = findDuplicateIdea(tripId, candidate);
  if (duplicate) return { idea: duplicate, created: false };

  // Adding by hand brings back something that was skipped before.
  const keys = ideaKeys(candidate);
  state.deletedIdeaKeys = state.deletedIdeaKeys.filter((key) => !keys.includes(key));

  const idea = createIdea(tripId, candidate, { sharedBy: actorId, sourceKind: 'manual', quote: text, ...(engine ? { engine } : {}) });
  recordActivity(tripId, 'idea', `${name} added ${idea.title}`, { refId: idea.id, actorId });
  // The group sees it in the chat, where it lives (SPEC principle 1).
  const message = postAIMessage(tripId, `${name} added an idea: ${idea.title} · ${IDEA_CATEGORY_INFO[idea.category].singular}`, {
    label: 'Open idea',
    to: `/trips/${tripId}/ideas?idea=${idea.id}`,
  });
  rememberUndo(tripId, idea.id, actorId, { kind: 'create', messageId: message.id, state, at: Date.now() });
  return { idea, created: true };
}

// ---------- edits, votes, statuses, deletes ----------

/**
 * Edits from the idea sheet. Edited details become "Verified" by the person who edited them,
 * `null` clears a detail back to "Not found", and a title on an unreadable screenshot makes it
 * a normal idea. The change can be undone with undoIdeaChange().
 */
export function updateIdea(tripId: ID, ideaId: ID, actorId: MemberId, patch: IdeaPatch): Idea {
  const state = store.requireTripState(tripId);
  const idea = store.requireIdea(tripId, ideaId);
  const name = store.memberName(actorId);
  const next: Partial<Idea> = {};
  if (patch.status && patch.status !== idea.status) next.status = patch.status;
  const category: IdeaCategory = patch.category ?? idea.category;
  if (patch.category && patch.category !== idea.category) {
    next.category = patch.category;
    next.categoryReason = `${IDEA_CATEGORY_INFO[patch.category].singular} · moved here by ${name} (was ${IDEA_CATEGORY_INFO[idea.category].singular})`;
  }
  if (patch.title !== undefined && patch.title.trim() !== '' && (patch.title.trim() !== idea.title || !idea.readable)) {
    next.title = patch.title.trim();
    if (!idea.readable) {
      // Someone typed in what the unreadable screenshot shows: it is a normal idea now.
      next.readable = true;
      next.categoryReason = `${IDEA_CATEGORY_INFO[category].singular} · added by hand by ${name} from ${idea.title}`;
    }
  }
  if (patch.city !== undefined && (patch.city.trim() || undefined) !== idea.city) next.city = patch.city.trim() || undefined;
  if (patch.area !== undefined && (patch.area.trim() || undefined) !== idea.area) next.area = patch.area.trim() || undefined;
  const verified = <T>(value: T | null): Detail<T> => (value === null ? { status: 'notFound' } : { value, status: 'verified', verifiedBy: actorId });
  if (patch.price !== undefined) next.price = verified(patch.price);
  if (patch.hours !== undefined) next.hours = verified(patch.hours === null ? null : patch.hours.trim());
  if (patch.location !== undefined) next.location = verified(patch.location === null ? null : patch.location.trim());

  const keys = Object.keys(next) as (keyof Idea)[];
  if (keys.length === 0) return idea;
  const before = Object.fromEntries(keys.map((key) => [key, structuredClone(idea[key])])) as Partial<Idea>;
  const updated = store.updateIdea(tripId, ideaId, next);
  if (next.title !== undefined || next.readable !== undefined) syncChipLabels(tripId, updated);
  if (next.category !== undefined || next.title !== undefined) refreshDietWarnings(tripId, [ideaId]);
  rememberUndo(tripId, ideaId, actorId, { kind: 'update', before, after: structuredClone(next), state, at: Date.now() });
  return updated;
}

/** Thumbs-up for the persona (on) or takes it back (off). Votes keep their order. */
export function voteIdea(tripId: ID, ideaId: ID, actorId: MemberId, on: boolean): Idea {
  const idea = store.requireIdea(tripId, ideaId);
  if (idea.votes.includes(actorId) === on) return idea;
  const votes = idea.votes.filter((id) => id !== actorId);
  if (on) votes.push(actorId);
  return store.updateIdea(tripId, ideaId, { votes });
}

/**
 * Removes an idea ("Skip" on an unreadable screenshot). Its keys are remembered so the organizer
 * never brings it back on "Sync now", and its chips leave the chat. With an actor it can be undone.
 */
export function deleteIdea(tripId: ID, ideaId: ID, actorId?: MemberId, options: { remember?: boolean } = {}): void {
  const state = store.requireTripState(tripId);
  const idea = store.requireIdea(tripId, ideaId);
  const keys = options.remember === false ? [] : keysOfIdea(idea).filter((key) => !state.deletedIdeaKeys.includes(key));
  const chips: RemovedChip[] = [];
  for (const message of state.messages) {
    const index = message.chips?.findIndex((chip) => chip.refId === ideaId) ?? -1;
    if (index < 0 || !message.chips) continue;
    chips.push({ messageId: message.id, index, chip: message.chips[index]! });
    message.chips = message.chips.filter((chip) => chip.refId !== ideaId);
  }
  store.removeIdea(tripId, ideaId, keys);
  if (actorId) rememberUndo(tripId, ideaId, actorId, { kind: 'delete', idea: structuredClone(idea), chips, keys, state, at: Date.now() });
  store.markDirty();
}

export interface UndoResult {
  /** The idea after the undo; missing when undoing an add removed it. */
  idea?: Idea;
  undone: 'update' | 'delete' | 'create';
}

/**
 * Takes back the persona's last change to an idea: an edit (only the fields nobody changed
 * since), a skip (the idea, its chips and the organizer's memory of it come back) or an add.
 */
export function undoIdeaChange(tripId: ID, ideaId: ID, actorId: MemberId): UndoResult {
  const state = store.requireTripState(tripId);
  const key = undoKey(tripId, ideaId, actorId);
  const entry = undoEntries.get(key);
  undoEntries.delete(key);
  if (!entry || entry.state !== state || Date.now() - entry.at > UNDO_WINDOW_MS) {
    throw conflict('There is nothing to undo for this idea any more.', 'nothing_to_undo');
  }

  if (entry.kind === 'update') {
    const idea = store.requireIdea(tripId, ideaId);
    const restore: Partial<Idea> = {};
    for (const field of Object.keys(entry.before) as (keyof Idea)[]) {
      if (sameValue(idea[field], entry.after[field])) Object.assign(restore, { [field]: entry.before[field] });
    }
    const updated = Object.keys(restore).length > 0 ? store.updateIdea(tripId, ideaId, restore) : idea;
    syncChipLabels(tripId, updated);
    return { idea: updated, undone: 'update' };
  }

  if (entry.kind === 'delete') {
    const existing = store.getIdea(tripId, ideaId);
    if (existing) return { idea: existing, undone: 'delete' };
    const idea = structuredClone(entry.idea);
    state.ideas.push(idea);
    state.deletedIdeaKeys = state.deletedIdeaKeys.filter((item) => !entry.keys.includes(item));
    for (const removed of entry.chips) {
      const message = store.getMessage(tripId, removed.messageId);
      if (!message || message.chips?.some((chip) => chip.refId === ideaId)) continue;
      const chips = [...(message.chips ?? [])];
      chips.splice(Math.min(removed.index, chips.length), 0, removed.chip);
      message.chips = chips;
    }
    store.markDirty();
    return { idea, undone: 'delete' };
  }

  if (store.getIdea(tripId, ideaId)) deleteIdea(tripId, ideaId, undefined, { remember: false });
  if (entry.messageId && store.getMessage(tripId, entry.messageId)) store.removeMessage(tripId, entry.messageId);
  return { undone: 'create' };
}

// ---------- conflicts after an idea changed ----------

/**
 * Re-runs conflict detection (a stay's price or status can start or end "Budget vs. Ryokan")
 * and, unless this is an Undo, tells the chat about new conflicts as the organizer does.
 */
export async function recheckConflicts(tripId: ID, options: { announce?: boolean } = {}): Promise<{ created: string[]; removed: string[] }> {
  const { created, removed } = await recheck(tripId);
  if (created.length > 0 && options.announce !== false) {
    const detail = created.length === 1 ? `: ${created[0]!.title}` : '';
    postAIMessage(tripId, `${plural(created.length, 'thing')} to sort out${detail}`, {
      label: 'Work it out together',
      to: `/trips/${tripId}/decide`,
    });
  }
  return { created: created.map((item) => item.title), removed };
}
