// Pure helpers for the ideas organizer (SPEC 3.5): filters with counts, grouping by
// category or by city and area, "New since your last visit", detail texts and the
// source text a quote came from. No React in this file.
import {
  IDEA_CATEGORIES,
  IDEA_CATEGORY_INFO,
  formatMoney,
  normalizeText,
  type Certainty,
  type Detail,
  type Idea,
  type IdeaCategory,
  type IdeaStatus,
  type Message,
  type Money,
} from '@fairvoyage/shared';

// ---------- filters ----------

export type GroupBy = 'category' | 'city';
export type IdeaFilter = 'all' | 'new' | IdeaCategory;

export const GROUP_BY_OPTIONS: readonly { value: GroupBy; label: string }[] = [
  { value: 'category', label: 'Category' },
  { value: 'city', label: 'City / area' },
];

export function isIdeaFilter(value: string | null | undefined): value is IdeaFilter {
  return value === 'all' || value === 'new' || IDEA_CATEGORIES.some((category) => category.id === value);
}

/** Added since the persona's read marker. Same rule as the catch-up digest ("3 new ideas"). */
export function isNewSince(idea: Idea, since: string | undefined): boolean {
  return since !== undefined && idea.readable && idea.createdAt > since;
}

export interface FilterChipModel {
  id: IdeaFilter;
  label: string;
  count: number;
  /** lucide icon name from IDEA_CATEGORY_INFO (categories only). */
  icon?: string;
}

function matchesFilter(idea: Idea, filter: IdeaFilter, isNew: (idea: Idea) => boolean): boolean {
  if (filter === 'all') return true;
  if (filter === 'new') return isNew(idea);
  return idea.category === filter;
}

/** "All 9 · New 3 · Stays 1 · Food 3 …": counts of sorted ideas that are not dropped. Empty ones are left out unless active. */
export function filterChips(ideas: readonly Idea[], active: IdeaFilter, isNew: (idea: Idea) => boolean): FilterChipModel[] {
  const sorted = ideas.filter((idea) => idea.readable && idea.status !== 'dropped');
  const chips: FilterChipModel[] = [{ id: 'all', label: 'All', count: sorted.length }];
  const fresh = sorted.filter(isNew).length;
  if (fresh > 0 || active === 'new') chips.push({ id: 'new', label: 'New', count: fresh });
  for (const category of IDEA_CATEGORIES) {
    const count = sorted.filter((idea) => idea.category === category.id).length;
    if (count > 0 || active === category.id) chips.push({ id: category.id, label: category.label, count, icon: category.icon });
  }
  return chips;
}

export interface IdeaLists {
  /** Readable ideas that are not dropped, after the filter. */
  active: Idea[];
  /** Dropped ideas after the filter (shown folded at the end, so they can be brought back). */
  dropped: Idea[];
  /** Unreadable screenshots: they have no category yet, so they show only under "All". */
  unreadable: Idea[];
}

export function splitIdeas(ideas: readonly Idea[], filter: IdeaFilter, isNew: (idea: Idea) => boolean): IdeaLists {
  const readable = ideas.filter((idea) => idea.readable && matchesFilter(idea, filter, isNew));
  return {
    active: readable.filter((idea) => idea.status !== 'dropped'),
    dropped: readable.filter((idea) => idea.status === 'dropped'),
    unreadable: filter === 'all' ? ideas.filter((idea) => !idea.readable) : [],
  };
}

// ---------- grouping ----------

export interface IdeaCluster {
  key: string;
  /** Area name ("Gion"), "Around Kyoto" for ideas without an area, or undefined when the city has no areas at all. */
  title?: string;
  ideas: Idea[];
}

export interface IdeaGroup {
  key: string;
  title: string;
  /** lucide icon name for category groups. */
  icon?: string;
  count: number;
  clusters: IdeaCluster[];
}

