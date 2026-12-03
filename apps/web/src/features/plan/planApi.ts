// Plan endpoints that are not in the shared api/endpoints.ts.
import type { PlanVersion } from '@fairvoyage/shared';
import { apiPost } from '../../api/client';

/** "I accept this": the persona accepts that a version breaks one of their hard limits (or takes it back). */
export const acceptHardLimits = (tripId: string, version: number, accepted: boolean) =>
  apiPost<PlanVersion>(`/trips/${encodeURIComponent(tripId)}/plans/${version}/accept`, { accepted });
