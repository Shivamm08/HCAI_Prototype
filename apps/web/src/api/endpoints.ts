import type {
  AIInfo,
  ApprovalResponse,
  BookingPatch,
  Conflict,
  CreatePollInput,
  CreateTripInput,
  DemoAction,
  Idea,
  IdeaPatch,
  ImportInput,
  ImportParseInput,
  ImportParseResult,
  ImportResult,
  Member,
  Message,
  OkResponse,
  PlanDiff,
  PlanVersion,
  PollView,
  Profile,
  ProfileExport,
  ProfilePatch,
  SendMessageInput,
  SyncResult,
  Trip,
  TripBundle,
  TripSummary,
  Wish,
  WishInput,
  WishPatch,
} from '@fairvoyage/shared';
import { apiDelete, apiDownload, apiGet, apiGetText, apiPatch, apiPost } from './client';

// Typed functions for every endpoint of SPEC section 10. Paths are relative to /api.

const enc = encodeURIComponent;
const tripPath = (tripId: string) => `/trips/${enc(tripId)}`;
const planPath = (tripId: string, version: number) => `${tripPath(tripId)}/plans/${version}`;

/** GET paths used as cache keys by the hooks (useQuery). */
export const apiPaths = {
  members: '/members',
  profile: '/profile',
  trips: '/trips',
  aiInfo: '/ai/info',
  trip: tripPath,
  compare: (tripId: string, from: number, to: number) => `${tripPath(tripId)}/plans/compare/${from}/${to}`,
  demoActions: (tripId: string) => `/demo/${enc(tripId)}/actions`,
} as const;

