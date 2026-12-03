import type {
  Certainty,
  Conflict,
  Currency,
  Digest,
  ExternalLink,
  Fit,
  ID,
  Idea,
  IdeaCategory,
  MemberId,
  Message,
  Money,
  PlanVersion,
  Poll,
  Suggestion,
  Wish,
  WishType,
} from '@fairvoyage/shared';

// The AI layer's contract (SPEC section 8). Providers only see what is listed
// here: message text, member names and trip basics. Never profiles or other trips.

export type AIProviderMode = 'demo' | 'anthropic' | 'openai-compatible';
/** 'rule' = deterministic demo rules (also the fallback), 'ai' = a live model. */
export type Engine = 'rule' | 'ai';

/** Trip basics a provider may see. */
export interface TripContext {
  id: ID;
  name: string;
  destinations: string[];
  destinationUndecided: boolean;
  dateWindow: { from: string; to: string };
  currency: Currency;
  members: { id: MemberId; name: string }[];
}

/** The plan the group is looking at, so change requests can be recognized. */
export interface ActivePlanContext {
  version: number;
  status: PlanVersion['status'];
  days: { date: string; city: string; title: string; items: string[] }[];
}

// ---------- extraction ----------

export interface ExtractInput {
  message: Pick<Message, 'id' | 'authorId' | 'text' | 'at' | 'link' | 'attachments'>;
  trip: TripContext;
  /** Present when a plan is shared (voting) or approved. */
  activePlan?: ActivePlanContext;
}

export interface WishCandidate {
  /** Usually the message author. */
  memberId: MemberId;
  type: WishType;
  /** Short label, for example "$150/night max". */
  label: string;
  /** Even shorter text for the chip under the message ("Nara day"); defaults to `label`. */
  chipLabel?: string;
  strength: Wish['strength'];
  value?: Wish['value'];
  /** Exact words from the message (the guard drops the candidate otherwise). */
  quote: string;
  /** 'extracted' when the value is stated in the quote; the guard downgrades it otherwise. */
  certainty: Certainty;
}

export interface DetailCandidate<T> {
  value?: T;
  status: Certainty;
  /** Words from the message or link preview that state the value. */
  quote?: string;
}

export interface IdeaCandidate {
  title: string;
  category: IdeaCategory;
  /** Human-readable reason, e.g. "Stay · booking.com link and the word 'ryokan'". */
  categoryReason: string;
  city?: string;
  area?: string;
  price?: DetailCandidate<Money>;
  hours?: DetailCandidate<string>;
  location?: DetailCandidate<string>;
  links: ExternalLink[];
  /** Canonical URL used to dedupe ideas. */
  url?: string;
  /** Words in the message, its link preview or an attachment name that mention the idea. */
  quote: string;
  /** false for screenshots or media that could not be read. */
  readable: boolean;
  /** For unreadable attachments: the file name shown on the card. */
  attachmentName?: string;
  tags?: string[];
  warnings?: Idea['warnings'];
}

export interface ChangeRequestCandidate {
  /** The sentence that asks for the change. */
  quote: string;
  intent?: 'ease' | 'move' | 'drop' | 'add';
  /** The words that point at a day or item ("Friday", "Jun 18", "Nara"). */
  dayHint?: string;
}

export interface ExtractResult {
  wishes: WishCandidate[];
  ideas: IdeaCandidate[];
  changeRequest?: ChangeRequestCandidate;
  engine: Engine;
}

// ---------- suggestions and tie-breaks ----------

/** What a provider may know about a wish. Private wishes arrive without their value. */
export interface WishSummary {
  id: ID;
  memberId: MemberId;
  type: WishType;
  label: string;
  strength: Wish['strength'];
  value?: Wish['value'];
  private: boolean;
}

export interface IdeaSummary {
  id: ID;
  title: string;
  category: IdeaCategory;
  city?: string;
  price?: Money;
}

export interface SuggestInput {
  trip: TripContext;
  /** wishIds names the wishes in conflict, so live prompts can leave out the facts of private ones. */
  conflict: Pick<Conflict, 'id' | 'kind' | 'title' | 'memberIds' | 'facts'> & Partial<Pick<Conflict, 'wishIds'>>;
  wishes: WishSummary[];
  ideas: IdeaSummary[];
  /** Titles already shown for this conflict; return different ones. */
  excludeTitles: string[];
  limit: number;
}

/** A suggestion before the domain gives it an id. Missing fits are filled in by the domain. */
export type SuggestionCandidate = Omit<Suggestion, 'id' | 'engine' | 'fits' | 'links'> & {
  fits?: Partial<Record<MemberId, Fit>>;
  links?: ExternalLink[];
  engine?: Engine;
};

export interface TieBreakInput {
  trip: TripContext;
  poll: Pick<Poll, 'id' | 'question' | 'options'>;
  /** Revealed votes per option id. */
  results: Record<ID, MemberId[]>;
  wishes: WishSummary[];
  limit: number;
}

export interface CatchUpInput {
  trip: TripContext;
  memberId: MemberId;
  digest: Digest;
  recentMessages: { authorName: string; text: string }[];
}

// ---------- provider ----------

export interface AIProvider {
  /** 'off' is the provider used when AI_MODE=off; it returns empty results. */
  readonly mode: AIProviderMode | 'off';
  readonly model?: string;
  extractFromMessage(input: ExtractInput): Promise<ExtractResult>;
  /** Up to `limit` suggestions, excluding already-shown titles. */
  suggestResolutions(input: SuggestInput): Promise<SuggestionCandidate[]>;
  /** 2–3 compromises for a tied vote. */
  breakTie(input: TieBreakInput): Promise<SuggestionCandidate[]>;
  /** Optional one-sentence catch-up summary. */
  summarizeCatchUp?(input: CatchUpInput): Promise<string>;
}
