// See SPEC 3.6, 7.1 step 3 and the private-wish rule of section 9
import {
  PRIVATE_WISH_LABEL,
  formatAmount,
  formatMoney,
  normalizeText,
  type ID,
  type MemberId,
  type SourceRef,
  type Suggestion,
  type Wish,
  type WishInput,
  type WishPatch,
} from '@fairvoyage/shared';
import type { Engine, WishCandidate } from '../ai/types';
import { forbidden } from '../http';
import { store, type NewWish } from '../store';

// Wishes are transparent by default and private by choice (SPEC principle 5).
// Only the owner may change a wish. Other members see a private wish as
// "Private limit" without its value or quote; domain logic keeps the true value.

/** Dedupe key: same owner, same type, same normalized label. */
export function wishKey(wish: Pick<Wish, 'memberId' | 'type' | 'label'>): string {
  return `${wish.memberId}|${wish.type}|${normalizeText(wish.label)}`;
}

/** An existing wish for the same thing (also when the same message produced it with a different label). */
export function findDuplicateWish(
  tripId: ID,
  candidate: Pick<Wish, 'memberId' | 'type' | 'label'> & { messageId?: ID },
): Wish | undefined {
  const key = wishKey(candidate);
  return store
    .listWishes(tripId)
    .find(
      (wish) =>
        wishKey(wish) === key ||
        (candidate.messageId !== undefined &&
          wish.memberId === candidate.memberId &&
          wish.type === candidate.type &&
          wish.source.messageId === candidate.messageId),
    );
}

export interface WishUpsertContext {
  messageId?: ID;
  engine: Engine;
  at?: string;
  sourceKind?: SourceRef['kind'];
}

/** Stores a wish picked up from the chat as "Suggested from chat", unless it already exists. */
export function upsertWishFromCandidate(
  tripId: ID,
  candidate: WishCandidate,
  context: WishUpsertContext,
): { wish: Wish; created: boolean } | undefined {
  if (!store.isTripMember(tripId, candidate.memberId)) return undefined;
  const existing = findDuplicateWish(tripId, { ...candidate, messageId: context.messageId });
  if (existing) return { wish: existing, created: false };
  const wish = store.addWish(tripId, {
    memberId: candidate.memberId,
    type: candidate.type,
    label: candidate.label,
    ...(candidate.value ? { value: candidate.value } : {}),
    strength: candidate.strength,
    status: 'suggested',
    visibility: 'group',
    certainty: candidate.certainty,
    source: {
      kind: context.sourceKind ?? 'chat',
      ...(context.messageId ? { messageId: context.messageId } : {}),
      quote: candidate.quote,
      engine: context.engine,
    },
    ...(context.at ? { createdAt: context.at } : {}),
  });
  return { wish, created: true };
}

/**
 * A wish typed by its owner: confirmed and verified straight away.
 * Adding the same wish again brings the earlier one back instead of making a copy.
 */
export function createWish(tripId: ID, memberId: MemberId, input: WishInput): Wish {
  const fields = {
    label: input.label.trim(),
    strength: input.strength,
    visibility: input.visibility,
    status: 'confirmed' as const,
    certainty: 'verified' as const,
  };
  const existing = findDuplicateWish(tripId, { memberId, type: input.type, label: fields.label });
  if (existing) {
    return store.updateWish(tripId, existing.id, { ...fields, ...(input.value ? { value: input.value } : {}) });
  }
  return store.addWish(tripId, {
    memberId,
    type: input.type,
    ...fields,
    ...(input.value ? { value: input.value } : {}),
    source: { kind: 'manual' },
  });
}

/**
 * Confirm, edit, dismiss ("remove") or switch Group / Private. Only the owner may
 * change a wish (403 not_owner). Editing what a wish says confirms it (SPEC: every
 * captured wish needs its owner to Confirm, Edit or Dismiss) and makes it verified.
 * Setting the status back to "suggested" (Undo of a confirm) takes the verification
 * back too, so an unconfirmed chat capture is never labelled "Verified".
 */
export function updateWish(tripId: ID, wishId: ID, actorId: MemberId, patch: WishPatch): Wish {
  const wish = store.requireWish(tripId, wishId);
  if (wish.memberId !== actorId) {
    throw forbidden(`Only ${store.memberName(wish.memberId)} can change this wish.`, 'not_owner');
  }
  const { value, ...rest } = patch;
  const next: Partial<Wish> = { ...rest };
  if (rest.label !== undefined) next.label = rest.label.trim();
  if (value === null) next.value = undefined;
  else if (value !== undefined) next.value = value;
  const edited = patch.label !== undefined || patch.value !== undefined || patch.strength !== undefined;
  if (edited && patch.status === undefined && wish.status === 'suggested') next.status = 'confirmed';
  // An explicit "suggested" (Undo of a confirm or an edit) makes it an unchecked capture again.
  if (patch.status === 'suggested') {
    if (capturedFromText(wish)) next.certainty = 'extracted';
  } else if (edited || next.status === 'confirmed') next.certainty = 'verified';
  return store.updateWish(tripId, wishId, next);
}

/** Picked up from a message or an import (as opposed to typed by hand or remembered from the profile). */
const capturedFromText = (wish: Wish): boolean => (wish.source.kind === 'chat' || wish.source.kind === 'import') && Boolean(wish.source.quote);

