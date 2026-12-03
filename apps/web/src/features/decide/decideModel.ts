// Pure helpers for the Decide tab (SPEC 3.6): sections, wish rows, conflicts and polls.
import {
  PRIVATE_WISH_LABEL,
  listNames,
  normalizeText,
  plural,
  type Conflict,
  type CreatePollInput,
  type Fit,
  type Idea,
  type Member,
  type MemberId,
  type PollOption,
  type PollView,
  type Suggestion,
  type TripBundle,
  type Wish,
} from '@fairvoyage/shared';

// ---------- Sections ----------

export type DecideSection = 'wishes' | 'votes' | 'conflicts';
export const DECIDE_SECTIONS: readonly DecideSection[] = ['wishes', 'votes', 'conflicts'];

export function isDecideSection(value: string | null | undefined): value is DecideSection {
  return value === 'wishes' || value === 'votes' || value === 'conflicts';
}

/** Element id of a section, used by the sticky chips and by ?section= links. */
export const sectionId = (section: DecideSection): string => `decide-${section}`;

// ---------- Wishes ----------

export interface WishRow {
  member: Member;
  isMe: boolean;
  /** Wishes shown as chips (not dismissed; other people's private wishes left out). */
  wishes: Wish[];
  /** How many private wishes of someone else this persona cannot read. */
  privateCount: number;
}

/** True when this persona sees the wish only as "Private limit". */
export const isHiddenPrivate = (wish: Wish, viewerId: MemberId): boolean => wish.visibility === 'private' && wish.memberId !== viewerId;

/** One row per member: the persona first, then the trip order (SPEC 3.6 "Wishes, per member"). */
export function wishRows(bundle: Pick<TripBundle, 'wishes' | 'members' | 'trip'>, viewerId: MemberId): WishRow[] {
  const byId = new Map(bundle.members.map((member) => [member.id, member]));
  const order = [viewerId, ...bundle.trip.memberIds.filter((id) => id !== viewerId)];
  const rows: WishRow[] = [];
  for (const memberId of order) {
    const member = byId.get(memberId);
    if (!member) continue;
    const own = bundle.wishes.filter((wish) => wish.memberId === memberId && wish.status !== 'dismissed');
    rows.push({
      member,
      isMe: memberId === viewerId,
      wishes: own.filter((wish) => !isHiddenPrivate(wish, viewerId)),
      privateCount: own.filter((wish) => isHiddenPrivate(wish, viewerId)).length,
    });
  }
  return rows;
}

export const privateChipLabel = (count: number): string => `${count} private ${count === 1 ? 'limit' : 'limits'}`;

/** How a wish chip looks: hard limits win over "remembered", suggestions are dotted. */
export type WishLook = 'suggested' | 'hard' | 'remembered' | 'plain';

export function wishLook(wish: Wish): WishLook {
  if (wish.status === 'suggested') return 'suggested';
  if (wish.strength === 'hard') return 'hard';
  if (wish.source.kind === 'profile') return 'remembered';
  return 'plain';
}

/** Spoken description of a chip: "Alex: $150/night max, hard limit, private". */
export function wishAriaLabel(wish: Wish, ownerName: string): string {
  const parts = [`${ownerName}: ${wish.label === PRIVATE_WISH_LABEL ? 'private limit' : wish.label}`];
  if (wish.strength === 'hard') parts.push('hard limit');
  if (wish.source.kind === 'profile') parts.push('remembered from past trips');
  if (wish.status === 'suggested') parts.push(`suggested from chat, waiting for ${ownerName === 'You' ? 'you' : ownerName} to confirm`);
  if (wish.visibility === 'private') parts.push('private');
  return parts.join(', ');
}

/** "From the chat", "Remembered from Alex's profile", "Added by Alex". */
export function wishSourceText(wish: Wish, ownerName: string, isMe: boolean): string {
  const owner = isMe ? 'your' : `${ownerName}'s`;
  switch (wish.source.kind) {
    case 'chat':
      return 'Captured from the chat';
    case 'import':
      return 'Captured from the imported chat';
    case 'profile':
      return `Remembered from ${owner} profile`;
    case 'manual':
      return isMe ? 'Added by you' : `Added by ${ownerName}`;
    default:
      return 'Added to this trip';
  }
}

// ---------- Conflicts ----------

const byCreation = <T extends { createdAt: string }>(a: T, b: T): number => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

/** Every conflict of the trip in the order it was found (resolved ones keep their place). */
export function orderedConflicts(conflicts: readonly Conflict[]): Conflict[] {
  return [...conflicts].sort(byCreation);
}