export const api = {
  // ---------- Members and profile ----------
  members: () => apiGet<Member[]>(apiPaths.members),
  profile: () => apiGet<Profile>(apiPaths.profile),
  updateProfile: (patch: ProfilePatch) => apiPatch<Profile>(apiPaths.profile, patch),
  exportProfile: () => apiGet<ProfileExport>('/profile/export'),
  /** "Download my data": saves this persona's JSON export as a file. */
  downloadProfileExport: () => apiDownload('/profile/export', 'fairvoyage-my-data.json'),
  /** "Delete my data from this trip": removes the persona's wishes there. */
  deleteTripData: (tripId: string) => apiDelete<OkResponse & { removed: number }>(`/profile/trip-data/${enc(tripId)}`),

  // ---------- Trips and import ----------
  trips: () => apiGet<TripSummary[]>(apiPaths.trips),
  createTrip: (input: CreateTripInput) => apiPost<Trip>('/trips', input),
  parseImport: (input: ImportParseInput) => apiPost<ImportParseResult>('/trips/import/parse', input),
  importTrip: (input: ImportInput) => apiPost<ImportResult>('/trips/import', input),
  sampleExport: () => apiGetText('/samples/whatsapp'),
  trip: (tripId: string) => apiGet<TripBundle>(tripPath(tripId)),
  markRead: (tripId: string) => apiPost<OkResponse>(`${tripPath(tripId)}/read`),

  // ---------- Chat ----------
  sendMessage: (tripId: string, input: SendMessageInput) => apiPost<Message>(`${tripPath(tripId)}/messages`, input),
  sync: (tripId: string) => apiPost<SyncResult>(`${tripPath(tripId)}/sync`),

  // ---------- Wishes ----------
  createWish: (tripId: string, input: WishInput) => apiPost<Wish>(`${tripPath(tripId)}/wishes`, input),
  updateWish: (tripId: string, wishId: string, patch: WishPatch) => apiPatch<Wish>(`${tripPath(tripId)}/wishes/${enc(wishId)}`, patch),

  // ---------- Ideas ----------
  addIdea: (tripId: string, text: string) => apiPost<Idea>(`${tripPath(tripId)}/ideas`, { text }),
  updateIdea: (tripId: string, ideaId: string, patch: IdeaPatch) => apiPatch<Idea>(`${tripPath(tripId)}/ideas/${enc(ideaId)}`, patch),
  voteIdea: (tripId: string, ideaId: string, on: boolean) => apiPost<Idea>(`${tripPath(tripId)}/ideas/${enc(ideaId)}/vote`, { on }),
  deleteIdea: (tripId: string, ideaId: string) => apiDelete<OkResponse>(`${tripPath(tripId)}/ideas/${enc(ideaId)}`),

  // ---------- Conflicts ----------
  moreSuggestions: (tripId: string, conflictId: string) => apiPost<Conflict>(`${tripPath(tripId)}/conflicts/${enc(conflictId)}/more`),
  resolveConflict: (tripId: string, conflictId: string, suggestionId: string) =>
    apiPost<Conflict>(`${tripPath(tripId)}/conflicts/${enc(conflictId)}/resolve`, { suggestionId }),
  flagConflict: (tripId: string, conflictId: string) => apiPost<Conflict>(`${tripPath(tripId)}/conflicts/${enc(conflictId)}/flag`),
  unflagConflict: (tripId: string, conflictId: string) => apiPost<Conflict>(`${tripPath(tripId)}/conflicts/${enc(conflictId)}/unflag`),
  undoConflict: (tripId: string, conflictId: string) => apiPost<Conflict>(`${tripPath(tripId)}/conflicts/${enc(conflictId)}/undo`),

  // ---------- Polls ----------
  createPoll: (tripId: string, input: CreatePollInput) => apiPost<PollView>(`${tripPath(tripId)}/polls`, input),
  /** Blind vote; null takes the vote back. */
  vote: (tripId: string, pollId: string, optionId: string | null) => apiPost<PollView>(`${tripPath(tripId)}/polls/${enc(pollId)}/vote`, { optionId }),
  /** Tie-breaker round; null takes the pick back. */
  pickCompromise: (tripId: string, pollId: string, suggestionId: string | null) =>
    apiPost<PollView>(`${tripPath(tripId)}/polls/${enc(pollId)}/pick`, { suggestionId }),

  // ---------- Plans ----------
  draftPlan: (tripId: string) => apiPost<PlanVersion>(`${tripPath(tripId)}/plans`),
  sharePlan: (tripId: string, version: number) => apiPost<PlanVersion>(`${planPath(tripId, version)}/share`),
  lockDay: (tripId: string, version: number, date: string, locked: boolean) => apiPost<PlanVersion>(`${planPath(tripId, version)}/lock`, { date, locked }),
  requestChange: (tripId: string, version: number, text: string) => apiPost<PlanVersion>(`${planPath(tripId, version)}/change`, { text }),
  respondToPlan: (tripId: string, version: number, response: ApprovalResponse) => apiPost<PlanVersion>(`${planPath(tripId, version)}/respond`, { response }),
  restorePlan: (tripId: string, version: number) => apiPost<PlanVersion>(`${planPath(tripId, version)}/restore`),
  updateBooking: (tripId: string, version: number, itemId: string, patch: BookingPatch) =>
    apiPatch<PlanVersion>(`${planPath(tripId, version)}/items/${enc(itemId)}/booking`, patch),
  comparePlans: (tripId: string, from: number, to: number) => apiGet<PlanDiff>(apiPaths.compare(tripId, from, to)),
  /** "Export calendar (.ics)": downloads with the persona header. */
  downloadIcs: (tripId: string, version: number) => apiDownload(`${planPath(tripId, version)}/ics`, `${tripId}-plan-v${version}.ics`),

  // ---------- AI, demo and admin ----------
  aiInfo: () => apiGet<AIInfo>(apiPaths.aiInfo),
  demoActions: (tripId: string) => apiGet<DemoAction[]>(apiPaths.demoActions(tripId)),
  runDemoAction: (tripId: string, actionId: string) => apiPost<OkResponse>(`/demo/${enc(tripId)}/${enc(actionId)}`),
  resetDemo: () => apiPost<OkResponse>('/admin/reset'),
};
