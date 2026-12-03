// See SPEC 3.2. How a trip looks in the trips list: colour tile, time, last message and status chips.
import { CheckCheck, Map as MapIcon, Scale, Vote } from 'lucide-react';
import type { ReactElement } from 'react';
import { MEMBER_COLOR_CYCLE, formatClock, type MemberColor, type TripSummary } from '@fairvoyage/shared';
import type { ChipVariant } from '../../design/components';

type SummaryChip = TripSummary['chips'][number];

/** A stable colour per trip for its initial tile (the same trip keeps its colour everywhere). */
export function tripColor(tripId: string): MemberColor {
  let hash = 0;
  for (const char of tripId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return MEMBER_COLOR_CYCLE[hash % MEMBER_COLOR_CYCLE.length] ?? 'indigo';
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** "10:12" today, "Yesterday", a weekday within the last week, else "Nov 21" (as in the design's chat list). */
export function listTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const time = date.getTime();
  if (time >= startOfToday) return formatClock(iso);
  if (time >= startOfToday - DAY_MS) return 'Yesterday';
  if (time >= startOfToday - 6 * DAY_MS) return date.toLocaleDateString('en-US', { weekday: 'short' });
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "Mia: I'd love a day in Nara!", "You: Which car should we rent?", or a system line as it is. */
export function lastMessagePreview(summary: TripSummary, meId: string): string {
  const message = summary.lastMessage;
  if (!message) return 'No messages yet';
  const photos = message.attachments?.length ?? 0;
  const text = message.text.trim() || message.link?.title || (photos > 0 ? (photos === 1 ? 'Photo' : `${photos} photos`) : '');
  if (message.kind === 'system' || message.authorId === 'system') return text;
  if (message.authorId === 'fairvoyage') return `FairVoyage: ${text}`;
  if (message.authorId === meId) return `You: ${text}`;
  const author = summary.members.find((member) => member.id === message.authorId);
  return `${author?.name ?? 'Someone'}: ${text}`;
}

const CHIP_VARIANTS: Record<SummaryChip['tone'], ChipVariant> = { primary: 'primary', green: 'green', amber: 'amber', neutral: 'neutral' };

export interface SummaryChipLook {
  variant: ChipVariant;
  /** AI-found states (conflicts, gathered wishes) carry the sparkle. */
  ai: boolean;
  icon?: ReactElement;
}

/** Icon and colour for a status chip; the text always says the status too. */
export function summaryChipLook(chip: SummaryChip): SummaryChipLook {
  const variant = CHIP_VARIANTS[chip.tone];
  if (/^Plan v\d+/.test(chip.label)) return { variant, ai: false, icon: <MapIcon aria-hidden /> };
  if (chip.label === 'All agreed') return { variant, ai: false, icon: <CheckCheck aria-hidden /> };
  if (chip.label === 'Vote open') return { variant, ai: false, icon: <Vote aria-hidden /> };
  if (chip.label === 'Tie-breaker') return { variant, ai: false, icon: <Scale aria-hidden /> };
  return { variant, ai: true };
}

/** Trips whose name, destination or members match the search ("kyoto", "sarah"). */
export function matchesTrip(summary: TripSummary, needle: string): boolean {
  if (!needle) return true;
  const haystack = [summary.trip.name, ...summary.trip.destinations, ...summary.members.map((member) => member.name)];
  return haystack.some((text) => fold(text).includes(needle));
}

/** Lowercase without accents, for search ("vik" finds "Vík"). */
export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
