// The wish part of the chip sheet: what was captured, how sure FairVoyage is, who owns
// it and who sees it; plus the owner's Edit form (SPEC 3.4, principles 2 to 5).
import { EyeOff, Lock, Users } from 'lucide-react';
import {
  PRIVATE_WISH_LABEL,
  WISH_STATUS_LABELS,
  WISH_STRENGTH_LABELS,
  type Member,
  type Message,
  type Wish,
  type WishPatch,
} from '@fairvoyage/shared';
import { Avatar, Chip, Notice, SegmentedControl, StatusBadge, TextField } from '../../design/components';
import { wishValueText } from './chatModel';
import { EngineNote } from './EngineNote';
import { SourceQuote } from './SourceQuote';
import styles from './ChatSheet.module.css';

export interface WishDetailsProps {
  wish: Wish;
  owner: Member | undefined;
  isOwner: boolean;
  message: Message | undefined;
  messageAuthorName: string;
  onShowMessage?: (messageId: string) => void;
}

/** Read-only view of a wish for anyone in the trip (private values only for the owner). */
export function WishDetails({ wish, owner, isOwner, message, messageAuthorName, onShowMessage }: WishDetailsProps) {
  const ownerName = owner?.name ?? 'Someone';
  const hidden = wish.visibility === 'private' && !isOwner;

  if (hidden) {
    return (
      <div className={styles.content}>
        <Notice tone="neutral" icon={<EyeOff aria-hidden />} title={`${ownerName} keeps this limit private`}>
          You only see whether options fit {ownerName}. FairVoyage still respects it when it suggests compromises and plans.
        </Notice>
        <OwnerRow owner={owner} isOwner={false} />
      </div>
    );
  }

  const value = wishValueText(wish);
  return (
    <div className={styles.content}>
      <SourceQuote source={wish.source} message={message} authorName={wish.source.kind === 'chat' || wish.source.kind === 'import' ? messageAuthorName : ownerName} onShowMessage={onShowMessage} />

      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt>Captured</dt>
          <dd>{value ?? wish.label}</dd>
        </div>
        <div className={styles.fact}>
          <dt>Limit</dt>
          <dd>
            <Chip size="sm" variant={wish.strength === 'hard' ? 'amber' : 'neutral'} icon={wish.strength === 'hard' ? <Lock aria-hidden /> : undefined}>
              {WISH_STRENGTH_LABELS[wish.strength]}
            </Chip>
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>Certainty</dt>
          <dd>
            <StatusBadge status={wish.certainty} />
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>Status</dt>
          <dd>
            <Chip size="sm" variant={wish.status === 'suggested' ? 'dashed' : wish.status === 'confirmed' ? 'green' : 'neutral'}>
              {WISH_STATUS_LABELS[wish.status]}
            </Chip>
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>Owner</dt>
          <dd className={styles.owner}>
            <Avatar member={owner} size={24} decorative />
            {ownerName}
            {isOwner ? ' (you)' : ''}
          </dd>
        </div>
        <div className={styles.fact}>
          <dt>Visible to</dt>
          <dd>
            {wish.visibility === 'private' ? (
              <Chip size="sm" variant="private">
                Only you · others see “{PRIVATE_WISH_LABEL}”
              </Chip>
            ) : (
              <Chip size="sm" variant="neutral" icon={<Users aria-hidden />}>
                The group
              </Chip>
            )}
          </dd>
        </div>
      </dl>

      {wish.status === 'suggested' && !isOwner ? (
        <Notice tone="neutral">Waiting for {ownerName} to confirm. Only {ownerName} can confirm, edit or dismiss it.</Notice>
      ) : null}
      {wish.status === 'dismissed' ? <Notice tone="neutral">{isOwner ? 'You' : ownerName} dismissed this. It doesn't count for conflicts or the plan.</Notice> : null}
      {wish.source.kind === 'chat' || wish.source.kind === 'import' ? <EngineNote engine={wish.source.engine} /> : null}
    </div>
  );
}

function OwnerRow({ owner, isOwner }: { owner: Member | undefined; isOwner: boolean }) {
  return (
    <dl className={styles.facts}>
      <div className={styles.fact}>
        <dt>Owner</dt>
        <dd className={styles.owner}>
          <Avatar member={owner} size={24} decorative />
          {owner?.name ?? 'Someone'}
          {isOwner ? ' (you)' : ''}
        </dd>
      </div>
    </dl>
  );
}

// ---------- editing ----------

export interface WishDraft {
  label: string;
  strength: Wish['strength'];
  visibility: Wish['visibility'];
  amount: string;
  from: string;
  to: string;
  maxPerDay: string;
}

export function draftFrom(wish: Wish): WishDraft {
  return {
    label: wish.label,
    strength: wish.strength,
    visibility: wish.visibility,
    amount: wish.value?.money ? String(wish.value.money.amount) : '',
    from: wish.value?.from ?? '',
    to: wish.value?.to ?? '',
    maxPerDay: wish.value?.maxPerDay !== undefined ? String(wish.value.maxPerDay) : '',
  };
}

export interface DraftCheck {
  patch?: WishPatch;
  errors: Partial<Record<'label' | 'amount' | 'to' | 'maxPerDay', string>>;
}

/** Validates the form and builds the PATCH body (only what changed). */
export function patchFromDraft(wish: Wish, draft: WishDraft): DraftCheck {
  const errors: DraftCheck['errors'] = {};
  let label = draft.label.trim();
  if (!label) errors.label = 'Give the wish a short name.';
  else if (label.length > 80) errors.label = 'Keep it under 80 characters.';

  const value = wish.value ? { ...wish.value } : undefined;
  if (value?.money) {
    const amount = Number(draft.amount);
    if (!draft.amount.trim() || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
      errors.amount = 'Enter an amount, like 150.';
    } else if (amount !== value.money.amount) {
      // Keep the label in step when it shows the old amount ("$150/night max" → "$140/night max").
      if (label === wish.label.trim()) label = label.replace(String(value.money.amount), String(amount));
      value.money = { ...value.money, amount };
    }
  }
  if (value?.from !== undefined && value.to !== undefined) {
    if (!draft.from || !draft.to) errors.to = 'Pick both dates.';
    else if (draft.from > draft.to) errors.to = 'The last day has to be on or after the first day.';
    else {
      value.from = draft.from;
      value.to = draft.to;
    }
  }
  if (value?.maxPerDay !== undefined) {
    const max = Number(draft.maxPerDay);
    if (!Number.isInteger(max) || max < 1 || max > 10) errors.maxPerDay = 'Use a number from 1 to 10.';
    else value.maxPerDay = max;
  }
  if (Object.keys(errors).length > 0) return { errors };

  const patch: WishPatch = {};
  if (label !== wish.label) patch.label = label;
  if (draft.strength !== wish.strength) patch.strength = draft.strength;
  if (draft.visibility !== wish.visibility) patch.visibility = draft.visibility;
  if (value && JSON.stringify(value) !== JSON.stringify(wish.value)) patch.value = value;
  return { patch, errors };
}

export interface WishEditorProps {
  wish: Wish;
  draft: WishDraft;
  errors: DraftCheck['errors'];
  onChange: (draft: WishDraft) => void;
}

/** Edit form for the wish's owner: name, value, hard/soft and Group/Private. */
export function WishEditor({ wish, draft, errors, onChange }: WishEditorProps) {
  const set = (patch: Partial<WishDraft>) => onChange({ ...draft, ...patch });
  const money = wish.value?.money;
  return (
    <div className={styles.content}>
      <TextField
        label="Wish"
        value={draft.label}
        maxLength={80}
        error={errors.label}
        onChange={(event) => set({ label: event.target.value })}
        autoFocus
      />
      {money ? (
        <TextField
          label={`Amount (${money.currency}${money.per ? ` per ${money.per}` : ''})`}
          inputMode="decimal"
          value={draft.amount}
          error={errors.amount}
          onChange={(event) => set({ amount: event.target.value.replace(/[^\d.]/g, '') })}
        />
      ) : null}
      {wish.value?.from !== undefined && wish.value.to !== undefined ? (
        <div className={styles.twoFields}>
          <TextField label="From" type="date" value={draft.from} onChange={(event) => set({ from: event.target.value })} />
          <TextField label="To" type="date" value={draft.to} error={errors.to} onChange={(event) => set({ to: event.target.value })} />
        </div>
      ) : null}
      {wish.value?.maxPerDay !== undefined ? (
        <TextField
          label="Max plans a day"
          type="number"
          min={1}
          max={10}
          value={draft.maxPerDay}
          error={errors.maxPerDay}
          onChange={(event) => set({ maxPerDay: event.target.value })}
        />
      ) : null}
      <div className={styles.control}>
        <p className={styles.controlLabel}>
          How strict?
        </p>
        <SegmentedControl
          label="How strict"
          value={draft.strength}
          onChange={(strength) => set({ strength })}
          options={[
            { value: 'hard', label: 'Hard limit', icon: <Lock aria-hidden /> },
            { value: 'soft', label: 'Nice to have' },
          ]}
        />
      </div>
      <div className={styles.control}>
        <p className={styles.controlLabel}>Who sees it?</p>
        <SegmentedControl
          label="Who sees it"
          value={draft.visibility}
          onChange={(visibility) => set({ visibility })}
          options={[
            { value: 'group', label: 'Group', icon: <Users aria-hidden /> },
            { value: 'private', label: 'Private', icon: <EyeOff aria-hidden /> },
          ]}
        />
        <p className={styles.hint}>
          {draft.visibility === 'private'
            ? `Others see “${PRIVATE_WISH_LABEL}” and only whether options fit you.`
            : 'Everyone in the trip sees it. Saving also confirms it.'}
        </p>
      </div>
    </div>
  );
}
