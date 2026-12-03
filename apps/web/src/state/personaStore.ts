import { DEFAULT_PERSONA_ID, STORAGE_KEYS, type MemberId } from '@fairvoyage/shared';

// The demo persona ("Viewing as"). It lives outside React so the API client can
// add it to every request (x-member-id header).
//
// Each browser tab keeps its own persona (sessionStorage), so two windows can show two
// group members side by side. A new tab starts with the persona chosen last in the demo
// toolbar (localStorage fv.persona). `?as=mia` in the URL picks the persona for this tab only.

const PERSONA_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

function normalize(id: string | null | undefined): MemberId | undefined {
  const value = id?.trim().toLowerCase();
  return value && PERSONA_PATTERN.test(value) ? value : undefined;
}

function read(storage: () => Storage): string | null {
  try {
    return storage().getItem(STORAGE_KEYS.persona);
  } catch {
    return null; // storage can be blocked (private mode, strict settings)
  }
}

function write(storage: () => Storage, value: string): void {
  try {
    storage().setItem(STORAGE_KEYS.persona, value);
  } catch {
    // Not persisted; the persona still works for this page view.
  }
}

/** Reads `?as=<member>` once and removes it from the address bar. */
function takePersonaFromUrl(): MemberId | undefined {
  if (typeof window === 'undefined') return undefined;
  const url = new URL(window.location.href);
  if (!url.searchParams.has('as')) return undefined;
  const persona = normalize(url.searchParams.get('as'));
  url.searchParams.delete('as');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  return persona;
}

function initialPersona(): MemberId {
  const persona =
    takePersonaFromUrl() ?? normalize(read(() => sessionStorage)) ?? normalize(read(() => localStorage)) ?? DEFAULT_PERSONA_ID;
  // Pin it to this tab, so a reload keeps it even if another tab picks someone else.
  write(() => sessionStorage, persona);
  return persona;
}

let current: MemberId = initialPersona();
const listeners = new Set<() => void>();

/** The member id this tab is acting as (default "alex"). */
export function getPersonaId(): MemberId {
  return current;
}

/** Switches the persona for this tab and remembers it; everything refetches. */
export function setPersonaId(id: MemberId): void {
  const next = normalize(id) ?? DEFAULT_PERSONA_ID;
  if (next === current) return;
  current = next;
  write(() => sessionStorage, next);
  write(() => localStorage, next);
  for (const listener of listeners) listener();
}

export function subscribePersona(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
