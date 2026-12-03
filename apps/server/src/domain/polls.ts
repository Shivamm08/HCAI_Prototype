// See SPEC 3.6 and 7.3
import {
  listNames,
  normalizeText,
  slugify,
  type CreatePollInput,
  type ID,
  type MemberId,
  type Poll,
  type PollView,
  type Suggestion,
  type Trip,
  type Wish,
} from '@fairvoyage/shared';
import { getAI, tripContextOf, wishSummariesOf } from '../ai';
import { badRequest, conflict as conflictError, notFound } from '../http';
import { store, type StoredPoll, type TripState } from '../store';
import { postAIMessage, recordActivity } from './activity';
import { QUIET_UNDO_MS, recheck, recheckAndAnnounce, toSuggestion } from './conflicts';
import { maskPrivateAmounts, maskSuggestionFor, privateAmountsHiddenFrom } from './wishes';

// Blind votes (SPEC 7.3). Votes stay on the server until everyone has voted; then
// the results are revealed automatically. A tie opens the AI tie-breaker, a quick
// second round in the open; a strict majority there decides. Votes and picks can
// change until the poll is decided, and the move that decided it can still be
// undone for a short while (the Undo toast of SPEC principle 7).

/** Tie-breaker compromises shown at once (SPEC 3.6: 2–3 cards). */
export const TIE_BREAK_SUGGESTIONS = 3;

// ---------- What clients may see ----------

/** Votes are revealed when the poll is not blind, everyone has voted, or it is past the first round. */
export function isRevealed(poll: StoredPoll, memberIds: readonly MemberId[]): boolean {
  return !poll.blind || poll.status !== 'open' || memberIds.every((id) => poll.votes[id] !== undefined);
}

/**
 * What the API returns. While a blind poll is open, nobody sees anyone else's vote:
 * only who has voted and the viewer's own choice. `votes` never leaves the server.
 * Tie-breaker texts lose other members' private amounts when `wishes` are given.
 */
export function toPollView(poll: StoredPoll, viewerId: MemberId, memberIds: readonly MemberId[], wishes: readonly Wish[] = []): PollView {
  const { votes, ...rest } = structuredClone(poll);
  const view: PollView = {
    ...rest,
    votedMemberIds: memberIds.filter((id) => votes[id] !== undefined),
    ...(votes[viewerId] !== undefined ? { myVote: votes[viewerId] } : {}),
  };
  if (isRevealed(poll, memberIds)) {
    const results: Record<ID, MemberId[]> = Object.fromEntries(poll.options.map((option) => [option.id, [] as MemberId[]]));
    for (const memberId of memberIds) {
      const optionId = votes[memberId];
      if (optionId !== undefined) results[optionId]?.push(memberId);
    }
    view.results = results;
  }
  const amounts = privateAmountsHiddenFrom(wishes, viewerId);
  if (view.tieBreaker && amounts.length > 0) {
    view.tieBreaker.suggestions = view.tieBreaker.suggestions.map((suggestion) => maskSuggestionFor(suggestion, amounts));
  }
  return view;
}

// ---------- Ask the group ----------

/** "Ask the group": a question with 2–4 different options, blind by default. */
export function createPoll(tripId: ID, actorId: MemberId, input: CreatePollInput): StoredPoll {
  const used = new Set<string>();
  const labels = new Set<string>();
  const options = input.options.map((option) => {
    const label = (typeof option === 'string' ? option : option.label).trim();
    const description = typeof option === 'string' ? undefined : option.description?.trim();
    if (labels.has(normalizeText(label))) throw badRequest('Two options are the same. Give each option its own name.', 'duplicate_options');
    labels.add(normalizeText(label));
    const base = slugify(label) || 'option';
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
    used.add(id);
    return { id, label, ...(description ? { description } : {}) };
  });
  if (options.length < 2 || options.length > 4) throw badRequest('A vote needs 2 to 4 options.', 'invalid_options');
  const poll = store.addPoll(tripId, {
    question: input.question.trim(),
    options,
    blind: input.blind ?? true,
    createdBy: actorId,
    status: 'open',
    ...(input.topic ? { topic: input.topic } : {}),
    votes: {},
  });
  const name = store.memberName(actorId);
  recordActivity(tripId, 'poll', `${name} started a vote: ${poll.question}`, { refId: poll.id, actorId });
  postAIMessage(tripId, `${name} started a vote: ${poll.question}${poll.blind ? ' Votes stay hidden until everyone has voted.' : ''}`, {
    label: 'Vote',
    to: pollPath(tripId, poll.id),
  });
  return poll;
}

