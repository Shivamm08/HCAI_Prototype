import type {
  Certainty,
  Detail,
  ExternalLink,
  Fairness,
  ID,
  Idea,
  MemberFairness,
  MemberId,
  Money,
  SourceRef,
  Suggestion,
} from '@fairvoyage/shared';
import { FAIRNESS_METHOD } from '@fairvoyage/shared';

// Small builders that keep the seed files readable.

export const usd = (amount: number, per?: Money['per']): Money => ({ amount, currency: 'USD', ...(per ? { per } : {}) });
export const eur = (amount: number, per?: Money['per']): Money => ({ amount, currency: 'EUR', ...(per ? { per } : {}) });

export const mapsSearchUrl = (query: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

export const mapsLink = (query: string, label = 'Maps'): ExternalLink => ({ label, url: mapsSearchUrl(query), kind: 'maps' });
export const bookingLink = (url: string, label = 'Booking.com'): ExternalLink => ({ label, url, kind: 'booking' });
export const websiteLink = (url: string, label = 'Website'): ExternalLink => ({ label, url, kind: 'website' });
export const ticketsLink = (url: string, label = 'Tickets'): ExternalLink => ({ label, url, kind: 'tickets' });
export const socialLink = (url: string, label: string): ExternalLink => ({ label, url, kind: 'social' });

export const notFoundDetail = <T>(): Detail<T> => ({ status: 'notFound' });
export const extractedDetail = <T>(value: T, sourceQuote: string): Detail<T> => ({ value, status: 'extracted', sourceQuote });
export const estimatedDetail = <T>(value: T, sourceQuote?: string): Detail<T> => ({
  value,
  status: 'estimated',
  ...(sourceQuote ? { sourceQuote } : {}),
});

/** Where a seeded wish or idea came from: an exact quote from a chat message. */
export const chatSource = (messageId: ID, quote: string): SourceRef => ({ kind: 'chat', messageId, quote, engine: 'rule' });
export const profileSource = (): SourceRef => ({ kind: 'profile', engine: 'rule' });
export const templateSource = (): SourceRef => ({ kind: 'template', engine: 'rule' });

/** Defaults for the optional parts of an idea. */
export function ideaDefaults(): Pick<Idea, 'price' | 'hours' | 'location' | 'links' | 'warnings' | 'tags' | 'votes' | 'readable'> {
  return {
    price: notFoundDetail(),
    hours: notFoundDetail(),
    location: notFoundDetail(),
    links: [],
    warnings: [],
    tags: [],
    votes: [],
    readable: true,
  };
}

/** A seeded suggestion before it is attached to a conflict or poll (no id yet). */
export type SuggestionSeed = Omit<Suggestion, 'id' | 'engine'>;

export function withIds(prefix: string, seeds: SuggestionSeed[]): Suggestion[] {
  return seeds.map((seed, index) => ({ ...structuredClone(seed), id: `${prefix}-s${index + 1}`, engine: 'rule' }));
}

export function estimatedCost(money: Money, certainty: Certainty = 'estimated'): Suggestion['estimatedCost'] {
  return { perPerson: money, certainty };
}

/** Builds a Fairness object from per-member results, using the SPEC 7.4 formula for the group score. */
export function fairness(perMember: Record<MemberId, MemberFairness>): Fairness {
  const entries = Object.entries(perMember);
  const group = Math.round(entries.reduce((sum, [, member]) => sum + member.score, 0) / Math.max(1, entries.length));
  const [lowestId, lowest] = entries.reduce((low, entry) => (entry[1].score < low[1].score ? entry : low));
  return { group, lowest: { memberId: lowestId, score: lowest.score }, perMember, method: FAIRNESS_METHOD, breaksHardLimit: [] };
}
