// See SPEC 3.5 and 10: the ideas organizer API and "Sync now".
import type { Idea, SyncResult } from '@fairvoyage/shared';
import { Router } from 'express';
import { z } from 'zod';
import { addIdeaFromText, deleteIdea, ideaFor, recheckConflicts, refreshDietWarnings, undoIdeaChange, updateIdea, voteIdea } from '../domain/ideas';
import { syncAll } from '../domain/organizer';
import { parseBody, route } from '../http';
import { tripForPersona } from '../persona';
import { broadcast } from '../realtime';
import type { TripState } from '../store';
import { ideaCategorySchema, moneySchema } from '../validation';

export const ideasRouter = Router();

const addSchema = z.object({ text: z.string().trim().min(1, 'Paste a link or type a name').max(2000) }).strict();

const patchSchema = z
  .object({
    status: z.enum(['new', 'shortlisted', 'maybe', 'dropped']).optional(),
    category: ideaCategorySchema.optional(),
    title: z.string().trim().min(1, 'Give the idea a name').max(120).optional(),
    city: z.string().trim().max(60).optional(),
    area: z.string().trim().max(60).optional(),
    price: moneySchema.nullable().optional(),
    hours: z.string().trim().min(1, 'Write the opening hours, or clear them').max(80).nullable().optional(),
    location: z.string().trim().min(1, 'Write the address or area, or clear it').max(120).nullable().optional(),
  })
  .strict();

const voteSchema = z.object({ on: z.boolean() }).strict();

/** Ideas always leave the server through ideaFor(): private diets stay private, "your" for the viewer. */
const view = (idea: Idea, state: TripState, persona: string): Idea => ideaFor(idea, state, persona);

/** "Add idea": a pasted link or a typed name. 201 with the new idea, 200 with the existing one. */
ideasRouter.post(
  '/trips/:id/ideas',
  route(async (req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(addSchema, req.body);
    const { idea, created } = await addIdeaFromText(tripId, persona, body.text);
    if (created) {
      await recheckConflicts(tripId);
      broadcast(tripId, 'ideas');
    }
    res.status(created ? 201 : 200);
    return view(idea, state, persona);
  }),
);

/** Edits from the idea sheet; edited details become "Verified" by the persona. */
ideasRouter.patch(
  '/trips/:id/ideas/:iid',
  route(async (req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(patchSchema, req.body);
    const idea = updateIdea(tripId, String(req.params.iid), persona, body);
    await recheckConflicts(tripId);
    broadcast(tripId, 'ideas');
    return view(idea, state, persona);
  }),
);

ideasRouter.post(
  '/trips/:id/ideas/:iid/vote',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(voteSchema, req.body);
    const idea = voteIdea(tripId, String(req.params.iid), persona, body.on);
    broadcast(tripId, 'ideas');
    return view(idea, state, persona);
  }),
);

/** "Skip" on an unreadable screenshot. The organizer will not bring it back. */
ideasRouter.delete(
  '/trips/:id/ideas/:iid',
  route(async (req, res) => {
    const { tripId, persona } = tripForPersona(req, res);
    deleteIdea(tripId, String(req.params.iid), persona);
    await recheckConflicts(tripId);
    broadcast(tripId, 'ideas');
    return { ok: true };
  }),
);

/**
 * Undo of the persona's last change to this idea (edit, status, category, skip or add), for the
 * Undo toast. Returns the idea, or {ok, removed: true} when an add was taken back.
 */
ideasRouter.post(
  '/trips/:id/ideas/:iid/undo',
  route(async (req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const result = undoIdeaChange(tripId, String(req.params.iid), persona);
    await recheckConflicts(tripId, { announce: false });
    broadcast(tripId, 'ideas');
    return result.idea ? view(result.idea, state, persona) : { ok: true, removed: true };
  }),
);

/** "Sync now": re-runs the organizer over every message (idempotent) and refreshes diet warnings. */
ideasRouter.post(
  '/trips/:id/sync',
  route(async (req, res): Promise<SyncResult> => {
    const { tripId } = tripForPersona(req, res);
    const result = await syncAll(tripId);
    if (refreshDietWarnings(tripId) > 0) broadcast(tripId, 'ideas');
    return result;
  }),
);