// ---------- Short-lived memory for Undo ----------

interface PollSnapshot {
  status: StoredPoll['status'];
  votes: Record<MemberId, ID>;
  tieBreaker?: StoredPoll['tieBreaker'];
}

interface Decision {
  /** Whose vote or pick decided the poll: only they can undo it. */
  by: MemberId;
  round: 'vote' | 'pick';
  at: string;
  /** The poll just before the deciding move. */
  before: PollSnapshot;
  trip: Pick<Trip, 'destinations' | 'destinationUndecided'>;
  messageId: ID;
}

interface Tie {
  messageId: ID;
  at: string;
  tieBreaker: NonNullable<StoredPoll['tieBreaker']>;
}

interface PollMemory {
  decisions: Map<ID, Decision>;
  /** The latest tie of each poll, so taking a vote back and voting again restores it (picks included). */
  ties: Map<ID, Tie>;
}

/** Keyed by the trip's state object, so a demo reset never sees entries from before it. */
const memories = new WeakMap<TripState, PollMemory>();

function memoryOf(state: TripState): PollMemory {
  let memory = memories.get(state);
  if (!memory) {
    memory = { decisions: new Map(), ties: new Map() };
    memories.set(state, memory);
  }
  return memory;
}

const withinUndo = (at: string): boolean => Date.parse(store.now()) - Date.parse(at) <= QUIET_UNDO_MS;

const snapshotOf = (poll: StoredPoll): PollSnapshot => ({
  status: poll.status,
  votes: { ...poll.votes },
  ...(poll.tieBreaker ? { tieBreaker: structuredClone(poll.tieBreaker) } : {}),
});

function removeAIMessage(tripId: ID, messageId: ID): void {
  if (store.getMessage(tripId, messageId)?.authorId === 'fairvoyage') store.removeMessage(tripId, messageId);
}

/**
 * Undo of the move that decided the poll: puts the poll and the trip's destinations
 * back as they were just before it and takes the "decided" chat message back. Only
 * the member who made that move, in the same round, soon after, and before anyone
 * drafted a plan from the result.
 */
function reopenForUndo(state: TripState, poll: StoredPoll, actorId: MemberId, round: Decision['round']): boolean {
  const { decisions } = memoryOf(state);
  const decision = decisions.get(poll.id);
  if (!decision || decision.by !== actorId || decision.round !== round || !withinUndo(decision.at)) return false;
  if (state.plans.some((plan) => plan.createdAt > decision.at)) return false;
  decisions.delete(poll.id);
  const tripId = state.trip.id;
  poll.status = decision.before.status;
  poll.votes = { ...decision.before.votes };
  if (decision.before.tieBreaker) poll.tieBreaker = structuredClone(decision.before.tieBreaker);
  else delete poll.tieBreaker;
  delete poll.decidedOptionId;
  delete poll.decidedSuggestionId;
  store.updateTrip(tripId, { ...decision.trip, destinations: [...decision.trip.destinations] });
  removeAIMessage(tripId, decision.messageId);
  recordActivity(tripId, 'poll', `${store.memberName(actorId)} undid the decision on "${poll.question}"`, { refId: poll.id, actorId });
  store.markDirty();
  return true;
}

// ---------- Counting and deciding ----------

