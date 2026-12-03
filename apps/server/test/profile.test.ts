import type { Message, Profile, ProfileExport, Trip, TripBundle } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { organizerIdle, startTestServer, type TestServer } from './helpers';

// Profile and data permissions (SPEC 3.8): travel style, what FairVoyage remembers,
// the AI processing switch, "Download my data" and "Delete my data from this trip".

let server: TestServer;

beforeEach(async () => {
  server = await startTestServer();
});

afterEach(async () => {
  await server.close();
});

const getProfile = async (as: string) => (await server.request<Profile>('GET', '/api/profile', { as })).body;
const patch = (as: string, body: unknown) => server.request<Profile>('PATCH', '/api/profile', { as, body });
const bundle = async (tripId: string, as = 'alex') => (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;

async function send(tripId: string, as: string, text: string): Promise<Message> {
  const sent = await server.request<Message>('POST', `/api/trips/${tripId}/messages`, { as, body: { text } });
  expect(sent.status).toBe(201);
  await organizerIdle();
  return (await bundle(tripId, as)).messages.find((message) => message.id === sent.body.id)!;
}

describe('GET and PATCH /api/profile', () => {
  it("returns each persona's own profile", async () => {
    expect(await getProfile('alex')).toMatchObject({
      memberId: 'alex',
      homeAirport: 'ZRH',
      stayStyles: ['Boutique', 'Business hotel'],
      pace: 'balanced',
      typicalBudget: { amount: 150, currency: 'USD', per: 'night' },
      learnedFromTrips: 4,
      useInEveryTrip: true,
      permissions: { chat: true, calendar: true, bookingMaps: true, aiProcessing: true },
    });
    expect((await getProfile('jonas')).typicalBudget).toEqual({ amount: 400, currency: 'EUR', per: 'trip' });
    expect((await getProfile('mia')).diet).toBe('vegetarian');
  });

  it('saves travel style changes for that persona only', async () => {
    const saved = await patch('alex', { stayStyles: ['Ryokan', ' Hostel ', 'hostel', ''], pace: 'relaxed', interests: ['Onsen', 'onsen', 'Hiking'], diet: 'vegan' });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ stayStyles: ['Ryokan', 'Hostel'], pace: 'relaxed', interests: ['Onsen', 'Hiking'], diet: 'vegan' });
    expect(await getProfile('alex')).toMatchObject({ stayStyles: ['Ryokan', 'Hostel'], pace: 'relaxed', diet: 'vegan' });
    expect(await getProfile('sarah')).toMatchObject({ stayStyles: ['Ryokan', 'Boutique'], pace: 'balanced', diet: 'none' });
  });

  it('takes a three-letter home airport and removes it when empty', async () => {
    expect((await patch('alex', { homeAirport: ' sfo ' })).body.homeAirport).toBe('SFO');
    const invalid = await patch('alex', { homeAirport: 'Zurich' });
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({ code: 'invalid_body' });
    const cleared = await patch('alex', { homeAirport: '' });
    expect(cleared.status).toBe(200);
    expect('homeAirport' in cleared.body).toBe(false);
    expect('homeAirport' in (await getProfile('alex'))).toBe(false);
  });

  it('stores a typical budget per night or per trip, and removes it with null', async () => {
    expect((await patch('ken', { typicalBudget: { amount: 900, currency: 'CHF', per: 'trip' } })).body.typicalBudget).toEqual({
      amount: 900,
      currency: 'CHF',
      per: 'trip',
    });
    expect((await patch('ken', { typicalBudget: { amount: 100, currency: 'USD', per: 'person' } })).status).toBe(400);
    expect((await patch('ken', { typicalBudget: { amount: -5, currency: 'USD', per: 'night' } })).status).toBe(400);
    const removed = await patch('ken', { typicalBudget: null });
    expect(removed.status).toBe(200);
    expect(removed.body.typicalBudget).toBeUndefined();
  });

  it('merges permissions and keeps the other switches as they were', async () => {
    const saved = await patch('mia', { permissions: { calendar: false } });
    expect(saved.body.permissions).toEqual({ chat: true, calendar: false, bookingMaps: true, aiProcessing: true });
    const again = await patch('mia', { permissions: { aiProcessing: false } });
    expect(again.body.permissions).toEqual({ chat: true, calendar: false, bookingMaps: true, aiProcessing: false });
    expect((await getProfile('sarah')).permissions.aiProcessing).toBe(true);
  });

  it('has no gender field and refuses fields it does not know (data minimization)', async () => {
    for (const body of [{ gender: 'female' }, { name: 'Alexandra' }, { learnedFromTrips: 10 }, { permissions: { location: true } }]) {
      const response = await patch('alex', body);
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ code: 'invalid_body' });
    }
    expect('gender' in (await getProfile('alex'))).toBe(false);
  });

  it('needs a known persona', async () => {
    const response = await server.request('GET', '/api/profile', { as: 'nobody' });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ code: 'unknown_member' });
  });
});

describe('AI processing switch', () => {
  it('keeps the organizer away from messages of a member who turned it off, and only theirs', async () => {
    await patch('ken', { permissions: { aiProcessing: false } });
    const kens = await send('japan', 'ken', 'My max is $90 a night. Can we add a sake tasting?');
    expect(kens.organizer).toBe('ai-off');
    expect(kens.chips ?? []).toEqual([]);
    const japan = await bundle('japan', 'ken');
    expect(japan.wishes.some((wish) => wish.source.messageId === kens.id)).toBe(false);
    expect(japan.ideas.some((idea) => idea.source.messageId === kens.id)).toBe(false);

    const alexs = await send('japan', 'alex', 'Can we add a sushi lunch at Tsukiji?');
    expect(alexs.organizer).toBe('done');
    expect((alexs.chips ?? []).length).toBeGreaterThan(0);
  });

  it('reads new messages again once it is back on', async () => {
    await patch('ken', { permissions: { aiProcessing: false } });
    await send('japan', 'ken', 'Can we add a sake tasting?');
    await patch('ken', { permissions: { aiProcessing: true } });
    const later = await send('japan', 'ken', 'Can we add a sake tasting?');
    expect(later.organizer).toBe('done');
  });

  it('treats the chat permission like AI processing', async () => {
    await patch('mia', { permissions: { chat: false } });
    expect((await send('japan', 'mia', 'Can we add a tea ceremony?')).organizer).toBe('ai-off');
  });
});

