// See SPEC 3.2, 3.3, 7.8 and 10
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  addDays,
  formatDateRange,
  listNames,
  plural,
  toIsoDate,
  type DateWindow,
  type ImportMapping,
  type ImportParseResult,
  type ImportResult,
  type MemberColor,
  type MemberId,
  type Trip,
} from '@fairvoyage/shared';
import { Router } from 'express';
import { z } from 'zod';
import { aiInfo } from '../ai';
import { getConfig } from '../config';
import { postAIMessage, postSystemMessage, recordActivity } from '../domain/activity';
import { createPoll } from '../domain/polls';
import { describeExport, importChat, parse as parseWhatsApp, suggestMapping, type ImportOutcome, type ParsedExport } from '../domain/whatsapp';
import { ensureProfileWishes } from '../domain/wishes';
import { badRequest, notFound, parseBody, route } from '../http';
import { personaOf, tripForPersona } from '../persona';
import { broadcast, broadcastTrips } from '../realtime';
import { store, type TripState } from '../store';
import { dateWindowSchema } from '../validation';
import { tripBundleFor, tripSummariesFor } from '../views';

export const tripsRouter = Router();

const SAMPLE_FILE = 'whatsapp-sample-export.txt';
/** Imports are capped at 2 MB (the JSON parser for /trips/import allows that much). */
const MAX_IMPORT_CHARS = 2_000_000;
/** People one import may bring into a trip (each new name becomes a member). */
export const MAX_IMPORT_PEOPLE = 20;
const DESTINATION_VOTE_QUESTION = 'Where should we go?';

async function readSample(): Promise<string> {
  try {
    return await readFile(path.join(getConfig().samplesDir, SAMPLE_FILE), 'utf8');
  } catch {
    throw notFound('The sample export is missing (samples/whatsapp-sample-export.txt).', 'sample_missing');
  }
}

/** Without dates, a new trip starts a month from now and lasts five days. */
function defaultWindow(): DateWindow {
  const from = addDays(toIsoDate(new Date(store.now())), 30);
  return { from, to: addDays(from, 4) };
}

// ---------- request bodies ----------

const nameSchema = z.string().trim().min(1, 'Give the trip a name').max(80);
const destinationsSchema = z.array(z.string().trim().min(1).max(60)).max(8).default([]);
const exportTextSchema = z.string().max(MAX_IMPORT_CHARS, 'Imports are limited to 2 MB');
const timeZoneSchema = z.string().trim().max(64).optional();
const hasSource = (body: { text?: string; sample?: boolean }): boolean => body.sample === true || (body.text?.trim() ?? '') !== '';
const SOURCE_MESSAGE = 'Send the exported chat text, or sample: true';

const createTripSchema = z.object({
  name: nameSchema,
  destinations: destinationsSchema,
  destinationUndecided: z.boolean().optional(),
  dateWindow: dateWindowSchema.optional(),
  memberNames: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  start: z.literal('blank').default('blank'),
});

const parseSchema = z
  .object({ text: exportTextSchema.optional(), sample: z.boolean().optional(), timeZone: timeZoneSchema })
  .refine(hasSource, SOURCE_MESSAGE);

const mappingTargetSchema = z.union([z.string().trim().min(1).max(60), z.object({ newName: z.string().trim().min(1).max(40) }), z.null()]);

const importSchema = z
  .object({
    name: nameSchema,
    destinations: destinationsSchema,
    destinationUndecided: z.boolean().optional(),
    dateWindow: dateWindowSchema.optional(),
    text: exportTextSchema.optional(),
    sample: z.boolean().optional(),
    mapping: z.record(mappingTargetSchema).default({}),
    source: z.enum(['whatsapp-import', 'paste']).optional(),
    timeZone: timeZoneSchema,
  })
  .refine(hasSource, SOURCE_MESSAGE);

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
function createTripFor(persona: MemberId, basics: TripBasics, memberIds: MemberId[], source: Trip['source']): TripState {
  const vote = destinationVoteOptions(basics);
  return store.createTrip({
    name: basics.name,
    destinations: vote ? [] : basics.destinations,
    destinationUndecided: basics.destinationUndecided === true || basics.destinations.length === 0,
    dateWindow: basics.dateWindow ?? defaultWindow(),
    currency: store.getProfile(persona).typicalBudget?.currency ?? 'EUR',
    memberIds: [persona, ...memberIds],
    createdBy: persona,
    source,
  });
}

