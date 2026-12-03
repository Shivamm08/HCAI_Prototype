// One bottom sheet for the chat, with several views: a wish chip (Confirm / Edit /
// Dismiss for its owner), an idea chip, a change-request chip, "What FairVoyage
// picked up" and the "voice input isn't supported" notice.
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeftRight, ChevronLeft, FileDiff, Keyboard, MicOff, Sparkles } from 'lucide-react';
import {
  IDEA_CATEGORY_INFO,
  WISH_TYPE_INFO,
  WISH_TYPE_LABELS,
  type Message,
  type TripBundle,
  type Wish,
  type WishPatch,
} from '@fairvoyage/shared';
import { api, apiPaths, optimistic, useMutation } from '../../api/hooks';
import { Button, ButtonLink, NamedIcon, Sheet, useToast } from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { unsettledConflicts } from './chatModel';
import { IdeaDetails } from './IdeaSheetContent';
import { SourceQuote } from './SourceQuote';
import { SummaryContent } from './SummarySheetContent';
import { WishDetails, WishEditor, draftFrom, patchFromDraft, type DraftCheck, type WishDraft } from './WishSheetContent';
import styles from './ChatSheet.module.css';

export type ChatSheetView =
  | { type: 'wish'; wishId: string; fromSummary?: boolean }
  | { type: 'idea'; ideaId: string }
  | { type: 'plan'; planId: string; messageId: string }
  | { type: 'summary' }
  | { type: 'voice' };

export interface ChatSheetProps {
  view: ChatSheetView | null;
  onClose: () => void;
  /** Switches to another view inside the open sheet. */
  onView: (view: ChatSheetView) => void;
  /** Closes the sheet and scrolls the chat to a message. */
  onShowMessage: (messageId: string) => void;
  /** Closes the voice sheet and puts the cursor in the message field. */
  onTypeInstead: () => void;
}

interface SheetParts {
  title: string;
  description?: string;
  icon?: ReactNode;
  iconTone?: 'primary' | 'amber' | 'green' | 'rose' | 'neutral';
  body: ReactNode;
  footer?: ReactNode;
}

/** A wish as the optimistic cache should show it right after a PATCH. */
function applyPatch(wish: Wish, patch: WishPatch): Wish {
  const { value, ...rest } = patch;
  const next: Wish = { ...wish, ...rest };
  if (value === null) delete next.value;
  else if (value !== undefined) next.value = value;
  const edited = patch.label !== undefined || patch.value !== undefined || patch.strength !== undefined;
  if (edited && patch.status === undefined && wish.status === 'suggested') next.status = 'confirmed';
  return next;
}

/** The PATCH that brings a wish back to how it was (for Undo). */
function revertPatch(before: Wish, patch: WishPatch): WishPatch {
  const revert: WishPatch = { status: before.status };
  if (patch.label !== undefined) revert.label = before.label;
  if (patch.strength !== undefined) revert.strength = before.strength;
  if (patch.visibility !== undefined) revert.visibility = before.visibility;
  if (patch.value !== undefined) revert.value = before.value ?? null;
  return revert;
}

