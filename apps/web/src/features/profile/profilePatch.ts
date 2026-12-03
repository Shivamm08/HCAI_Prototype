// Applies a profile change in the browser before the server answers (optimistic updates).
import type { Profile, ProfilePatch } from '@fairvoyage/shared';

/** The profile with a PATCH body applied, for optimistic updates (mirrors the server's merge). */
export function applyProfilePatch(profile: Profile, patch: ProfilePatch): Profile {
  const { typicalBudget, permissions, ...rest } = patch;
  return {
    ...profile,
    ...rest,
    ...(typicalBudget !== undefined ? { typicalBudget: typicalBudget ?? undefined } : {}),
    permissions: { ...profile.permissions, ...permissions },
  };
}
