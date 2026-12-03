// Pure helpers for the plan screens: labels, counts, city colours and qualitative trade-off diffs.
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

/** "6 days, 2 cities". */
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

/** The broken hard limits of a version, with the wish label each refers to (private ones stay private). */
export function brokenLimits(plan: PlanVersion, bundle: Pick<TripBundle, 'wishes'>): { memberId: MemberId; wishId: string; label: string; acceptedAt?: string }[] {
  return plan.fairness.breaksHardLimit.map((entry) => ({
    ...entry,
    label: bundle.wishes.find((wish) => wish.id === entry.wishId)?.label ?? PRIVATE_WISH_LABEL,
  }));
}

/** Qualitative per-person trade-off chips between two plan versions (no numeric scores). */
export function tradeOffChips(
  before: PlanVersion,
  after: PlanVersion,
  members: readonly Member[],
): { label: string; tone: 'green' | 'amber' | 'neutral' }[] {
  const ups: { label: string; tone: 'green' }[] = [];
  const downs: { label: string; tone: 'amber' }[] = [];
  const same: string[] = [];

  for (const member of members) {
    const prev = before.fairness.perMember[member.id];
    const next = after.fairness.perMember[member.id];
    if (!prev || !next) continue;
    const gained = next.gets.filter((item) => !prev.gets.includes(item));
    const lost = prev.gets.filter((item) => !next.gets.includes(item));
    const fewerGivesUp = next.givesUp.length < prev.givesUp.length;
    const moreGivesUp = next.givesUp.length > prev.givesUp.length;

    if ((fewerGivesUp || gained.length > 0) && !moreGivesUp && lost.length === 0) {
      ups.push({ label: `Better fit for ${member.name}`, tone: 'green' });
    } else if (moreGivesUp || lost.length > 0) {
      downs.push({ label: `Trade-off for ${member.name}`, tone: 'amber' });
    } else {
      same.push(member.name);
    }
  }

  return [...ups, ...downs, ...(same.length > 0 ? [{ label: `${same.join(', ')} unchanged`, tone: 'neutral' as const }] : [])];
}

/** Plain-language summary lines of whose wishes changed between two plan versions. */
export function tradeOffLines(before: PlanVersion, after: PlanVersion, members: readonly Member[]): string[] {
  const lines: string[] = [];
  for (const member of members) {
    const prev = before.fairness.perMember[member.id];
    const next = after.fairness.perMember[member.id];
    if (!prev || !next) continue;
    const newlyMet = next.gets.filter((item) => !prev.gets.includes(item));
    if (newlyMet.length > 0) {
      lines.push(`${member.name} now gets: ${newlyMet.join(', ')}.`);
    }
    const newlyGivenUp = next.givesUp.filter((entry) => !prev.givesUp.some((old) => old.label === entry.label));
    for (const entry of newlyGivenUp) {
      lines.push(`${member.name} gives up ${entry.label}${entry.reason ? ` (${entry.reason})` : ''}.`);
    }
  }
  return lines;
}

/** Conflicts that a version's items say they solve. */
export function solvedConflictIds(plan: Pick<PlanVersion, 'days'>): string[] {
  return [...new Set(plan.days.flatMap((day) => day.items.flatMap((item) => item.solvedBy ?? [])))];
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
