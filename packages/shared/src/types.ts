// FairVoyage data model (SPEC section 9). Server and web share these types.
// The section below the "Helper types" line adds request/response payloads and
// small aliases; it does not change the SPEC types.

export type ID = string;
export type MemberId = ID;
export type Currency = 'USD' | 'EUR' | 'CHF';
export interface Money { amount: number; currency: Currency; per?: 'night' | 'trip' | 'person' | 'one-way' }

export interface Member {
  id: MemberId; name: string; initial: string; color: MemberColor;
  /** Optional alternate shade of `color`, used when two members share a colour (Jonas: indigo, alternate shade). */
  shade?: 'alt';
}
export type MemberColor = 'indigo' | 'rose' | 'green' | 'sand' | 'teal' | 'violet';

export type Pace = 'relaxed' | 'balanced' | 'packed';
export interface Profile {
  memberId: MemberId; homeAirport?: string;
  stayStyles: string[]; pace: Pace; interests: string[]; diet: 'none' | 'vegetarian' | 'vegan' | 'halal' | 'kosher' | 'other';
  typicalBudget?: Money; learnedFromTrips: number; useInEveryTrip: boolean;
  permissions: { chat: boolean; calendar: boolean; bookingMaps: boolean; aiProcessing: boolean };
}

export type Stage = 'gathering' | 'sorting' | 'planning' | 'voting' | 'agreed';
export interface Trip {
  id: ID; name: string; destinations: string[]; destinationUndecided: boolean;
  dateWindow: { from: string; to: string };   // ISO dates (yyyy-mm-dd)
  currency: Currency; memberIds: MemberId[]; createdBy: MemberId; createdAt: string;
  stage: Stage; lastActivityAt: string; source: 'app' | 'whatsapp-import' | 'paste';
}

export interface LinkPreview { url: string; site: string; title: string; priceText?: string; caption?: string }
export interface Attachment { id: ID; kind: 'image'; name: string; readable: boolean }
export interface MessageAction { label: string; to: string }   // client route
export interface Message {
  id: ID; tripId: ID; authorId: MemberId | 'fairvoyage' | 'system';
  text: string; at: string; kind: 'text' | 'system' | 'ai';
  link?: LinkPreview; attachments?: Attachment[]; action?: MessageAction;
  source?: 'app' | 'import' | 'demo';
  chips?: { kind: 'wish' | 'idea' | 'plan'; refId: ID; label: string }[];   // filled by organizer ('plan': a change request that drafted that plan version)
  /** Additive: what the organizer did with this message. Missing on seeded, system and AI messages. */
  organizer?: 'reading' | 'done' | 'ai-off' | 'failed';
}

export type Certainty = 'extracted' | 'estimated' | 'notFound' | 'verified';
export interface Detail<T> { value?: T; status: Certainty; sourceQuote?: string; verifiedBy?: MemberId }
export interface SourceRef { kind: 'chat' | 'profile' | 'manual' | 'import' | 'wish' | 'template'; messageId?: ID; quote?: string; url?: string; engine?: 'rule' | 'ai' }

export type WishType = 'budget' | 'dates' | 'pace' | 'diet' | 'mustDo' | 'avoid' | 'stayStyle' | 'destination' | 'other';
export interface Wish {
  id: ID; tripId: ID; memberId: MemberId; type: WishType; label: string;
  value?: { money?: Money; from?: string; to?: string; maxPerDay?: number; diet?: string; place?: string; text?: string };
  strength: 'hard' | 'soft'; status: 'suggested' | 'confirmed' | 'dismissed'; visibility: 'group' | 'private';
  certainty: Certainty; source: SourceRef; createdAt: string; updatedAt: string;
}

