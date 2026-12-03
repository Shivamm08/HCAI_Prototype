import type { LinkPreview, Message, PlanVersion, SyncResult, Trip, TripBundle, Wish } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAIProviderForTests } from '../src/ai';
import type { AIProvider, ExtractResult } from '../src/ai/types';
import { readConfig, setConfig } from '../src/config';
import { organizeMessages, processMessage, syncAll } from '../src/domain/organizer';
import { store } from '../src/store';
import { organizerIdle, startTestServer, type TestServer } from './helpers';

// The organizer pipeline (SPEC 7.1): extract → guard → wishes → ideas →
// change request → conflicts → activity → one broadcast.

const broadcasts = vi.hoisted(() => [] as { tripId: string; reason: string }[]);

vi.mock('../src/realtime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/realtime')>();
  return {
    ...actual,
    broadcast: (tripId: string, reason: string) => {
      broadcasts.push({ tripId, reason });
    },
  };
});

let server: TestServer;

beforeEach(async () => {
  server = await startTestServer();
  broadcasts.length = 0;
});

afterEach(async () => {
  vi.useRealTimers();
  setAIProviderForTests(undefined);
  setConfig(readConfig({ AI_MODE: 'demo', PORT: '0' }));
  await server.close();
});

const bundle = async (tripId: string, as = 'alex'): Promise<TripBundle> =>
  (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;

async function send(tripId: string, as: string, text: string, link?: LinkPreview): Promise<Message> {
  const response = await server.request<Message>('POST', `/api/trips/${tripId}/messages`, { as, body: { text, ...(link ? { link } : {}) } });
  expect(response.status).toBe(201);
  return response.body;
}

/** A message stored without going through the route (for direct pipeline calls). */
function addMessage(tripId: string, authorId: string, text: string): Message {
  return store.addMessage(tripId, { authorId, text, kind: 'text', source: 'app' });
}

/** A provider that always answers with the given result (or fails). */
function fakeProvider(mode: AIProvider['mode'], extract: () => Promise<ExtractResult>): AIProvider {
  return { mode, extractFromMessage: extract, suggestResolutions: async () => [], breakTie: async () => [] };
}

const organizedCount = (tripId: string): number => broadcasts.filter((item) => item.tripId === tripId && item.reason === 'organized').length;

describe('a new chat message', () => {
  it('becomes a suggested wish owned by its author, with a chip, an activity event and one broadcast', async () => {
    const sent = await send('japan', 'sarah', 'My budget is $260 a night, ryokan or not.');
    expect(sent.organizer).toBe('reading');
    await organizerIdle();

    const japan = await bundle('japan', 'sarah');
    const message = japan.messages.find((item) => item.id === sent.id)!;
    const wish = japan.wishes.find((item) => item.source.messageId === sent.id)!;
    expect(wish).toMatchObject({
      memberId: 'sarah',
      type: 'budget',
      label: '$260/night max',
      status: 'suggested',
      visibility: 'group',
      certainty: 'extracted',
      value: { money: { amount: 260, currency: 'USD', per: 'night' } },
      source: { kind: 'chat', messageId: sent.id, engine: 'rule' },
    });
    expect(message.organizer).toBe('done');
    expect(message.chips).toContainEqual({ kind: 'wish', refId: wish.id, label: '$260/night max' });
    expect(store.listActivity('japan').some((event) => event.type === 'wish' && event.refId === wish.id)).toBe(true);
    expect(organizedCount('japan')).toBe(1);
  });

  it('never stores the same wish twice', async () => {
    await send('japan', 'sarah', 'My budget is $260 a night.');
    await organizerIdle();
    const before = (await bundle('japan')).wishes.length;
    const again = await send('japan', 'sarah', 'Again: my budget is $260 a night.');
    await organizerIdle();
    const japan = await bundle('japan');
    expect(japan.wishes).toHaveLength(before);
    expect(japan.messages.find((item) => item.id === again.id)!.organizer).toBe('done');
  });

  it('turns a link into an idea with the stated price and announces a new conflict with suggestions', async () => {
    const sent = await send('japan', 'ken', 'Splurge night at Gracery?', {
      url: 'https://www.booking.com/hotel/jp/gracery-shinjuku.html',
      site: 'booking.com',
      title: 'Hotel Gracery Shinjuku, Tokyo',
      priceText: '$310 / night',
    });
    await organizerIdle();
    const japan = await bundle('japan');
    const idea = japan.ideas.find((item) => item.source.messageId === sent.id)!;
    expect(idea).toMatchObject({ category: 'stay', sharedBy: 'ken', price: { value: { amount: 310, currency: 'USD' }, status: 'extracted' } });
    expect(japan.messages.find((item) => item.id === sent.id)!.chips).toContainEqual({ kind: 'idea', refId: idea.id, label: idea.title });

    const created = japan.conflicts.filter((item) => item.id !== 'c-budget-ryokan' && item.id !== 'c-pace-nara');
    expect(created.map((item) => item.memberIds)).toEqual([['alex', 'ken']]);
    expect(created[0]!.suggestions.length).toBeGreaterThan(0);
    expect(created[0]!.suggestions.length).toBeLessThanOrEqual(3);
    const announcement = japan.messages.at(-1)!;
    expect(announcement).toMatchObject({ authorId: 'fairvoyage', kind: 'ai', action: { label: 'Work it out together' } });
    expect(announcement.text).toContain(created[0]!.title);
    expect(announcement.action!.to).toBe(`/trips/japan/decide/conflicts/${created[0]!.id}`);
    expect(organizedCount('japan')).toBe(1);
  });
});

describe('the guard and the AI fallback', () => {
  it('drops a candidate whose quote is not in the message', async () => {
    setAIProviderForTests(
      fakeProvider('demo', async () => ({
        wishes: [{ memberId: 'ken', type: 'budget', label: '$90/night max', strength: 'hard', quote: 'my max is $90 a night', certainty: 'extracted' }],
        ideas: [],
        engine: 'rule',
      })),
    );
    const before = store.listWishes('japan').length;
    const message = addMessage('japan', 'ken', 'Sounds good to me.');
    const outcome = await processMessage('japan', message.id);
    expect(outcome).toMatchObject({ status: 'done', newWishIds: [] });
    expect(store.listWishes('japan')).toHaveLength(before);
    expect(store.getMessage('japan', message.id)!.chips).toBeUndefined();
  });

  it('marks a value that is not stated in its quote as estimated', async () => {
    setAIProviderForTests(
      fakeProvider('demo', async () => ({
        wishes: [
          {
            memberId: 'ken',
            type: 'budget',
            label: 'About $120/night',
            strength: 'soft',
            value: { money: { amount: 120, currency: 'USD', per: 'night' } },
            quote: 'something cheap',
            certainty: 'extracted',
          },
        ],
        ideas: [],
        engine: 'rule',
      })),
    );
    const message = addMessage('japan', 'ken', 'Something cheap near the station, please.');
    const outcome = await processMessage('japan', message.id);
    const wish = store.getWish('japan', outcome.newWishIds[0]!)!;
    expect(wish).toMatchObject({ status: 'suggested', certainty: 'estimated' });
  });

  it('uses the demo rules when the live provider fails', async () => {
    setAIProviderForTests(fakeProvider('anthropic', () => Promise.reject(new Error('rate limited'))));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const message = addMessage('japan', 'sarah', 'My budget is $260 a night.');
    const outcome = await processMessage('japan', message.id);
    expect(outcome).toMatchObject({ status: 'done', engine: 'rule', usedFallback: true });
    expect(store.getWish('japan', outcome.newWishIds[0]!)!.source.engine).toBe('rule');
    warn.mockRestore();
  });

  it('uses the demo rules when the live provider does not answer in time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setAIProviderForTests(fakeProvider('anthropic', () => new Promise<ExtractResult>(() => undefined)));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const message = addMessage('japan', 'sarah', 'My budget is $260 a night.');
    const pending = processMessage('japan', message.id);
    await vi.advanceTimersByTimeAsync(10_000);
    const outcome = await pending;
    expect(outcome).toMatchObject({ status: 'done', usedFallback: true });
    expect(outcome.newWishIds).toHaveLength(1);
    warn.mockRestore();
  });
});

