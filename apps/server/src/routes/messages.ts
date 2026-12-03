// See SPEC 3.4 and 10
import { Router } from 'express';
import { z } from 'zod';
import { processMessage } from '../domain/organizer';
import { parseBody, route } from '../http';
import { tripForPersona } from '../persona';
import { broadcast } from '../realtime';
import { store } from '../store';
import { linkPreviewSchema } from '../validation';
import { messageFor } from '../views';

export const messagesRouter = Router();

export const MAX_MESSAGE_LENGTH = 4000;

const sendSchema = z
  .object({
    text: z.string().max(MAX_MESSAGE_LENGTH, `Messages are limited to ${MAX_MESSAGE_LENGTH} characters`).default(''),
    link: linkPreviewSchema.optional(),
  })
  .strict()
  .refine((body) => body.text.trim() !== '' || body.link !== undefined, 'Write a message or share a link');

/**
 * Sends a chat message as the persona. The organizer runs afterwards and broadcasts
 * "organized" when it is done; the returned message already says 'reading' (or 'ai-off').
 */
messagesRouter.post(
  '/trips/:id/messages',
  route((req, res) => {
    const { state, tripId, persona } = tripForPersona(req, res);
    const body = parseBody(sendSchema, req.body);
    const message = store.addMessage(tripId, {
      authorId: persona,
      text: body.text.trim(),
      kind: 'text',
      source: 'app',
      ...(body.link ? { link: body.link } : {}),
    });
    // Writing in the chat means you have seen it (resets the unread count and catch-up card).
    store.setReadMarker(tripId, persona, { at: message.at, messageId: message.id });
    processMessage(tripId, message.id).catch((error: unknown) => console.error('[organizer] Could not organize a message:', error));
    broadcast(tripId, 'message');
    res.status(201);
    return messageFor(message, state, persona);
  }),
);

// POST /trips/:id/sync ("Sync now" on the Ideas screen) lives in routes/ideas.ts: it calls
// organizer.syncAll and also refreshes diet warnings. Registering it here as well would
// shadow that route, because this router is mounted first.