describe('"Use in every trip organizer"', () => {
  const newTrip = async (as: string, memberNames: string[]) =>
    (await server.request<Trip>('POST', '/api/trips', { as, body: { name: `Trip by ${as}`, destinations: ['Oslo'], memberNames, start: 'blank' } })).body;

  it('adds remembered wishes to new trips, still waiting for confirmation', async () => {
    const trip = await newTrip('alex', ['Ken']);
    const wishes = (await bundle(trip.id)).wishes.filter((wish) => wish.source.kind === 'profile');
    expect(wishes.filter((wish) => wish.memberId === 'alex').map((wish) => wish.label)).toEqual(['Boutique stays', 'Usually up to $150/night']);
    expect(wishes.every((wish) => wish.status === 'suggested')).toBe(true);
    expect(wishes.some((wish) => wish.memberId === 'ken')).toBe(true);
  });

  it('leaves them out when the member turned it off', async () => {
    await patch('ken', { useInEveryTrip: false });
    const trip = await newTrip('alex', ['Ken']);
    const wishes = (await bundle(trip.id)).wishes;
    expect(wishes.some((wish) => wish.memberId === 'ken')).toBe(false);
    expect(wishes.some((wish) => wish.memberId === 'alex')).toBe(true);
  });
});

describe('GET /api/profile/export ("Download my data")', () => {
  it("is a JSON file with the persona's profile, wishes, messages and votes", async () => {
    const response = await server.request<ProfileExport>('GET', '/api/profile/export', { as: 'tom' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="fairvoyage-tom-data.json"');
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');

    const data = response.body;
    expect(data.member).toMatchObject({ id: 'tom', name: 'Tom' });
    expect(data.profile.memberId).toBe('tom');
    expect(data.trips.map((trip) => trip.tripId)).toEqual(['iberia']);
    const [iberia] = data.trips;
    expect(iberia!.wishes.length).toBeGreaterThan(0);
    expect(iberia!.wishes.every((wish) => wish.memberId === 'tom')).toBe(true);
    expect(iberia!.messages.length).toBeGreaterThan(0);
    expect(iberia!.messages.every((message) => message.authorId === 'tom')).toBe(true);
    expect(iberia!.pollVotes).toEqual([{ pollId: 'p-where', question: 'Spain or Portugal?', optionId: 'spain' }]);
    expect(iberia!.ideaVotes.length).toBeGreaterThan(0);
  });

  it("never contains other people's votes or private wishes", async () => {
    await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { visibility: 'private' } });
    const data = (await server.request<ProfileExport>('GET', '/api/profile/export', { as: 'sarah' })).body;
    const text = JSON.stringify(data);
    expect(text).not.toContain('my max is $150');
    for (const trip of data.trips) {
      expect(trip.wishes.every((wish) => wish.memberId === 'sarah')).toBe(true);
      expect(trip.messages.every((message) => message.authorId === 'sarah')).toBe(true);
    }
    const lisbon = data.trips.find((trip) => trip.tripId === 'lisbon')!;
    expect(lisbon.planResponses).toEqual([
      { version: 1, response: 'approved' },
      { version: 2, response: 'canLiveWith' },
    ]);
  });
});

describe('DELETE /api/profile/trip-data/:tripId ("Delete my data from this trip")', () => {
  it("removes only the persona's wishes, re-checks conflicts and keeps them gone after Sync now", async () => {
    const before = await bundle('japan', 'ken');
    const othersBefore = before.wishes.filter((wish) => wish.memberId !== 'ken').length;
    const kens = before.wishes.filter((wish) => wish.memberId === 'ken').length;
    expect(kens).toBeGreaterThan(0);

    const deleted = await server.request<{ ok: boolean; removed: number }>('DELETE', '/api/profile/trip-data/japan', { as: 'ken' });
    expect(deleted.status).toBe(200);
    expect(deleted.body).toEqual({ ok: true, removed: kens });

    const after = await bundle('japan', 'ken');
    expect(after.wishes.some((wish) => wish.memberId === 'ken')).toBe(false);
    expect(after.wishes.length).toBe(othersBefore);
    // Ken's pace limit was half of "Pace vs. Nara day", so that conflict is gone.
    expect(after.conflicts.some((item) => item.id === 'c-pace-nara')).toBe(false);

    await server.request('POST', '/api/trips/japan/sync', { as: 'alex' });
    await organizerIdle();
    expect((await bundle('japan', 'ken')).wishes.some((wish) => wish.memberId === 'ken')).toBe(false);

    const again = await server.request<{ removed: number }>('DELETE', '/api/profile/trip-data/japan', { as: 'ken' });
    expect(again.body.removed).toBe(0);
  });

  it('only works in your own trips', async () => {
    const notMine = await server.request('DELETE', '/api/profile/trip-data/iberia', { as: 'ken' });
    expect(notMine.status).toBe(403);
    expect(notMine.body).toMatchObject({ code: 'not_member' });
    const missing = await server.request('DELETE', '/api/profile/trip-data/atlantis', { as: 'ken' });
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ code: 'trip_not_found' });
  });
});
