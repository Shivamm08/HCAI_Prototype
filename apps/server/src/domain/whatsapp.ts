// See SPEC 3.3 and 7.8
import {
  normalizeText,
  type ID,
  type ImportDateSuggestion,
  type ImportMapping,
  type ImportParseResult,
  type Member,
  type MemberId,
} from '@fairvoyage/shared';
import { store } from '../store';
import { organizeMessages } from './organizer';

// Reads WhatsApp's own "Export chat" .txt files, and messages pasted by hand:
//   iOS       [18.11.26, 19:03:27] Sarah Kim: text    also "/" or "-" separators, 4-digit years, 12-hour times
//   Android   18/11/2026, 19:03 - Sarah Kim: text     also 2-digit years and "7:03 PM"
//   Copied    [19:03, 18/11/2026] Sarah Kim: text     WhatsApp's "copy messages"
//   Plain     Sarah: text                             pasted lines without times
// Lines without a header continue the previous message. WhatsApp's own lines ("… added you",
// "Messages and calls are end-to-end encrypted") are left out. Media that is not in the export
// ("<Media omitted>", "image omitted") becomes an attachment that nobody could read.

export type ExportFormat = 'ios' | 'android' | 'copied' | 'plain';

export interface ParsedAttachment {
  name: string;
  readable: boolean;
}

export interface ParsedMessage {
  author: string;
  /** ISO timestamp in UTC (export times are local wall-clock times, converted with `timeZone`). */
  at: string;
  text: string;
  attachments: ParsedAttachment[];
}

export interface ParsedExport {
  messages: ParsedMessage[];
  /** Export names in order of first appearance. */
  authors: string[];
  /** The layout that was recognized; undefined when nothing was. */
  format?: ExportFormat;
  /** The group's name, when the export states it ("created group “Iceland Road Trip”"). */
  groupName?: string;
  /** WhatsApp system lines that were left out. */
  systemLines: number;
  /** Messages whose photo, video or file was not included in the export. */
  mediaCount: number;
}

export interface ParseOptions {
  /** IANA time zone of the phone that exported the chat. Default: UTC. */
  timeZone?: string;
  /** Pasted lines have no times: they get one-minute steps that end just before `now`. */
  now?: Date;
}

// ---------- line headers ----------

// Direction marks WhatsApp writes around names and its own lines (LRM, RLM, embeddings, isolates, BOM).
const MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const LEADING_MARKS = /^[\s\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/;
// No-break, figure, thin and narrow no-break spaces (iOS writes U+202F before "AM"/"PM").
const ODD_SPACES = /[\u00A0\u2007\u2009\u202F]/g;

const DATE = '(\\d{1,4})([./-])(\\d{1,2})[./-](\\d{1,4})';
const TIME = '(\\d{1,2}):(\\d{2})(?::(\\d{2}))?(?:\\s?([AaPp])\\.?\\s?[Mm]\\.?)?';
const IOS_HEADER = new RegExp(`^\\[${DATE},?\\s+${TIME}\\]\\s*(.*)$`);
const ANDROID_HEADER = new RegExp(`^${DATE},?\\s+${TIME}\\s*[-–]\\s+(.*)$`);
const COPIED_HEADER = new RegExp(`^\\[${TIME},?\\s+${DATE}\\]\\s*(.*)$`);

interface Header {
  format: Exclude<ExportFormat, 'plain'>;
  /** Date parts as written: a.b.c */
  a: string;
  b: string;
  c: string;
  slash: boolean;
  hour: string;
  minute: string;
  second?: string;
  meridiem?: string;
  /** Everything after the header ("Sarah Kim: text"), direction marks kept. */
  rest: string;
}

function readHeader(rawLine: string): Header | undefined {
  const line = rawLine.replace(LEADING_MARKS, '').replace(ODD_SPACES, ' ');
  const ios = IOS_HEADER.exec(line);
  const android = ios ? null : ANDROID_HEADER.exec(line);
  const dateFirst = ios ?? android;
  if (dateFirst) {
    const [, a, separator, b, c, hour, minute, second, meridiem, rest] = dateFirst;
    return { format: ios ? 'ios' : 'android', a: a!, b: b!, c: c!, slash: separator === '/', hour: hour!, minute: minute!, second, meridiem, rest: rest! };
  }
  const copied = COPIED_HEADER.exec(line);
  if (!copied) return undefined;
  const [, hour, minute, second, meridiem, a, separator, b, c, rest] = copied;
  return { format: 'copied', a: a!, b: b!, c: c!, slash: separator === '/', hour: hour!, minute: minute!, second, meridiem, rest: rest! };
}

type DateOrder = 'dmy' | 'mdy';

/** Day or month first? Decided once per file, from the dates that can only be read one way. */
function dateOrderOf(headers: readonly Header[]): DateOrder {
  const short = headers.filter((header) => header.a.length < 4);
  if (short.some((header) => Number(header.a) > 12)) return 'dmy';
  if (short.some((header) => Number(header.b) > 12)) return 'mdy';
  if (short.length > 0 && short.every((header) => header.slash) && short.some((header) => header.meridiem)) return 'mdy';
  return 'dmy';
}

// ---------- time zones ----------

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = zoneFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    zoneFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** True for an IANA time zone this runtime knows ("Europe/Zurich", "UTC"). */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    zoneFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** How far `timeZone` is ahead of UTC at the instant `utcMs`, in milliseconds. */
function zoneOffset(timeZone: string, utcMs: number): number {
  const parts = zoneFormatter(timeZone).formatToParts(new Date(utcMs));
  const part = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((item) => item.type === type)?.value);
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour') % 24, part('minute'), part('second'));
  return wall - Math.floor(utcMs / 1000) * 1000;
}