function tally(poll: StoredPoll, memberIds: readonly MemberId[]): Map<ID, MemberId[]> {
  const counts = new Map<ID, MemberId[]>(poll.options.map((option) => [option.id, []]));
  for (const memberId of memberIds) {
    const optionId = poll.votes[memberId];
    if (optionId !== undefined) counts.get(optionId)?.push(memberId);
  }
  return counts;
}

/** "3–1", "2–2", "4–0": vote counts, highest first, without options nobody chose (beyond the first two). */
const scoreLine = (counts: Map<ID, MemberId[]>): string =>
  [...counts.values()]
    .map((voters) => voters.length)
    .sort((a, b) => b - a)
    .filter((count, index) => count > 0 || index < 2)
    .join('–');

/** Whether this poll's result sets the trip's destinations. */
export function decidesDestinations(poll: Pick<Poll, 'topic'>, trip: Pick<Trip, 'destinationUndecided'>): boolean {
  return poll.topic === 'destination' || (poll.topic === undefined && trip.destinationUndecided);
}

/** A part that names a place: every word capitalized, apart from short connectors ("Porto", "San Sebastián", "Rio de Janeiro"). */
const PLACE_NAME = /^\p{Lu}[\p{L}'’.-]*(?:\s+(?:(?:de|del|da|do|di|la|el|le|los|las|y|e)\s+)?\p{Lu}[\p{L}'’.-]*)*$/u;

/** Destinations for a winning option: "Porto & Lisbon" → [Porto, Lisbon]; otherwise its label ("Spain"). */
export function destinationsOf(label: string, description?: string): string[] {
  const parts = (description ?? '')
    .split(/\s*(?:&|,|\+|\band\b|→)\s*/)
    .map((part) => part.trim())
    .filter((part) => PLACE_NAME.test(part));
  return parts.length > 0 ? parts : [label.trim()];
}

/** "Tom's “Beach + tapas” still counts in the plan." for members whose option lost (group-visible wishes only). */
function stillCounts(state: TripState, losers: readonly MemberId[]): string {
  const wishes = losers.flatMap((memberId) =>
    state.wishes
      .filter(
        (wish) =>
          wish.memberId === memberId &&
          wish.status === 'confirmed' &&
          wish.visibility === 'group' &&
          (wish.type === 'other' || wish.type === 'mustDo' || wish.type === 'stayStyle' || wish.type === 'avoid'),
      )
      .slice(0, 1),
  );
  if (wishes.length === 0) return '';
  const named = wishes.slice(0, 2).map((wish) => `${store.memberName(wish.memberId)}'s “${wish.label}”`);
  return ` ${listNames(named)} ${named.length === 1 ? 'still counts' : 'still count'} in the plan.`;
}

type Outcome = { optionId: ID } | { suggestion: Suggestion };

async function decide(state: TripState, poll: StoredPoll, outcome: Outcome, by: MemberId, round: Decision['round'], before: PollSnapshot): Promise<void> {
  const tripId = state.trip.id;
  const memberIds = state.trip.memberIds;
  const previousTrip = { destinations: [...state.trip.destinations], destinationUndecided: state.trip.destinationUndecided };
  const setsDestinations = decidesDestinations(poll, state.trip);
  poll.status = 'decided';

  let text: string;
  let destinations: string[] | undefined;
  if ('suggestion' in outcome) {
    const { suggestion } = outcome;
    poll.decidedSuggestionId = suggestion.id;
    const picks = memberIds.filter((id) => poll.tieBreaker?.picks[id] === suggestion.id).length;
    const fromEffects = suggestion.effects?.destinations;
    if (setsDestinations && Array.isArray(fromEffects) && fromEffects.length > 0 && fromEffects.every((item) => typeof item === 'string')) {
      destinations = fromEffects as string[];
    }
    text = `The group picked “${suggestion.title}” (${picks} of ${memberIds.length}). Trade-off: ${suggestion.tradeOff}`;
  } else {
    poll.decidedOptionId = outcome.optionId;
    const option = poll.options.find((item) => item.id === outcome.optionId)!;
    const counts = tally(poll, memberIds);
    const losers = [...counts.entries()].filter(([optionId]) => optionId !== option.id).flatMap(([, voters]) => voters);
    if (setsDestinations) destinations = destinationsOf(option.label, option.description);
    text = `${option.label} it is, ${scoreLine(counts)}.${stillCounts(state, losers)}`;
  }

  let action = { label: 'See the result', to: pollPath(tripId, poll.id) };
  if (destinations) {
    store.updateTrip(tripId, { destinations, destinationUndecided: false });
    text += ` I set the trip to ${listNames(destinations)}, so you can draft the plan.`;
    action = { label: 'Draft the plan', to: `/trips/${tripId}/plan` };
  }
  store.markDirty();
  const message = postAIMessage(tripId, maskPrivateAmounts(text, privateAmountsHiddenFrom(state.wishes, null)), action);
  recordActivity(tripId, 'poll', `Vote decided: ${poll.question}`, { refId: poll.id, actorId: 'fairvoyage' });
  memoryOf(state).decisions.set(poll.id, { by, round, at: message.at, before, trip: previousTrip, messageId: message.id });
  await recheckAndAnnounce(tripId);
}