export type IdeaCategory = 'stay' | 'food' | 'sight' | 'activity' | 'transport' | 'other';
export interface ExternalLink { label: string; url: string; kind: 'booking' | 'maps' | 'website' | 'tickets' | 'social' | 'other' }
export interface Idea {
  id: ID; tripId: ID; title: string; category: IdeaCategory; categoryReason: string;
  city?: string; area?: string; price: Detail<Money>; hours: Detail<string>; location: Detail<string>;
  links: ExternalLink[]; sharedBy: MemberId | 'fairvoyage'; source: SourceRef;
  status: 'new' | 'shortlisted' | 'maybe' | 'dropped'; votes: MemberId[];
  readable: boolean; warnings: { text: string; certainty: Certainty; aboutMemberId?: MemberId }[];
  tags: string[]; createdAt: string; updatedAt: string;
}

export type Fit = 'fits' | 'partly' | 'no';
export interface SuggestionLine { label: string; value: string }
export interface Suggestion {
  id: ID; title: string; lines: SuggestionLine[]; total?: SuggestionLine;
  fits: Record<MemberId, Fit>; why: string; tradeOff: string; links: ExternalLink[];
  estimatedCost?: { perPerson: Money; certainty: Certainty }; engine: 'rule' | 'ai';
  effects?: Record<string, unknown>;   // machine-readable effect used by plan.draft (e.g. {split: [{city:'Tokyo',nights:3,price:125},{city:'Kyoto',nights:2,price:175}]})
}
export interface Conflict {
  id: ID; tripId: ID; kind: 'budget' | 'dates' | 'pace' | 'destination' | 'other'; title: string;
  memberIds: MemberId[]; wishIds: ID[]; facts: { value: string; label: string; ownerId?: MemberId }[];
  status: 'open' | 'resolved' | 'flagged'; suggestions: Suggestion[]; resolution?: { suggestionId: ID; by: MemberId; at: string };
  createdAt: string;
}

export interface Poll {
  id: ID; tripId: ID; question: string; options: { id: ID; label: string; description?: string }[];
  blind: boolean; createdBy: MemberId; status: 'open' | 'tied' | 'decided';
  /** Additive: 'destination' when the result sets the trip's destinations. Missing means 'destination' while the trip has none yet. */
  topic?: 'destination' | 'other';
  // server-only: votes: Record<MemberId, optionId>
  tieBreaker?: { suggestions: Suggestion[]; picks: Record<MemberId, ID> }; decidedOptionId?: ID; decidedSuggestionId?: ID;
}
export interface PollView extends Poll {   // what the API returns
  votedMemberIds: MemberId[]; myVote?: ID; results?: Record<ID, MemberId[]>;  // results only when revealed
}

export type PlanItemKind = 'transit' | 'stay' | 'food' | 'sight' | 'activity' | 'free';
export interface PlanItem {
  id: ID; time?: string; kind: PlanItemKind; title: string; sub?: string; links: ExternalLink[];
  ideaId?: ID; solvedBy?: ID[]; participants?: MemberId[]; note?: string;
  price?: Detail<Money>; booking?: { assigneeId?: MemberId; status: 'todo' | 'booked'; confirmationUrl?: string };
  source: 'idea' | 'template' | 'resolution';
  /** Additive: where the item is when that is not the day's city (a day trip, e.g. "Nara"). */
  city?: string;
  /** Additive: FairVoyage filled a free slot with this for a member's profile interest (fairness-aware filling). */
  pickedFor?: { memberId: MemberId; interest: string };
}
export interface PlanDay { date: string; city: string; title: string; locked: boolean; items: PlanItem[]; change?: 'Eased' | 'Moved' | 'Added' | 'Dropped' }
export interface MemberFairness { score: number; gets: string[]; givesUp: { label: string; reason: string }[]; wishResults: { wishId: ID; result: 'met' | 'partly' | 'unmet' }[] }
export interface Fairness { group: number; lowest: { memberId: MemberId; score: number }; perMember: Record<MemberId, MemberFairness>; method: string; breaksHardLimit: { memberId: MemberId; wishId: ID; /** Set when the affected member tapped "I accept this" for this version (additive). */ acceptedAt?: string }[] }
export type ApprovalResponse = 'approved' | 'canLiveWith' | 'changeRequested' | 'pending';
export interface PlanVersion {
  id: ID; tripId: ID; version: number; title: string; summary: string; days: PlanDay[]; fairness: Fairness;
  status: 'draft' | 'voting' | 'approved' | 'superseded'; basedOn?: number;
  changeRequest?: { by: MemberId; text: string; messageId?: ID }; approvals: Record<MemberId, ApprovalResponse>;
  createdBy: MemberId | 'fairvoyage'; createdAt: string;
}
export interface PlanDiff { from: number; to: number; days: { date: string; before?: PlanDay; after?: PlanDay; change: 'Eased' | 'Moved' | 'Added' | 'Dropped' | 'Same' }[]; fairnessDelta: { group: number; perMember: Record<MemberId, number> }; notes: string[] }

