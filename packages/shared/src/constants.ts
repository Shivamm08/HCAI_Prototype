import type {
  ApprovalResponse,
  Certainty,
  Fit,
  IdeaCategory,
  Member,
  MemberColor,
  PlanItemKind,
  Stage,
  WishType,
} from './types';

// Icon names are lucide-react component names (for example `BedDouble` is `<BedDouble />`).

export const FAIRVOYAGE_AUTHOR_ID = 'fairvoyage' as const;
export const SYSTEM_AUTHOR_ID = 'system' as const;
export const FAIRVOYAGE_NAME = 'FairVoyage';

/** The demo starts as Alex; the persona travels in this request header. */
export const DEFAULT_PERSONA_ID = 'alex';
export const PERSONA_HEADER = 'x-member-id';
/** localStorage keys used by the web app. */
export const STORAGE_KEYS = { persona: 'fv.persona', onboarded: 'fv.onboarded' } as const;

/** How long the Undo toast stays (SPEC principle 7). */
export const UNDO_TIMEOUT_MS = 6000;
/** At most this many suggestions per conflict ("Suggest another" stops here). */
export const MAX_SUGGESTIONS_PER_CONFLICT = 5;
/** Suggestions shown at once (SPEC principle 8 and P3: "Three is ideal"). */
export const SUGGESTIONS_SHOWN = 3;

// ---------- Idea categories ----------

export interface IdeaCategoryInfo {
  id: IdeaCategory;
  /** Plural label for filters and section headers ("Stays"). */
  label: string;
  /** Singular label for a single card ("Stay"). */
  singular: string;
  icon: string;
}

export const IDEA_CATEGORIES: readonly IdeaCategoryInfo[] = [
  { id: 'stay', label: 'Stays', singular: 'Stay', icon: 'BedDouble' },
  { id: 'food', label: 'Food', singular: 'Food', icon: 'UtensilsCrossed' },
  { id: 'sight', label: 'Sights', singular: 'Sight', icon: 'Landmark' },
  { id: 'activity', label: 'Activities', singular: 'Activity', icon: 'Ticket' },
  { id: 'transport', label: 'Transport', singular: 'Transport', icon: 'TrainFront' },
  { id: 'other', label: 'Other', singular: 'Other', icon: 'Shapes' },
];

export const IDEA_CATEGORY_INFO: Record<IdeaCategory, IdeaCategoryInfo> = Object.fromEntries(
  IDEA_CATEGORIES.map((info) => [info.id, info]),
) as Record<IdeaCategory, IdeaCategoryInfo>;

export const IDEA_STATUS_LABELS = {
  new: 'New',
  shortlisted: 'Shortlisted',
  maybe: 'Maybe',
  dropped: 'Dropped',
} as const;

// ---------- Members ----------

export interface MemberPalette {
  /** Avatar background (tint). */
  bg: string;
  /** Initial and text colour on that background (AA contrast). */
  ink: string;
}

export const MEMBER_COLORS: Record<MemberColor, MemberPalette> = {
  indigo: { bg: '#E4E7F8', ink: '#3E4AA3' },
  rose: { bg: '#F7E3E8', ink: '#97384F' },
  green: { bg: '#E1F0E7', ink: '#2F6A4B' },
  sand: { bg: '#F3ECDD', ink: '#77561A' },
  teal: { bg: '#E0F2F1', ink: '#1F6F6A' },
  violet: { bg: '#EEE6F8', ink: '#5E3E8F' },
};

/** Alternate shades for members who share a colour with someone else in the demo. */
export const MEMBER_COLOR_ALT: Partial<Record<MemberColor, MemberPalette>> = {
  indigo: { bg: '#DDE8F6', ink: '#2D5A8C' },
};

/** Colours handed out to new members, in order. */
export const MEMBER_COLOR_CYCLE: readonly MemberColor[] = ['indigo', 'rose', 'green', 'sand', 'teal', 'violet'];

/** The palette to draw a member's avatar with (respects the alternate shade). */
export function memberPalette(member: Pick<Member, 'color' | 'shade'>): MemberPalette {
  if (member.shade === 'alt') return MEMBER_COLOR_ALT[member.color] ?? MEMBER_COLORS[member.color];
  return MEMBER_COLORS[member.color];
}

// ---------- Trip stages ----------

