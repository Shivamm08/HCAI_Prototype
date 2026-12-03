import {
  PRIVATE_WISH_LABEL,
  type Conflict,
  type ID,
  type MemberId,
  type Message,
  type PlanVersion,
  type PollView,
  type Stage,
  type TripBundle,
  type TripSummary,
  type Wish,
} from '@fairvoyage/shared';
import { forPersona, unreadCount } from './domain/digest';
import { ideaFor } from './domain/ideas';
import { currentPlan } from './domain/plan';
import { toPollView } from './domain/polls';
import { maskSuggestionFor, maskWishFor, privateAmountsHiddenFrom } from './domain/wishes';
import { store, type StoredPoll, type TripState } from './store';

// Everything the API returns about a trip goes through these presenters, so that
// each persona only sees what they may see: other people's private wishes are
// masked (also inside chips, conflict facts and plan fairness), and blind votes
// stay on the server until the reveal.

/** Trip stage from its data: Gathering → Sorting out → Planning → (Voting) → Agreed. */
export function deriveStage(state: TripState): Stage {
  const plan = currentPlan(state);
  if (plan?.status === 'approved') return 'agreed';
  if (plan?.status === 'voting') return 'voting';
  if (plan) return 'planning';
  const unsettled = state.conflicts.some((item) => item.status !== 'resolved') || state.polls.some((poll) => poll.status === 'tied');
  if (unsettled) return 'sorting';
  if (state.conflicts.length > 0 || state.polls.some((poll) => poll.status === 'decided')) return 'planning';
  return 'gathering';
}

/** Keeps trip.stage in step with the data (cheap; called before building views). */
export function refreshStage(state: TripState): Stage {
  const stage = deriveStage(state);
  if (state.trip.stage !== stage) {
    state.trip.stage = stage;
    store.markDirty();
  }
  return stage;
}

const privateWishesOf = (state: TripState, viewerId: MemberId): Wish[] =>
  state.wishes.filter((wish) => wish.visibility === 'private' && wish.memberId !== viewerId);

export function messageFor(message: Message, state: TripState, viewerId: MemberId): Message {
  const copy = structuredClone(message);
  if (!copy.chips) return copy;
  const hidden = new Set(privateWishesOf(state, viewerId).map((wish) => wish.id));
  copy.chips = copy.chips.map((chip) => (chip.kind === 'wish' && hidden.has(chip.refId) ? { ...chip, label: PRIVATE_WISH_LABEL } : chip));
  return copy;
}

/** Facts are persona-relative ("Your max / night") and never reveal a private limit. */
export function conflictFor(conflict: Conflict, state: TripState, viewerId: MemberId): Conflict {
  const copy = structuredClone(conflict);
  const hidden = privateWishesOf(state, viewerId).filter((wish) => conflict.wishIds.includes(wish.id));
  copy.facts = copy.facts.map((fact) => {
    if (!fact.ownerId) return fact;
    const name = store.memberName(fact.ownerId);
    if (hidden.some((wish) => wish.memberId === fact.ownerId)) return { ...fact, value: 'Private', label: `${name}'s private limit` };
    const prefix = `${name}'s `;
    if (fact.ownerId === viewerId && fact.label.startsWith(prefix)) return { ...fact, label: `Your ${fact.label.slice(prefix.length)}` };
    return fact;
  });
  // Suggestion texts ("under Alex's $150 limit") lose other members' private amounts.
  const amounts = privateAmountsHiddenFrom(state.wishes, viewerId);
  copy.suggestions = copy.suggestions.map((suggestion) => maskSuggestionFor(suggestion, amounts));
  return copy;
}

