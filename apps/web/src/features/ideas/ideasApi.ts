// Ideas endpoints that the shared api module does not list yet.
import type { Idea } from '@fairvoyage/shared';
import { apiPost } from '../../api/client';

const enc = encodeURIComponent;

/** What POST /trips/:id/ideas/:iid/undo returns: the idea, or {removed} when an add was taken back. */
export type IdeaUndoResult = Idea | { ok: true; removed: true };

/** Takes back the persona's last change to an idea (edit, status, category, skip or add). 409 nothing_to_undo when too late. */
export function undoIdeaChange(tripId: string, ideaId: string): Promise<IdeaUndoResult> {
  return apiPost<IdeaUndoResult>(`/trips/${enc(tripId)}/ideas/${enc(ideaId)}/undo`);
}
