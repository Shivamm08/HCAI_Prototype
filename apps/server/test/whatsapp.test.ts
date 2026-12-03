import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ImportParseResult, ImportResult, Message, TripBundle, TripSummary } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT_DIR } from '../src/config';
import { broadcast, broadcastTrips } from '../src/realtime';
import { describeExport, isValidTimeZone, parse, suggestDates, suggestMapping, zonedTimeToUtc } from '../src/domain/whatsapp';
import { startTestServer, type TestServer } from './helpers';

// Count broadcasts without a WebSocket server: an import must cause exactly one update.
vi.mock('../src/realtime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/realtime')>();
  return { ...actual, broadcast: vi.fn(), broadcastTrips: vi.fn(), broadcastReset: vi.fn() };
});

const LRM = '‎';
const NNBSP = ' ';
const SAMPLE = readFileSync(path.join(ROOT_DIR, 'samples/whatsapp-sample-export.txt'), 'utf8');

const lines = (...rows: string[]): string => rows.join('\n');
const texts = (text: string): string[] => parse(text).messages.map((message) => message.text);

describe('whatsapp.parse: iOS exports', () => {
  it('reads "[dd.mm.yy, hh:mm:ss] Name: text" lines', () => {
    const parsed = parse(
      lines(
        '[14.06.27, 10:12:33] Sarah Kim: Found our stay!',
        '[14.06.27, 10:13:05] Alex: Love it, but my max is $150 a night.',
      ),
    );
    expect(parsed.format).toBe('ios');
    expect(parsed.authors).toEqual(['Sarah Kim', 'Alex']);
    expect(parsed.messages).toEqual([
      { author: 'Sarah Kim', at: '2027-06-14T10:12:33.000Z', text: 'Found our stay!', attachments: [] },
      { author: 'Alex', at: '2027-06-14T10:13:05.000Z', text: 'Love it, but my max is $150 a night.', attachments: [] },
    ]);
  });

  it('accepts "/" and "-" separators, 4-digit years and missing seconds', () => {
    const parsed = parse(
      lines('[14/06/2027, 10:12:33] Ken: one', '[14-06-2027, 10:13] Mia: two', '[2027-06-14, 10:14:00] Ken: three', '[14.06.2027 10:15:00] Mia: four'),
    );
    expect(parsed.messages.map((message) => message.at)).toEqual([
      '2027-06-14T10:12:33.000Z',
      '2027-06-14T10:13:00.000Z',
      '2027-06-14T10:14:00.000Z',
      '2027-06-14T10:15:00.000Z',
    ]);
  });

  it('reads 12-hour times, also with the narrow no-break space iOS puts before AM/PM', () => {
    const parsed = parse(lines(`[18.11.26, 7:03:27${NNBSP}PM] Sarah: evening`, '[18.11.26, 12:05:00 AM] Ken: midnight', '[18.11.26, 12:30 pm] Mia: noon'));
    expect(parsed.messages.map((message) => message.at)).toEqual(['2026-11-18T19:03:27.000Z', '2026-11-18T00:05:00.000Z', '2026-11-18T12:30:00.000Z']);
  });

  it('decides between day-first and month-first dates once per file', () => {
    // 18 can only be a day, so 11/18/26 is month-first; the line before is read the same way.
    const us = parse(lines('[11/02/26, 9:00:00 AM] Tom: hi', '[11/18/26, 9:05:00 AM] Tom: later'));
    expect(us.messages.map((message) => message.at.slice(0, 10))).toEqual(['2026-11-02', '2026-11-18']);
    const european = parse(lines('[02.11.26, 09:00:00] Tom: hi', '[18.11.26, 09:05:00] Tom: later'));
    expect(european.messages.map((message) => message.at.slice(0, 10))).toEqual(['2026-11-02', '2026-11-18']);
  });

  it('skips impossible dates and times instead of guessing', () => {
    const parsed = parse(lines('[31.02.27, 10:00:00] Ken: not a date', '[14.06.27, 25:00:00] Ken: not a time', '[14.06.27, 10:00:00] Ken: fine'));
    expect(texts(lines('[14.06.27, 10:00:00] Ken: fine'))).toEqual(['fine']);
    // The broken headers become continuation lines of nothing (there is no earlier message), so only one message is left.
    expect(parsed.messages.map((message) => message.text)).toEqual(['fine']);
  });
});