/** Open and flagged conflicts, oldest first ("To sort out"). */
export function unsettledConflicts(conflicts: readonly Conflict[]): Conflict[] {
  return orderedConflicts(conflicts).filter((conflict) => conflict.status !== 'resolved');
}

/** Where a conflict sits in "1 of 2". */
export function conflictPosition(conflicts: readonly Conflict[], conflictId: string): { index: number; total: number } {
  const ordered = orderedConflicts(conflicts);
  return { index: Math.max(0, ordered.findIndex((conflict) => conflict.id === conflictId)), total: ordered.length };
}

/** The next conflict still to sort out after this one (wrapping around), if any. */
export function nextUnsettled(conflicts: readonly Conflict[], currentId: string): Conflict | undefined {
  const ordered = orderedConflicts(conflicts);
  const start = ordered.findIndex((conflict) => conflict.id === currentId);
  for (let step = 1; step <= ordered.length; step += 1) {
    const candidate = ordered[(start + step + ordered.length) % ordered.length];
    if (candidate && candidate.id !== currentId && candidate.status !== 'resolved') return candidate;
  }
  return undefined;
}

/** "Alex · Sarah", with "You" for the persona when `meId` is given. */
export function memberLine(memberIds: readonly MemberId[], nameOf: (id: MemberId) => string, meId?: MemberId): string {
  return memberIds.map((id) => (id === meId ? 'You' : nameOf(id))).join(' · ');
}

// ---------- Suggestions ----------

export interface FitSummary {
  label: string;
  tone: 'green' | 'amber' | 'rose';
}

/**
 * The chip next to a suggestion's total: "Fits both", "Fits all 4", "Partly for Sarah", "Not for Jonas".
 * `focus` is whose fit matters most: the people in the conflict, or everyone for a tie-breaker.
 */
export function fitSummary(fits: Suggestion['fits'], focus: readonly MemberId[], nameOf: (id: MemberId) => string, meId?: MemberId): FitSummary | undefined {
  const known = focus.filter((id) => fits[id] !== undefined);
  if (known.length === 0) return undefined;
  const name = (id: MemberId) => (id === meId ? 'you' : nameOf(id));
  const with_ = (fit: Fit) => known.filter((id) => fits[id] === fit);
  const no = with_('no');
  if (no.length > 0) return { label: `Not for ${listNames(no.map(name))}`, tone: 'rose' };
  const partly = with_('partly');
  if (partly.length > 0) return { label: `Partly for ${listNames(partly.map(name))}`, tone: 'amber' };
  if (known.length === 1) return { label: `Fits ${name(known[0] as MemberId)}`, tone: 'green' };
  return { label: known.length === 2 ? 'Fits both' : `Fits all ${known.length}`, tone: 'green' };
}

// ---------- Polls ----------

/** Votes per option once they are revealed (empty while blind). */
export function voteCounts(poll: PollView): Map<string, MemberId[]> {
  return new Map(poll.options.map((option) => [option.id, poll.results?.[option.id] ?? []]));
}

/** "2–2", "3–1" (largest first), from revealed results. */
export function scoreLine(poll: PollView): string {
  const counts = [...voteCounts(poll).values()].map((voters) => voters.length).sort((a, b) => b - a);
  return counts.filter((count, index) => count > 0 || index < 2).join('–');
}

/** Strict majority of the trip, which decides a tie-breaker round. */
export const majorityOf = (memberCount: number): number => Math.floor(memberCount / 2) + 1;

/** Who picked each compromise in the tie-breaker round. */
export function pickers(poll: PollView): Map<string, MemberId[]> {
  const result = new Map<string, MemberId[]>();
  for (const suggestion of poll.tieBreaker?.suggestions ?? []) result.set(suggestion.id, []);
  for (const [memberId, suggestionId] of Object.entries(poll.tieBreaker?.picks ?? {})) result.get(suggestionId)?.push(memberId);
  return result;
}

/** What the group decided, as text ("Portugal", "Start in Seville, end in Lisbon"). */
export function decidedLabel(poll: PollView): string | undefined {
  if (poll.status !== 'decided') return undefined;
  const suggestion = poll.tieBreaker?.suggestions.find((item) => item.id === poll.decidedSuggestionId);
  if (suggestion) return suggestion.title;
  return poll.options.find((option) => option.id === poll.decidedOptionId)?.label;
}

/** Whether results are visible yet (blind polls reveal when everyone has voted). */
export const isRevealed = (poll: PollView): boolean => poll.results !== undefined;

