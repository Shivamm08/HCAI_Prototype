// See SPEC 3.7 and 10. Plan versions: draft, share, lock, change, respond, accept, restore, bookings, diff and calendar export.
import type { Request } from 'express';
import { Router } from 'express';
import { z } from 'zod';
import { announceNextVersion, draftNextVersion } from '../domain/changeRequest';
import { build as buildIcs } from '../domain/ics';
import { acceptHardLimits, compare, createDraft, lockDay, respond, restore, sharePlan, updateBooking } from '../domain/plan';
import { badRequest, parseBody, route } from '../http';
import { tripForPersona } from '../persona';
import { broadcast } from '../realtime';
import { store } from '../store';
import { httpUrlSchema, isoDateSchema, versionSchema } from '../validation';
import { planFor } from '../views';

export const plansRouter = Router();

const lockSchema = z.object({ date: isoDateSchema, locked: z.boolean() });
const changeSchema = z.object({ text: z.string().trim().min(1, 'Say what should change').max(1000) });
const respondSchema = z.object({ response: z.enum(['approved', 'canLiveWith', 'changeRequested', 'pending']) });
const acceptSchema = z.object({ accepted: z.boolean().default(true) });
const bookingSchema = z
  .object({
    assigneeId: z.string().min(1).nullable().optional(),
    status: z.enum(['todo', 'booked']).optional(),
    confirmationUrl: z.union([httpUrlSchema, z.literal('')]).nullable().optional(),
  })
  .strict();

function versionOf(req: Request, param = 'v'): number {
  const parsed = versionSchema.safeParse(req.params[param]);
  if (!parsed.success) throw badRequest('Plan versions are numbers, like 2.', 'invalid_version');
  return parsed.data;
}

/** Draft the next plan version. */
plansRouter.post(
  '/trips/:id/plans',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const plan = createDraft(tripId, persona);
    broadcast(tripId, 'plans');
    res.status(201);
    return planFor(plan, state, persona);
  }),
);

plansRouter.get(
  '/trips/:id/plans/compare/:from/:to',
  route((req, res) => {
    const { tripId } = tripForPersona(req, res);
    return compare(tripId, versionOf(req, 'from'), versionOf(req, 'to'));
  }),
);

plansRouter.post(
  '/trips/:id/plans/:v/share',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const plan = sharePlan(tripId, versionOf(req), persona);
    broadcast(tripId, 'plans');
    return planFor(plan, state, persona);
  }),
);

plansRouter.post(
  '/trips/:id/plans/:v/lock',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(lockSchema, req.body);
    const plan = lockDay(tripId, versionOf(req), body.date, body.locked);
    broadcast(tripId, 'plans');
    return planFor(plan, state, persona);
  }),
);

/** "Request a change": drafts v(n+1) and posts it in the chat. Returns the new draft. */
plansRouter.post(
  '/trips/:id/plans/:v/change',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(changeSchema, req.body);
    const base = store.requirePlan(tripId, versionOf(req));
    const request = { by: persona, text: body.text };
    const next = draftNextVersion(tripId, base, request);
    announceNextVersion(tripId, base, next, request);
    broadcast(tripId, 'plans');
    res.status(201);
    return planFor(next, state, persona);
  }),
);

plansRouter.post(
  '/trips/:id/plans/:v/respond',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(respondSchema, req.body);
    const plan = respond(tripId, versionOf(req), persona, body.response);
    broadcast(tripId, 'plans');
    return planFor(plan, state, persona);
  }),
);

/** "I accept this": the persona accepts that this version breaks one of their hard limits (or takes it back). */
plansRouter.post(
  '/trips/:id/plans/:v/accept',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(acceptSchema, req.body ?? {});
    const plan = acceptHardLimits(tripId, versionOf(req), persona, body.accepted);
    broadcast(tripId, 'plans');
    return planFor(plan, state, persona);
  }),
);

/** "Restore vN" / "Reopen": a new draft copied from version v. */
plansRouter.post(
  '/trips/:id/plans/:v/restore',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const plan = restore(tripId, versionOf(req), persona);
    broadcast(tripId, 'plans');
    res.status(201);
    return planFor(plan, state, persona);
  }),
);

plansRouter.patch(
  '/trips/:id/plans/:v/items/:itemId/booking',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(bookingSchema, req.body);
    if (body.assigneeId && !state.trip.memberIds.includes(body.assigneeId)) {
      throw badRequest('Only trip members can be assigned a booking.', 'not_member');
    }
    const plan = updateBooking(tripId, versionOf(req), String(req.params.itemId), body);
    broadcast(tripId, 'plans');
    return planFor(plan, state, persona);
  }),
);

/** Calendar export of a plan version. */
plansRouter.get(
  '/trips/:id/plans/:v/ics',
  route((req, res) => {
    const { state, tripId } = tripForPersona(req, res);
    const version = versionOf(req);
    const plan = store.requirePlan(tripId, version);
    res.type('text/calendar; charset=utf-8');
    res.attachment(`${tripId}-plan-v${version}.ics`);
    res.send(buildIcs(plan, state.trip, new Date(), (id) => store.memberName(id)));
  }),
);
