// Every change the ideas organizer makes, with optimistic updates and the 6 s Undo
// toast of SPEC principle 7. The server broadcasts each change, so other tabs follow.
import { IDEA_CATEGORY_INFO, plural, type Idea, type IdeaPatch, type SyncResult, type TripBundle } from '@fairvoyage/shared';
import { api, apiPaths, getQueryData, optimistic, setQueryData, useMutation, type ApiRequestError } from '../../api/hooks';
import { useToast } from '../../design/components';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { undoIdeaChange } from './ideasApi';

export interface AddIdeaOutcome {
  idea: Idea;
  /** false when the link or name was already an idea; the existing idea is returned. */
  created: boolean;
}

export interface IdeaActions {
  /** Thumbs-up for the persona (on) or taking it back, with an Undo toast. */
  vote: (idea: Idea, on: boolean) => void;
  /** PATCH with an Undo toast that says `message`. Resolves to the saved idea, or undefined on error. */
  update: (idea: Idea, patch: IdeaPatch, message: string) => Promise<Idea | undefined>;
  /** "Skip" an unreadable screenshot (DELETE), with Undo. */
  skip: (idea: Idea) => void;
  /** "Add idea": a link or a name, through the same extraction as chat messages. */
  add: (text: string) => Promise<AddIdeaOutcome | undefined>;
  /** "Sync now": re-runs the organizer over every message and reports what was new. */
  sync: () => void;
  syncing: boolean;
  adding: boolean;
  saving: boolean;
}

/** What an edit looks like right away, before the server answers (edited details are verified by you). */
export function applyIdeaPatch(idea: Idea, patch: IdeaPatch, personaId: string): Idea {
  const next: Idea = { ...idea };
  if (patch.status) next.status = patch.status;
  if (patch.category) next.category = patch.category;
  if (patch.title?.trim()) {
    next.title = patch.title.trim();
    next.readable = true;
  }
  if (patch.city !== undefined) next.city = patch.city.trim() || undefined;
  if (patch.area !== undefined) next.area = patch.area.trim() || undefined;
  if (patch.price !== undefined) next.price = patch.price === null ? { status: 'notFound' } : { value: patch.price, status: 'verified', verifiedBy: personaId };
  if (patch.hours !== undefined) next.hours = patch.hours === null ? { status: 'notFound' } : { value: patch.hours.trim(), status: 'verified', verifiedBy: personaId };
  if (patch.location !== undefined) {
    next.location = patch.location === null ? { status: 'notFound' } : { value: patch.location.trim(), status: 'verified', verifiedBy: personaId };
  }
  return next;
}

/** "+2 new ideas", "No new ideas", plus wishes and conflicts when the sync found some. */
export function syncMessage(result: SyncResult): string {
  const parts = [result.newIdeas > 0 ? `+${plural(result.newIdeas, 'new idea')}` : 'No new ideas'];
  if (result.newWishes > 0) parts.push(`+${plural(result.newWishes, 'wish', 'wishes')} to confirm`);
  if (result.newConflicts > 0) parts.push(`${plural(result.newConflicts, 'new thing')} to sort out`);
  return parts.join(' · ');
}

export function useIdeaActions(): IdeaActions {
  const { tripId } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();
  const tripPath = apiPaths.trip(tripId);

  const changeIdea = (ideaId: string, change: (idea: Idea) => Idea) =>
    optimistic<TripBundle>(tripPath, (bundle) => ({ ...bundle, ideas: bundle.ideas.map((idea) => (idea.id === ideaId ? change(idea) : idea)) }));
  const showError = (error: ApiRequestError) => toast.error(error.message);

  const undo = useMutation((ideaId: string) => undoIdeaChange(tripId, ideaId), {
    refetch: [tripPath],
    onError: (error) => toast.error(error.code === 'nothing_to_undo' ? 'Too late to undo that change.' : error.message),
  });
  const undoLater = (idea: Idea) => () => void undo.mutate(idea.id);

  const voteMutation = useMutation(
    ({ idea, on }: { idea: Idea; on: boolean; quiet?: boolean }) => api.voteIdea(tripId, idea.id, on),
    {
      optimistic: ({ idea, on }) =>
        changeIdea(idea.id, (current) => ({
          ...current,
          votes: on ? [...current.votes.filter((id) => id !== personaId), personaId] : current.votes.filter((id) => id !== personaId),
        })),
      refetch: [tripPath],
      onSuccess: (_result, { idea, on, quiet }) => {
        if (quiet) return;
        toast.undo(on ? `Voted for ${idea.title}` : `Vote taken back from ${idea.title}`, () => void voteMutation.mutate({ idea, on: !on, quiet: true }));
      },
      onError: showError,
    },
  );

  const updateMutation = useMutation(({ idea, patch }: { idea: Idea; patch: IdeaPatch; message: string }) => api.updateIdea(tripId, idea.id, patch), {
    optimistic: ({ idea, patch }) => changeIdea(idea.id, (current) => applyIdeaPatch(current, patch, personaId)),
    refetch: [tripPath],
    onSuccess: (_result, { idea, message }) => toast.undo(message, undoLater(idea)),
    onError: showError,
  });

  const skipMutation = useMutation((idea: Idea) => api.deleteIdea(tripId, idea.id), {
    optimistic: (idea) => optimistic<TripBundle>(tripPath, (bundle) => ({ ...bundle, ideas: bundle.ideas.filter((item) => item.id !== idea.id) })),
    refetch: [tripPath],
    onSuccess: (_result, idea) => toast.undo(`Skipped ${idea.title}. It won't come back on sync.`, undoLater(idea)),
    onError: showError,
  });

  const addMutation = useMutation((text: string) => api.addIdea(tripId, text), { refetch: [tripPath], onError: showError });

  const syncMutation = useMutation(() => api.sync(tripId), {
    refetch: [tripPath],
    onSuccess: (result) => toast.show({ message: syncMessage(result), tone: result.newIdeas > 0 ? 'success' : 'neutral' }),
    onError: showError,
  });

  return {
    vote: (idea, on) => void voteMutation.mutate({ idea, on }),
    update: (idea, patch, message) => updateMutation.mutate({ idea, patch, message }),
    skip: (idea) => void skipMutation.mutate(idea),
    add: async (text) => {
      const known = new Set(getQueryData<TripBundle>(tripPath)?.ideas.map((idea) => idea.id) ?? []);
      const idea = await addMutation.mutate(text);
      if (!idea) return undefined;
      const created = !known.has(idea.id);
      // Show it at once; the refetch that follows brings the server's view.
      setQueryData<TripBundle>(tripPath, (bundle) =>
        bundle && !bundle.ideas.some((item) => item.id === idea.id) ? { ...bundle, ideas: [...bundle.ideas, idea] } : bundle,
      );
      if (created) toast.undo(`Added ${idea.title} to ${IDEA_CATEGORY_INFO[idea.category].label}`, undoLater(idea));
      else toast.show({ message: `${idea.title} is already in your ideas` });
      return { idea, created };
    },
    sync: () => void syncMutation.mutate(),
    syncing: syncMutation.pending,
    adding: addMutation.pending,
    saving: updateMutation.pending,
  };
}