describe('AI processing off', () => {
  it('leaves messages of members who turned AI processing off unread, until they turn it on again', async () => {
    store.updateProfile('ken', { permissions: { aiProcessing: false } });
    const ideasBefore = store.listIdeas('japan').length;
    const sent = await send('japan', 'ken', 'Can we add a sushi lunch at Tsukiji?');
    expect(sent.organizer).toBe('ai-off');
    await organizerIdle();
    expect(store.getMessage('japan', sent.id)).toMatchObject({ organizer: 'ai-off' });
    expect(store.getMessage('japan', sent.id)!.chips).toBeUndefined();
    expect(store.listIdeas('japan')).toHaveLength(ideasBefore);

    // "Sync now" respects the setting too.
    await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(store.listIdeas('japan')).toHaveLength(ideasBefore);

    store.updateProfile('ken', { permissions: { aiProcessing: true } });
    const sync = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(sync.body.newIdeas).toBe(1);
    const message = store.getMessage('japan', sent.id)!;
    expect(message.organizer).toBe('done');
    expect(message.chips?.some((chip) => chip.kind === 'idea')).toBe(true);
  });

  it('reads nothing when AI_MODE is off', async () => {
    setConfig(readConfig({ AI_MODE: 'off', PORT: '0' }));
    const sent = await send('japan', 'sarah', 'My budget is $260 a night.');
    await organizerIdle();
    expect(store.getMessage('japan', sent.id)).toMatchObject({ organizer: 'ai-off' });
    expect(store.listWishes('japan').some((wish) => wish.source.messageId === sent.id)).toBe(false);
  });
});