/** Chat order (the order people shared things in), so cards never jump around on a vote. */
const byCreated = (a: Idea, b: Idea): number => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export function groupByCategory(ideas: readonly Idea[]): IdeaGroup[] {
  return IDEA_CATEGORIES.map((category) => {
    const members = ideas.filter((idea) => idea.category === category.id).sort(byCreated);
    return { key: category.id, title: category.label, icon: category.icon, count: members.length, clusters: [{ key: category.id, ideas: members }] };
  }).filter((group) => group.count > 0);
}

const NO_CITY = '\u0000none';

/** Clusters by city, then area (P1: "clusters, don't zig-zag"). Trip destinations come first. */
export function groupByCity(ideas: readonly Idea[], destinations: readonly string[]): IdeaGroup[] {
  const cities = new Map<string, { title: string; ideas: Idea[] }>();
  for (const idea of [...ideas].sort(byCreated)) {
    const title = idea.city?.trim() ?? '';
    const key = title ? normalizeText(title) : NO_CITY;
    const city = cities.get(key) ?? { title: title || 'No city yet', ideas: [] };
    city.ideas.push(idea);
    cities.set(key, city);
  }
  const destinationRank = (key: string): number => {
    const index = destinations.findIndex((destination) => normalizeText(destination) === key);
    return index < 0 ? destinations.length : index;
  };
  const keys = [...cities.keys()].sort((a, b) => {
    if (a === NO_CITY || b === NO_CITY) return a === NO_CITY ? 1 : -1;
    const rank = destinationRank(a) - destinationRank(b);
    if (rank !== 0) return rank;
    const size = cities.get(b)!.ideas.length - cities.get(a)!.ideas.length;
    return size !== 0 ? size : a.localeCompare(b);
  });
  return keys.map((key) => {
    const city = cities.get(key)!;
    return { key, title: city.title, count: city.ideas.length, clusters: areaClusters(key, city.title, city.ideas) };
  });
}

function areaClusters(cityKey: string, cityTitle: string, ideas: Idea[]): IdeaCluster[] {
  const areas = new Map<string, IdeaCluster>();
  const loose: Idea[] = [];
  for (const idea of ideas) {
    const area = idea.area?.trim();
    if (!area) {
      loose.push(idea);
      continue;
    }
    const key = `${cityKey}/${normalizeText(area)}`;
    const cluster = areas.get(key) ?? { key, title: area, ideas: [] };
    cluster.ideas.push(idea);
    areas.set(key, cluster);
  }
  const clusters = [...areas.values()];
  if (loose.length === 0) return clusters;
  if (clusters.length === 0) return [{ key: `${cityKey}/-`, ideas: loose }];
  return [...clusters, { key: `${cityKey}/-`, title: cityKey === NO_CITY ? 'Somewhere' : `Around ${cityTitle}`, ideas: loose }];
}

// ---------- details ----------

export type DetailKey = 'price' | 'hours' | 'location';
export const DETAIL_KEYS: readonly DetailKey[] = ['price', 'hours', 'location'];
export const DETAIL_LABELS: Record<DetailKey, string> = { price: 'Price', hours: 'Hours', location: 'Location' };

export function detailOf(idea: Idea, key: DetailKey): Detail<Money> | Detail<string> {
  return idea[key];
}

/** "$220/night", "Free", "Open 24h" or undefined when nothing is known. */
export function detailText(idea: Idea, key: DetailKey): string | undefined {
  if (key === 'price') {
    const money = idea.price.value;
    if (!money) return undefined;
    return money.amount === 0 ? 'Free' : formatMoney(money);
  }
  const value = idea[key].value?.trim();
  return value ? value : undefined;
}

export function detailStatus(idea: Idea, key: DetailKey): Certainty {
  return detailText(idea, key) === undefined ? 'notFound' : idea[key].status;
}

/** "Kyoto · Gion" */
export function placeText(idea: Pick<Idea, 'city' | 'area'>): string {
  return [idea.city, idea.area].filter((part): part is string => Boolean(part?.trim())).join(' · ');
}

export const STATUS_CHOICES: readonly { status: Exclude<IdeaStatus, 'new'>; label: string; verb: string }[] = [
  { status: 'shortlisted', label: 'Shortlist', verb: 'Shortlisted' },
  { status: 'maybe', label: 'Maybe', verb: 'Marked as maybe' },
  { status: 'dropped', label: 'Drop', verb: 'Dropped' },
];

