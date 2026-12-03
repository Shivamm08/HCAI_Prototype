// Wish sheets in Decide (SPEC 3.6): your own wishes (add, edit, remove, hard/soft,
// Group/Private, each with Undo) and a read-only view of someone else's wish.
import { useEffect, useRef, useState } from 'react';
import { Check, EyeOff, History, Lock, Plus, RotateCcw, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  CURRENCY_SYMBOLS,
  WISH_STATUS_LABELS,
  WISH_STRENGTH_LABELS,
  WISH_TYPE_INFO,
  type Currency,
  type TripBundle,
  type Wish,
  type WishInput,
  type WishPatch,
  type WishType,
} from '@fairvoyage/shared';
import { api, apiPaths, optimistic, useMutation } from '../../api/hooks';
import { AIBadge, Button, Chip, EmptyState, NamedIcon, Notice, SegmentedControl, SelectField, Sheet, TextField, useToast } from '../../design/components';
import { paths } from '../../paths';
import { useTripContext } from '../../shell/TripRoot';
import { usePersona } from '../../state/persona';
import { WishDetails } from '../chat/WishSheetContent';
import { wishLook, wishSourceText } from './decideModel';
import {
  DIET_OPTIONS,
  LABEL_HINTS,
  PER_OPTIONS,
  WISH_TYPE_ORDER,
  applyWishPatch,
  automaticLabel,
  draftFromWish,
  emptyDraft,
  inputFromDraft,
  patchFromDraft,
  retypeDraft,
  revertPatch,
  updateDraft,
  type WishDraft,
  type WishDraftErrors,
} from './wishForm';
import styles from './Decide.module.css';

type Mode = { kind: 'list' } | { kind: 'edit'; wishId: string } | { kind: 'add' };

export interface MyWishesSheetProps {
  open: boolean;
  /** Open straight on this wish (its chip was tapped); otherwise the list opens. */
  focusId?: string;
  onClose: () => void;
}

