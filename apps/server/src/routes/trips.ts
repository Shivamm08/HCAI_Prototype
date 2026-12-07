// Trips list, single trip bundle, read marker and creating a new trip.
import {
  addDays,
  formatDateRange,
  plural,
  toIsoDate,
  type DateWindow,
  type MemberColor,
  type MemberId,
} from '@fairvoyage/shared';
import { Router } from 'express';
import { z } from 'zod';
import { postSystemMessage } from '../domain/activity';
import { createPoll } from '../domain/polls';
import { ensureProfileWishes } from '../domain/wishes';
import { parseBody, route } from '../http';
import { personaOf, tripForPersona } from '../persona';
import { broadcast, broadcastTrips } from '../realtime';
import { store, type TripState } from '../store';
import { dateWindowSchema } from '../validation';
import { tripBundleFor, tripSummariesFor } from '../views';

export const tripsRouter = Router();

const DESTINATION_VOTE_QUESTION = 'Where should we go?';

/** Without dates, a new trip starts a month from now and lasts five days. */
function defaultWindow(): DateWindow {
  const from = addDays(toIsoDate(new Date(store.now())), 30);
  return { from, to: addDays(from, 4) };
}

// ---------- request bodies ----------

const nameSchema = z.string().trim().min(1, 'Give the trip a name').max(80);
const destinationsSchema = z.array(z.string().trim().min(1).max(60)).max(8).default([]);

const createTripSchema = z.object({
  name: nameSchema,
  destinations: destinationsSchema,
  destinationUndecided: z.boolean().optional(),
  dateWindow: dateWindowSchema.optional(),
  memberNames: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  start: z.literal('blank').default('blank'),
});

// ---------- creating a trip ----------

interface TripBasics {
  name: string;
  destinations: string[];
  destinationUndecided?: boolean;
  dateWindow?: DateWindow;
}

/** "Undecided" with two or more places: the places become a blind destination vote instead. */
function destinationVoteOptions(basics: TripBasics): string[] | undefined {
  return basics.destinationUndecided === true && basics.destinations.length >= 2 ? basics.destinations.slice(0, 4) : undefined;
}

/** Creates the trip (creator first) without any messages yet. */
function createTripFor(persona: MemberId, basics: TripBasics, memberIds: MemberId[]): TripState {
  const vote = destinationVoteOptions(basics);
  return store.createTrip({
    name: basics.name,
    destinations: vote ? [] : basics.destinations,
    destinationUndecided: basics.destinationUndecided === true || basics.destinations.length === 0,
    dateWindow: basics.dateWindow ?? defaultWindow(),
    currency: store.getProfile(persona).typicalBudget?.currency ?? 'EUR',
    memberIds: [persona, ...memberIds],
    createdBy: persona,
    source: 'app',
  });
}

/** The grey first line: "Alex created Ski weekend · Zermatt · Jan 15–17 · 3 members". */
function announceTrip(state: TripState, persona: MemberId, basics: TripBasics): void {
  const { trip } = state;
  const vote = destinationVoteOptions(basics);
  const where = vote ? `${vote.join(' or ')}?` : trip.destinations.length > 0 ? trip.destinations.join(' & ') : 'Destination undecided';
  postSystemMessage(
    trip.id,
    `${store.memberName(persona)} created ${trip.name} · ${where} · ${formatDateRange(trip.dateWindow.from, trip.dateWindow.to)} · ${plural(trip.memberIds.length, 'member')}`,
  );
}

/** Starts the destination vote when the places are still undecided. */
function startDestinationVote(state: TripState, persona: MemberId, basics: TripBasics): void {
  const options = destinationVoteOptions(basics);
  if (options) createPoll(state.trip.id, persona, { question: DESTINATION_VOTE_QUESTION, options, blind: true });
}

/** Colours already taken in a trip, so new members get a different one where possible. */
function colorsOf(memberIds: readonly MemberId[]): MemberColor[] {
  return memberIds.map((id) => store.getMember(id)?.color).filter((color): color is MemberColor => color !== undefined);
}

/** An existing contact by name, or a new member whose colour differs from `taken` (which it joins). */
function memberNamed(name: string, taken: MemberColor[]): MemberId {
  const existing = store.findMemberByName(name);
  if (existing) return existing.id;
  const created = store.addMember(name, taken);
  taken.push(created.color);
  return created.id;
}

/** Existing contacts by name; unknown names become new members. */
function membersFromNames(persona: MemberId, names: string[]): MemberId[] {
  const known = names.map((name) => store.findMemberByName(name)?.id).filter((id): id is MemberId => id !== undefined);
  const taken = colorsOf([persona, ...known]);
  return names.map((name) => memberNamed(name, taken));
}

// ---------- routes ----------

tripsRouter.get(
  '/members',
  route(() => store.listMembers()),
);

tripsRouter.get(
  '/trips',
  route((_req, res) => tripSummariesFor(personaOf(res))),
);

tripsRouter.post(
  '/trips',
  route((req, res) => {
    const persona = personaOf(res);
    const body = parseBody(createTripSchema, req.body);
    const state = createTripFor(persona, body, membersFromNames(persona, body.memberNames));
    announceTrip(state, persona, body);
    ensureProfileWishes(state.trip.id);
    startDestinationVote(state, persona, body);
    store.markRead(state.trip.id, persona);
    broadcastTrips();
    res.status(201);
    return state.trip;
  }),
);

tripsRouter.get(
  '/trips/:id',
  route((req, res) => {
    const { tripId, persona } = tripForPersona(req, res);
    return tripBundleFor(tripId, persona);
  }),
);

tripsRouter.post(
  '/trips/:id/read',
  route((req, res) => {
    const { tripId, persona } = tripForPersona(req, res);
    store.markRead(tripId, persona);
    broadcast(tripId, 'read');
    return { ok: true };
  }),
);
