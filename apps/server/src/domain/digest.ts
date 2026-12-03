// See SPEC 7.7
import { plural, type Digest, type DigestItem, type ID, type MemberId } from '@fairvoyage/shared';
import { store, type TripState } from '../store';

// "Since you were here": what changed in a trip since the persona's read marker
// (POST /api/trips/:id/read moves it; sending a message moves it too).
//
// Two kinds of items:
// - news since the marker: messages, new ideas, new conflicts, plan events;
// - things waiting for this persona whenever they look: wishes to confirm, a vote
//   to cast, a plan to approve.
// The chat shows the catch-up card only when there is news, and lists both kinds.

/** True when the digest has news since the marker (pending items alone don't count). */
export function hasNews(digest: Digest): boolean {
  return digest.newMessages + digest.newIdeas + digest.newConflicts + digest.planEvents > 0;
}

interface Waiting {
  wishes: DigestItem[];
  votes: DigestItem[];
  plan: DigestItem[];
}

/** Things waiting for this persona, whenever they last looked. */
function waitingFor(state: TripState, memberId: MemberId, wishesToConfirm: number): Waiting {
  const tripPath = `/trips/${state.trip.id}`;
  const wishes: DigestItem[] =
    wishesToConfirm > 0 ? [{ label: `${plural(wishesToConfirm, 'wish', 'wishes')} to confirm`, to: `${tripPath}/decide?section=wishes` }] : [];

  // Only the persona's own voting state is used here; nobody else's votes are revealed.
  const votes: DigestItem[] = [];
  const toVote = state.polls.filter((poll) => poll.status === 'open' && poll.votes[memberId] === undefined);
  const toPick = state.polls.filter((poll) => poll.status === 'tied' && poll.tieBreaker && poll.tieBreaker.picks[memberId] === undefined);
  if (toVote[0]) votes.push({ label: `${plural(toVote.length, 'vote')} waiting for you`, to: `${tripPath}/decide/polls/${toVote[0].id}` });
  if (toPick[0]) votes.push({ label: 'Pick a compromise', to: `${tripPath}/decide/polls/${toPick[0].id}` });

  const version = planToApprove(state, memberId);
  const plan: DigestItem[] = version !== undefined ? [{ label: `Plan v${version} to approve`, to: `${tripPath}/plan` }] : [];
  return { wishes, votes, plan };
}

/** The shared plan this persona has not answered yet, if any. */
function planToApprove(state: TripState, memberId: MemberId): number | undefined {
  const plan = state.plans.find((candidate) => candidate.status === 'voting');
  if (!plan || !state.trip.memberIds.includes(memberId)) return undefined;
  return (plan.approvals[memberId] ?? 'pending') === 'pending' ? plan.version : undefined;
}

/**
 * The persona's catch-up digest. With no read marker (the persona never opened the
 * trip) there is no "since", so only the waiting items are listed.
 * New ideas count readable ideas only: an unreadable screenshot is not an idea yet.
 */
export function forPersona(tripId: ID, memberId: MemberId): Digest {
  const state = store.requireTripState(tripId);
  const tripPath = `/trips/${tripId}`;
  const since = state.readMarkers[memberId]?.at;
  const wishesToConfirm = state.wishes.filter((wish) => wish.memberId === memberId && wish.status === 'suggested').length;
  const waiting = waitingFor(state, memberId, wishesToConfirm);

  if (!since) {
    return { newMessages: 0, newIdeas: 0, wishesToConfirm, newConflicts: 0, planEvents: 0, items: [...waiting.wishes, ...waiting.votes, ...waiting.plan] };
  }

  const isNew = (at: string): boolean => at > since;
  const newMessages = state.messages.filter((message) => isNew(message.at));
  const newIdeas = state.ideas.filter((idea) => idea.readable && isNew(idea.createdAt));
  const newConflicts = state.conflicts.filter((item) => item.status !== 'resolved' && isNew(item.createdAt));
  // Plan events: drafted, shared, new version, agreed. The persona's own actions are not news to them.
  const planEvents = state.activity.filter((event) => event.type === 'plan' && isNew(event.at) && event.actorId !== memberId).length;

  // Order of SPEC 6.2: "5 messages · 3 new ideas · 1 wish to confirm · 1 new conflict".
  const items: DigestItem[] = [];
  const firstNew = newMessages[0];
  if (firstNew) items.push({ label: plural(newMessages.length, 'message'), to: `${tripPath}/chat?message=${firstNew.id}` });
  if (newIdeas.length > 0) items.push({ label: plural(newIdeas.length, 'new idea'), to: `${tripPath}/ideas?filter=new` });
  items.push(...waiting.wishes);
  if (newConflicts[0]) {
    const to = newConflicts.length === 1 ? `${tripPath}/decide/conflicts/${newConflicts[0].id}` : `${tripPath}/decide?section=conflicts`;
    items.push({ label: plural(newConflicts.length, 'new conflict'), to });
  }
  items.push(...waiting.votes);
  if (waiting.plan.length > 0) items.push(...waiting.plan);
  else if (planEvents > 0) items.push({ label: plural(planEvents, 'plan update'), to: `${tripPath}/plan` });

  return {
    since,
    newMessages: newMessages.length,
    ...(firstNew ? { firstNewMessageId: firstNew.id } : {}),
    newIdeas: newIdeas.length,
    wishesToConfirm,
    newConflicts: newConflicts.length,
    planEvents,
    items,
  };
}

/** Messages after the persona's read marker (all of them if the persona never opened the trip). */
export function unreadCount(tripId: ID, memberId: MemberId): number {
  const state = store.requireTripState(tripId);
  const since = state.readMarkers[memberId]?.at;
  if (!since) return state.messages.length;
  return state.messages.filter((message) => message.at > since).length;
}
