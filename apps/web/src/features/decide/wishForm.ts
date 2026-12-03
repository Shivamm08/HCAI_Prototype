// The persona's wish form in Decide (SPEC 3.6 "Edit"): drafts, checks and request bodies.
import {
  formatDateRange,
  formatMoney,
  type Currency,
  type Money,
  type Wish,
  type WishInput,
  type WishPatch,
  type WishType,
  type WishValue,
} from '@fairvoyage/shared';

export interface WishDraft {
  type: WishType;
  label: string;
  strength: Wish['strength'];
  visibility: Wish['visibility'];
  amount: string;
  currency: Currency;
  per: NonNullable<Money['per']>;
  from: string;
  to: string;
  maxPerDay: string;
  diet: string;
  place: string;
}

export type WishDraftErrors = Partial<Record<'label' | 'amount' | 'to' | 'maxPerDay' | 'place', string>>;

export const WISH_TYPE_ORDER: readonly WishType[] = ['budget', 'dates', 'pace', 'diet', 'mustDo', 'avoid', 'stayStyle', 'destination', 'other'];

export const DIET_OPTIONS = [
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'halal', label: 'Halal' },
  { value: 'kosher', label: 'Kosher' },
  { value: 'gluten-free', label: 'Gluten-free' },
] as const;

export const PER_OPTIONS = [
  { value: 'night', label: 'per night' },
  { value: 'trip', label: 'for the trip' },
  { value: 'person', label: 'per person' },
] as const;

/** Placeholder text of the "Wish" field for each type. */
export const LABEL_HINTS: Record<WishType, string> = {
  budget: '$150/night max',
  dates: 'Jun 14–19 only',
  pace: 'Relaxed pace',
  diet: 'Vegetarian',
  mustDo: 'Nara day trip',
  avoid: 'No early starts',
  stayStyle: 'Boutique stays',
  destination: 'Porto',
  other: 'Easy transit',
};

export function emptyDraft(currency: Currency, type: WishType = 'budget'): WishDraft {
  return {
    type,
    label: '',
    strength: type === 'budget' || type === 'dates' || type === 'diet' ? 'hard' : 'soft',
    visibility: 'group',
    amount: '',
    currency,
    per: 'night',
    from: '',
    to: '',
    maxPerDay: '2',
    diet: 'vegetarian',
    place: '',
  };
}

export function draftFromWish(wish: Wish, fallbackCurrency: Currency): WishDraft {
  const value = wish.value ?? {};
  return {
    type: wish.type,
    label: wish.label,
    strength: wish.strength,
    visibility: wish.visibility,
    amount: value.money ? String(value.money.amount) : '',
    currency: value.money?.currency ?? fallbackCurrency,
    per: value.money?.per === 'one-way' ? 'trip' : value.money?.per ?? 'night',
    from: value.from ?? '',
    to: value.to ?? '',
    maxPerDay: value.maxPerDay !== undefined ? String(value.maxPerDay) : '2',
    diet: value.diet ?? 'vegetarian',
    place: value.place ?? '',
  };
}

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** Builds the value for the draft's type; reports what is missing. */
function valueOf(draft: WishDraft, errors: WishDraftErrors, base: WishValue = {}): WishValue | undefined {
  switch (draft.type) {
    case 'budget': {
      const amount = Number(draft.amount);
      if (!draft.amount.trim() || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
        errors.amount = 'Enter an amount, like 150.';
        return undefined;
      }
      return { ...base, money: { amount, currency: draft.currency, per: draft.per } };
    }
    case 'dates':
      if (!draft.from || !draft.to) {
        errors.to = 'Pick both dates.';
        return undefined;
      }
      if (draft.from > draft.to) {
        errors.to = 'The last day has to be on or after the first day.';
        return undefined;
      }
      return { ...base, from: draft.from, to: draft.to };
    case 'pace': {
      const max = Number(draft.maxPerDay);
      if (!Number.isInteger(max) || max < 1 || max > 10) {
        errors.maxPerDay = 'Use a number from 1 to 10.';
        return undefined;
      }
      return { ...base, maxPerDay: max };
    }
    case 'diet':
      return { ...base, diet: draft.diet };
    case 'mustDo':
    case 'destination': {
      const place = draft.place.trim();
      if (place.length > 80) {
        errors.place = 'Keep it under 80 characters.';
        return undefined;
      }
      const next: WishValue = { ...base };
      if (place) next.place = place;
      else delete next.place;
      return Object.keys(next).length > 0 ? next : undefined;
    }
    default: {
      const text = draft.label.trim();
      return text ? { ...base, text } : undefined;
    }
  }
}