describe('whatsapp.parse: Android exports', () => {
  it('reads "dd/mm/yyyy, hh:mm - Name: text" lines', () => {
    const parsed = parse(lines('14/06/2027, 10:12 - Sarah Kim: Found our stay!', '14/06/2027, 10:15 - Ken: Nothing too rushed, please'));
    expect(parsed.format).toBe('android');
    expect(parsed.messages).toEqual([
      { author: 'Sarah Kim', at: '2027-06-14T10:12:00.000Z', text: 'Found our stay!', attachments: [] },
      { author: 'Ken', at: '2027-06-14T10:15:00.000Z', text: 'Nothing too rushed, please', attachments: [] },
    ]);
  });

  it('reads US Android exports with 2-digit years and AM/PM', () => {
    const parsed = parse(lines('11/18/26, 7:03 PM - Sarah: hi', '11/18/26, 7:04 PM - Alex: hello'));
    expect(parsed.messages.map((message) => message.at)).toEqual(['2026-11-18T19:03:00.000Z', '2026-11-18T19:04:00.000Z']);
  });

  it('skips WhatsApp lines that have no author', () => {
    const parsed = parse(
      lines(
        '18/11/2026, 19:02 - Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.',
        '18/11/2026, 19:02 - Sarah Kim created group "Iceland Road Trip"',
        '18/11/2026, 19:03 - Sarah Kim added Lena Fischer',
        '18/11/2026, 19:04 - Lena Fischer: Hi all!',
        '18/11/2026, 19:05 - Sarah Kim changed the subject from "Iceland" to "Iceland Road Trip"',
      ),
    );
    expect(parsed.messages.map((message) => message.text)).toEqual(['Hi all!']);
    expect(parsed.systemLines).toBe(4);
    expect(parsed.groupName).toBe('Iceland Road Trip');
  });
});

describe('whatsapp.parse: multi-line messages', () => {
  it('joins lines without a header to the message before, keeping blank lines inside', () => {
    const parsed = parse(
      lines('[19.11.26, 08:47:02] Lena: Rough plan:', 'Day 1 Reykjavik', '', 'Day 2 Golden Circle', '[19.11.26, 08:48:00] Marco: 👍'),
    );
    expect(parsed.messages.map((message) => message.text)).toEqual(['Rough plan:\nDay 1 Reykjavik\n\nDay 2 Golden Circle', '👍']);
  });

  it('ignores text before the first message and trims trailing blank lines', () => {
    expect(texts(lines('Some header the user pasted', '[19.11.26, 08:47:02] Lena: hello', '', ''))).toEqual(['hello']);
  });

  it('handles Windows line endings', () => {
    expect(texts('[19.11.26, 08:47:02] Lena: one\r\nsecond line\r\n[19.11.26, 08:48:00] Marco: two\r\n')).toEqual(['one\nsecond line', 'two']);
  });
});

describe("whatsapp.parse: WhatsApp's own lines", () => {
  it('skips the iOS notices, which are written under the group name with a direction mark', () => {
    const parsed = parse(
      lines(
        `[18.11.26, 19:02:11] Iceland Road Trip: ${LRM}Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.`,
        `[18.11.26, 19:02:11] Iceland Road Trip: ${LRM}Sarah Kim created group “Iceland Road Trip”`,
        `[18.11.26, 19:02:11] Iceland Road Trip: ${LRM}Sarah Kim added you`,
        '[18.11.26, 19:02:58] Sarah Kim: Okay it’s happening!!',
        `[18.11.26, 19:03:00] Ken: ${LRM}This message was deleted.`,
        `[18.11.26, 19:04:00] Ken: ${LRM}Missed voice call`,
        `[18.11.26, 19:05:00] Mia: ${LRM}Your security code with Mia changed. Tap to learn more.`,
      ),
    );
    expect(parsed.groupName).toBe('Iceland Road Trip');
    expect(parsed.authors).toEqual(['Sarah Kim']);
    expect(parsed.messages.map((message) => message.text)).toEqual(['Okay it’s happening!!']);
    expect(parsed.systemLines).toBe(6);
  });

  it('keeps ordinary messages that merely mention "left" or "added"', () => {
    expect(texts(lines('[18.11.26, 19:02:58] Ken: I left my charger at yours', '[18.11.26, 19:03:58] Mia: I added the hike to the list'))).toEqual([
      'I left my charger at yours',
      'I added the hike to the list',
    ]);
  });

  it('removes the "<This message was edited>" marker and the "~" before unsaved contacts', () => {
    const parsed = parse(`[18.11.26, 19:02:58] ~${NNBSP}Lena: See you there <This message was edited>`);
    expect(parsed.messages).toEqual([{ author: 'Lena', at: '2026-11-18T19:02:58.000Z', text: 'See you there', attachments: [] }]);
  });
});