/**
 * One line under a poll: "3 of 4 voted · results hidden until everyone votes". On the poll page
 * (`onPollPage`) a tie reads "Everyone voted · …", because the page shows "It's a tie" in large type.
 */
export function pollStatusLine(poll: PollView, memberCount: number, onPollPage = false): string {
  if (poll.status === 'decided') return `Decided: ${decidedLabel(poll) ?? 'done'}`;
  if (poll.status === 'tied') {
    const picked = Object.keys(poll.tieBreaker?.picks ?? {}).length;
    const lead = onPollPage ? 'Everyone voted' : `It's a tie, ${scoreLine(poll)}`;
    return `${lead} · ${picked > 0 ? `${picked} of ${memberCount} picked a compromise` : 'pick a compromise'}`;
  }
  const voted = `${poll.votedMemberIds.length} of ${memberCount} voted`;
  if (poll.blind && !isRevealed(poll)) return `${voted} · results hidden until everyone votes`;
  return voted;
}

/** Ideas that belong to an option ("Portugal · Porto & Lisbon" → the Porto ideas), at most `limit`. */
export function ideasForOption(option: PollOption, ideas: readonly Idea[], limit = 2): Idea[] {
  const words = new Set(
    normalizeText(`${option.label} ${option.description ?? ''}`)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 3),
  );
  const matches = ideas.filter((idea) => {
    if (idea.status === 'dropped') return false;
    const places = [idea.city, idea.area].filter((place): place is string => Boolean(place)).map(normalizeText);
    return places.some((place) => place.split(/\s+/).every((word) => words.has(word)));
  });
  return matches.slice(0, limit);
}

/** "Tom and Jonas picked this" / "You picked this". */
export function pickedByLine(memberIds: readonly MemberId[], nameOf: (id: MemberId) => string, meId: MemberId): string {
  if (memberIds.length === 0) return 'No picks yet';
  const names = [...memberIds].sort((a, b) => (a === meId ? -1 : b === meId ? 1 : 0)).map((id) => (id === meId ? 'You' : nameOf(id)));
  return `${listNames(names)} picked this`;
}

/** "Waiting for Priya and Jonas" (the people who have not voted yet). */
export function waitingLine(poll: PollView, memberIds: readonly MemberId[], nameOf: (id: MemberId) => string, meId: MemberId): string | undefined {
  const waiting = memberIds.filter((id) => !poll.votedMemberIds.includes(id));
  if (waiting.length === 0) return undefined;
  return `Waiting for ${listNames(waiting.map((id) => (id === meId ? 'you' : nameOf(id))))}`;
}

export const votesLabel = (count: number): string => plural(count, 'vote');

/** Open votes first, then ties, then decided ones; otherwise in the order they were started. */
export function sortedPolls(polls: readonly PollView[]): PollView[] {
  const rank: Record<PollView['status'], number> = { open: 0, tied: 1, decided: 2 };
  return polls
    .map((poll, index) => ({ poll, index }))
    .sort((a, b) => rank[a.poll.status] - rank[b.poll.status] || a.index - b.index)
    .map(({ poll }) => poll);
}

// ---------- Ask the group ----------

export const MAX_POLL_OPTIONS = 4;

export interface PollForm {
  question: string;
  options: readonly string[];
  blind: boolean;
  picksDestination: boolean;
}

export type PollFormErrors = Partial<Record<'question' | 'options', string>>;

/** The body of "Ask the group", or what to fix first (2–4 different, non-empty options). */
export function pollInputFrom(form: PollForm): { input?: CreatePollInput; errors: PollFormErrors } {
  const errors: PollFormErrors = {};
  const question = form.question.trim();
  if (!question) errors.question = 'Ask a question, like “Spain or Portugal?”.';
  else if (question.length > 140) errors.question = 'Keep the question under 140 characters.';
  const options = form.options.map((option) => option.trim()).filter((option) => option.length > 0);
  const distinct = new Set(options.map((option) => normalizeText(option)));
  if (options.length < 2) errors.options = 'Give at least 2 options.';
  else if (options.length > MAX_POLL_OPTIONS) errors.options = `At most ${MAX_POLL_OPTIONS} options.`;
  else if (distinct.size < options.length) errors.options = 'Two options are the same. Give each its own name.';
  else if (options.some((option) => option.length > 60)) errors.options = 'Keep each option under 60 characters.';
  if (Object.keys(errors).length > 0) return { errors };
  return { input: { question, options, blind: form.blind, topic: form.picksDestination ? 'destination' : 'other' }, errors };
}
