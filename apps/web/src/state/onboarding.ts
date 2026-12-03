import { useSyncExternalStore } from 'react';
import { STORAGE_KEYS } from '@fairvoyage/shared';

// First-run flag (localStorage fv.onboarded). Without it the app opens /welcome.

let memoryFlag = false; // used when localStorage is blocked
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function isOnboarded(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEYS.onboarded) !== null;
  } catch {
    return memoryFlag;
  }
}

/** Call when the person finishes or skips the welcome steps. */
export function markOnboarded(): void {
  memoryFlag = true;
  try {
    window.localStorage.setItem(STORAGE_KEYS.onboarded, '1');
  } catch {
    // Blocked storage: remembered for this page view only.
  }
  notify();
}

/** Shows the welcome steps again on the next navigation (used by "Reset demo"). */
export function resetOnboarding(): void {
  memoryFlag = false;
  try {
    window.localStorage.removeItem(STORAGE_KEYS.onboarded);
  } catch {
    // Nothing stored.
  }
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab finishing the welcome steps counts here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEYS.onboarded || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** True once the welcome steps were completed or skipped. */
export function useOnboarded(): boolean {
  return useSyncExternalStore(subscribe, isOnboarded);
}
