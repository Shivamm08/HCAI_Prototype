import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '../src/domain/conflicts';
import { build } from '../src/domain/ics';
import { createDraft } from '../src/domain/plan';
import { store } from '../src/store';
import { startTestServer, type TestServer } from './helpers';

/** Unfolds RFC 5545 continuation lines and returns one VEVENT per block. */
function events(calendar: string): Record<string, string>[] {
  const lines = calendar.replace(/\r\n /g, '').split('\r\n');
  const result: Record<string, string>[] = [];
  let current: Record<string, string> | undefined;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') current = {};
    else if (line === 'END:VEVENT') {
      result.push(current!);
      current = undefined;
    } else if (current) {
      const colon = line.indexOf(':');
      current[line.slice(0, colon)] = line.slice(colon + 1);
    }
  }
  return result;
}

describe('ics.build (SPEC 7.9)', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer();
    resolve('japan', 'c-budget-ryokan', 'c-budget-ryokan-s1', 'alex');
    resolve('japan', 'c-pace-nara', 'c-pace-nara-s1', 'alex');
    createDraft('japan', 'alex');
  });
  afterAll(async () => {
    await server.close();
  });

  it('is a valid VCALENDAR with one event per timed item and all-day stays', () => {
    const plan = store.requirePlan('japan', 1);
    const calendar = build(plan, store.requireTripState('japan').trip, new Date('2026-12-02T10:00:00Z'), (id) => store.memberName(id));

    expect(calendar.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:')).toBe(true);
    expect(calendar.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(calendar.replace(/\r\n/g, '')).not.toMatch(/\n/);
    for (const line of calendar.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(calendar.match(/BEGIN:VEVENT/g)!.length).toBe(calendar.match(/END:VEVENT/g)!.length);

    const items = plan.days.flatMap((day) => day.items.map((item) => ({ day, item }))).filter(({ item }) => item.kind === 'stay' || item.time);
    const list = events(calendar);
    expect(list).toHaveLength(items.length);
    const uids = new Set(list.map((event) => event.UID));
    expect(uids.size).toBe(list.length);
    for (const event of list) {
      expect(event.DTSTAMP).toBe('20261202T100000Z');
      expect(event.SUMMARY).toBeTruthy();
      expect(event.LOCATION).toBeTruthy();
    }

    // Stays are all-day events across their nights; other items last 2 hours.
    const hotel = list.find((event) => event.SUMMARY === 'Tokyo hotel')!;
    expect(hotel['DTSTART;VALUE=DATE']).toBe('20270614');
    expect(hotel['DTEND;VALUE=DATE']).toBe('20270617');
    expect(hotel.TRANSP).toBe('TRANSPARENT');
    const train = list.find((event) => event.SUMMARY === 'Shinkansen to Kyoto')!;
    expect(train.DTSTART).toBe('20270617T103000');
    expect(train.DTEND).toBe('20270617T123000');
    expect(train.URL).toMatch(/^https:\/\//);

    // Day trips are located where they happen; text is escaped.
    expect(list.find((event) => event.SUMMARY?.startsWith('Nara deer park'))!.LOCATION).toBe('Nara');
    const ichiran = list.find((event) => event.SUMMARY === 'Ichiran Shibuya')!;
    expect(ichiran.DESCRIPTION).toBe('Shibuya\\, Tokyo · For Alex\\, Sarah\\, Ken');
  });

  it('escapes commas, semicolons, backslashes and new lines', () => {
    const plan = structuredClone(store.requirePlan('japan', 1));
    plan.days[0]!.items[0]!.title = 'Arrive; meet at gate 3, then\\train\nhome';
    const calendar = build(plan, store.requireTripState('japan').trip);
    expect(calendar).toContain('SUMMARY:Arrive\\; meet at gate 3\\, then\\\\train\\nhome');
  });

  it('is served as a calendar attachment', async () => {
    const response = await fetch(`${server.url}/api/trips/japan/plans/1/ics`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/calendar; charset=utf-8');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="japan-plan-v1.ics"');
    expect(await response.text()).toContain('X-WR-CALNAME:Japan Trip · v1');
  });
});
