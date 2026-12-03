// See SPEC 3.6 and 10
import { Router } from 'express';
import { z } from 'zod';
import { flag, moreSuggestions, resolve, undo, unflag } from '../domain/conflicts';
import { conflict as conflictError, parseBody, route } from '../http';
import { tripForPersona } from '../persona';
import { broadcast } from '../realtime';
import { store } from '../store';
import { conflictFor } from '../views';

export const conflictsRouter = Router();

const resolveSchema = z.object({ suggestionId: z.string().min(1) });

/**
 * "Suggest another": one more suggestion, up to 5 (409 no_more_suggestions after that).
 * It asks the AI, so it is not available to someone who turned AI processing off (409 ai_off).
 */
conflictsRouter.post(
  '/trips/:id/conflicts/:cid/more',
  route(async (req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    if (!store.getProfile(persona).permissions.aiProcessing) {
      throw conflictError("AI processing is off for you, so FairVoyage can't suggest more options. You can turn it on in Data permissions.", 'ai_off');
    }
    const conflict = await moreSuggestions(tripId, String(req.params.cid));
    broadcast(tripId, 'conflicts');
    return conflictFor(conflict, state, persona);
  }),
);

/** "Accept & update plan". */
conflictsRouter.post(
  '/trips/:id/conflicts/:cid/resolve',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(resolveSchema, req.body);
    const conflict = resolve(tripId, String(req.params.cid), body.suggestionId, persona);
    broadcast(tripId, 'conflicts');
    return conflictFor(conflict, state, persona);
  }),
);

/** "Keep flagged", "Unflag" and "Undo" (back to open; a quick Undo of an accept also takes its chat message back). */
const ACTIONS = {
  flag: (tripId: string, conflictId: string) => flag(tripId, conflictId),
  unflag: (tripId: string, conflictId: string) => unflag(tripId, conflictId),
  undo: (tripId: string, conflictId: string, persona: string) => undo(tripId, conflictId, persona),
} as const;

for (const [action, run] of Object.entries(ACTIONS)) {
  conflictsRouter.post(
    `/trips/:id/conflicts/:cid/${action}`,
    route((req, res) => {
      const { state, tripId, persona } = tripForPersona(req, res);
      const conflict = run(tripId, String(req.params.cid), persona);
      broadcast(tripId, 'conflicts');
      return conflictFor(conflict, state, persona);
    }),
  );
}
