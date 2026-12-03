import type { StoreData } from '../store';
import { iberiaTrip } from './iberia';
import { japanTrip } from './japan';
import { lisbonTrip } from './lisbon';
import { seedMembers, seedProfiles } from './profiles';

export { JAPAN_CONFLICT_SUGGESTIONS } from './japan';
export { IBERIA_POLL_ID, IBERIA_TIEBREAK_SUGGESTIONS } from './iberia';

/**
 * Fresh demo data (SPEC section 6). Every call builds new objects with fixed
 * timestamps, so a reset always starts from the same state.
 */
export function buildSeed(): Omit<StoreData, 'schemaVersion'> {
  return {
    members: seedMembers(),
    profiles: seedProfiles(),
    trips: {
      japan: japanTrip(),
      iberia: iberiaTrip(),
      lisbon: lisbonTrip(),
    },
  };
}