export function ChatSheet({ view, onClose, onView, onShowMessage, onTypeInstead }: ChatSheetProps) {
  const { tripId, bundle, memberById, nameOf } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();

  // Keep showing the last view while the sheet slides away.
  const [lastView, setLastView] = useState<ChatSheetView | null>(view);
  if (view && view !== lastView) setLastView(view);
  const shown = view ?? lastView;

  // Editing state of the wish view; reset whenever another view opens.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<WishDraft | null>(null);
  const [errors, setErrors] = useState<DraftCheck['errors']>({});
  useEffect(() => {
    setEditing(false);
    setDraft(null);
    setErrors({});
  }, [view]);

  const updateWish = useMutation(({ wishId, patch }: { wishId: string; patch: WishPatch }) => api.updateWish(tripId, wishId, patch), {
    optimistic: ({ wishId, patch }) =>
      optimistic<TripBundle>(apiPaths.trip(tripId), (current) => ({
        ...current,
        wishes: current.wishes.map((wish) => (wish.id === wishId ? applyPatch(wish, patch) : wish)),
      })),
    refetch: [apiPaths.trip(tripId), apiPaths.trips],
    onError: (error) => toast.error(error.message),
  });

  async function changeWish(wish: Wish, patch: WishPatch, message: string) {
    const before = structuredClone(wish);
    const result = await updateWish.mutate({ wishId: wish.id, patch });
    if (!result) return;
    onClose();
    toast.undo(message, () => void updateWish.mutate({ wishId: wish.id, patch: revertPatch(before, patch) }));
  }

  function saveEdit(wish: Wish) {
    if (!draft) return;
    const check = patchFromDraft(wish, draft);
    setErrors(check.errors);
    if (!check.patch) return;
    const patch: WishPatch = { ...check.patch, ...(wish.status === 'suggested' ? { status: 'confirmed' as const } : {}) };
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    void changeWish(wish, patch, wish.status === 'suggested' ? 'Wish edited and confirmed' : 'Wish updated');
  }

  const messageById = (id: string | undefined): Message | undefined => (id ? bundle.messages.find((message) => message.id === id) : undefined);
  const decideWishes = `${paths.decide(tripId)}?section=wishes`;

  function wishParts(wishId: string, fromSummary: boolean): SheetParts {
    const wish = bundle.wishes.find((item) => item.id === wishId);
    if (!wish) return missingParts();
    const owner = memberById(wish.memberId);
    const isOwner = wish.memberId === personaId;
    const hidden = wish.visibility === 'private' && !isOwner;
    const message = messageById(wish.source.messageId);
    const back = fromSummary ? <BackToSummary onClick={() => onView({ type: 'summary' })} /> : null;
    const parts: SheetParts = {
      title: wish.label,
      description: `${WISH_TYPE_LABELS[wish.type]} · ${hidden ? 'private' : wish.status === 'suggested' ? 'suggested from chat' : wish.status}`,
      icon: <NamedIcon name={WISH_TYPE_INFO[wish.type].icon} />,
      iconTone: wish.strength === 'hard' && !hidden ? 'amber' : 'primary',
      body: (
        <>
          {back}
          <WishDetails
            wish={wish}
            owner={owner}
            isOwner={isOwner}
            message={message}
            messageAuthorName={message ? nameOf(message.authorId) : owner?.name ?? 'Someone'}
            onShowMessage={fromSummary ? onShowMessage : undefined}
          />
        </>
      ),
    };

    if (!isOwner) {
      return {
        ...parts,
        footer: (
          <ButtonLink to={decideWishes} variant="secondary" block>
            Open in Decide
          </ButtonLink>
        ),
      };
    }
    if (editing && draft) {
      return {
        ...parts,
        title: `Edit: ${wish.label}`,
        body: <WishEditor wish={wish} draft={draft} errors={errors} onChange={setDraft} />,
        footer: (
          <div className={styles.actions2}>
            <Button loading={updateWish.pending} onClick={() => saveEdit(wish)}>
              Save
            </Button>
            <Button variant="secondary" disabled={updateWish.pending} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        ),
      };
    }
    const startEditing = () => {
      setDraft(draftFrom(wish));
      setErrors({});
      setEditing(true);
    };
    const openDecide = (
      <ButtonLink to={decideWishes} variant="ghost" size="sm" block>
        Open in Decide
      </ButtonLink>
    );
    if (wish.status === 'suggested') {
      return {
        ...parts,
        footer: (
          <>
            <div className={styles.actions3}>
              <Button loading={updateWish.pending} onClick={() => void changeWish(wish, { status: 'confirmed' }, 'Wish confirmed')}>
                Confirm
              </Button>
              <Button variant="secondary" disabled={updateWish.pending} onClick={startEditing}>
                Edit
              </Button>
              <Button variant="secondary" disabled={updateWish.pending} onClick={() => void changeWish(wish, { status: 'dismissed' }, 'Wish dismissed')}>
                Dismiss
              </Button>
            </div>
            {openDecide}
          </>
        ),
      };
    }
    if (wish.status === 'dismissed') {
      return {
        ...parts,
        footer: (
          <>
            <Button block variant="secondary" loading={updateWish.pending} onClick={() => void changeWish(wish, { status: 'confirmed' }, 'Wish restored')}>
              Restore this wish
            </Button>
            {openDecide}
          </>
        ),
      };
    }
    return {
      ...parts,
      footer: (
        <>
          <div className={styles.actions2}>
            <Button variant="secondary" disabled={updateWish.pending} onClick={startEditing}>
              Edit
            </Button>
            <Button variant="secondary" disabled={updateWish.pending} onClick={() => void changeWish(wish, { status: 'dismissed' }, 'Wish removed')}>
              Remove
            </Button>
          </div>
          {openDecide}
        </>
      ),
    };
  }

  function ideaParts(ideaId: string): SheetParts {
    const idea = bundle.ideas.find((item) => item.id === ideaId);
    if (!idea) return missingParts();
    const category = IDEA_CATEGORY_INFO[idea.category];
    const message = messageById(idea.source.messageId);
    return {
      title: idea.readable ? idea.title : "Couldn't read this screenshot",
      description: [category.singular, [idea.area, idea.city].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
      icon: <NamedIcon name={category.icon} />,
      iconTone: idea.readable ? 'primary' : 'amber',
      body: <IdeaDetails idea={idea} message={message} sharedByName={nameOf(idea.sharedBy)} />,
      footer: (
        <ButtonLink to={`${paths.ideas(tripId)}?idea=${encodeURIComponent(idea.id)}`} variant={idea.readable ? 'secondary' : 'primary'} block>
          {idea.readable ? 'Open in Ideas' : 'Add it in Ideas'}
        </ButtonLink>
      ),
    };
  }

  function planParts(planId: string, messageId: string): SheetParts {
    const plan = bundle.plans.find((item) => item.id === planId);
    if (!plan) return missingParts();
    const message = messageById(messageId);
    const target = plan.basedOn !== undefined ? paths.compare(tripId, plan.basedOn, plan.version) : paths.planVersion(tripId, plan.version);
    return {
      title: 'Change request',
      description: plan.basedOn !== undefined ? `Plan v${plan.basedOn} → v${plan.version}` : `Plan v${plan.version}`,
      icon: <FileDiff />,
      body: (
        <div className={styles.content}>
          <SourceQuote
            source={{ kind: 'chat', messageId, quote: plan.changeRequest?.text ?? message?.text }}
            message={message}
            authorName={message ? nameOf(message.authorId) : 'Someone'}
          />
          <p className={styles.paragraph}>
            FairVoyage read this as a change request and drafted <strong>v{plan.version}</strong>: {plan.summary}
          </p>
          <p className={styles.hintText}>Nothing changes until the group approves a version. Older versions stay restorable.</p>
        </div>
      ),
      footer: (
        <ButtonLink to={target} block>
          Review v{plan.version}
        </ButtonLink>
      ),
    };
  }

  function summaryParts(): SheetParts {
    const conflicts = unsettledConflicts(bundle);
    const first = conflicts[0];
    const content = (
      <SummaryContent
        bundle={bundle}
        personaId={personaId}
        conflicts={conflicts}
        memberById={memberById}
        onWish={(wish) => onView({ type: 'wish', wishId: wish.id, fromSummary: true })}
      />
    );
    if (first) {
      return {
        title: conflicts.length === 1 ? '1 thing to sort out' : `${conflicts.length} things to sort out`,
        description: "Everyone's wishes are saved. Let's find a fair middle.",
        icon: <ArrowLeftRight />,
        iconTone: 'amber',
        body: content,
        footer: (
          <>
            <ButtonLink to={paths.conflict(tripId, first.id)} size="lg" block>
              Work it out together
            </ButtonLink>
            <Button variant="ghost" block onClick={onClose}>
              Later
            </Button>
          </>
        ),
      };
    }
    return {
      title: 'What FairVoyage picked up',
      description: 'Wishes from the chat and from profiles. Each owner confirms what is right.',
      icon: <Sparkles />,
      body: content,
      footer: (
        <ButtonLink to={decideWishes} variant="secondary" block>
          Open in Decide
        </ButtonLink>
      ),
    };
  }

  function voiceParts(): SheetParts {
    return {
      title: "Voice input isn't supported in this browser",
      description: 'Type instead.',
      icon: <MicOff />,
      iconTone: 'neutral',
      body: (
        <div className={styles.content}>
          <p className={styles.paragraph}>
            Voice input uses the browser's own speech recognition, which Chrome, Edge and Safari offer. Your words become text in the message field, so you can
            fix them before sending.
          </p>
          <p className={styles.hintText}>FairVoyage never records or keeps audio. Nothing is sent until you tap Send.</p>
        </div>
      ),
      footer: (
        <Button block icon={<Keyboard />} onClick={onTypeInstead}>
          Type instead
        </Button>
      ),
    };
  }

  function missingParts(): SheetParts {
    return {
      title: 'No longer in this trip',
      body: <p className={styles.paragraph}>Someone removed this, or the demo was reset.</p>,
    };
  }

  const parts: SheetParts | undefined = !shown
    ? undefined
    : shown.type === 'wish'
      ? wishParts(shown.wishId, shown.fromSummary === true)
      : shown.type === 'idea'
        ? ideaParts(shown.ideaId)
        : shown.type === 'plan'
          ? planParts(shown.planId, shown.messageId)
          : shown.type === 'summary'
            ? summaryParts()
            : voiceParts();

  return (
    <Sheet
      open={view !== null}
      onClose={onClose}
      title={parts?.title ?? ''}
      description={parts?.description}
      icon={parts?.icon}
      iconTone={parts?.iconTone}
      footer={parts?.footer}
      size={shown?.type === 'summary' ? 'tall' : 'auto'}
    >
      {parts?.body}
    </Sheet>
  );
}

function BackToSummary({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={styles.back} onClick={onClick}>
      <ChevronLeft aria-hidden />
      All wishes
    </button>
  );
}
