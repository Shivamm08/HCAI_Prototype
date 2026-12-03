// See SPEC 3.8 and 10
import { normalizeText, type MemberId, type ProfileExport, type ProfilePatch } from '@fairvoyage/shared';
import { Router } from 'express';
import { z } from 'zod';
import { recheck } from '../domain/conflicts';
import { removeMemberWishes } from '../domain/wishes';
import { forbidden, parseBody, route } from '../http';
import { personaOf } from '../persona';
import { broadcast } from '../realtime';
import { store } from '../store';
import { currencySchema } from '../validation';

// The persona's travel profile, data permissions, "Download my data" and
// "Delete my data from this trip". There is deliberately no gender (or similar)
// field: the profile only holds what the organizer needs (data minimization).

export const profileRouter = Router();

/** Trimmed, without empty entries and without case-insensitive duplicates ("Hostel", "hostel"). */
const listSchema = z
  .array(z.string().trim().max(40))
  .max(20)
  .transform((items) => {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = normalizeText(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

/** A three-letter airport code ("zrh" → "ZRH"); an empty string removes it. */
const homeAirportSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((code) => code === '' || /^[A-Z]{3}$/.test(code), 'Use a three-letter airport code, like ZRH');

/** Typical budget: per night or for the whole trip (SPEC 3.8). */
const budgetSchema = z.object({
  amount: z.number().finite().positive().max(1_000_000),
  currency: currencySchema,
  per: z.enum(['night', 'trip']),
});

const patchSchema = z
  .object({
    homeAirport: homeAirportSchema.optional(),
    stayStyles: listSchema.optional(),
    pace: z.enum(['relaxed', 'balanced', 'packed']).optional(),
    interests: listSchema.optional(),
    diet: z.enum(['none', 'vegetarian', 'vegan', 'halal', 'kosher', 'other']).optional(),
    typicalBudget: budgetSchema.nullable().optional(),
    useInEveryTrip: z.boolean().optional(),
    permissions: z
      .object({
        chat: z.boolean().optional(),
        calendar: z.boolean().optional(),
        bookingMaps: z.boolean().optional(),
        aiProcessing: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

profileRouter.get(
  '/profile',
  route((_req, res) => store.getProfile(personaOf(res))),
);

profileRouter.patch(
  '/profile',
  route((req, res) => {
    const persona = personaOf(res);
    const { homeAirport, ...rest } = parseBody(patchSchema, req.body);
    const patch: ProfilePatch = homeAirport ? { ...rest, homeAirport } : rest;
    const updated = store.updateProfile(persona, patch);
    if (homeAirport === '') {
      // An empty code removes the airport (the store merges patches, so drop the key here).
      delete updated.homeAirport;
      store.markDirty();
    }
    return updated;
  }),
);

/** The trips a member is in, as stored. */
function tripsOf(memberId: MemberId) {
  return store.listTripStates().filter((state) => state.trip.memberIds.includes(memberId));
}

/** "Download my data": this persona's profile, wishes, messages and votes as a JSON file. */
profileRouter.get(
  '/profile/export',
  route((_req, res) => {
    const persona = personaOf(res);
    const trips: ProfileExport['trips'] = tripsOf(persona).map((state) => ({
      tripId: state.trip.id,
      name: state.trip.name,
      wishes: structuredClone(state.wishes.filter((wish) => wish.memberId === persona)),
      messages: structuredClone(state.messages.filter((message) => message.authorId === persona)),
      pollVotes: state.polls.flatMap((poll) => {
        const optionId = poll.votes[persona];
        return optionId !== undefined ? [{ pollId: poll.id, question: poll.question, optionId }] : [];
      }),
      ideaVotes: state.ideas.filter((idea) => idea.votes.includes(persona)).map((idea) => ({ ideaId: idea.id, title: idea.title })),
      planResponses: state.plans.flatMap((plan) => {
        const response = plan.approvals[persona];
        return response ? [{ version: plan.version, response }] : [];
      }),
    }));
    const data: ProfileExport = {
      exportedAt: store.now(),
      member: structuredClone(store.requireMember(persona)),
      profile: structuredClone(store.getProfile(persona)),
      trips,
    };
    res.attachment(`fairvoyage-${persona}-data.json`);
    res.setHeader('Cache-Control', 'no-store');
    return data;
  }),
);

/**
 * "Delete my data from this trip": removes the persona's wishes there (asked first in the UI).
 * Conflicts that depended on them are re-checked, and everyone in the trip gets the update.
 */
profileRouter.delete(
  '/profile/trip-data/:tripId',
  route(async (req, res) => {
    const persona = personaOf(res);
    const tripId = String(req.params.tripId);
    const state = store.requireTripState(tripId);
    if (!state.trip.memberIds.includes(persona)) throw forbidden(`${store.memberName(persona)} is not in "${state.trip.name}".`, 'not_member');
    const removed = removeMemberWishes(tripId, persona);
    if (removed > 0) await recheck(tripId);
    broadcast(tripId, 'wishes');
    return { ok: true, removed };
  }),
);