export interface ActivityEvent { id: ID; tripId: ID; at: string; type: 'message' | 'idea' | 'wish' | 'conflict' | 'poll' | 'plan' | 'import'; refId?: ID; text: string; actorId?: MemberId | 'fairvoyage' }
export interface Digest { since?: string; newMessages: number; firstNewMessageId?: ID; newIdeas: number; wishesToConfirm: number; newConflicts: number; planEvents: number; items: { label: string; to: string }[] }

export interface TripSummary { trip: Trip; members: Member[]; lastMessage?: Message; unread: number; chips: { label: string; tone: 'primary' | 'green' | 'amber' | 'neutral' }[] }
export interface TripBundle {
  trip: Trip; members: Member[]; messages: Message[]; wishes: Wish[]; ideas: Idea[]; conflicts: Conflict[];
  polls: PollView[]; plans: PlanVersion[]; currentPlanVersion?: number; digest: Digest; lastSyncAt?: string;
}
export interface AIInfo { mode: 'demo' | 'anthropic' | 'openai-compatible' | 'off'; model?: string; available: boolean; privacyNote: string }

// ---------------------------------------------------------------------------
// Helper types (additive): aliases and the payloads of the HTTP API (SPEC section 10).
// ---------------------------------------------------------------------------

export type AuthorId = Message['authorId'];
export type MessageChip = NonNullable<Message['chips']>[number];
/** 'reading' while the organizer runs, 'ai-off' when the author's AI processing (or chat permission) is off. */
export type MessageOrganizerState = NonNullable<Message['organizer']>;
export type WishValue = NonNullable<Wish['value']>;
export type WishStatus = Wish['status'];
export type IdeaStatus = Idea['status'];
export type IdeaWarning = Idea['warnings'][number];
export type ConflictKind = Conflict['kind'];
export type ConflictStatus = Conflict['status'];
export type ConflictFact = Conflict['facts'][number];
export type PollOption = Poll['options'][number];
export type PlanStatus = PlanVersion['status'];
export type DayChange = NonNullable<PlanDay['change']>;
export type DiffChange = PlanDiff['days'][number]['change'];
export type BookingTask = NonNullable<PlanItem['booking']>;
export type SummaryChip = TripSummary['chips'][number];
export type DigestItem = Digest['items'][number];
export type DateWindow = Trip['dateWindow'];

/** Error body of every failed API call. */
export interface ApiError { error: string; code?: string; details?: unknown }
export interface OkResponse { ok: true }

/** POST /api/trips */
export interface CreateTripInput {
  name: string;
  destinations: string[];
  /** When true and two or more destinations are given, a blind "Where should we go?" vote is created. */
  destinationUndecided?: boolean;
  dateWindow?: DateWindow;
  memberNames: string[];
  start: 'blank';
}

