// See SPEC 7.9. Calendar export of a plan version.
import { addDays, type MemberId, type PlanItem, type PlanVersion, type Trip } from '@fairvoyage/shared';

// A plain VCALENDAR: one VEVENT per timed item (2 h by default) and stays as
// all-day events across their nights. Times are "floating" local times at the destination.

const CRLF = '\r\n';
const DEFAULT_MINUTES = 120;

function escapeText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Folds lines longer than 75 octets (RFC 5545 3.1). */
function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

const compactDate = (iso: string): string => iso.replace(/-/g, '');

function utcStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function localDateTime(date: string, time: string, plusMinutes = 0): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const total = hours * 60 + minutes + plusMinutes;
  const dayOffset = Math.floor(total / (24 * 60));
  const inDay = total % (24 * 60);
  const day = addDays(date, dayOffset);
  const hh = String(Math.floor(inDay / 60)).padStart(2, '0');
  const mm = String(inDay % 60).padStart(2, '0');
  return `${compactDate(day)}T${hh}${mm}00`;
}

function stayNights(item: PlanItem): number {
  const match = /(\d+)\s+nights?/i.exec(item.sub ?? '');
  return match ? Math.max(1, Number(match[1])) : 1;
}

/** A URI on one line, or nothing (URL values are not text-escaped in iCalendar). */
const safeUrl = (url: string | undefined): string | undefined => (url && /^https?:\/\/\S+$/i.test(url) ? url : undefined);

function describe(item: PlanItem, nameOf: (id: MemberId) => string): string {
  const parts = [item.sub ?? ''];
  if (item.participants && item.participants.length > 0) parts.push(`For ${item.participants.map(nameOf).join(', ')}`);
  if (item.booking?.status === 'booked') parts.push('Booked');
  if (item.source === 'template') parts.push('Suggested by FairVoyage');
  return parts.filter(Boolean).join(' · ');
}

export function build(plan: PlanVersion, trip: Trip, now: Date = new Date(), nameOf: (id: MemberId) => string = (id) => id): string {
  const stamp = utcStamp(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FairVoyage//Trip plan//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeText(`${trip.name} · v${plan.version}`)}`,
  ];
  for (const day of plan.days) {
    for (const item of day.items) {
      if (item.kind !== 'stay' && !item.time) continue;
      lines.push('BEGIN:VEVENT', `UID:${plan.id}-${item.id}@fairvoyage`, `DTSTAMP:${stamp}`);
      if (item.kind === 'stay') {
        lines.push(`DTSTART;VALUE=DATE:${compactDate(day.date)}`, `DTEND;VALUE=DATE:${compactDate(addDays(day.date, stayNights(item)))}`);
      } else {
        lines.push(`DTSTART:${localDateTime(day.date, item.time!)}`, `DTEND:${localDateTime(day.date, item.time!, DEFAULT_MINUTES)}`);
      }
      if (item.kind === 'stay') lines.push('TRANSP:TRANSPARENT');
      lines.push(`SUMMARY:${escapeText(item.title)}`, `LOCATION:${escapeText(item.city ?? day.city)}`);
      const description = describe(item, nameOf);
      if (description) lines.push(`DESCRIPTION:${escapeText(description)}`);
      const url = safeUrl(item.booking?.confirmationUrl) ?? safeUrl(item.links[0]?.url);
      if (url) lines.push(`URL:${url}`);
      lines.push('END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join(CRLF) + CRLF;
}