/** Opens the tie-breaker on a tie, decides when there is a winner, and goes back to blind voting when someone has not voted. */
async function evaluate(state: TripState, poll: StoredPoll, by: MemberId, before: PollSnapshot): Promise<void> {
  const tripId = state.trip.id;
  const memberIds = state.trip.memberIds;
  const { ties } = memoryOf(state);

  if (!memberIds.every((id) => poll.votes[id] !== undefined)) {
    if (poll.status === 'tied') {
      // A vote was taken back during the tie: quietly take the tie message back too.
      const tie = ties.get(poll.id);
      if (tie && withinUndo(tie.at)) removeAIMessage(tripId, tie.messageId);
      if (tie && poll.tieBreaker) tie.tieBreaker = structuredClone(poll.tieBreaker);
    }
    poll.status = 'open';
    delete poll.tieBreaker;
    store.markDirty();
    return;
  }

  const counts = tally(poll, memberIds);
  const best = Math.max(...[...counts.values()].map((voters) => voters.length));
  const leaders = [...counts.entries()].filter(([, voters]) => voters.length === best).map(([optionId]) => optionId);
  if (leaders.length === 1) {
    await decide(state, poll, { optionId: leaders[0]! }, by, 'vote', before);
    return;
  }
  if (poll.status === 'tied' && poll.tieBreaker) return;

  poll.status = 'tied';
  const earlier = ties.get(poll.id);
  if (earlier && withinUndo(earlier.at)) {
    poll.tieBreaker = structuredClone(earlier.tieBreaker);
  } else {
    const candidates = await getAI().breakTie({
      trip: tripContextOf(state),
      poll: { id: poll.id, question: poll.question, options: poll.options },
      results: Object.fromEntries(counts),
      wishes: wishSummariesOf(state.wishes),
      limit: TIE_BREAK_SUGGESTIONS,
    });
    const forFits = { id: `${poll.id}-tie`, memberIds: [...memberIds] };
    poll.tieBreaker = {
      suggestions: candidates
        .slice(0, TIE_BREAK_SUGGESTIONS)
        .map((candidate, index) => ({ ...toSuggestion(forFits, candidate, index, memberIds, state.wishes), id: `${poll.id}-t${index + 1}` })),
      picks: {},
    };
  }
  store.markDirty();
  const count = poll.tieBreaker.suggestions.length;
  const message = postAIMessage(
    tripId,
    count > 0
      ? `It's a tie, ${scoreLine(counts)}. I suggested ${count} compromises. Pick the one you can live with.`
      : `It's a tie, ${scoreLine(counts)}. Talk it over, then change a vote to settle it.`,
    { label: count > 0 ? 'See compromises' : 'See the vote', to: pollPath(tripId, poll.id) },
  );
  recordActivity(tripId, 'poll', `It's a tie: ${poll.question}`, { refId: poll.id, actorId: 'fairvoyage' });
  ties.set(poll.id, { messageId: message.id, at: message.at, tieBreaker: structuredClone(poll.tieBreaker) });
}