describe('remembered profile wishes', () => {
  it('are added once per trip, as suggestions, and a dismissed one never comes back', async () => {
    const created = await server.request<Trip>('POST', '/api/trips', {
      body: { name: 'Weekend in Porto', destinations: ['Porto'], memberNames: ['Sarah', 'Ken'], start: 'blank' },
    });
    expect(created.status).toBe(201);
    const tripId = created.body.id;
    const remembered = (): Wish[] => store.listWishes(tripId).filter((wish) => wish.source.kind === 'profile');
    const first = remembered();
    expect(first.length).toBeGreaterThan(0);
    expect(first.every((wish) => wish.status === 'suggested')).toBe(true);

    const sarahs = first.find((wish) => wish.memberId === 'sarah')!;
    await server.request('PATCH', `/api/trips/${tripId}/wishes/${sarahs.id}`, { as: 'sarah', body: { status: 'dismissed' } });
    await send(tripId, 'ken', 'Porto in spring sounds great.');
    await organizerIdle();
    await server.request<SyncResult>('POST', `/api/trips/${tripId}/sync`);

    const after = remembered();
    expect(after.map((wish) => wish.id).sort()).toEqual(first.map((wish) => wish.id).sort());
    expect(store.getWish(tripId, sarahs.id)!.status).toBe('dismissed');
  });
});

async function shareFirstPlan(): Promise<void> {
  for (const [conflictId, suggestionId] of [
    ['c-budget-ryokan', 'c-budget-ryokan-s1'],
    ['c-pace-nara', 'c-pace-nara-s1'],
  ] as const) {
    await server.request('POST', `/api/trips/japan/conflicts/${conflictId}/resolve`, { body: { suggestionId } });
  }
  const drafted = await server.request<PlanVersion>('POST', '/api/trips/japan/plans', { body: {} });
  expect(drafted.status).toBe(201);
  const shared = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/share');
  expect(shared.body.status).toBe('voting');
}

describe('change requests', () => {
  it('drafts the next version once and posts it in the chat with a Review action', async () => {
    await shareFirstPlan();

    const sent = await send('japan', 'ken', 'Friday with Nara and Fushimi Inari feels rushed for me.');
    await organizerIdle();
    const plans = store.listPlans('japan');
    expect(plans.map((plan) => plan.version)).toEqual([1, 2]);
    expect(plans[1]!.changeRequest).toMatchObject({ by: 'ken', messageId: sent.id });

    const review = store.listMessages('japan').filter((message) => message.action?.label === 'Review v2');
    expect(review).toHaveLength(1);
    expect(review[0]!.action!.to).toBe('/trips/japan/plan/compare/1/2');
    const chips = store.getMessage('japan', sent.id)!.chips ?? [];
    expect(chips).toContainEqual(expect.objectContaining({ kind: 'plan', refId: plans[1]!.id }));
    expect(chips.find((chip) => chip.kind === 'plan')!.label).toMatch(/^Change request/);

    // Syncing reads the message again but never drafts a second time.
    await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(store.listPlans('japan')).toHaveLength(2);
    expect(store.listMessages('japan').filter((message) => message.action?.label === 'Review v2')).toHaveLength(1);
  });

  it('answers in the chat when the change cannot be drafted', async () => {
    await shareFirstPlan();
    await server.request('POST', '/api/trips/japan/plans/1/lock', { body: { date: '2027-06-18', locked: true } });
    await send('japan', 'ken', 'Friday with Nara and Fushimi Inari feels rushed for me.');
    await organizerIdle();
    expect(store.listPlans('japan')).toHaveLength(1);
    const answer = store.listMessages('japan').at(-1)!;
    expect(answer).toMatchObject({ authorId: 'fairvoyage', action: { label: 'Open v1', to: '/trips/japan/plan' } });
    expect(answer.text).toContain("Ken asked for a change to v1, but I couldn't draft one.");
  });

  it('ignores change-request wording while no plan is shared', async () => {
    await send('japan', 'ken', 'Friday feels rushed for me.');
    await organizerIdle();
    expect(store.listPlans('japan')).toHaveLength(0);
  });
});