/** POST /api/trips/import/parse */
export interface ImportParseInput {
  text?: string; sample?: boolean;
  /** IANA time zone of the phone that exported the chat (export times have no zone). Default UTC. */
  timeZone?: string;
}
export interface ImportPreviewLine { author: string; at: string; text: string }
export interface ImportParseResult {
  authors: string[]; messageCount: number; preview: ImportPreviewLine[];
  /** Which layout was recognized; 'plain' means "Name: text" lines without times. */
  format?: 'ios' | 'android' | 'copied' | 'plain';
  /** The WhatsApp group name, when the export names it ("created group …"). */
  groupName?: string;
  messagesByAuthor?: Record<string, number>;
  /** Photos, videos and files that were not in the export (they become "couldn't read" cards). */
  mediaCount?: number;
  /** WhatsApp's own lines ("… added you", "Messages and calls are end-to-end encrypted") that were left out. */
  systemLines?: number;
  firstAt?: string;
  lastAt?: string;
  /** The date range mentioned most often in the chat, offered (not applied) as the trip dates. */
  suggestedDates?: ImportDateSuggestion;
  /** A first guess for `ImportInput.mapping`: export names that match a member's name map to that member. */
  suggestedMapping?: ImportMapping;
}
export interface ImportDateSuggestion { from: string; to: string; mentions: number; author: string; quote: string }

/** POST /api/trips/import. Each export name maps to an existing member id, a new member, or null (leave their messages out). */
export type ImportMapping = Record<string, MemberId | { newName: string } | null>;
export interface ImportInput {
  name: string;
  destinations: string[];
  /** As in CreateTripInput: with two or more destinations, the group gets a blind destination vote. */
  destinationUndecided?: boolean;
  dateWindow?: DateWindow;
  text?: string;
  sample?: boolean;
  mapping: ImportMapping;
  /** 'paste' when the messages were pasted instead of uploaded as a file. */
  source?: 'whatsapp-import' | 'paste';
  /** See ImportParseInput.timeZone. */
  timeZone?: string;
}
export interface ImportResult {
  trip: Trip;
  organized: {
    ideas: number; wishes: number; conflicts: number;
    /** Messages stored in the new trip, and how many of them carried media that could not be read. */
    messages?: number; unreadable?: number;
  };
}

/** POST /api/trips/:id/messages */
export interface SendMessageInput { text: string; link?: LinkPreview }
/** POST /api/trips/:id/sync */
export interface SyncResult { newIdeas: number; newWishes: number; newConflicts: number; lastSyncAt: string }

/** POST /api/trips/:id/wishes and PATCH /api/trips/:id/wishes/:wid */
export interface WishInput { type: WishType; label: string; strength: Wish['strength']; visibility: Wish['visibility']; value?: WishValue }
export interface WishPatch { status?: WishStatus; label?: string; strength?: Wish['strength']; visibility?: Wish['visibility']; value?: WishValue | null }

/** PATCH /api/trips/:id/ideas/:iid. `null` clears a detail. */
export interface IdeaPatch {
  status?: IdeaStatus; category?: IdeaCategory; title?: string; city?: string; area?: string;
  price?: Money | null; hours?: string | null; location?: string | null;
}

/** POST /api/trips/:id/polls */
export interface CreatePollInput { question: string; options: (string | { label: string; description?: string })[]; blind?: boolean; topic?: Poll['topic'] }

/** PATCH /api/trips/:id/plans/:v/items/:itemId/booking */
export interface BookingPatch { assigneeId?: MemberId | null; status?: BookingTask['status']; confirmationUrl?: string | null }

/** PATCH /api/profile */
export type ProfilePatch = Partial<Omit<Profile, 'memberId' | 'learnedFromTrips' | 'permissions' | 'typicalBudget'>> & {
  typicalBudget?: Money | null;
  permissions?: Partial<Profile['permissions']>;
};

/** GET /api/profile/export */
export interface ProfileExport {
  exportedAt: string;
  member: Member;
  profile: Profile;
  trips: {
    tripId: ID; name: string; wishes: Wish[]; messages: Message[];
    pollVotes: { pollId: ID; question: string; optionId: ID }[];
    ideaVotes: { ideaId: ID; title: string }[];
    planResponses: { version: number; response: ApprovalResponse }[];
  }[];
}

/** GET /api/demo/:tripId/actions */
export interface DemoAction { id: string; label: string; enabled: boolean; reason?: string }

/** Messages sent over the WebSocket at /ws. */
export type RealtimeEvent =
  | { type: 'trip'; tripId: ID; reason: string }
  | { type: 'trips' }
  | { type: 'reset' }
  | { type: 'hello' };