/** The grey first line: "Alex created Ski weekend · Zermatt · Jan 15–17 · 3 members". */
function announceTrip(state: TripState, persona: MemberId, verb: 'created' | 'imported', basics: TripBasics): void {
  const { trip } = state;
  const vote = destinationVoteOptions(basics);
  const where = vote ? `${vote.join(' or ')}?` : trip.destinations.length > 0 ? trip.destinations.join(' & ') : 'Destination undecided';
  postSystemMessage(
    trip.id,
    `${store.memberName(persona)} ${verb} ${trip.name} · ${where} · ${formatDateRange(trip.dateWindow.from, trip.dateWindow.to)} · ${plural(trip.memberIds.length, 'member')}`,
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

// ---------- importing ----------

function parseExport(text: string, timeZone: string | undefined): ParsedExport {
  return parseWhatsApp(text, { ...(timeZone ? { timeZone } : {}), now: new Date(store.now()) });
}

/**
 * Export name → member. Names the person did not map get the same first guess the
 * preview showed; `null` leaves that person's messages out. New names become members
 * only when the import goes ahead.
 */
function resolveAuthors(persona: MemberId, parsed: ParsedExport, mapping: ImportMapping): Record<string, MemberId> {
  const guess = suggestMapping(parsed.authors, store.listMembers());
  // Export names are free text, so only the mapping's own entries count ("constructor" is a name, not a method).
  const chosen = (author: string) => (Object.hasOwn(mapping, author) ? mapping[author] : undefined);
  const guessed = (author: string) => (Object.hasOwn(guess, author) ? guess[author] : undefined);
  const targets = parsed.authors.map((author) => [author, chosen(author) === undefined ? guessed(author) : chosen(author)] as const);

  for (const [author, target] of targets) {
    if (typeof target === 'string' && !store.getMember(target)) {
      throw badRequest(`There is no member "${target}" for ${author}.`, 'member_not_found');
    }
  }
  const kept = new Set(targets.filter(([, target]) => target !== null).map(([author]) => author));
  if (!parsed.messages.some((message) => kept.has(message.author))) {
    throw badRequest('Choose at least one person whose messages to import.', 'empty_import');
  }
  if (kept.size > MAX_IMPORT_PEOPLE) {
    throw badRequest(
      `This chat has ${kept.size} people. A trip can bring in up to ${MAX_IMPORT_PEOPLE}, so choose "Leave out" for the people who are not travelling.`,
      'too_many_people',
    );
  }

  const mappedIds = targets.flatMap(([, target]) => (typeof target === 'string' ? [target] : []));
  const taken = colorsOf([persona, ...mappedIds]);
  const authorIds = new Map<string, MemberId>();
  for (const [author, target] of targets) {
    if (target === null || target === undefined) continue;
    authorIds.set(author, typeof target === 'string' ? target : memberNamed(target.newName, taken));
  }
  return Object.fromEntries(authorIds);
}

/** Members whose messages FairVoyage may not read (AI processing or chat permission off). */
function membersWithAIOff(memberIds: readonly MemberId[]): MemberId[] {
  return [...new Set(memberIds)].filter((id) => {
    const { permissions } = store.getProfile(id);
    return !permissions.aiProcessing || !permissions.chat;
  });
}

/** FairVoyage's note in the chat: "Organized 38 messages: 9 ideas, 7 wishes waiting for confirmation." */
function organizedNote(outcome: ImportOutcome, aiOffFor: readonly MemberId[]): string {
  const count = plural(outcome.messageIds.length, 'message');
  if (aiInfo().mode === 'off') return `Imported ${count}. AI is off on this server, so nothing was organized.`;
  const parts = [`Organized ${count}: ${plural(outcome.ideas, 'idea')}, ${plural(outcome.wishes, 'wish', 'wishes')} waiting for confirmation.`];
  if (outcome.unreadable > 0) parts.push(`${plural(outcome.unreadable, 'photo')} couldn't be read, so check ${outcome.unreadable === 1 ? 'it' : 'them'} in Ideas.`);
  if (aiOffFor.length > 0) {
    parts.push(`I didn't read messages from ${listNames(aiOffFor.map((id) => store.memberName(id)))}, because AI processing is off for them.`);
  }
  return parts.join(' ');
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

/** New trip, "Blank chat". */
tripsRouter.post(
  '/trips',
  route((req, res) => {
    const persona = personaOf(res);
    const body = parseBody(createTripSchema, req.body);
    const state = createTripFor(persona, body, membersFromNames(persona, body.memberNames), 'app');
    announceTrip(state, persona, 'created', body);
    ensureProfileWishes(state.trip.id);
    startDestinationVote(state, persona, body);
    store.markRead(state.trip.id, persona);
    broadcastTrips();
    res.status(201);
    return state.trip;
  }),
);

/** Preview of an export (or pasted messages) before importing: counts, names and a first mapping guess. */
tripsRouter.post(
  '/trips/import/parse',
  route(async (req) => {
    const body = parseBody(parseSchema, req.body);
    const parsed = parseExport(body.sample ? await readSample() : body.text!, body.timeZone);
    const result: ImportParseResult = { ...describeExport(parsed), suggestedMapping: suggestMapping(parsed.authors, store.listMembers()) };
    return result;
  }),
);

/** New trip from a WhatsApp export or pasted messages: stores the history, organizes it once, broadcasts once. */
tripsRouter.post(
  '/trips/import',
  route(async (req, res) => {
    const persona = personaOf(res);
    const body = parseBody(importSchema, req.body);
    const parsed = parseExport(body.sample ? await readSample() : body.text!, body.timeZone);
    if (parsed.messages.length === 0) {
      throw badRequest('No messages found. Is this a WhatsApp "Export chat" file?', 'empty_import');
    }

    const authorIds = resolveAuthors(persona, parsed, body.mapping);
    const source = body.source ?? 'whatsapp-import';
    const state = createTripFor(persona, body, Object.values(authorIds), source);
    const tripId = state.trip.id;
    ensureProfileWishes(tripId);
    const outcome = await importChat(tripId, parsed, authorIds, {
      // After the imported history, before FairVoyage's notes about it.
      onStored: () => announceTrip(state, persona, 'imported', body),
    });

    const from = source === 'paste' ? 'pasted messages' : 'a WhatsApp export';
    recordActivity(tripId, 'import', `${store.memberName(persona)} imported ${plural(outcome.messageIds.length, 'message')} from ${from}`, { actorId: persona });
    postAIMessage(tripId, organizedNote(outcome, membersWithAIOff(Object.values(authorIds))), { label: 'Open ideas', to: `/trips/${tripId}/ideas` });
    startDestinationVote(state, persona, body);
    store.markRead(tripId, persona);
    broadcastTrips();

    res.status(201);
    const result: ImportResult = {
      trip: structuredClone(state.trip),
      organized: {
        ideas: outcome.ideas,
        wishes: outcome.wishes,
        conflicts: outcome.conflicts,
        messages: outcome.messageIds.length,
        unreadable: outcome.unreadable,
      },
    };
    return result;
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

tripsRouter.get(
  '/samples/whatsapp',
  route(async (_req, res) => {
    res.type('text/plain; charset=utf-8').send(await readSample());
  }),
);