export const STAGE_LABELS: Record<Stage, string> = {
  gathering: 'Gathering',
  sorting: 'Sorting out',
  planning: 'Planning',
  voting: 'Approving the plan',
  agreed: 'Agreed',
};

/** The four steps of the progress line under the trip tabs. */
export const STAGE_STEPS: readonly { stage: Stage; label: string }[] = [
  { stage: 'gathering', label: 'Gathering' },
  { stage: 'sorting', label: 'Sorting out' },
  { stage: 'planning', label: 'Planning' },
  { stage: 'agreed', label: 'Agreed' },
];

/** Index of the stage in STAGE_STEPS ("voting" belongs to the Planning step). */
export function stageStepIndex(stage: Stage): number {
  if (stage === 'voting') return 2;
  return STAGE_STEPS.findIndex((step) => step.stage === stage);
}

// ---------- Wishes ----------

export interface WishTypeInfo {
  label: string;
  icon: string;
}

export const WISH_TYPE_INFO: Record<WishType, WishTypeInfo> = {
  budget: { label: 'Budget', icon: 'Wallet' },
  dates: { label: 'Dates', icon: 'CalendarDays' },
  pace: { label: 'Pace', icon: 'Gauge' },
  diet: { label: 'Diet', icon: 'Salad' },
  mustDo: { label: 'Must-do', icon: 'Star' },
  avoid: { label: 'Avoid', icon: 'Ban' },
  stayStyle: { label: 'Stay style', icon: 'BedDouble' },
  destination: { label: 'Destination', icon: 'MapPin' },
  other: { label: 'Other', icon: 'Heart' },
};

export const WISH_TYPE_LABELS: Record<WishType, string> = Object.fromEntries(
  Object.entries(WISH_TYPE_INFO).map(([type, info]) => [type, info.label]),
) as Record<WishType, string>;

export const WISH_STRENGTH_LABELS = { hard: 'Hard limit', soft: 'Nice to have' } as const;
export const WISH_STATUS_LABELS = { suggested: 'Suggested from chat', confirmed: 'Confirmed', dismissed: 'Dismissed' } as const;
export const WISH_VISIBILITY_LABELS = { group: 'Group', private: 'Private' } as const;
/** What other members see instead of a private wish. */
export const PRIVATE_WISH_LABEL = 'Private limit';

// ---------- Certainty, fit, plan items, approvals ----------

export const CERTAINTY_INFO: Record<Certainty, { label: string; icon: string; hint: string }> = {
  extracted: { label: 'Extracted', icon: 'Quote', hint: 'Stated in the source' },
  estimated: { label: 'Estimated', icon: 'CircleDashed', hint: 'Inferred, check before booking' },
  notFound: { label: 'Not found', icon: 'CircleHelp', hint: 'Not in the source yet' },
  verified: { label: 'Verified', icon: 'BadgeCheck', hint: 'Confirmed by a person' },
};

export const FIT_INFO: Record<Fit, { label: string; icon: string }> = {
  fits: { label: 'Fits', icon: 'Check' },
  partly: { label: 'Partly', icon: 'Contrast' },
  no: { label: "Doesn't fit", icon: 'X' },
};

export const PLAN_ITEM_KIND_INFO: Record<PlanItemKind, { label: string; icon: string }> = {
  transit: { label: 'Transit', icon: 'TrainFront' },
  stay: { label: 'Stay', icon: 'BedDouble' },
  food: { label: 'Food', icon: 'UtensilsCrossed' },
  sight: { label: 'Sight', icon: 'Landmark' },
  activity: { label: 'Activity', icon: 'Ticket' },
  free: { label: 'Free time', icon: 'Coffee' },
};

export const APPROVAL_LABELS: Record<ApprovalResponse, string> = {
  approved: 'Approved',
  canLiveWith: 'Can live with it',
  changeRequested: 'Requested a change',
  pending: 'Waiting',
};

/** Plain-language explanation shown in "How is this calculated?" (SPEC 7.4). */
export const FAIRNESS_METHOD =
  "We check each person's confirmed wishes against the plan. A wish that is met counts fully, a partly met wish counts half and an unmet wish counts nothing. " +
  'Hard limits weigh twice as much as nice-to-haves. Your score is the weighted share of your wishes that the plan meets. ' +
  'The group score is the average of everyone\'s scores, and we always show the lowest score too, so nobody is left behind. ' +
  'Hard limits are never broken without the person agreeing.';
