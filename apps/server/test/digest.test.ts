import type { Digest, Message, PlanVersion, TripBundle, TripSummary } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { forPersona, hasNews, unreadCount } from '../src/domain/digest';
import { store } from '../src/store';
import { organizerIdle, startTestServer, type TestServer } from './helpers';

// "Since you were here" (SPEC 7.7): counts since the persona's read marker, plus
// things waiting for this persona, and POST /api/trips/:id/read moving the marker.

let server: TestServer;

beforeEach(async () => {
  server = await startTestServer();
});

afterEach(async () => {
  await server.close();
});

const digestOf = async (tripId: string, as: string): Promise<Digest> =>
  (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body.digest;

const unreadOf = async (tripId: string, as: string): Promise<number> =>
  (await server.request<TripSummary[]>('GET', '/api/trips', { as })).body.find((summary) => summary.trip.id === tripId)!.unread;

describe('the seeded catch-up for Alex', () => {
  it('counts 5 messages, 3 new ideas, 1 wish to confirm and 1 new conflict, with deep links', () => {
    const digest = forPersona('japan', 'alex');
    expect(digest).toMatchObject({
      since: '2026-11-29T18:40:00.000Z',
      newMessages: 5,
      firstNewMessageId: 'japan-m09',
      newIdeas: 3,
      wishesToConfirm: 1,
      newConflicts: 1,
      planEvents: 0,
    });
    expect(digest.items).toEqual([
      { label: '5 messages', to: '/trips/japan/chat?message=japan-m09' },
      { label: '3 new ideas', to: '/trips/japan/ideas?filter=new' },
      { label: '1 wish to confirm', to: '/trips/japan/decide?section=wishes' },
      { label: '1 new conflict', to: '/trips/japan/decide/conflicts/c-pace-nara' },
    ]);
    expect(hasNews(digest)).toBe(true);
    expect(unreadCount('japan', 'alex')).toBe(5);
  });

  it('has no news for members who read everything', () => {
    for (const memberId of ['sarah', 'ken', 'mia']) {
      const digest = forPersona('japan', memberId);
      expect(hasNews(digest)).toBe(false);
      expect(digest.items).toEqual([]);
      expect(unreadCount('japan', memberId)).toBe(0);
    }
  });
});

describe('POST /api/trips/:id/read', () => {
  it('moves the marker: news and unread count go to zero, waiting items stay', async () => {
    expect(await unreadOf('japan', 'alex')).toBe(5);
    const read = await server.request('POST', '/api/trips/japan/read');
    expect(read.status).toBe(200);
    expect(read.body).toEqual({ ok: true });

    const digest = await digestOf('japan', 'alex');
    expect(digest).toMatchObject({ newMessages: 0, newIdeas: 0, newConflicts: 0, planEvents: 0, wishesToConfirm: 1 });
    expect(digest.firstNewMessageId).toBeUndefined();
    expect(digest.items.map((item) => item.label)).toEqual(['1 wish to confirm']);
    expect(hasNews(digest)).toBe(false);
    expect(await unreadOf('japan', 'alex')).toBe(0);
  });

  it('is only allowed for trip members', async () => {
    const response = await server.request('POST', '/api/trips/japan/read', { as: 'priya' });
    expect(response.status).toBe(403);
  });
});

describe('new activity after the marker', () => {
  it("counts other people's messages but not the sender's own", async () => {
    await server.request('POST', '/api/trips/japan/read');
    const sent = await server.request<Message>('POST', '/api/trips/japan/messages', { as: 'sarah', body: { text: 'Can we add a sushi lunch at Tsukiji?' } });
    await organizerIdle();

    const forAlex = await digestOf('japan', 'alex');
    expect(forAlex).toMatchObject({ newMessages: 1, firstNewMessageId: sent.body.id, newIdeas: 1 });
    expect(forAlex.items[0]).toEqual({ label: '1 message', to: `/trips/japan/chat?message=${sent.body.id}` });
    expect(await unreadOf('japan', 'alex')).toBe(1);

    // Writing in the chat means Sarah has seen it.
    const forSarah = await digestOf('japan', 'sarah');
    expect(forSarah.newMessages).toBe(0);
    expect(await unreadOf('japan', 'sarah')).toBe(0);
  });

  it('lists a wish to confirm only for its owner', async () => {
    await server.request('POST', '/api/trips/japan/messages', { as: 'ken', body: { text: 'My budget is $180 a night.' } });
    await organizerIdle();
    expect(forPersona('japan', 'ken').wishesToConfirm).toBe(1);
    expect(forPersona('japan', 'mia').wishesToConfirm).toBe(0);
    expect(forPersona('japan', 'alex').wishesToConfirm).toBe(1);
  });

  it('reports a shared plan as news for the others and as a plan to approve', async () => {
    const drafted = await server.request<PlanVersion>('POST', '/api/trips/japan/plans', { body: {} });
    expect(drafted.status).toBe(201);
    await server.request('POST', '/api/trips/japan/plans/1/share');

    const forSarah = forPersona('japan', 'sarah');
    expect(forSarah.planEvents).toBeGreaterThan(0);
    expect(forSarah.items).toContainEqual({ label: 'Plan v1 to approve', to: '/trips/japan/plan' });
    expect(hasNews(forSarah)).toBe(true);

    // Alex drafted and shared it himself: not news to him, but his approval is still open.
    const forAlex = forPersona('japan', 'alex');
    expect(forAlex.planEvents).toBe(0);
    expect(forAlex.items).toContainEqual({ label: 'Plan v1 to approve', to: '/trips/japan/plan' });
  });
});

describe('votes', () => {
  it('lists an open blind vote for members who have not voted, without revealing anything', async () => {
    const forAlex = await digestOf('iberia', 'alex');
    expect(forAlex.items).toContainEqual({ label: '1 vote waiting for you', to: '/trips/iberia/decide/polls/p-where' });
    expect(JSON.stringify(forAlex)).not.toMatch(/spain|portugal/i);

    const forTom = await digestOf('iberia', 'tom');
    expect(forTom.items.some((item) => item.label.includes('vote'))).toBe(false);
  });
});

describe('members who never opened the trip', () => {
  it('get no "since" and no news, only what waits for them', () => {
    const state = store.requireTripState('japan');
    delete state.readMarkers.mia;
    const digest = forPersona('japan', 'mia');
    expect(digest.since).toBeUndefined();
    expect(digest).toMatchObject({ newMessages: 0, newIdeas: 0, newConflicts: 0, planEvents: 0 });
    expect(unreadCount('japan', 'mia')).toBe(store.listMessages('japan').length);
  });
});