// ---------- Voting ----------

/**
 * Cast, change or retract (null) a vote. Allowed until the poll is decided, also
 * during the tie-breaker ("Back to options"). The member whose vote decided the
 * poll can still undo it for a short while.
 */
export async function castVote(tripId: ID, pollId: ID, actorId: MemberId, optionId: ID | null): Promise<StoredPoll> {
  const state = store.requireTripState(tripId);
  const poll = store.requirePoll(tripId, pollId);
  if (optionId !== null && !poll.options.some((option) => option.id === optionId)) {
    throw notFound('That option does not exist.', 'option_not_found');
  }
  const reopened = poll.status === 'decided' && reopenForUndo(state, poll, actorId, 'vote');
  if (poll.status === 'decided') throw conflictError('This vote is already decided.', 'poll_decided');

  const before = snapshotOf(poll);
  if (optionId === null) delete poll.votes[actorId];
  else poll.votes[actorId] = optionId;
  store.markDirty();
  await evaluate(state, poll, actorId, before);
  // After an undone decision the destinations went back, so conflicts are re-checked (decide() does it otherwise).
  if (reopened && !isDecided(poll)) await recheck(tripId);
  return poll;
}

/** Reads the status afresh (TypeScript would keep the narrowing from before evaluate() changed it). */
const isDecided = (poll: StoredPoll): boolean => poll.status === 'decided';

/**
 * Second round after a tie (not blind): pick a compromise, or null to take the pick
 * back. A strict majority of the trip's members decides. The member whose pick
 * decided it can still undo it for a short while.
 */
export async function pickCompromise(tripId: ID, pollId: ID, actorId: MemberId, suggestionId: ID | null): Promise<StoredPoll> {
  const state = store.requireTripState(tripId);
  const poll = store.requirePoll(tripId, pollId);
  if (suggestionId !== null && poll.tieBreaker && !poll.tieBreaker.suggestions.some((suggestion) => suggestion.id === suggestionId)) {
    throw notFound('That compromise does not exist.', 'suggestion_not_found');
  }
  const reopened = poll.status === 'decided' && reopenForUndo(state, poll, actorId, 'pick');
  if (poll.status === 'decided') throw conflictError('This vote is already decided.', 'poll_decided');
  if (poll.status !== 'tied' || !poll.tieBreaker) throw conflictError('The compromise round opens after a tie.', 'not_tied');

  const before = snapshotOf(poll);
  if (suggestionId === null) delete poll.tieBreaker.picks[actorId];
  else poll.tieBreaker.picks[actorId] = suggestionId;
  store.markDirty();

  const memberIds = state.trip.memberIds;
  const counts = new Map<ID, number>();
  for (const memberId of memberIds) {
    const picked = poll.tieBreaker.picks[memberId];
    if (picked !== undefined) counts.set(picked, (counts.get(picked) ?? 0) + 1);
  }
  const winner = [...counts.entries()].find(([, count]) => count > memberIds.length / 2);
  if (winner) {
    const suggestion = poll.tieBreaker.suggestions.find((item) => item.id === winner[0])!;
    await decide(state, poll, { suggestion }, actorId, 'pick', before);
  } else if (reopened) {
    await recheck(tripId);
  }
  return poll;
}

/** Finds a tie-break suggestion by (part of) its title, for demo actions. */
export function findTieBreakSuggestion(poll: StoredPoll, title: string): Suggestion | undefined {
  const wanted = normalizeText(title);
  return poll.tieBreaker?.suggestions.find((suggestion) => normalizeText(suggestion.title).includes(wanted));
}

const pollPath = (tripId: ID, pollId: ID): string => `/trips/${tripId}/decide/polls/${pollId}`;