describe('Sync now and batches', () => {
  it('is idempotent and respects dismissed wishes and deleted ideas', async () => {
    const japan = await bundle('japan');
    const foodWalk = japan.wishes.find((wish) => wish.label === 'Shibuya food walk')!;
    await server.request('PATCH', `/api/trips/japan/wishes/${foodWalk.id}`, { body: { status: 'dismissed' } });
    const screenshot = japan.ideas.find((idea) => !idea.readable)!;
    await server.request('DELETE', `/api/trips/japan/ideas/${screenshot.id}`);

    const first = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    const second = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(first.status).toBe(200);
    expect(second.body).toMatchObject({ newIdeas: 0, newWishes: 0, newConflicts: 0 });

    const after = await bundle('japan');
    expect(after.wishes.filter((wish) => wish.label === 'Shibuya food walk').map((wish) => wish.status)).toEqual(['dismissed']);
    expect(after.ideas.some((idea) => !idea.readable)).toBe(false);
    expect(after.lastSyncAt).toBe(second.body.lastSyncAt);
  });

  it('organizes messages one at a time per trip, in the order they arrived', async () => {
    const texts = ['Can we add a sushi lunch at Tsukiji?', 'My budget is $260 a night.', 'Ichiran is a must'];
    const messages = texts.map((text, index) => addMessage('japan', index === 1 ? 'sarah' : 'mia', text));
    const outcomes = await Promise.all(messages.map((message) => processMessage('japan', message.id)));
    expect(outcomes.map((outcome) => outcome.messageId)).toEqual(messages.map((message) => message.id));
    expect(outcomes.every((outcome) => outcome.status === 'done')).toBe(true);
    expect(messages.every((message) => store.getMessage('japan', message.id)!.organizer === 'done')).toBe(true);
    expect(organizedCount('japan')).toBe(3);
  });

  it('organizes an import batch with a single broadcast, or none when asked', async () => {
    const a = store.addMessage('japan', { authorId: 'mia', text: 'Can we add a sushi lunch at Tsukiji?', kind: 'text', source: 'import' });
    const b = store.addMessage('japan', { authorId: 'sarah', text: 'My budget is $260 a night.', kind: 'text', source: 'import' });
    const quiet = await organizeMessages('japan', [a.id, b.id], { broadcast: false });
    // Mia's message is a must-do wish and an idea; Sarah's is a budget wish.
    expect(quiet).toEqual({ wishes: 2, ideas: 1, conflicts: 0 });
    expect(organizedCount('japan')).toBe(0);
    expect(store.listIdeas('japan').find((idea) => idea.source.messageId === a.id)!.source.kind).toBe('import');

    const result = await syncAll('japan');
    expect(result).toMatchObject({ newIdeas: 0, newWishes: 0, newConflicts: 0 });
    expect(organizedCount('japan')).toBe(1);
  });

  it('never reads system lines or its own messages', async () => {
    const system = store.addMessage('japan', { authorId: 'system', text: 'My budget is $260 a night.', kind: 'system' });
    const own = store.addMessage('japan', { authorId: 'fairvoyage', text: 'Can we add a sushi lunch at Tsukiji?', kind: 'ai' });
    const outcomes = [await processMessage('japan', system.id), await processMessage('japan', own.id)];
    expect(outcomes.map((outcome) => outcome.status)).toEqual(['skipped', 'skipped']);
    expect(store.getMessage('japan', system.id)!.organizer).toBeUndefined();
  });
});
