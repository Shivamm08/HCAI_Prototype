import { DEFAULT_PERSONA_ID, PERSONA_HEADER, type ID, type MemberId } from '@fairvoyage/shared';
import type { NextFunction, Request, Response } from 'express';
import { badRequest, forbidden } from './http';
import { store, type TripState } from './store';

// The demo has no accounts: the web app says who is acting in the x-member-id
// header (default "alex"). Routes that act for someone call personaOf(res).

const PERSONA_LOCAL = 'personaId';
const UNKNOWN_LOCAL = 'unknownPersona';

/** Reads the header. An unknown id only fails in routes that need a persona. */
export function personaMiddleware(req: Request, res: Response, next: NextFunction): void {
  const raw = req.header(PERSONA_HEADER)?.trim().toLowerCase();
  const id = raw || DEFAULT_PERSONA_ID;
  if (store.getMember(id)) res.locals[PERSONA_LOCAL] = id;
  else res.locals[UNKNOWN_LOCAL] = id;
  next();
}

/** The member acting in this request; 400 `unknown_member` if the header names nobody we know. */
export function personaOf(res: Response): MemberId {
  const id = res.locals[PERSONA_LOCAL] as MemberId | undefined;
  if (id) return id;
  const unknown = res.locals[UNKNOWN_LOCAL] as string | undefined;
  throw badRequest(`There is no member "${unknown ?? ''}". Pick someone else in the demo toolbar.`, 'unknown_member');
}

/** The trip from `:id` plus the acting persona, who must be a member of it (403 `not_member`). */
export function tripForPersona(req: Request, res: Response): { state: TripState; persona: MemberId; tripId: ID } {
  const persona = personaOf(res);
  const tripId = String(req.params.id);
  const state = store.requireTripState(tripId);
  if (!state.trip.memberIds.includes(persona)) {
    throw forbidden(`${store.memberName(persona)} is not in "${state.trip.name}".`, 'not_member');
  }
  return { state, persona, tripId };
}