describe('whatsapp.parse: media that is not in the export', () => {
  it('turns "image omitted" and "<Media omitted>" into attachments nobody could read', () => {
    const ios = parse(`[19.11.26, 20:14:33] Marco: ${LRM}image omitted`);
    expect(ios.messages).toEqual([
      { author: 'Marco', at: '2026-11-19T20:14:33.000Z', text: '', attachments: [{ name: 'IMG-20261119-WA0001.jpg', readable: false }] },
    ]);
    expect(ios.mediaCount).toBe(1);
    const android = parse(lines('19/11/2026, 20:14 - Marco: <Media omitted>', '19/11/2026, 20:15 - Marco: <Media omitted>'));
    expect(android.messages.map((message) => message.attachments)).toEqual([
      [{ name: 'IMG-20261119-WA0001.jpg', readable: false }],
      [{ name: 'IMG-20261119-WA0002.jpg', readable: false }],
    ]);
  });

  it('keeps file names when the export has them', () => {
    const parsed = parse(
      lines(
        `[19.11.26, 20:14:33] Marco: ${LRM}<attached: 00000012-PHOTO-2026-11-19-20-14-33.jpg>`,
        `[19.11.26, 20:15:00] Lena: ${LRM}Itinerary.pdf • 3 pages ${LRM}document omitted`,
        `[19.11.26, 20:16:00] Ken: ${LRM}video omitted`,
        '19/11/2026, 20:17 - Mia: IMG-20261119-WA0007.jpg (file attached)',
      ),
    );
    expect(parsed.messages.map((message) => message.attachments[0]?.name)).toEqual([
      '00000012-PHOTO-2026-11-19-20-14-33.jpg',
      'Itinerary.pdf',
      'VID-20261119-WA0003.mp4',
      'IMG-20261119-WA0007.jpg',
    ]);
    expect(parsed.messages.every((message) => message.attachments.every((attachment) => !attachment.readable))).toBe(true);
  });

  it('shows voice messages and stickers as short placeholders, not as trip ideas', () => {
    const parsed = parse(lines(`[19.11.26, 20:14:33] Marco: ${LRM}audio omitted`, `[19.11.26, 20:15:33] Lena: ${LRM}sticker omitted`));
    expect(parsed.messages.map((message) => [message.text, message.attachments.length])).toEqual([
      ['[voice message]', 0],
      ['[sticker]', 0],
    ]);
    expect(parsed.mediaCount).toBe(0);
  });
});

describe('whatsapp.parse: copied and pasted messages', () => {
  it('reads WhatsApp\'s "copy" layout "[hh:mm, dd/mm/yyyy] Name: text"', () => {
    const parsed = parse(lines('[19:03, 18/11/2026] Sarah Kim: copied text', '[19:04, 18/11/2026] Alex: more'));
    expect(parsed.format).toBe('copied');
    expect(parsed.messages.map((message) => [message.author, message.at])).toEqual([
      ['Sarah Kim', '2026-11-18T19:03:00.000Z'],
      ['Alex', '2026-11-18T19:04:00.000Z'],
    ]);
  });

  it('reads plain "Name: text" lines, one minute apart and ending just before now', () => {
    const now = new Date('2026-12-02T10:00:00.000Z');
    const parsed = parse(
      lines('Sarah: I can only do Aug 9-15', 'Lena: Guesthouse in Vík, €140/night', 'https://www.booking.com/hotel/is/vik.html', 'Marco: 👍'),
      { now },
    );
    expect(parsed.format).toBe('plain');
    expect(parsed.messages).toEqual([
      { author: 'Sarah', at: '2026-12-02T09:57:00.000Z', text: 'I can only do Aug 9-15', attachments: [] },
      {
        author: 'Lena',
        at: '2026-12-02T09:58:00.000Z',
        text: 'Guesthouse in Vík, €140/night\nhttps://www.booking.com/hotel/is/vik.html',
        attachments: [],
      },
      { author: 'Marco', at: '2026-12-02T09:59:00.000Z', text: '👍', attachments: [] },
    ]);
  });

  it('finds nothing in text that is not a chat', () => {
    const parsed = parse('Just a shopping list\n- milk\n- bread');
    expect(parsed.messages).toEqual([]);
    expect(parsed.format).toBeUndefined();
    expect(parse('').messages).toEqual([]);
  });
});