/** What `viewerId` may see: other people's private wishes become "Private limit" without value or quote. */
export function maskWishFor(wish: Wish, viewerId: MemberId): Wish {
  const copy = structuredClone(wish);
  if (wish.visibility !== 'private' || wish.memberId === viewerId) return copy;
  delete copy.value;
  return {
    ...copy,
    label: PRIVATE_WISH_LABEL,
    source: { kind: wish.source.kind, ...(wish.source.messageId ? { messageId: wish.source.messageId } : {}) },
  };
}

// ---------- Private amounts inside AI text ----------

/**
 * Money amounts of other members' private wishes ("$150"), which must not reach
 * `viewerId` through suggestion texts such as "the average stays under Alex's $150 limit".
 * `null` stands for the whole group (texts posted into the chat).
 */
export function privateAmountsHiddenFrom(wishes: readonly Wish[], viewerId: MemberId | null): string[] {
  const amounts = wishes
    .filter((wish) => wish.visibility === 'private' && wish.memberId !== viewerId && wish.status !== 'dismissed')
    .map((wish) => wish.value?.money)
    .filter((money) => money !== undefined)
    .map((money) => formatAmount(money.amount, money.currency));
  return [...new Set(amounts)];
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * "under Alex's $150 limit" and "under Alex's $150" → "under Alex's private limit";
 * any other "$150" → "a private limit".
 */
export function maskPrivateAmounts(text: string, amounts: readonly string[]): string {
  let masked = text;
  for (const amount of amounts) {
    // The amount, not inside a longer number ("$150" must not match "$1500" or "$150.50"),
    // plus an optional unit ("/night", "a night", "per person", "all-in").
    const value = `${escapeRegExp(amount)}(?!\\d|[.,]\\d)(?:\\s*(?:(?:/|a |per )(?:night|trip|person)|all-in))?`;
    masked = masked
      .replace(new RegExp(`${value}\\s+limit`, 'g'), 'private limit')
      .replace(new RegExp(`'s\\s+${value}`, 'g'), "'s private limit")
      .replace(new RegExp(value, 'g'), 'a private limit');
  }
  return masked;
}

/** A suggestion with other members' private amounts taken out of every text field. Fits stay. */
export function maskSuggestionFor<T extends Suggestion>(suggestion: T, amounts: readonly string[]): T {
  if (amounts.length === 0) return suggestion;
  const mask = (text: string): string => maskPrivateAmounts(text, amounts);
  return {
    ...suggestion,
    title: mask(suggestion.title),
    lines: suggestion.lines.map((line) => ({ label: mask(line.label), value: mask(line.value) })),
    ...(suggestion.total ? { total: { label: mask(suggestion.total.label), value: mask(suggestion.total.value) } } : {}),
    why: mask(suggestion.why),
    tradeOff: mask(suggestion.tradeOff),
  };
}

// ---------- Remembered profile wishes ----------

function profileWishes(memberId: MemberId): Omit<NewWish, 'memberId' | 'status' | 'visibility' | 'certainty' | 'source'>[] {
  const profile = store.getProfile(memberId);
  const wishes: Omit<NewWish, 'memberId' | 'status' | 'visibility' | 'certainty' | 'source'>[] = [];
  const style = profile.stayStyles[0];
  if (style) wishes.push({ type: 'stayStyle', label: `${style} stays`, strength: 'soft', value: { text: style } });
  if (profile.typicalBudget) {
    wishes.push({
      type: 'budget',
      label: `Usually up to ${formatMoney(profile.typicalBudget)}`,
      strength: 'soft',
      value: { money: profile.typicalBudget },
    });
  }
  if (profile.diet !== 'none') {
    const label = profile.diet.charAt(0).toUpperCase() + profile.diet.slice(1);
    wishes.push({ type: 'diet', label, strength: 'hard', value: { diet: profile.diet } });
  }
  if (profile.pace === 'relaxed') wishes.push({ type: 'pace', label: 'Relaxed pace · max 2 plans/day', strength: 'soft', value: { maxPerDay: 2 } });
  if (profile.pace === 'packed') wishes.push({ type: 'pace', label: 'Packed days', strength: 'soft', value: { maxPerDay: 4 } });
  return wishes;
}

/**
 * Adds each member's remembered profile wishes once per trip (when "Use in every
 * trip organizer" is on). They still need confirming in this trip.
 */
export function ensureProfileWishes(tripId: ID): Wish[] {
  const state = store.requireTripState(tripId);
  const added: Wish[] = [];
  for (const memberId of state.trip.memberIds) {
    if (state.profileWishesAddedFor.includes(memberId)) continue;
    state.profileWishesAddedFor.push(memberId);
    if (!store.getProfile(memberId).useInEveryTrip) continue;
    for (const wish of profileWishes(memberId)) {
      if (findDuplicateWish(tripId, { memberId, type: wish.type, label: wish.label })) continue;
      added.push(
        store.addWish(tripId, {
          ...wish,
          memberId,
          status: 'suggested',
          visibility: 'group',
          certainty: 'verified',
          source: { kind: 'profile', engine: 'rule' },
        }),
      );
    }
  }
  store.markDirty();
  return added;
}

/** "Delete my data from this trip": removes the member's wishes. Returns how many were removed. */
export function removeMemberWishes(tripId: ID, memberId: MemberId): number {
  const mine = store.listWishes(tripId).filter((wish) => wish.memberId === memberId);
  for (const wish of mine) store.removeWish(tripId, wish.id);
  return mine.length;
}