/** Fairness labels of other people's private wishes become "Private limit". */
export function planFor(plan: PlanVersion, state: TripState, viewerId: MemberId): PlanVersion {
  const copy = structuredClone(plan);
  const hidden = privateWishesOf(state, viewerId);
  if (hidden.length === 0) return copy;
  for (const [memberId, member] of Object.entries(copy.fairness.perMember)) {
    const labels = new Set(hidden.filter((wish) => wish.memberId === memberId).map((wish) => wish.label));
    if (labels.size === 0) continue;
    member.gets = member.gets.map((label) => (labels.has(label) ? PRIVATE_WISH_LABEL : label));
    member.givesUp = member.givesUp.map((item) => (labels.has(item.label) ? { label: PRIVATE_WISH_LABEL, reason: 'Private' } : item));
  }
  return copy;
}

export function pollFor(poll: StoredPoll, state: TripState, viewerId: MemberId): PollView {
  return toPollView(poll, viewerId, state.trip.memberIds, state.wishes);
}

export function wishFor(wish: Wish, viewerId: MemberId): Wish {
  return maskWishFor(wish, viewerId);
}

/** GET /api/trips/:id */
export function tripBundleFor(tripId: ID, viewerId: MemberId): TripBundle {
  const state = store.requireTripState(tripId);
  refreshStage(state);
  const plan = currentPlan(state);
  return {
    trip: structuredClone(state.trip),
    members: structuredClone(store.tripMembers(tripId)),
    messages: state.messages.map((message) => messageFor(message, state, viewerId)),
    wishes: state.wishes.map((wish) => wishFor(wish, viewerId)),
    ideas: state.ideas.map((idea) => ideaFor(idea, state, viewerId)),
    conflicts: state.conflicts.map((item) => conflictFor(item, state, viewerId)),
    polls: state.polls.map((poll) => pollFor(poll, state, viewerId)),
    plans: store.listPlans(tripId).map((version) => planFor(version, state, viewerId)),
    ...(plan ? { currentPlanVersion: plan.version } : {}),
    digest: forPersona(tripId, viewerId),
    ...(state.lastSyncAt ? { lastSyncAt: state.lastSyncAt } : {}),
  };
}

function summaryChips(state: TripState): TripSummary['chips'] {
  const plan = currentPlan(state);
  if (plan?.status === 'approved') {
    return [
      { label: 'All agreed', tone: 'green' },
      { label: `Plan v${plan.version} · ${plan.fairness.group}% fair`, tone: 'green' },
    ];
  }
  const chips: TripSummary['chips'] = [];
  const open = state.conflicts.filter((item) => item.status !== 'resolved').length;
  if (open > 0) chips.push({ label: `${open} to sort out`, tone: 'amber' });
  if (state.polls.some((poll) => poll.status === 'tied')) chips.push({ label: 'Tie-breaker', tone: 'primary' });
  else if (state.polls.some((poll) => poll.status === 'open')) chips.push({ label: 'Vote open', tone: 'primary' });
  if (plan?.status === 'voting') chips.push({ label: `Plan v${plan.version} · ${plan.fairness.group}% fair`, tone: 'primary' });
  else if (plan?.status === 'draft') chips.push({ label: `Plan v${plan.version} draft`, tone: 'neutral' });
  if (chips.length === 0) chips.push({ label: 'Gathering wishes', tone: 'neutral' });
  return chips;
}

export function tripSummaryFor(state: TripState, viewerId: MemberId): TripSummary {
  refreshStage(state);
  const last = state.messages[state.messages.length - 1];
  return {
    trip: structuredClone(state.trip),
    members: structuredClone(store.tripMembers(state.trip.id)),
    ...(last ? { lastMessage: messageFor(last, state, viewerId) } : {}),
    unread: unreadCount(state.trip.id, viewerId),
    chips: summaryChips(state),
  };
}

/** GET /api/trips: the persona's trips, most recent activity first. */
export function tripSummariesFor(viewerId: MemberId): TripSummary[] {
  return store
    .listTripStates()
    .filter((state) => state.trip.memberIds.includes(viewerId))
    .sort((a, b) => (a.trip.lastActivityAt < b.trip.lastActivityAt ? 1 : a.trip.lastActivityAt > b.trip.lastActivityAt ? -1 : 0))
    .map((state) => tripSummaryFor(state, viewerId));
}