describe('whatsapp.parse: time zones', () => {
  it('reads export times as wall-clock times in the given zone', () => {
    const winter = parse('[18.11.26, 19:02:58] Sarah: hi', { timeZone: 'Europe/Zurich' });
    expect(winter.messages[0]!.at).toBe('2026-11-18T18:02:58.000Z');
    const summer = parse('[14.06.27, 10:12:33] Sarah: hi', { timeZone: 'Europe/Zurich' });
    expect(summer.messages[0]!.at).toBe('2027-06-14T08:12:33.000Z');
    const newYork = parse('[14.06.27, 10:12:33] Sarah: hi', { timeZone: 'America/New_York' });
    expect(newYork.messages[0]!.at).toBe('2027-06-14T14:12:33.000Z');
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(isValidTimeZone('Europe/Zurich')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(parse('[14.06.27, 10:12:33] Sarah: hi', { timeZone: 'Mars/Olympus' }).messages[0]!.at).toBe('2027-06-14T10:12:33.000Z');
  });

  it('converts across the daylight-saving switch', () => {
    // 2027-03-28 02:30 does not exist in Zurich; 03:30 is summer time (UTC+2).
    expect(new Date(zonedTimeToUtc(Date.UTC(2027, 2, 28, 3, 30), 'Europe/Zurich')).toISOString()).toBe('2027-03-28T01:30:00.000Z');
    expect(new Date(zonedTimeToUtc(Date.UTC(2027, 2, 28, 1, 30), 'Europe/Zurich')).toISOString()).toBe('2027-03-28T00:30:00.000Z');
  });
});

describe('the sample export (samples/whatsapp-sample-export.txt)', () => {
  const parsed = parse(SAMPLE);

  it('is a 30–40 line iOS chat of 4 people about an Iceland road trip', () => {
    const lineCount = SAMPLE.trimEnd().split('\n').length;
    expect(lineCount).toBeGreaterThanOrEqual(30);
    expect(lineCount).toBeLessThanOrEqual(40);
    expect(parsed.format).toBe('ios');
    expect(parsed.groupName).toBe('Iceland Road Trip');
    expect(parsed.authors).toHaveLength(4);
    expect(parsed.systemLines).toBeGreaterThan(0);
  });

  it('has the links, prices, budget and date mentions the demo needs', () => {
    const all = parsed.messages.map((message) => message.text).join('\n');
    expect(all).toMatch(/https:\/\/www\.booking\.com\/\S+/);
    expect(parsed.messages.find((message) => message.text.includes('booking.com'))!.text).toContain('€140/night');
    expect(all).toMatch(/rentalcars\.com\S*car-rental/);
    expect(all).toMatch(/bluelagoon\.com\S*tickets/);
    expect(all).toMatch(/my max is €\d+ a night/);
    expect(all).toMatch(/Aug 9-15/);
  });

  it('has one omitted image and one multi-line message', () => {
    expect(parsed.messages.filter((message) => message.attachments.length > 0)).toHaveLength(1);
    expect(parsed.mediaCount).toBe(1);
    expect(parsed.messages.filter((message) => message.text.includes('\n'))).toHaveLength(1);
  });
});

describe('suggestDates', () => {
  it('offers the range mentioned most often, with who said it first', () => {
    const suggestion = suggestDates(parse(SAMPLE).messages);
    expect(suggestion).toMatchObject({ from: '2027-08-09', to: '2027-08-15', mentions: 3, author: 'Sarah Kim' });
    expect(suggestion!.quote).toContain('Aug 9-15');
  });

  it('reads "14–19 June" and ranges across months, and rolls past dates into next year', () => {
    const at = '2026-11-20T10:00:00.000Z';
    expect(suggestDates([{ author: 'Ken', at, text: 'How about 14–19 June?', attachments: [] }])).toMatchObject({ from: '2027-06-14', to: '2027-06-19' });
    expect(suggestDates([{ author: 'Ken', at, text: 'Dec 28 - Jan 3 for skiing', attachments: [] }])).toMatchObject({ from: '2026-12-28', to: '2027-01-03' });
    expect(suggestDates([{ author: 'Ken', at, text: 'Nov 2-6 was fun last year', attachments: [] }])).toMatchObject({ from: '2027-11-02' });
  });

  it('ignores things that only look like ranges', () => {
    const at = '2026-11-20T10:00:00.000Z';
    expect(suggestDates([{ author: 'Ken', at, text: 'Day 1-2 Reykjavik, gate 3-4', attachments: [] }])).toBeUndefined();
    expect(suggestDates([{ author: 'Ken', at, text: 'Feb 30-31?', attachments: [] }])).toBeUndefined();
  });
});

describe('suggestMapping', () => {
  const members = [
    { id: 'alex', name: 'Alex' },
    { id: 'sarah', name: 'Sarah' },
    { id: 'jonas', name: 'Jonas' },
  ];

  it('matches full names first, then first names, and suggests each member once', () => {
    expect(suggestMapping(['Sarah Kim', 'Alex Morgan', 'Sarah', 'Lena Fischer'], members)).toEqual({
      'Sarah Kim': { newName: 'Sarah Kim' },
      'Alex Morgan': 'alex',
      Sarah: 'sarah',
      'Lena Fischer': { newName: 'Lena Fischer' },
    });
  });

  it('ignores case and accents, and keeps the export order', () => {
    const mapping = suggestMapping(['Lena', 'JÓNAS', 'alex'], members);
    expect(mapping).toEqual({ Lena: { newName: 'Lena' }, JÓNAS: 'jonas', alex: 'alex' });
    expect(Object.keys(mapping)).toEqual(['Lena', 'JÓNAS', 'alex']);
  });

  it('does not guess when two members share a first name', () => {
    const twins = [
      { id: 'sam-a', name: 'Sam Adams' },
      { id: 'sam-b', name: 'Sam Brown' },
    ];
    expect(suggestMapping(['Sam Clark'], twins)).toEqual({ 'Sam Clark': { newName: 'Sam Clark' } });
  });
});

describe('describeExport', () => {
  it('summarizes the sample for the preview', () => {
    const result = describeExport(parse(SAMPLE));
    expect(result.messageCount).toBe(30);
    expect(result.authors).toEqual(['Sarah Kim', 'Marco Rossi', 'Lena Fischer', 'Alex Morgan']);
    expect(Object.values(result.messagesByAuthor!).reduce((sum, count) => sum + count, 0)).toBe(30);
    expect(result).toMatchObject({ format: 'ios', groupName: 'Iceland Road Trip', mediaCount: 1, systemLines: 3 });
    expect(result.firstAt! < result.lastAt!).toBe(true);
    expect(result.preview).toHaveLength(5);
  });

  it('keeps preview lines short and on one line', () => {
    const long = `[19.11.26, 08:47:02] Lena: ${'very '.repeat(60)}long\nsecond line`;
    const [line] = describeExport(parse(long)).preview;
    expect(line!.text.length).toBeLessThanOrEqual(140);
    expect(line!.text).not.toContain('\n');
    expect(describeExport(parse(`[19.11.26, 20:14:33] Marco: ${LRM}image omitted`)).preview[0]!.text).toBe('[IMG-20261119-WA0001.jpg]');
  });
});

describe('import API', () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await startTestServer();
    vi.mocked(broadcast).mockClear();
    vi.mocked(broadcastTrips).mockClear();
  });

  afterEach(async () => {
    await server.close();
  });

  const bundle = async (tripId: string, as = 'alex') => (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;

  it('serves the sample export and previews it with a first name mapping', async () => {
    const sample = await server.request('GET', '/api/samples/whatsapp');
    expect(sample.status).toBe(200);
    expect(sample.headers.get('content-type')).toContain('text/plain');
    expect(sample.text).toBe(SAMPLE);

    const parsed = await server.request<ImportParseResult>('POST', '/api/trips/import/parse', { body: { sample: true, timeZone: 'Europe/Zurich' } });
    expect(parsed.status).toBe(200);
    expect(parsed.body).toMatchObject({ messageCount: 30, format: 'ios', groupName: 'Iceland Road Trip', mediaCount: 1 });
    expect(parsed.body.suggestedMapping).toEqual({
      'Sarah Kim': 'sarah',
      'Marco Rossi': { newName: 'Marco Rossi' },
      'Lena Fischer': { newName: 'Lena Fischer' },
      'Alex Morgan': 'alex',
    });
    expect(parsed.body.suggestedDates).toMatchObject({ from: '2027-08-09', to: '2027-08-15' });
    expect(parsed.body.preview[0]!.at).toBe('2026-11-18T18:02:58.000Z');
  });

  it('imports the sample: one batch, one broadcast, organized ideas and wishes to confirm', async () => {
    const imported = await server.request<ImportResult>('POST', '/api/trips/import', {
      body: {
        name: 'Iceland Road Trip',
        destinations: ['Reykjavik', 'Vík'],
        dateWindow: { from: '2027-08-09', to: '2027-08-15' },
        sample: true,
        timeZone: 'Europe/Zurich',
        mapping: { 'Sarah Kim': 'sarah', 'Alex Morgan': 'alex', 'Marco Rossi': { newName: 'Marco' }, 'Lena Fischer': { newName: 'Lena Fischer' } },
      },
    });
    expect(imported.status).toBe(201);
    const { trip, organized } = imported.body;
    expect(trip).toMatchObject({ id: 'iceland-road-trip', source: 'whatsapp-import', createdBy: 'alex', destinations: ['Reykjavik', 'Vík'] });
    expect(organized.messages).toBe(30);
    expect(organized.unreadable).toBe(1);
    expect(organized.ideas).toBeGreaterThanOrEqual(4);
    expect(organized.wishes).toBeGreaterThanOrEqual(3);

    // A single update for everyone, sent after the organizer finished.
    expect(vi.mocked(broadcastTrips)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(broadcast).mock.calls.filter(([tripId]) => tripId === trip.id)).toHaveLength(0);

    const iceland = await bundle(trip.id);
    expect(iceland.members.map((member) => member.name)).toEqual(['Alex', 'Sarah', 'Marco', 'Lena Fischer']);
    const imports = iceland.messages.filter((message) => message.source === 'import');
    expect(imports).toHaveLength(30);
    expect(imports.every((message) => message.kind === 'text')).toBe(true);
    expect(imports.find((message) => message.text.startsWith('Rough plan'))!.text.split('\n')).toHaveLength(5);

    // History first, then "Alex imported …", then FairVoyage's summary.
    const [system, note] = iceland.messages.slice(-2);
    expect(iceland.messages.indexOf(system!)).toBe(30);
    expect(system).toMatchObject({ kind: 'system', text: 'Alex imported Iceland Road Trip · Reykjavik & Vík · Aug 9–15 · 4 members' });
    expect(note!.kind).toBe('ai');
    expect(note!.text).toBe(
      `Organized 30 messages: ${organized.ideas} ideas, ${organized.wishes} wishes waiting for confirmation. 1 photo couldn't be read, so check it in Ideas.`,
    );
    expect(note!.action).toEqual({ label: 'Open ideas', to: `/trips/${trip.id}/ideas` });

    // Ideas: organized cards, the unreadable photo, and at least one price that was not found.
    expect(iceland.ideas.length).toBe(organized.ideas);
    expect(iceland.ideas.filter((idea) => !idea.readable)).toHaveLength(1);
    expect(iceland.ideas.some((idea) => idea.readable && idea.price.status === 'notFound')).toBe(true);
    expect(iceland.ideas.some((idea) => idea.category === 'stay' && idea.links.some((link) => link.url.includes('booking.com')))).toBe(true);
    expect(iceland.ideas.every((idea) => idea.source.kind === 'import')).toBe(true);

    // Wishes from the chat wait for their owners; remembered profile wishes are there too.
    const fromChat = iceland.wishes.filter((wish) => wish.source.kind === 'import');
    expect(fromChat).toHaveLength(organized.wishes);
    expect(fromChat.every((wish) => wish.status === 'suggested')).toBe(true);
    expect(iceland.wishes.some((wish) => wish.memberId === 'alex' && wish.source.kind === 'profile')).toBe(true);

    // The importer has read everything; Sarah has not opened the trip yet.
    const alexTrips = (await server.request<TripSummary[]>('GET', '/api/trips')).body;
    expect(alexTrips[0]).toMatchObject({ trip: { id: trip.id }, unread: 0 });
    const sarahTrips = (await server.request<TripSummary[]>('GET', '/api/trips', { as: 'sarah' })).body;
    expect(sarahTrips.find((summary) => summary.trip.id === trip.id)!.unread).toBe(iceland.messages.length);
  });

  it('uses the first guess for names that are not mapped, and leaves out names mapped to null', async () => {
    const imported = await server.request<ImportResult>('POST', '/api/trips/import', {
      body: { name: 'Iceland', destinations: [], sample: true, mapping: { 'Lena Fischer': null } },
    });
    expect(imported.status).toBe(201);
    expect(imported.body.organized.messages).toBe(22);
    const iceland = await bundle(imported.body.trip.id);
    expect(iceland.members.map((member) => member.id)).toEqual(['alex', 'sarah', 'marco-rossi']);
    expect(iceland.messages.some((message) => message.text.startsWith('Rough plan'))).toBe(false);
    expect(iceland.trip.destinationUndecided).toBe(true);
  });

  it('gives new members colours that nobody else in the trip has', async () => {
    const imported = await server.request<ImportResult>('POST', '/api/trips/import', {
      body: { name: 'Iceland', destinations: [], sample: true, mapping: {} },
    });
    const iceland = await bundle(imported.body.trip.id);
    expect(iceland.members.map((member) => member.id)).toEqual(['alex', 'sarah', 'marco-rossi', 'lena-fischer']);
    const colors = iceland.members.map((member) => member.color);
    expect(new Set(colors).size).toBe(colors.length);

    const created = await server.request<{ id: string }>('POST', '/api/trips', {
      body: { name: 'Weekend', destinations: ['Bern'], memberNames: ['Sarah', 'Noor', 'Ola'], start: 'blank' },
    });
    const weekend = await bundle(created.body.id);
    const weekendColors = weekend.members.map((member) => member.color);
    expect(new Set(weekendColors).size).toBe(weekendColors.length);
  });

  it('refuses imports with nothing to import and mappings to unknown members', async () => {
    const empty = await server.request('POST', '/api/trips/import', { body: { name: 'Nothing', destinations: [], text: 'hello there', mapping: {} } });
    expect(empty.status).toBe(400);
    expect(empty.body).toMatchObject({ code: 'empty_import' });

    const everyoneOut = await server.request('POST', '/api/trips/import', {
      body: { name: 'Nobody', destinations: [], sample: true, mapping: { 'Sarah Kim': null, 'Marco Rossi': null, 'Lena Fischer': null, 'Alex Morgan': null } },
    });
    expect(everyoneOut.status).toBe(400);
    expect(everyoneOut.body).toMatchObject({ code: 'empty_import' });

    const unknown = await server.request('POST', '/api/trips/import', {
      body: { name: 'Who', destinations: [], sample: true, mapping: { 'Sarah Kim': 'nobody' } },
    });
    expect(unknown.status).toBe(400);
    expect(unknown.body).toMatchObject({ code: 'member_not_found' });

    const noSource = await server.request('POST', '/api/trips/import', { body: { name: 'No text', destinations: [], mapping: {} } });
    expect(noSource.status).toBe(400);
    expect(noSource.body).toMatchObject({ code: 'invalid_body' });

    // Nothing was created by the refused imports.
    const trips = (await server.request<TripSummary[]>('GET', '/api/trips')).body;
    expect(trips.map((summary) => summary.trip.id).sort()).toEqual(['iberia', 'japan', 'lisbon']);
    expect((await server.request<{ id: string }[]>('GET', '/api/members')).body.some((member) => member.id.startsWith('marco'))).toBe(false);
  });

  it('treats export names such as "constructor" and "toString" as plain names', async () => {
    const text = lines('[14.06.27, 10:12:33] constructor: Budget max €100 a night', '[14.06.27, 10:13:00] toString: I can only do Jun 14-19');
    const parsed = await server.request<ImportParseResult>('POST', '/api/trips/import/parse', { body: { text } });
    expect(parsed.status).toBe(200);
    expect(parsed.body.authors).toEqual(['constructor', 'toString']);
    expect(parsed.body.messagesByAuthor).toEqual({ constructor: 1, toString: 1 });
    expect(parsed.body.suggestedMapping).toEqual({ constructor: { newName: 'constructor' }, toString: { newName: 'toString' } });

    const imported = await server.request<ImportResult>('POST', '/api/trips/import', { body: { name: 'Odd names', destinations: [], text } });
    expect(imported.status).toBe(201);
    expect(imported.body.organized.messages).toBe(2);
    const trip = await bundle(imported.body.trip.id);
    expect(trip.members.map((member) => member.name)).toEqual(['Alex', 'constructor', 'toString']);
    // Member ids are keys of plain objects (votes, read markers), so they never shadow Object.prototype.
    expect(trip.members.map((member) => member.id)).toEqual(['alex', 'constructor-2', 'tostring']);
  });

  it('refuses an import that would bring in more people than a trip can hold', async () => {
    const text = lines(...Array.from({ length: 25 }, (_, index) => `[14.06.27, 10:${String(index).padStart(2, '0')}:00] Person ${index}: hello`));
    const tooMany = await server.request('POST', '/api/trips/import', { body: { name: 'Big group', destinations: [], text } });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body).toMatchObject({ code: 'too_many_people' });
    expect((await server.request<{ name: string }[]>('GET', '/api/members')).body.some((member) => member.name === 'Person 0')).toBe(false);

    // Leaving people out brings the group under the limit.
    const mapping = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [`Person ${index}`, null]));
    const fewer = await server.request<ImportResult>('POST', '/api/trips/import', { body: { name: 'Big group', destinations: [], text, mapping } });
    expect(fewer.status).toBe(201);
    expect(fewer.body.trip.memberIds).toHaveLength(16);
  });

  it('imports pasted "Name: text" lines through the same parser', async () => {
    const text = lines('Sarah: I can only do Aug 9-15', 'Ken: Nothing too rushed, please', 'Ken: Can we do a glacier hike?');
    const parsed = await server.request<ImportParseResult>('POST', '/api/trips/import/parse', { body: { text } });
    expect(parsed.body).toMatchObject({ format: 'plain', messageCount: 3, authors: ['Sarah', 'Ken'], suggestedMapping: { Sarah: 'sarah', Ken: 'ken' } });

    const imported = await server.request<ImportResult>('POST', '/api/trips/import', {
      as: 'mia',
      body: { name: 'Pasted plans', destinations: ['Reykjavik'], text, source: 'paste', mapping: parsed.body.suggestedMapping },
    });
    expect(imported.status).toBe(201);
    expect(imported.body.trip).toMatchObject({ source: 'paste', createdBy: 'mia', memberIds: ['mia', 'sarah', 'ken'] });
    const pasted = await bundle(imported.body.trip.id, 'mia');
    const messages: Message[] = pasted.messages.filter((message) => message.source === 'import');
    expect(messages.map((message) => [message.authorId, message.text])).toEqual([
      ['sarah', 'I can only do Aug 9-15'],
      ['ken', 'Nothing too rushed, please'],
      ['ken', 'Can we do a glacier hike?'],
    ]);
    expect(pasted.wishes.filter((wish) => wish.memberId === 'ken' && wish.source.kind === 'import').length).toBeGreaterThan(0);
  });

  it('starts a destination vote when the imported trip is still undecided', async () => {
    const imported = await server.request<ImportResult>('POST', '/api/trips/import', {
      body: { name: 'Iceland or Norway', destinations: ['Iceland', 'Norway'], destinationUndecided: true, sample: true, mapping: {} },
    });
    const trip = await bundle(imported.body.trip.id);
    expect(trip.trip).toMatchObject({ destinations: [], destinationUndecided: true });
    expect(trip.polls).toHaveLength(1);
    expect(trip.polls[0]).toMatchObject({ question: 'Where should we go?', blind: true, status: 'open' });
    expect(trip.polls[0]!.options.map((option) => option.label)).toEqual(['Iceland', 'Norway']);
  });

  it('tells the group when it did not read messages of members with AI processing off', async () => {
    await server.request('PATCH', '/api/profile', { as: 'sarah', body: { permissions: { aiProcessing: false } } });
    const imported = await server.request<ImportResult>('POST', '/api/trips/import', { body: { name: 'Iceland', destinations: [], sample: true, mapping: {} } });
    const trip = await bundle(imported.body.trip.id);
    const sarahs = trip.messages.filter((message) => message.authorId === 'sarah');
    expect(sarahs.every((message) => (message.chips ?? []).length === 0)).toBe(true);
    expect(trip.wishes.some((wish) => wish.memberId === 'sarah' && wish.source.kind === 'import')).toBe(false);
    expect(trip.messages[trip.messages.length - 1]!.text).toContain("I didn't read messages from Sarah, because AI processing is off for them.");
  });

  it('caps the import size', async () => {
    const huge = `[19.11.26, 08:47:02] Lena: ${'x'.repeat(2_000_001)}`;
    const response = await server.request('POST', '/api/trips/import/parse', { body: { text: huge } });
    expect([400, 413]).toContain(response.status);
  });

  it('creates blank trips with an optional destination vote', async () => {
    const created = await server.request<{ id: string; destinations: string[] }>('POST', '/api/trips', {
      body: { name: 'Summer 2027', destinations: ['Lisbon', 'Porto', 'Seville'], destinationUndecided: true, memberNames: ['Ken', 'Noor'], start: 'blank' },
    });
    expect(created.status).toBe(201);
    expect(created.body.destinations).toEqual([]);
    const trip = await bundle(created.body.id);
    expect(trip.messages[0]!.text).toMatch(/^Alex created Summer 2027 · Lisbon or Porto or Seville\? · .+ · 3 members$/);
    expect(trip.polls[0]!.options.map((option) => option.label)).toEqual(['Lisbon', 'Porto', 'Seville']);
    expect(trip.members.map((member) => member.name)).toEqual(['Alex', 'Ken', 'Noor']);
    expect(vi.mocked(broadcastTrips)).toHaveBeenCalledTimes(1);
  });
});