/** "Edit" for the persona's own row: every wish of theirs, plus a form to add or change one. */
export function MyWishesSheet({ open, focusId, onClose }: MyWishesSheetProps) {
  const { tripId, bundle, trip } = useTripContext();
  const { personaId } = usePersona();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>({ kind: 'list' });
  const [draft, setDraft] = useState<WishDraft>(() => emptyDraft(trip.currency));
  const [errors, setErrors] = useState<WishDraftErrors>({});
  // Opened from a chip: finishing closes the sheet. Opened from Edit: finishing goes back to the list.
  const openedOnWish = useRef(false);

  const own = bundle.wishes.filter((wish) => wish.memberId === personaId);
  const active = own.filter((wish) => wish.status !== 'dismissed');
  const removed = own.filter((wish) => wish.status === 'dismissed');
  const editing = mode.kind === 'edit' ? own.find((wish) => wish.id === mode.wishId) : undefined;

  useEffect(() => {
    if (!open) return;
    const wish = focusId ? bundle.wishes.find((item) => item.id === focusId && item.memberId === personaId) : undefined;
    openedOnWish.current = wish !== undefined;
    if (wish) startEdit(wish);
    else setMode({ kind: 'list' });
    setErrors({});
    // Only when the sheet opens; later bundle updates must not reset the form.
  }, [open, focusId]);

  const refetch = [apiPaths.trip(tripId), apiPaths.trips];
  const fail = (error: { message: string }) => toast.error(error.message);
  const patchWish = useMutation(({ wishId, patch }: { wishId: string; patch: WishPatch }) => api.updateWish(tripId, wishId, patch), {
    optimistic: ({ wishId, patch }) =>
      optimistic<TripBundle>(apiPaths.trip(tripId), (current) => ({
        ...current,
        wishes: current.wishes.map((wish) => (wish.id === wishId ? applyWishPatch(wish, patch) : wish)),
      })),
    refetch,
    onError: fail,
  });
  const addWish = useMutation((input: WishInput) => api.createWish(tripId, input), { refetch, onError: fail });
  const busy = patchWish.pending || addWish.pending;

  function startEdit(wish: Wish) {
    setMode({ kind: 'edit', wishId: wish.id });
    setDraft(draftFromWish(wish, trip.currency));
    setErrors({});
  }

  function startAdd() {
    setMode({ kind: 'add' });
    setDraft(emptyDraft(trip.currency));
    setErrors({});
  }

  function finish() {
    setErrors({});
    if (openedOnWish.current) onClose();
    else setMode({ kind: 'list' });
  }

  /** Sends a change and offers Undo; true when it was saved. */
  async function change(wish: Wish, patch: WishPatch, message: string): Promise<boolean> {
    const before = structuredClone(wish);
    const result = await patchWish.mutate({ wishId: wish.id, patch });
    if (!result) return false;
    toast.undo(message, () => void patchWish.mutate({ wishId: wish.id, patch: revertPatch(before, patch) }));
    return true;
  }

  async function save() {
    if (mode.kind === 'add') {
      const check = inputFromDraft(draft);
      setErrors(check.errors);
      if (!check.input) return;
      const created = await addWish.mutate(check.input);
      if (!created) return;
      toast.undo('Wish added', () => void patchWish.mutate({ wishId: created.id, patch: { status: 'dismissed' } }));
      finish();
      return;
    }
    if (!editing) return;
    const check = patchFromDraft(editing, draft);
    setErrors(check.errors);
    if (!check.patch) return;
    const patch: WishPatch = { ...check.patch, ...(editing.status === 'suggested' ? { status: 'confirmed' as const } : {}) };
    if (Object.keys(patch).length === 0) {
      finish();
      return;
    }
    const message = editing.status !== 'suggested' ? 'Wish updated' : Object.keys(check.patch).length > 0 ? 'Wish edited and confirmed' : 'Wish confirmed';
    if (await change(editing, patch, message)) finish();
  }

  async function remove(wish: Wish) {
    const message = wish.status === 'suggested' ? 'Wish dismissed' : 'Wish removed';
    if (await change(wish, { status: 'dismissed' }, message)) finish();
  }

  // ---------- Views ----------

  if (mode.kind === 'list' || (mode.kind === 'edit' && !editing)) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        size="tall"
        title="Your wishes"
        description="The group sees them, unless you make one private."
        footer={
          <Button block size="lg" icon={<Plus aria-hidden />} onClick={startAdd}>
            Add a wish
          </Button>
        }
      >
        {active.length === 0 ? (
          <EmptyState compact title="No wishes yet">
            Add a budget, dates, a must-do or anything else that matters to you.
          </EmptyState>
        ) : (
          <ul className={styles.myWishes} aria-label="Your wishes">
            {active.map((wish) => (
              <li key={wish.id} className={styles.myWish}>
                <div className={styles.myWishMain}>
                  <StaticWishChip wish={wish} />
                  <p className={styles.myWishMeta}>{wishMeta(wish)}</p>
                </div>
                <div className={styles.myWishActions}>
                  {wish.status === 'suggested' ? (
                    <Button
                      size="sm"
                      icon={<Check aria-hidden />}
                      disabled={busy}
                      aria-label={`Confirm ${wish.label}`}
                      onClick={() => void change(wish, { status: 'confirmed' }, 'Wish confirmed')}
                    >
                      Confirm
                    </Button>
                  ) : null}
                  <Button size="sm" variant="ghost" disabled={busy} aria-label={`Edit ${wish.label}`} onClick={() => startEdit(wish)}>
                    Edit
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {removed.length > 0 ? (
          <section className={styles.removed} aria-labelledby="removed-wishes">
            <h3 id="removed-wishes" className="fv-label">
              Removed
            </h3>
            <ul className={styles.myWishes}>
              {removed.map((wish) => (
                <li key={wish.id} className={styles.myWish}>
                  <div className={styles.myWishMain}>
                    <span className={styles.removedLabel}>{wish.label}</span>
                    <p className={styles.myWishMeta}>Doesn't count for conflicts or the plan</p>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<RotateCcw aria-hidden />}
                    disabled={busy}
                    aria-label={`Restore ${wish.label}`}
                    onClick={() => void change(wish, { status: 'confirmed' }, 'Wish restored')}
                  >
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </Sheet>
    );
  }

  const isNew = mode.kind === 'add';
  const suggested = editing?.status === 'suggested';
  const dirty = editing ? Object.keys(patchFromDraft(editing, draft).patch ?? {}).length > 0 : true;
  const saveLabel = isNew ? 'Add wish' : suggested ? (dirty ? 'Save & confirm' : 'Confirm') : 'Save';
  const backLabel = openedOnWish.current ? 'Cancel' : 'Back';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="tall"
      title={isNew ? 'Add a wish' : 'Edit wish'}
      description={editing ? `${WISH_TYPE_INFO[editing.type].label} · ${WISH_STATUS_LABELS[editing.status]}` : 'Only you can change your wishes.'}
      footer={
        <>
          <Button block size="lg" loading={busy} onClick={() => void save()}>
            {saveLabel}
          </Button>
          <div className={styles.sheetRow}>
            <Button variant="secondary" disabled={busy} onClick={finish}>
              {backLabel}
            </Button>
            {editing ? (
              <Button variant="danger" disabled={busy} onClick={() => void remove(editing)}>
                {suggested ? 'Dismiss' : 'Remove'}
              </Button>
            ) : null}
          </div>
        </>
      }
    >
      {editing && suggested ? (
        <Notice tone="info" icon={<AIBadge interactive={false} />} title="Suggested from the chat">
          {editing.source.quote ? `“${editing.source.quote}” ` : null}
          Confirm it, fix it, or dismiss it. Nothing counts until you confirm.
        </Notice>
      ) : null}
      <WishForm
        draft={draft}
        errors={errors}
        isNew={isNew}
        currency={trip.currency}
        onChange={(next) => {
          setDraft(next);
          if (Object.keys(errors).length > 0) setErrors({});
        }}
      />
      {editing ? <p className={styles.formNote}>{wishSourceText(editing, '', true)}</p> : null}
    </Sheet>
  );
}

/** The chip as it shows in the Wishes list, without being a button. */
function StaticWishChip({ wish }: { wish: Wish }) {
  const look = wishLook(wish);
  const privateMark = wish.visibility === 'private' ? <EyeOff aria-hidden className={styles.privateMark} /> : null;
  return (
    <Chip
      variant={look === 'suggested' ? 'dashed' : look === 'hard' ? 'amber' : look === 'remembered' ? 'primary' : 'neutral'}
      ai={look === 'suggested'}
      icon={wish.strength === 'hard' ? <Lock aria-hidden /> : look === 'remembered' ? <History aria-hidden /> : undefined}
      trailing={privateMark}
    >
      {wish.label}
    </Chip>
  );
}

/** "Hard limit · Only you · Suggested from chat". */
function wishMeta(wish: Wish): string {
  return [
    WISH_STRENGTH_LABELS[wish.strength],
    wish.visibility === 'private' ? 'Only you (others see “1 private limit”)' : 'The group sees it',
    wish.status === 'suggested' ? 'Suggested from chat, waiting for you' : wishSourceText(wish, '', true),
  ].join(' · ');
}

interface WishFormProps {
  draft: WishDraft;
  errors: WishDraftErrors;
  isNew: boolean;
  currency: Currency;
  onChange: (draft: WishDraft) => void;
}

function WishForm({ draft, errors, isNew, currency, onChange }: WishFormProps) {
  const set = (change: Partial<WishDraft>) => onChange(updateDraft(draft, change));
  const auto = automaticLabel(draft);
  return (
    <div className={styles.form}>
      {isNew ? (
        <SelectField
          label="Kind of wish"
          value={draft.type}
          onChange={(event) => onChange(retypeDraft(draft, event.target.value as WishType))}
          options={WISH_TYPE_ORDER.map((type) => ({ value: type, label: WISH_TYPE_INFO[type].label }))}
        />
      ) : null}

      <ValueFields draft={draft} errors={errors} currency={currency} set={set} />

      <TextField
        label="Wish"
        value={draft.label}
        maxLength={80}
        placeholder={auto ?? LABEL_HINTS[draft.type]}
        error={errors.label}
        hint={auto && !draft.label.trim() ? `Leave it empty to use “${auto}”.` : 'A few words. It shows as a chip.'}
        onChange={(event) => set({ label: event.target.value })}
      />

      <div className={styles.formChoice}>
        <p className="fv-label" aria-hidden>
          How strict
        </p>
        <SegmentedControl
          label="How strict"
          value={draft.strength}
          onChange={(strength) => set({ strength })}
          options={[
            { value: 'hard', label: WISH_STRENGTH_LABELS.hard, icon: <Lock aria-hidden /> },
            { value: 'soft', label: WISH_STRENGTH_LABELS.soft },
          ]}
        />
        <p className={styles.formHint}>
          {draft.strength === 'hard'
            ? 'A hard limit is never broken without you agreeing.'
            : 'FairVoyage tries to fit it, and may trade it for someone else’s wish.'}
        </p>
      </div>

      <div className={styles.formChoice}>
        <p className="fv-label" aria-hidden>
          Who sees it
        </p>
        <SegmentedControl
          label="Who sees it"
          value={draft.visibility}
          onChange={(visibility) => set({ visibility })}
          options={[
            { value: 'group', label: 'Group', icon: <Users aria-hidden /> },
            { value: 'private', label: 'Private', icon: <EyeOff aria-hidden /> },
          ]}
        />
        <p className={styles.formHint}>
          {draft.visibility === 'private'
            ? 'Others see “1 private limit” and only whether an option fits you.'
            : 'Open wishes help the group find a fair middle.'}
        </p>
      </div>
    </div>
  );
}

interface ValueFieldsProps {
  draft: WishDraft;
  errors: WishDraftErrors;
  currency: Currency;
  set: (change: Partial<WishDraft>) => void;
}

/** The value part of the form, which depends on the kind of wish. */
function ValueFields({ draft, errors, currency, set }: ValueFieldsProps) {
  switch (draft.type) {
    case 'budget':
      return (
        <div className={styles.formRow}>
          <TextField
            label="Amount"
            inputMode="decimal"
            value={draft.amount}
            leading={<span className={styles.currency}>{CURRENCY_SYMBOLS[currency].trim()}</span>}
            error={errors.amount}
            onChange={(event) => set({ amount: event.target.value.replace(/[^\d.]/g, '') })}
          />
          <SelectField
            label="Per"
            value={draft.per}
            onChange={(event) => set({ per: event.target.value as WishDraft['per'] })}
            options={PER_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
          />
        </div>
      );
    case 'dates':
      return (
        <div className={styles.formRow}>
          <TextField label="First day" type="date" value={draft.from} onChange={(event) => set({ from: event.target.value })} />
          <TextField label="Last day" type="date" value={draft.to} min={draft.from || undefined} error={errors.to} onChange={(event) => set({ to: event.target.value })} />
        </div>
      );
    case 'pace':
      return (
        <TextField
          label="Most plans per day"
          type="number"
          inputMode="numeric"
          min={1}
          max={10}
          value={draft.maxPerDay}
          error={errors.maxPerDay}
          onChange={(event) => set({ maxPerDay: event.target.value })}
        />
      );
    case 'diet':
      return (
        <SelectField
          label="Diet"
          value={draft.diet}
          onChange={(event) => set({ diet: event.target.value })}
          options={DIET_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
        />
      );
    case 'mustDo':
    case 'destination':
      return (
        <TextField
          label="Place"
          value={draft.place}
          maxLength={80}
          placeholder={draft.type === 'mustDo' ? 'Nara' : 'Porto'}
          hint="Optional. Helps FairVoyage find it in the plan."
          error={errors.place}
          onChange={(event) => set({ place: event.target.value })}
        />
      );
    default:
      return null;
  }
}

export interface WishInfoSheetProps {
  open: boolean;
  wish?: Wish;
  ownerName: string;
  onClose: () => void;
}

/** Someone else's wish: what was captured, from where, and who decides about it. Read-only. */
export function WishInfoSheet({ open, wish, ownerName, onClose }: WishInfoSheetProps) {
  const { tripId, bundle, memberById, nameOf } = useTripContext();
  const navigate = useNavigate();
  // Show the live version, so a confirmation by its owner appears while the sheet is open.
  const shown = wish ? bundle.wishes.find((item) => item.id === wish.id) ?? wish : undefined;
  const message = shown?.source.messageId ? bundle.messages.find((item) => item.id === shown.source.messageId) : undefined;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={shown?.label ?? 'Wish'}
      description={shown ? `${ownerName}'s wish · ${WISH_TYPE_INFO[shown.type].label}` : undefined}
      icon={shown ? <NamedIcon name={WISH_TYPE_INFO[shown.type].icon} aria-hidden /> : undefined}
      iconTone={shown?.strength === 'hard' ? 'amber' : 'primary'}
    >
      {shown ? (
        <WishDetails
          wish={shown}
          owner={memberById(shown.memberId)}
          isOwner={false}
          message={message}
          messageAuthorName={message ? nameOf(message.authorId) : ownerName}
          onShowMessage={(messageId) => navigate(`${paths.chat(tripId)}?message=${encodeURIComponent(messageId)}`)}
        />
      ) : null}
    </Sheet>
  );
}
