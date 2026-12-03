// Demo AI suggestions for conflicts (SPEC 8.1): the seeded suggestions for the two
// seeded Japan conflicts (while their facts still match the story), otherwise the
// templates per conflict kind. Titles already shown are skipped.

import { normalizeText } from '@fairvoyage/shared';
import { JAPAN_CONFLICT_SUGGESTIONS } from '../../seed';
import type { SuggestInput, SuggestionCandidate } from '../types';
import { templateSuggestions } from './templates';

/** Who is in each seeded conflict and what its facts say, so a changed conflict gets fresh templates instead. */
const SEEDED_STORY: Record<string, { tripId: string; members: string[]; values: string[] }> = {
  'c-budget-ryokan': { tripId: 'japan', members: ['alex', 'sarah'], values: ['$220', '$150'] },
  'c-pace-nara': { tripId: 'japan', members: ['ken', 'mia'], values: ['2 / day', '+1 city'] },
};

function seededFor(input: SuggestInput): SuggestionCandidate[] {
  const seeds = JAPAN_CONFLICT_SUGGESTIONS[input.conflict.id];
  const story = SEEDED_STORY[input.conflict.id];
  if (!seeds || !story || input.trip.id !== story.tripId) return [];
  const members = [...input.conflict.memberIds].sort().join(',');
  const values = input.conflict.facts.map((fact) => fact.value).join('|');
  if (members !== [...story.members].sort().join(',') || values !== story.values.join('|')) return [];
  return seeds.map((seed) => structuredClone(seed));
}

/** Up to `limit` suggestions for a conflict, never repeating a title in `excludeTitles`. */
export function suggest(input: SuggestInput): SuggestionCandidate[] {
  const pool = [...seededFor(input), ...templateSuggestions(input)];
  const seen = input.excludeTitles.map(normalizeText);
  const out: SuggestionCandidate[] = [];
  for (const candidate of pool) {
    if (out.length >= input.limit) break;
    const key = normalizeText(candidate.title);
    if (seen.includes(key)) continue;
    seen.push(key);
    out.push({ ...candidate, engine: 'rule' });
  }
  return out;
}