/** The label to use when the person leaves "Wish" empty (only where the value says it all). */
export function automaticLabel(draft: WishDraft): string | undefined {
  switch (draft.type) {
    case 'budget': {
      const amount = Number(draft.amount);
      if (!draft.amount.trim() || !Number.isFinite(amount) || amount <= 0) return undefined;
      return `${formatMoney({ amount, currency: draft.currency, per: draft.per })} max`;
    }
    case 'dates':
      return draft.from && draft.to && draft.from <= draft.to ? `${formatDateRange(draft.from, draft.to)} only` : undefined;
    case 'pace': {
      const max = Number(draft.maxPerDay);
      return Number.isInteger(max) && max >= 1 && max <= 10 ? `Max ${max} ${max === 1 ? 'plan' : 'plans'}/day` : undefined;
    }
    case 'diet':
      return DIET_OPTIONS.find((option) => option.value === draft.diet)?.label ?? capitalize(draft.diet);
    case 'mustDo':
    case 'destination':
      return draft.place.trim() || undefined;
    default:
      return undefined;
  }
}

function labelOf(draft: WishDraft, errors: WishDraftErrors): string | undefined {
  const label = draft.label.trim() || automaticLabel(draft) || '';
  if (!label) {
    errors.label = 'Give the wish a short name.';
    return undefined;
  }
  if (label.length > 80) {
    errors.label = 'Keep it under 80 characters.';
    return undefined;
  }
  return label;
}

export interface NewWishCheck {
  input?: WishInput;
  errors: WishDraftErrors;
}

/** POST body for a new wish, or the errors to show. */
export function inputFromDraft(draft: WishDraft): NewWishCheck {
  const errors: WishDraftErrors = {};
  const label = labelOf(draft, errors);
  const value = valueOf(draft, errors);
  if (!label || Object.keys(errors).length > 0) return { errors };
  return { input: { type: draft.type, label, strength: draft.strength, visibility: draft.visibility, ...(value ? { value } : {}) }, errors };
}

export interface EditCheck {
  /** Only what changed; empty when nothing did. */
  patch?: WishPatch;
  errors: WishDraftErrors;
}

/** PATCH body for an edit of an existing wish (its type stays). */
export function patchFromDraft(wish: Wish, draft: WishDraft): EditCheck {
  const errors: WishDraftErrors = {};
  const label = labelOf(draft, errors);
  const value = valueOf({ ...draft, type: wish.type }, errors, wish.value ?? {});
  if (!label || Object.keys(errors).length > 0) return { errors };
  const patch: WishPatch = {};
  if (label !== wish.label) patch.label = label;
  if (draft.strength !== wish.strength) patch.strength = draft.strength;
  if (draft.visibility !== wish.visibility) patch.visibility = draft.visibility;
  if (JSON.stringify(value ?? null) !== JSON.stringify(wish.value ?? null)) patch.value = value ?? null;
  return { patch, errors };
}

/** The PATCH that undoes `patch`: only the fields it changed go back to how they were. */
export function revertPatch(before: Wish, patch: WishPatch): WishPatch {
  const back: WishPatch = {};
  if (patch.status !== undefined) back.status = before.status;
  if (patch.label !== undefined) back.label = before.label;
  if (patch.strength !== undefined) back.strength = before.strength;
  if (patch.visibility !== undefined) back.visibility = before.visibility;
  if (patch.value !== undefined) back.value = before.value ?? null;
  return back;
}

/** The wish as it will look after `patch` (for optimistic updates). */
export function applyWishPatch(wish: Wish, patch: WishPatch): Wish {
  const next: Wish = { ...wish };
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.label !== undefined) next.label = patch.label;
  if (patch.strength !== undefined) next.strength = patch.strength;
  if (patch.visibility !== undefined) next.visibility = patch.visibility;
  if (patch.value === null) delete next.value;
  else if (patch.value !== undefined) next.value = patch.value;
  return next;
}

/**
 * Applies a form change. While the label still reads like the value ("$150/night max"),
 * it follows the value ("$140/night max"); a label the person typed stays as it is.
 */
export function updateDraft(draft: WishDraft, change: Partial<WishDraft>): WishDraft {
  const next = { ...draft, ...change };
  if (change.label !== undefined) return next;
  const before = automaticLabel(draft);
  if (before !== undefined && draft.label.trim() === before) next.label = automaticLabel(next) ?? '';
  return next;
}

/** A fresh draft for another kind of wish; who sees it stays as chosen. */
export function retypeDraft(draft: WishDraft, type: WishType): WishDraft {
  return { ...emptyDraft(draft.currency, type), visibility: draft.visibility };
}
