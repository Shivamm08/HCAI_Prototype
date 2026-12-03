// See SPEC 3.6, 7.3 and 10
import { Router } from 'express';
import { z } from 'zod';
import { castVote, createPoll, pickCompromise } from '../domain/polls';
import { parseBody, route } from '../http';
import { tripForPersona } from '../persona';
import { broadcast } from '../realtime';
import { pollFor } from '../views';

export const pollsRouter = Router();

const optionSchema = z.union([
  z.string().trim().min(1).max(60),
  z.object({ label: z.string().trim().min(1).max(60), description: z.string().trim().max(140).optional() }),
]);

const createSchema = z.object({
  question: z.string().trim().min(1, 'Ask a question').max(140),
  options: z.array(optionSchema).min(2, 'Give at least 2 options').max(4, 'At most 4 options'),
  blind: z.boolean().default(true),
  /** 'destination': the result sets the trip's destinations (default while the trip has none). */
  topic: z.enum(['destination', 'other']).optional(),
});

const voteSchema = z.object({ optionId: z.string().min(1).nullable() });
const pickSchema = z.object({ suggestionId: z.string().min(1).nullable() });

/** "Ask the group". */
pollsRouter.post(
  '/trips/:id/polls',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(createSchema, req.body);
    const poll = createPoll(tripId, persona, body);
    broadcast(tripId, 'polls');
    res.status(201);
    return pollFor(poll, state, persona);
  }),
);

/** Vote, change the vote, or retract it with `{optionId: null}`. Votes stay hidden until everyone has voted. */
pollsRouter.post(
  '/trips/:id/polls/:pid/vote',
  route(async (req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(voteSchema, req.body);
    const poll = await castVote(tripId, String(req.params.pid), persona, body.optionId);
    broadcast(tripId, 'polls');
    return pollFor(poll, state, persona);
  }),
);

/** Second round after a tie (not blind); `{suggestionId: null}` takes the pick back. */
pollsRouter.post(
  '/trips/:id/polls/:pid/pick',
  route(async (req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(pickSchema, req.body);
    const poll = await pickCompromise(tripId, String(req.params.pid), persona, body.suggestionId);
    broadcast(tripId, 'polls');
    return pollFor(poll, state, persona);
  }),
);