/** The UTC instant of a wall-clock time (given as if it were UTC) in `timeZone`. */
export function zonedTimeToUtc(wallMs: number, timeZone: string): number {
  const guess = wallMs - zoneOffset(timeZone, wallMs);
  return wallMs - zoneOffset(timeZone, guess); // second step settles daylight-saving edges
}

function headerTime(header: Header, order: DateOrder, timeZone: string | undefined): string | undefined {
  let year: number;
  let month: number;
  let day: number;
  if (header.a.length === 4) {
    [year, month, day] = [Number(header.a), Number(header.b), Number(header.c)];
  } else {
    if (header.c.length !== 2 && header.c.length !== 4) return undefined;
    const [first, second] = order === 'mdy' ? [header.b, header.a] : [header.a, header.b];
    day = Number(first);
    month = Number(second);
    year = header.c.length === 2 ? 2000 + Number(header.c) : Number(header.c);
  }
  let hour = Number(header.hour);
  const minute = Number(header.minute);
  const second = Number(header.second ?? 0);
  if (header.meridiem) {
    if (hour < 1 || hour > 12) return undefined;
    const pm = header.meridiem.toLowerCase() === 'p';
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return undefined;
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  if (new Date(wall).getUTCDate() !== day) return undefined; // 31.02. and the like
  const utc = timeZone && timeZone !== 'UTC' ? zonedTimeToUtc(wall, timeZone) : wall;
  return new Date(utc).toISOString();
}

// ---------- authors and WhatsApp's own lines ----------

interface Line {
  author: string;
  body: string;
  /** WhatsApp puts a left-to-right mark before the text of its own lines and media placeholders. */
  marked: boolean;
}

function cleanAuthor(raw: string): string {
  return raw
    .replace(MARKS, '')
    .replace(ODD_SPACES, ' ')
    .replace(/^~\s*/, '') // newer exports mark people who are not saved contacts with "~"
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikeAuthor(name: string, maxWords = Infinity): boolean {
  if (name.length === 0 || name.length > 60) return false;
  if (/["“”„«»]|https?:\/\//i.test(name)) return false;
  if (name.split(' ').length > maxWords) return false;
  return /^[\p{L}\p{N}+(]/u.test(name);
}

function splitAuthor(rest: string): Line | undefined {
  let end = rest.indexOf(': ');
  if (end === -1 && /:\s*$/.test(rest)) end = rest.lastIndexOf(':');
  if (end <= 0) return undefined;
  const author = cleanAuthor(rest.slice(0, end));
  if (!looksLikeAuthor(author)) return undefined;
  const bodyRaw = rest.slice(end + 1).replace(/^ /, '');
  return { author, body: bodyRaw.replace(MARKS, '').replace(ODD_SPACES, ' '), marked: /^[\u200E\u200F]/.test(bodyRaw) };
}

const SYSTEM_TEXT: readonly RegExp[] = [
  /^messages and calls are end-to-end encrypted/i,
  /^messages to this (?:group|chat) are now secured with end-to-end encryption/i,
  /\bcreated (?:the )?group\s+[“"]/i,
  /^(?:this message was deleted|you deleted this message|this message was deleted by (?:an )?admin)\.?$/i,
  /^missed (?:group )?(?:voice|video) call/i,
  /^(?:your )?security code (?:with .+ )?changed/i,
  /joined using this group'?s invite link/i,
  /\bchanged (?:this group's icon|the group icon|the subject|the group name|the group description|their phone number|this group's settings|the group settings)\b/i,
  /disappearing messages/i,
  /^waiting for this message/i,
  /^null$/i,
];
const MARKED_SYSTEM = /\b(?:added|removed|left|joined|changed|created|pinned|deleted|turned|started|ended|reset)\b/i;
const CREATED_GROUP = /\bcreated (?:the )?group\s+[“"](.+?)[”"]/i;
const RENAMED_GROUP = /\bchanged (?:the subject|the group name)(?:\s+from\s+[“"].*?[”"])?\s+to\s+[“"](.+?)[”"]/i;
const E2E = /^messages and calls are end-to-end encrypted/i;

function isSystemText(text: string): boolean {
  return SYSTEM_TEXT.some((pattern) => pattern.test(text.trim()));
}

/**
 * The group's name. iOS writes WhatsApp's own lines in the group's name ("Iceland Road Trip: Sarah
 * created group “Iceland Road Trip”"); Android writes them without a name.
 */
function findGroupName(headers: readonly Header[]): string | undefined {
  let name: string | undefined;
  const lines = headers.map((header) => ({ header, line: splitAuthor(header.rest) }));
  for (const { header, line } of lines) {
    const text = line ? line.body : header.rest.replace(MARKS, '');
    const created = CREATED_GROUP.exec(text);
    if (created && !name) name = created[1]!.trim();
    const renamed = RENAMED_GROUP.exec(text);
    if (renamed) name = renamed[1]!.trim();
  }
  if (name) return name;
  // Without a "created group" line: the name on the encryption notice, if that name never writes a real message.
  const notice = lines.find(({ line }) => line && E2E.test(line.body.trim()))?.line;
  if (!notice) return undefined;
  const others = new Set(lines.filter(({ line }) => line && line.author !== notice.author).map(({ line }) => line!.author));
  const writes = lines.some(({ line }) => line?.author === notice.author && !line.marked && !isSystemText(line.body));
  return !writes && others.size >= 2 ? notice.author : undefined;
}

function isSystemLine(line: Line, groupName: string | undefined): boolean {
  if (groupName !== undefined && line.author === groupName) return true;
  if (isSystemText(line.body)) return true;
  return line.marked && MARKED_SYSTEM.test(line.body) && !MEDIA_WORD.test(line.body);
}

// ---------- media ----------

const MEDIA_WORD = /\bomitted$|^<attached:|\(file attached\)$/i;
const MEDIA_OMITTED = /^<media omitted>$/i;
const OMITTED = /^(?:(.+?)\s+•\s+.+?\s+)?(image|photo|video|audio|sticker|gif|document|contact card)\s+omitted$/i;
const ATTACHED = /^<attached:\s*(.+?)>$/i;
const FILE_ATTACHED = /^(.+?\.[a-z0-9]{2,5})\s+\(file attached\)$/i;
const AUDIO_FILE = /\.(?:opus|m4a|mp3|aac|ogg|wav)$/i;
const STICKER_FILE = /sticker.*\.webp$|\.webp$/i;

type MediaKind = 'photo' | 'video' | 'document' | 'audio' | 'sticker' | 'gif' | 'contact';

interface Media {
  attachment?: ParsedAttachment;
  /** Text shown instead, for media that is not a trip idea (voice messages, stickers). */
  placeholder?: string;
}

const PLACEHOLDERS: Partial<Record<MediaKind, string>> = {
  audio: '[voice message]',
  sticker: '[sticker]',
  gif: '[GIF]',
  contact: '[contact card]',
};

function kindOfWord(word: string): MediaKind {
  const lower = word.toLowerCase();
  if (lower === 'image' || lower === 'photo') return 'photo';
  if (lower === 'contact card') return 'contact';
  return lower as MediaKind;
}

function kindOfFile(name: string): MediaKind {
  if (AUDIO_FILE.test(name)) return 'audio';
  if (STICKER_FILE.test(name)) return 'sticker';
  if (/\.(?:mp4|mov|3gp|webm)$/i.test(name)) return 'video';
  if (/\.(?:jpe?g|png|gif|heic|heif)$/i.test(name)) return 'photo';
  return 'document';
}

/** WhatsApp's own file names: IMG-20261119-WA0001.jpg */
function exportName(kind: MediaKind, at: string, count: number): string {
  const prefix = kind === 'video' ? 'VID' : kind === 'document' ? 'DOC' : 'IMG';
  const extension = kind === 'video' ? 'mp4' : kind === 'document' ? 'pdf' : 'jpg';
  return `${prefix}-${at.slice(0, 10).replace(/-/g, '')}-WA${String(count).padStart(4, '0')}.${extension}`;
}

function mediaOf(body: string, at: string, count: number): Media | undefined {
  const text = body.trim();
  let kind: MediaKind;
  let name: string | undefined;
  if (MEDIA_OMITTED.test(text)) {
    kind = 'photo';
  } else if (OMITTED.test(text)) {
    const match = OMITTED.exec(text)!;
    kind = kindOfWord(match[2]!);
    name = match[1]?.trim();
  } else if (ATTACHED.test(text) || FILE_ATTACHED.test(text)) {
    name = (ATTACHED.exec(text) ?? FILE_ATTACHED.exec(text))![1]!.trim();
    kind = kindOfFile(name);
  } else {
    return undefined;
  }
  const placeholder = PLACEHOLDERS[kind];
  if (placeholder) return { placeholder };
  return { attachment: { name: name ?? exportName(kind, at, count), readable: false } };
}

const EDITED = /\s*<this message was edited>\s*$/i;

function finish(messages: ParsedMessage[]): ParsedMessage[] {
  for (const message of messages) {
    message.text = message.text
      .replace(MARKS, '')
      .replace(/[ \t]+$/gm, '')
      .replace(EDITED, '')
      .trim();
  }
  return messages.filter((message) => message.text !== '' || message.attachments.length > 0);
}

function uniqueAuthors(messages: readonly ParsedMessage[]): string[] {
  return [...new Set(messages.map((message) => message.author))];
}

// ---------- parsing ----------

/** Parses an exported (or pasted) chat. Never throws; unknown text gives no messages. */
export function parse(text: string, options: ParseOptions = {}): ParsedExport {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const headers = lines.map(readHeader);
  const found = headers.filter((header): header is Header => header !== undefined);
  if (found.length === 0) return parsePlain(lines, options);

  const order = dateOrderOf(found);
  const groupName = findGroupName(found);
  const timeZone = options.timeZone && isValidTimeZone(options.timeZone) ? options.timeZone : undefined;
  const messages: ParsedMessage[] = [];
  const formats = new Map<ExportFormat, number>();
  let current: ParsedMessage | undefined;
  let systemLines = 0;
  let mediaCount = 0;

  lines.forEach((rawLine, index) => {
    const header = headers[index];
    const at = header ? headerTime(header, order, timeZone) : undefined;
    if (!header || !at) {
      if (current) current.text += `\n${rawLine}`;
      return;
    }
    current = undefined;
    const line = splitAuthor(header.rest);
    if (!line || isSystemLine(line, groupName)) {
      systemLines += 1;
      return;
    }
    const media = mediaOf(line.body, at, mediaCount + 1);
    if (media?.attachment) mediaCount += 1;
    current = {
      author: line.author,
      at,
      text: media ? media.placeholder ?? '' : line.body,
      attachments: media?.attachment ? [media.attachment] : [],
    };
    messages.push(current);
    formats.set(header.format, (formats.get(header.format) ?? 0) + 1);
  });

  const kept = finish(messages);
  const format = [...formats.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return {
    messages: kept,
    authors: uniqueAuthors(kept),
    ...(format ? { format } : {}),
    ...(groupName ? { groupName } : {}),
    systemLines,
    mediaCount,
  };
}

const PLAIN_LINE = /^([^:\n]{1,40}?):[ \t]+(\S.*)$/;

/** "Name: text" lines without times, in the order they were pasted. */
function parsePlain(lines: readonly string[], options: ParseOptions): ParsedExport {
  const drafts: { author: string; text: string; attachments: ParsedAttachment[] }[] = [];
  let mediaCount = 0;
  for (const rawLine of lines) {
    const line = rawLine.replace(MARKS, '').replace(ODD_SPACES, ' ');
    const match = PLAIN_LINE.exec(line.trim());
    const author = match ? cleanAuthor(match[1]!) : '';
    if (match && looksLikeAuthor(author, 4) && !/^https?$/i.test(author)) {
      const media = mediaOf(match[2]!, new Date(options.now ?? Date.now()).toISOString(), mediaCount + 1);
      if (media?.attachment) mediaCount += 1;
      drafts.push({
        author,
        text: media ? media.placeholder ?? '' : match[2]!,
        attachments: media?.attachment ? [media.attachment] : [],
      });
      continue;
    }
    const last = drafts[drafts.length - 1];
    if (last) last.text += `\n${line}`;
  }
  const end = (options.now ?? new Date()).getTime();
  const messages = finish(
    drafts.map((draft, index) => ({ ...draft, at: new Date(end - (drafts.length - index) * 60_000).toISOString() })),
  );
  return {
    messages,
    authors: uniqueAuthors(messages),
    ...(messages.length > 0 ? { format: 'plain' as const } : {}),
    systemLines: 0,
    mediaCount,
  };
}

// ---------- trip dates mentioned in the chat ----------

const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DASH = '\\s*(?:-|–|—|to|until|till)\\s*';
const ORDINAL = '(?:st|nd|rd|th)?';
const MONTH_FIRST = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})${ORDINAL}${DASH}(?:${MONTH}\\.?\\s+)?(\\d{1,2})${ORDINAL}\\b`, 'gi');
const DAY_FIRST = new RegExp(`\\b(\\d{1,2})${ORDINAL}\\.?${DASH}(\\d{1,2})${ORDINAL}\\.?\\s+(?:of\\s+)?${MONTH}\\b`, 'gi');
const MAX_TRIP_DAYS = 60;

const monthIndex = (name: string): number => MONTH_NAMES.indexOf(name.slice(0, 3).toLowerCase());
const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The next time `month`/`day` comes round on or after the day the message was sent. */
function nextOccurrence(month: number, day: number, sentAt: string): number | undefined {
  const sent = new Date(sentAt);
  const sentDay = Date.UTC(sent.getUTCFullYear(), sent.getUTCMonth(), sent.getUTCDate());
  for (const year of [sent.getUTCFullYear(), sent.getUTCFullYear() + 1]) {
    const date = Date.UTC(year, month, day);
    if (new Date(date).getUTCDate() !== day) return undefined;
    if (date >= sentDay) return date;
  }
  return undefined;
}

interface Range {
  from: string;
  to: string;
  index: number;
}

function rangesIn(text: string, sentAt: string): Range[] {
  const ranges: Range[] = [];
  const add = (month1: number, day1: number, month2: number, day2: number, index: number): void => {
    const start = nextOccurrence(month1, day1, sentAt);
    if (start === undefined) return;
    let end = Date.UTC(new Date(start).getUTCFullYear(), month2, day2);
    if (new Date(end).getUTCDate() !== day2) return;
    if (end < start) end = Date.UTC(new Date(start).getUTCFullYear() + 1, month2, day2);
    const days = (end - start) / 86_400_000;
    if (days < 1 || days > MAX_TRIP_DAYS) return;
    ranges.push({ from: isoOf(start), to: isoOf(end), index });
  };
  for (const match of text.matchAll(MONTH_FIRST)) {
    const first = monthIndex(match[1]!);
    add(first, Number(match[2]), match[3] ? monthIndex(match[3]) : first, Number(match[4]), match.index ?? 0);
  }
  for (const match of text.matchAll(DAY_FIRST)) {
    const month = monthIndex(match[3]!);
    add(month, Number(match[1]), month, Number(match[2]), match.index ?? 0);
  }
  return ranges;
}

/** The sentence around a position, for quoting. */
function sentenceAt(text: string, index: number): string {
  const before = text.slice(0, index);
  const start = Math.max(before.lastIndexOf('\n'), before.search(/[.!?][^.!?]*$/)) + 1;
  const after = text.slice(index).search(/[.!?\n]/);
  const sentence = text.slice(start, after === -1 ? text.length : index + after).trim();
  return sentence.length > 120 ? `${sentence.slice(0, 117).trimEnd()}…` : sentence;
}

/**
 * The date range people mention most often (ties: the first one mentioned). It is only a
 * suggestion with its source: the person creating the trip decides whether to use it.
 */
export function suggestDates(messages: readonly ParsedMessage[]): ImportDateSuggestion | undefined {
  const tally = new Map<string, ImportDateSuggestion>();
  for (const message of messages) {
    const seen = new Set<string>();
    for (const range of rangesIn(message.text, message.at)) {
      const key = `${range.from}/${range.to}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const known = tally.get(key);
      if (known) known.mentions += 1;
      else tally.set(key, { from: range.from, to: range.to, mentions: 1, author: message.author, quote: sentenceAt(message.text, range.index) });
    }
  }
  let best: ImportDateSuggestion | undefined;
  for (const candidate of tally.values()) if (!best || candidate.mentions > best.mentions) best = candidate;
  return best;
}

// ---------- who is who ----------

/** Lowercase without accents, for matching export names with member names ("Jónas" = "jonas"). */
function nameKey(name: string): string {
  return normalizeText(name)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

const firstNameKey = (name: string): string => nameKey(name).split(' ')[0] ?? '';

/**
 * A first guess for the name mapping of an import. An export name that matches a member's
 * name in full ("Sarah" = "Sarah"), or by first name ("Sarah Kim" → Sarah), becomes that
 * member; everyone else becomes a new member under their export name. Each member is
 * suggested for one export name at most, and full-name matches win.
 */
export function suggestMapping(authors: readonly string[], members: readonly Pick<Member, 'id' | 'name'>[]): ImportMapping {
  // A Map, because export names are free text ("__proto__" must not reach an object's prototype).
  const mapping = new Map<string, MemberId>();
  const taken = new Set<MemberId>();
  const claim = (author: string, matches: (member: Pick<Member, 'id' | 'name'>) => boolean): void => {
    if (mapping.has(author)) return;
    const candidates = members.filter((member) => !taken.has(member.id) && matches(member));
    if (candidates.length !== 1) return;
    mapping.set(author, candidates[0]!.id);
    taken.add(candidates[0]!.id);
  };
  for (const author of authors) claim(author, (member) => nameKey(member.name) === nameKey(author));
  for (const author of authors) claim(author, (member) => firstNameKey(member.name) === firstNameKey(author));
  // Same order as the export's authors, so the mapping list reads like the chat.
  return Object.fromEntries(authors.map((author) => [author, mapping.get(author) ?? { newName: author }]));
}

// ---------- what the person sees before importing ----------

const PREVIEW_MESSAGES = 5;
const PREVIEW_CHARS = 140;

function previewText(message: ParsedMessage): string {
  const text = message.text || (message.attachments[0] ? `[${message.attachments[0].name}]` : '');
  const oneLine = text.replace(/\s*\n\s*/g, ' · ');
  return oneLine.length > PREVIEW_CHARS ? `${oneLine.slice(0, PREVIEW_CHARS - 1).trimEnd()}…` : oneLine;
}

/**
 * The parse preview (POST /api/trips/import/parse): "We found 38 messages from 4 people",
 * who wrote how much, the time span, what was left out, and the dates the chat mentions most.
 */
export function describeExport(parsed: ParsedExport): ImportParseResult {
  const counts = new Map<string, number>();
  for (const message of parsed.messages) counts.set(message.author, (counts.get(message.author) ?? 0) + 1);
  const messagesByAuthor: Record<string, number> = Object.fromEntries(counts);
  const times = parsed.messages.map((message) => message.at).sort();
  const suggestedDates = suggestDates(parsed.messages);
  return {
    authors: parsed.authors,
    messageCount: parsed.messages.length,
    preview: parsed.messages.slice(0, PREVIEW_MESSAGES).map((message) => ({ author: message.author, at: message.at, text: previewText(message) })),
    ...(parsed.format ? { format: parsed.format } : {}),
    ...(parsed.groupName ? { groupName: parsed.groupName } : {}),
    messagesByAuthor,
    mediaCount: parsed.mediaCount,
    systemLines: parsed.systemLines,
    ...(times.length > 0 ? { firstAt: times[0], lastAt: times[times.length - 1] } : {}),
    ...(suggestedDates ? { suggestedDates } : {}),
  };
}

// ---------- import ----------

export interface ImportOptions {
  /** Called with the new message ids after they are stored and before the organizer reads them. */
  onStored?: (messageIds: readonly ID[]) => void;
}

export interface ImportOutcome {
  messageIds: ID[];
  /** Imported messages with a photo or file nobody could read. */
  unreadable: number;
  ideas: number;
  wishes: number;
  conflicts: number;
}

/**
 * Stores the parsed messages in a trip (source "import") and organizes them in one batch.
 * `authorIds` maps export names to trip members; names without an entry are left out.
 * Broadcasting is up to the caller, so an import causes a single update.
 *
 * Call it before posting anything "now" in the trip: the store keeps messages in time
 * order, and adding them oldest first means it never has to re-sort. `onStored` runs
 * between storing and organizing, for example to post "Alex imported …" after the history.
 */
export async function importChat(
  tripId: ID,
  parsed: ParsedExport,
  authorIds: Readonly<Record<string, MemberId>>,
  options: ImportOptions = {},
): Promise<ImportOutcome> {
  const messageIds: ID[] = [];
  let unreadable = 0;
  const oldestFirst = [...parsed.messages].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  for (const message of oldestFirst) {
    const authorId = Object.hasOwn(authorIds, message.author) ? authorIds[message.author] : undefined;
    if (!authorId) continue;
    if (message.attachments.some((attachment) => !attachment.readable)) unreadable += 1;
    const stored = store.addMessage(tripId, {
      authorId,
      text: message.text,
      at: message.at,
      kind: 'text',
      source: 'import',
      ...(message.attachments.length > 0
        ? {
            attachments: message.attachments.map((attachment) => ({
              id: store.newId('att'),
              kind: 'image' as const,
              name: attachment.name,
              readable: attachment.readable,
            })),
          }
        : {}),
    });
    messageIds.push(stored.id);
  }
  options.onStored?.(messageIds);
  const organized = await organizeMessages(tripId, messageIds, { broadcast: false });
  return { messageIds, unreadable, ...organized };
}
