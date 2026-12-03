// Pure helpers for the plan screens (SPEC 3.7): labels, counts, city colours and wish results.
import {
  APPROVAL_LABELS,
  PRIVATE_WISH_LABEL,
  listNames,
  weekdayLong,
  type ApprovalResponse,
  type Member,
  type MemberColor,
  type MemberId,
  type PlanDay,
  type PlanItem,
  type PlanVersion,
  type TripBundle,
  type Wish,
} from '@fairvoyage/shared';

export const PLAN_STATUS_LABELS: Record<PlanVersion['status'], string> = {
  draft: 'Draft',
  voting: 'Up for approval',
  approved: 'Final',
  superseded: 'Older version',
};

export { APPROVAL_LABELS };

/** People who said yes: approved or "I can live with it". */
export const isYes = (response: ApprovalResponse | undefined): boolean => response === 'approved' || response === 'canLiveWith';

export function approvalCount(plan: PlanVersion, memberIds: readonly MemberId[]): { yes: number; total: number } {
  return { yes: memberIds.filter((id) => isYes(plan.approvals[id])).length, total: memberIds.length };
}

/** Sights and activities count towards a "max plans per day" limit. */
export const isPlanKind = (item: PlanItem): boolean => item.kind === 'sight' || item.kind === 'activity';

/** Stays and transport carry a booking task (SPEC 3.7, final plan). */
export const isBookable = (item: PlanItem): boolean => item.kind === 'stay' || item.kind === 'transit';

/** "6 days, 2 cities" (design screen 10). */
export function daysAndCities(plan: Pick<PlanVersion, 'days'>): string {
  const cities = new Set(plan.days.map((day) => day.city));
  const days = plan.days.length;
  return `${days} ${days === 1 ? 'day' : 'days'}, ${cities.size} ${cities.size === 1 ? 'city' : 'cities'}`;
}

const CITY_COLORS: MemberColor[] = ['indigo', 'rose', 'green', 'sand', 'teal', 'violet'];

/** Each city of the plan gets a colour in order of appearance (Tokyo indigo, Kyoto rose). */
export function cityColors(plan: Pick<PlanVersion, 'days'>): Map<string, MemberColor> {
  const colors = new Map<string, MemberColor>();
  for (const day of plan.days) {
    for (const city of [day.city, ...day.items.map((item) => item.city).filter((value): value is string => !!value)]) {
      if (!colors.has(city)) colors.set(city, CITY_COLORS[colors.size % CITY_COLORS.length]!);
    }
  }
  return colors;
}

/** Where the day happens: a day trip's town ("Nara") or the city you sleep in. */
export function placeOfDay(day: PlanDay): string {
  return day.items.find((item) => isPlanKind(item) && item.city && item.city !== day.city)?.city ?? day.city;
}

/** "Tokyo → Kyoto" on a travel day, else the city. */
export function routeOfDay(day: PlanDay, previous?: PlanDay): string {
  if (previous && previous.city !== day.city) return `${previous.city} → ${day.city}`;
  const place = placeOfDay(day);
  return place === day.city ? day.city : `${day.city} → ${place}`;
}

/** Names of who joins an item, when not everyone does ("Ken", "Alex, Sarah and Ken"). */
export function participantsLine(item: PlanItem, members: readonly Member[]): string | undefined {
  if (!item.participants || item.participants.length >= members.length) return undefined;
  const names = item.participants.map((id) => members.find((member) => member.id === id)?.name ?? id);
  return names.length > 0 ? listNames(names) : undefined;
}

/** Plan item ids are unique within a version. */
export function findItem(plan: PlanVersion, itemId: string): { day: PlanDay; item: PlanItem } | undefined {
  for (const day of plan.days) {
    const item = day.items.find((candidate) => candidate.id === itemId);
    if (item) return { day, item };
  }
  return undefined;
}

export type WishResult = 'met' | 'partly' | 'unmet';

export interface WishLine {
  wishId: string;
  label: string;
  result: WishResult;
  reason?: string;
  hard: boolean;
  isPrivate: boolean;
}

