// See SPEC 3.6 and 10
import { Router } from 'express';
import { z } from 'zod';
import { recheckAndAnnounce } from '../domain/conflicts';
import { createWish, updateWish } from '../domain/wishes';
import { parseBody, route } from '../http';
import { tripForPersona } from '../persona';
import { broadcast } from '../realtime';
import { wishTypeSchema, wishValueSchema } from '../validation';
import { wishFor } from '../views';

export const wishesRouter = Router();

const labelSchema = z.string().trim().min(1, 'A wish needs a label').max(80);
const strengthSchema = z.enum(['hard', 'soft']);
const visibilitySchema = z.enum(['group', 'private']);

const createSchema = z.object({
  type: wishTypeSchema,
  label: labelSchema,
  strength: strengthSchema,
  visibility: visibilitySchema.default('group'),
  value: wishValueSchema.optional(),
});

const patchSchema = z
  .object({
    status: z.enum(['suggested', 'confirmed', 'dismissed']).optional(),
    label: labelSchema.optional(),
    strength: strengthSchema.optional(),
    visibility: visibilitySchema.optional(),
    value: wishValueSchema.nullable().optional(),
  })
  .strict();

// After every change, conflicts are re-detected; new ones are announced in the chat
// (SPEC principle 1), and a quick Undo brings back the earlier conflict quietly.

/** A wish the persona adds for themselves (confirmed straight away). */
wishesRouter.post(
  '/trips/:id/wishes',
  route(async (req, res) => {
    const { tripId, persona } = tripForPersona(req, res);
    const body = parseBody(createSchema, req.body);
    const wish = createWish(tripId, persona, body);
    await recheckAndAnnounce(tripId);
    broadcast(tripId, 'wishes');
    res.status(201);
    return wishFor(wish, persona);
  }),
);

/** Confirm / edit / dismiss / Group or Private. Owner only (403 otherwise). */
wishesRouter.patch(
  '/trips/:id/wishes/:wid',
  route(async (req, res) => {
    const { tripId, persona } = tripForPersona(req, res);
    const body = parseBody(patchSchema, req.body);
    const wish = updateWish(tripId, String(req.params.wid), persona, body);
    await recheckAndAnnounce(tripId);
    broadcast(tripId, 'wishes');
    return wishFor(wish, persona);
  }),
);
