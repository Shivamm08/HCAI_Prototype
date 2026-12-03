import type { DemoAction, ID, LinkPreview, MemberId } from '@fairvoyage/shared';
import { Router } from 'express';
import { activePlanOf } from '../ai';
import { processMessage } from '../domain/organizer';
import { acceptHardLimits, respond, unacceptedLimits } from '../domain/plan';
import { findTieBreakSuggestion, pickCompromise } from '../domain/polls';
import { conflict as conflictError, notFound, route } from '../http';
import { personaOf } from '../persona';
import { broadcast } from '../realtime';
import { IBERIA_POLL_ID } from '../seed';
import { store, type TripState } from '../store';

// Helper actions for the demo toolbar (SPEC section 6). They act as other
// group members so one person can show the whole flow. Not part of the product UI.

export const demoRouter = Router();

interface DemoActionDefinition {
  id: string;
  label: string;
  /** Trip ids this action belongs to; '*' for every trip. */
  trips: ID[] | '*';
  /** Why the action is disabled right now, or undefined when it can run. */
  unavailable(state: TripState): string | undefined;
  run(state: TripState, persona: MemberId): Promise<void>;
}

const votingPlan = (state: TripState) => state.plans.find((plan) => plan.status === 'voting');

async function postAs(state: TripState, authorId: MemberId, text: string, link?: LinkPreview): Promise<void> {
  const tripId = state.trip.id;
  const message = store.addMessage(tripId, { authorId, text, kind: 'text', source: 'demo', ...(link ? { link } : {}) });
  store.setReadMarker(tripId, authorId, { at: message.at, messageId: message.id });
  broadcast(tripId, 'message');
  await processMessage(tripId, message.id);
}

/** Who picks which compromise in "Everyone picks a compromise" (Alex's pick decides). */
const IBERIA_PICKS: Record<MemberId, string> = { tom: 'Seville', jonas: 'Seville', priya: 'Porto' };

const ACTIONS: DemoActionDefinition[] = [
  {
    id: 'ken-eases-nara',
    label: 'Ken asks to ease the Nara day',
    trips: ['japan'],
    unavailable: (state) => (activePlanOf(state) ? undefined : 'Share a plan with the group first.'),
    run: (state) => postAs(state, 'ken', 'Friday with Nara and Fushimi Inari feels rushed for me.'),
  },
  {
    id: 'sarah-new-link',
    label: 'Sarah sends a new link',
    trips: ['japan'],
    unavailable: () => undefined,
    run: (state) =>
      postAs(state, 'sarah', 'teamLab Borderless reopened in Azabudai! Tickets go fast', {
        url: 'https://www.teamlab.art/e/borderless-azabudai/',
        site: 'teamlab.art',
        title: 'teamLab Borderless: MORI Building DIGITAL ART MUSEUM',
      }),
  },
  {
    id: 'everyone-picks',
    label: 'Everyone picks a compromise',
    trips: ['iberia'],
    unavailable: (state) =>
      state.polls.find((poll) => poll.id === IBERIA_POLL_ID)?.status === 'tied' ? undefined : 'Vote first: the compromises open after a 2–2 tie.',
    run: async (state, persona) => {
      const poll = store.requirePoll(state.trip.id, IBERIA_POLL_ID);
      for (const [memberId, title] of Object.entries(IBERIA_PICKS)) {
        if (memberId === persona || poll.status !== 'tied') continue;
        const suggestion = findTieBreakSuggestion(poll, title);
        if (suggestion) await pickCompromise(state.trip.id, poll.id, memberId, suggestion.id);
      }
    },
  },
  {
    id: 'others-approve',
    label: 'Others approve the plan',
    trips: '*',
    unavailable: (state) => (votingPlan(state) ? undefined : 'Share a plan for approval first.'),
    run: async (state, persona) => {
      const plan = votingPlan(state)!;
      for (const memberId of state.trip.memberIds) {
        if (memberId === persona || plan.status !== 'voting' || plan.approvals[memberId] === 'approved') continue;
        // A member whose hard limit this version breaks has to say "I accept this" first
        // (deal-breaker protection), so the simulated member does that and can live with it.
        if (unacceptedLimits(plan, memberId).length > 0) {
          acceptHardLimits(state.trip.id, plan.version, memberId, true);
          respond(state.trip.id, plan.version, memberId, 'canLiveWith');
          continue;
        }
        respond(state.trip.id, plan.version, memberId, 'approved');
      }
    },
  },
];

const actionsFor = (tripId: ID): DemoActionDefinition[] =>
  ACTIONS.filter((action) => action.trips === '*' || action.trips.includes(tripId));

/** The demo actions for a trip, with whether they can run now. */
demoRouter.get(
  '/demo/:tripId/actions',
  route((req) => {
    const state = store.requireTripState(String(req.params.tripId));
    return actionsFor(state.trip.id).map((action): DemoAction => {
      const reason = action.unavailable(state);
      return { id: action.id, label: action.label, enabled: !reason, ...(reason ? { reason } : {}) };
    });
  }),
);

demoRouter.post(
  '/demo/:tripId/:action',
  route(async (req, res) => {
    const persona = personaOf(res);
    const state = store.requireTripState(String(req.params.tripId));
    const action = actionsFor(state.trip.id).find((candidate) => candidate.id === req.params.action);
    if (!action) throw notFound('There is no such demo action for this trip.', 'unknown_demo_action');
    const reason = action.unavailable(state);
    if (reason) throw conflictError(reason, 'demo_action_unavailable');
    await action.run(state, persona);
    broadcast(state.trip.id, 'demo');
    return { ok: true };
  }),
);