/** Reasons a person wrote by changing the category or describing a screenshot (no AI badge for those). */
export function isPersonReason(reason: string): boolean {
  return / · (moved here|added by hand) by /.test(reason);
}

export function categoryLabel(category: IdeaCategory): string {
  return IDEA_CATEGORY_INFO[category].singular;
}

// ---------- sources and quotes ----------

export interface SourceText {
  kind: 'message' | 'link' | 'price' | 'caption';
  /** What the text is, for screen readers and the small label above it. */
  label: string;
  text: string;
}

/** The texts a message offers as sources: its own text, then its link preview's title, price and caption. */
export function sourceTextsOf(message: Message | undefined): SourceText[] {
  if (!message) return [];
  const texts: SourceText[] = [];
  if (message.text.trim()) texts.push({ kind: 'message', label: 'Message', text: message.text });
  if (message.link) {
    const site = message.link.site;
    texts.push({ kind: 'link', label: `Link preview · ${site}`, text: message.link.title });
    if (message.link.priceText) texts.push({ kind: 'price', label: `Price on ${site}`, text: message.link.priceText });
    if (message.link.caption) texts.push({ kind: 'caption', label: `Caption on ${site}`, text: message.link.caption });
  }
  return texts;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where a quote sits in a text, ignoring case and runs of whitespace (the guard's rule). */
export function findQuote(text: string, quote: string | undefined): { start: number; end: number } | undefined {
  const words = quote?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (words.length === 0) return undefined;
  const pattern = new RegExp(words.map((word) => escapeRegExp(word.replace(/[’‘]/g, "'"))).join('\\s+'), 'iu');
  const match = pattern.exec(text.replace(/[’‘]/g, "'"));
  return match ? { start: match.index, end: match.index + match[0].length } : undefined;
}

/** The source text that contains the quote, if any. */
export function sourceTextFor(message: Message | undefined, quote: string | undefined): SourceText | undefined {
  if (!quote) return undefined;
  return sourceTextsOf(message).find((source) => findQuote(source.text, quote) !== undefined);
}

const LONG_TEXT = 160;

/** The sentence around a quote in a long message (short messages are shown whole). */
export function sentenceAround(text: string, quote: string | undefined): string {
  if (text.length <= LONG_TEXT) return text;
  const found = findQuote(text, quote);
  if (!found) return text;
  const before = text.slice(0, found.start);
  const after = text.slice(found.end);
  let start = 0;
  const boundary = /[.!?\n]\s+/g;
  for (let match = boundary.exec(before); match; match = boundary.exec(before)) start = match.index + match[0].length;
  const endMatch = /[.!?\n]/.exec(after);
  const end = endMatch ? found.end + endMatch.index + 1 : text.length;
  return `${start > 0 ? '… ' : ''}${text.slice(start, end).trim()}${end < text.length ? ' …' : ''}`;
}

/** Splits a text into the part before the quote, the quote and the rest (for <mark>). */
export function highlightParts(text: string, quote: string | undefined): { before: string; match: string; after: string } | undefined {
  const found = findQuote(text, quote);
  if (!found) return undefined;
  return { before: text.slice(0, found.start), match: text.slice(found.start, found.end), after: text.slice(found.end) };
}

/** Words in a tag list that say the place suits a diet ("vegetarian", "vegan"). */
export function dietFriendlyTag(idea: Idea): string | undefined {
  return idea.tags.find((tag) => /^(vegetarian|vegan|plant[- ]based|halal|kosher|gluten[- ]free)$/i.test(tag.trim()));
}

/** Tags worth showing: not already part of the title, and not the diet tag shown on its own. */
export function extraTags(idea: Idea): string[] {
  const title = normalizeText(idea.title);
  const diet = dietFriendlyTag(idea);
  return idea.tags.filter((tag) => tag !== diet && !title.includes(normalizeText(tag)));
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
