// Demo AI provider (SPEC 8.1): deterministic rules, no network, the default AI_MODE.
// extract.ts reads wishes, ideas and change requests from one message (wishRules.ts,
// ideaRules.ts, categorize.ts and the gazetteer); suggest.ts and tiebreak.ts propose
// compromises (seeded for the demo stories, templates.ts otherwise).

import type { AIProvider } from '../types';
import { extract } from './extract';
import { suggest } from './suggest';
import { tieBreak } from './tiebreak';

export { categorize } from './categorize';
export { detectChangeRequest, extract } from './extract';
export { suggest } from './suggest';
export { templateSuggestions } from './templates';
export { tieBreak } from './tiebreak';

export function createDemoProvider(): AIProvider {
  return {
    mode: 'demo',
    extractFromMessage: async (input) => extract(input),
    suggestResolutions: async (input) => suggest(input),
    breakTie: async (input) => tieBreak(input),
  };
}
