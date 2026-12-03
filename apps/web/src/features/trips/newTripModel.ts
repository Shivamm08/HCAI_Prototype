// See SPEC 3.3. Plain data and helpers behind the New trip form and the import flow.
import { formatDate, formatDateRange, plural, type ImportMapping, type ImportParseResult, type ImportResult, type Member, type MemberId } from '@fairvoyage/shared';

export type StartMode = 'blank' | 'import' | 'paste';

/** Where the chat text comes from. The sample is read on the server (GET /api/samples/whatsapp has the same file). */
export type ImportSource = { kind: 'sample' } | { kind: 'file'; fileName: string; size: number; text: string } | { kind: 'paste'; text: string };

/** Who an export name becomes: an existing member, a new member (editable name) or nobody (left out). */
export type MappingChoice = { kind: 'member'; memberId: MemberId } | { kind: 'new'; name: string } | { kind: 'skip' };

export interface ParsedImport {
  source: ImportSource;
  result: ImportParseResult;
  choices: Record<string, MappingChoice>;
}

/** The server accepts up to 2 MB of JSON for imports. */
export const MAX_IMPORT_BYTES = 1_900_000;
export const MAX_DESTINATIONS = 8;
export const MAX_DESTINATION_LENGTH = 60;
export const MAX_NEW_NAME_LENGTH = 40;

/**
 * First guess for each export name, from the server's suggestion (unknown names become new members).
 * Built with Object.fromEntries, so any export name (even "__proto__") is a plain key.
 */
export function initialChoices(result: ImportParseResult): Record<string, MappingChoice> {
  const suggested = result.suggestedMapping ?? {};
  return Object.fromEntries(
    result.authors.map((author): [string, MappingChoice] => {
      const suggestion = Object.hasOwn(suggested, author) ? suggested[author] : undefined;
      if (typeof suggestion === 'string') return [author, { kind: 'member', memberId: suggestion }];
      if (suggestion === null) return [author, { kind: 'skip' }];
      return [author, { kind: 'new', name: suggestion?.newName ?? author }];
    }),
  );
}

/** The mapping for POST /api/trips/import. Empty new names fall back to the export name. */
export function toImportMapping(authors: readonly string[], choices: Record<string, MappingChoice>): ImportMapping {
  return Object.fromEntries(
    authors.map((author): [string, ImportMapping[string]] => {
      const choice: MappingChoice = (Object.hasOwn(choices, author) ? choices[author] : undefined) ?? { kind: 'new', name: author };
      if (choice.kind === 'member') return [author, choice.memberId];
      if (choice.kind === 'skip') return [author, null];
      return [author, { newName: choice.name.trim().slice(0, MAX_NEW_NAME_LENGTH) || author.slice(0, MAX_NEW_NAME_LENGTH) }];
    }),
  );
}

/** <select> value of a choice: "member:alex", "new" or "skip". */
export function choiceValue(choice: MappingChoice): string {
  return choice.kind === 'member' ? `member:${choice.memberId}` : choice.kind;
}

/** The choice for a <select> value; "New member" brings back the name typed earlier, if any. */
export function choiceFromValue(value: string, author: string, previous: MappingChoice | undefined, typedName?: string): MappingChoice {
  if (value.startsWith('member:')) return { kind: 'member', memberId: value.slice('member:'.length) };
  if (value === 'skip') return { kind: 'skip' };
  return { kind: 'new', name: previous?.kind === 'new' ? previous.name : (typedName ?? author) };
}

/** Messages that will be imported with the current choices. */
export function keptMessageCount(result: ImportParseResult, choices: Record<string, MappingChoice>): number {
  return result.authors.reduce((sum, author) => (choices[author]?.kind === 'skip' ? sum : sum + (result.messagesByAuthor?.[author] ?? 0)), 0);
}

/** True when at least one person's messages will be imported. */
export function keepsSomeone(result: ImportParseResult, choices: Record<string, MappingChoice>): boolean {
  return result.authors.some((author) => choices[author]?.kind !== 'skip');
}

/** "We found 38 messages from 4 people" (SPEC 3.3). */
export function foundLine(result: ImportParseResult): string {
  return `We found ${plural(result.messageCount, 'message')} from ${plural(result.authors.length, 'person', 'people')}`;
}

const FORMAT_LABELS: Record<NonNullable<ImportParseResult['format']>, string> = {
  ios: 'iPhone export',
  android: 'Android export',
  copied: 'Copied messages',
  plain: 'Pasted messages',
};

/** "iPhone export · Aug 1 – Aug 20 · 1 photo · 3 WhatsApp notices left out" */
export function exportDetails(result: ImportParseResult): string {
  const parts: string[] = [];
  if (result.format) parts.push(FORMAT_LABELS[result.format]);
  if (result.firstAt && result.lastAt) {
    const first = result.firstAt.slice(0, 10);
    const last = result.lastAt.slice(0, 10);
    parts.push(first === last ? formatDate(first) : formatDateRange(first, last));
  }
  if (result.mediaCount) parts.push(plural(result.mediaCount, 'photo or file', 'photos or files'));
  if (result.systemLines) parts.push(`${plural(result.systemLines, 'WhatsApp notice')} left out`);
  return parts.join(' · ');
}

/** "Organized 38 messages: 9 ideas, 7 wishes waiting for confirmation." (SPEC 3.3) */
export function organizedLine(result: ImportResult, aiOff: boolean): string {
  const messages = plural(result.organized.messages ?? 0, 'message');
  if (aiOff) return `Imported ${messages}. AI is off, so nothing was organized.`;
  return `Organized ${messages}: ${plural(result.organized.ideas, 'idea')}, ${plural(result.organized.wishes, 'wish', 'wishes')} waiting for confirmation.`;
}

/** Problems with the date window, or undefined when it is fine (both empty is fine: the server picks one). */
export function dateWindowError(from: string, to: string): { field: 'from' | 'to'; message: string } | undefined {
  if (from && !to) return { field: 'to', message: 'Add the last day too, or clear the first one.' };
  if (!from && to) return { field: 'from', message: 'Add the first day too, or clear the last one.' };
  if (from && to && to < from) return { field: 'to', message: 'The last day is before the first day.' };
  return undefined;
}

/** The phone's time zone; export times have none, so the server reads them in this zone. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/** Splits "Tokyo, Kyoto" into places, without duplicates (case and accents ignored). */
export function addPlaces(current: readonly string[], text: string): string[] {
  const next = [...current];
  for (const raw of text.split(/[,;\n]/)) {
    const place = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_DESTINATION_LENGTH);
    if (!place || next.length >= MAX_DESTINATIONS) continue;
    if (next.some((existing) => samePlace(existing, place))) continue;
    next.push(place);
  }
  return next;
}

function samePlace(a: string, b: string): boolean {
  const fold = (text: string) =>
    text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  return fold(a) === fold(b);
}

/** Members the person can pick in the mapping: themselves first, then everyone else by name. */
export function mappingMembers(members: readonly Member[], personaId: MemberId): Member[] {
  const me = members.find((member) => member.id === personaId);
  const others = members.filter((member) => member.id !== personaId).sort((a, b) => a.name.localeCompare(b.name));
  return me ? [me, ...others] : others;
}

/** "1.2 KB", "340 KB", "1.4 MB" */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
