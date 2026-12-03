// See SPEC 7.1 step 7 and 7.7
import { plural, type ActivityEvent, type Conflict, type ID, type MemberId, type Message, type MessageAction } from '@fairvoyage/shared';
import { store } from '../store';

// The trip's activity log (read by the digest) and the two kinds of messages the
// app itself writes into the group chat: FairVoyage's AI messages and grey system lines.

export type ActivityActor = MemberId | 'fairvoyage';

/** Appends an event to the trip's activity log (used by the digest and the catch-up card). */
export function recordActivity(
  tripId: ID,
  type: ActivityEvent['type'],
  text: string,
  extra: { refId?: ID; actorId?: ActivityActor; at?: string } = {},
): ActivityEvent {
  return store.recordActivity(tripId, { type, text, ...extra });
}

/** Events after `since` (all of them when omitted), oldest first. */
export function activitySince(tripId: ID, since?: string): ActivityEvent[] {
  return store.listActivity(tripId, since);
}

/** A message from FairVoyage in the group chat, optionally with an action button. */
export function postAIMessage(tripId: ID, text: string, action?: MessageAction): Message {
  return store.addMessage(tripId, { authorId: 'fairvoyage', kind: 'ai', text, ...(action ? { action } : {}), source: 'app' });
}

/** A grey system line in the chat ("Alex created Japan Trip …"). */
export function postSystemMessage(tripId: ID, text: string, at?: string): Message {
  return store.addMessage(tripId, { authorId: 'system', kind: 'system', text, source: 'app', ...(at ? { at } : {}) });
}

/**
 * Tells the chat about newly found conflicts, so people who never open Decide still
 * hear about them (SPEC principle 1): "2 things to sort out [Work it out together]".
 * One conflict links straight to its page. Returns undefined when there is nothing new.
 */
export function announceConflicts(tripId: ID, created: readonly Pick<Conflict, 'id' | 'title'>[]): Message | undefined {
  const [first] = created;
  if (!first) return undefined;
  if (created.length === 1) {
    return postAIMessage(tripId, `1 thing to sort out: ${first.title}`, {
      label: 'Work it out together',
      to: `/trips/${tripId}/decide/conflicts/${first.id}`,
    });
  }
  return postAIMessage(tripId, `${plural(created.length, 'thing')} to sort out: ${created.map((item) => item.title).join(' · ')}`, {
    label: 'Work it out together',
    to: `/trips/${tripId}/decide?section=conflicts`,
  });
}