/** Each member's counted wishes with their result and reason (the "How is this calculated?" sheet). */
export function wishLines(plan: PlanVersion, memberId: MemberId, wishes: readonly Wish[]): WishLine[] {
  const fairness = plan.fairness.perMember[memberId];
  if (!fairness) return [];
  return fairness.wishResults.map(({ wishId, result }) => {
    const wish = wishes.find((candidate) => candidate.id === wishId);
    const isPrivate = !wish || wish.label === PRIVATE_WISH_LABEL;
    const label = wish?.label ?? PRIVATE_WISH_LABEL;
    const reason = result === 'met' ? undefined : fairness.givesUp.find((entry) => entry.label === label)?.reason;
    return { wishId, label, result, ...(reason ? { reason } : {}), hard: wish?.strength === 'hard', isPrivate };
  });
}

/** Items FairVoyage picked for this member's profile interests. */
export function picksFor(plan: Pick<PlanVersion, 'days'>, memberId: MemberId): PlanItem[] {
  return plan.days.flatMap((day) => day.items).filter((item) => item.pickedFor?.memberId === memberId);
}

/** The broken hard limits of a version, with the wish label each refers to (private ones stay private). */
export function brokenLimits(plan: PlanVersion, bundle: Pick<TripBundle, 'wishes'>): { memberId: MemberId; wishId: string; label: string; acceptedAt?: string }[] {
  return plan.fairness.breaksHardLimit.map((entry) => ({
    ...entry,
    label: bundle.wishes.find((wish) => wish.id === entry.wishId)?.label ?? PRIVATE_WISH_LABEL,
  }));
}

/** "Ken +10 · Sarah −5 · Alex, Mia same" as chips (design screen 12). */
export function deltaChips(perMember: Record<MemberId, number>, members: readonly Member[]): { label: string; tone: 'green' | 'amber' | 'neutral' }[] {
  const nameOf = (id: MemberId) => members.find((member) => member.id === id)?.name ?? id;
  const ordered = members.map((member) => member.id).filter((id) => id in perMember);
  const ups = ordered.filter((id) => perMember[id]! > 0).map((id) => ({ label: `${nameOf(id)} +${perMember[id]}`, tone: 'green' as const }));
  const downs = ordered.filter((id) => perMember[id]! < 0).map((id) => ({ label: `${nameOf(id)} −${Math.abs(perMember[id]!)}`, tone: 'amber' as const }));
  const same = ordered.filter((id) => perMember[id] === 0).map(nameOf);
  return [...ups, ...downs, ...(same.length > 0 ? [{ label: `${same.join(', ')} same`, tone: 'neutral' as const }] : [])];
}

/** Conflicts that a version's items say they solve. */
export function solvedConflictIds(plan: Pick<PlanVersion, 'days'>): string[] {
  return [...new Set(plan.days.flatMap((day) => day.items.flatMap((item) => item.solvedBy ?? [])))];
}

/** The booking task's title: "Book Mid-range ryokan" or "Book Shinkansen to Kyoto". */
export function bookingTitle(item: PlanItem): string {
  const arrival = /^Arrive in (.+)$/.exec(item.title);
  if (arrival) return `Book the trip to ${arrival[1]}`;
  if (/^Fly home\b/.test(item.title)) return 'Book the trip home';
  return `Book ${item.title.replace(/,\s*[^,]+$/, '')}`;
}

const FALLBACK_EXAMPLES = ['Friday feels rushed for me', 'Can we skip the museum?'];

/** Examples that name this plan's own days and places ("Friday feels rushed for me", "Can we skip Ueno Park?"). */
export function changeExamples(plan: PlanVersion | undefined): string[] {
  if (!plan || plan.days.length === 0) return FALLBACK_EXAMPLES;
  const planned = (day: PlanDay) => day.items.filter(isPlanKind);
  const busiest = [...plan.days].sort((a, b) => planned(b).length - planned(a).length)[0]!;
  const sights = plan.days.flatMap((day) => planned(day).map((item) => ({ item, day })));
  const skip = sights.find(({ day }) => day !== busiest) ?? sights[0];
  const examples = [`${weekdayLong(busiest.date)} feels rushed for me`];
  if (skip) examples.push(`Can we skip ${skip.item.title}?`);
  return examples;
}
