import type { Conflict, ImportResult, Message, PlanDiff, PlanVersion, PollView, SyncResult, TripBundle, TripSummary } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { organizerIdle, startTestServer, type TestServer } from './helpers';

// End-to-end checks of the HTTP API with the seeded demo (Demo AI mode).

let server: TestServer;

beforeEach(async () => {
  server = await startTestServer();
});

afterEach(async () => {
  await server.close();
});

const bundle = async (tripId: string, as = 'alex'): Promise<TripBundle> =>
  (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;

describe('basics', () => {
  it('answers /api/health', async () => {
    const { status, body } = await server.request('GET', '/api/health');
    expect(status).toBe(200);
    expect(body).toEqual({ ok: true });
  });

  it('lists the persona’s trips with status chips and unread counts', async () => {
    const { body } = await server.request<TripSummary[]>('GET', '/api/trips');
    expect(body.map((summary) => summary.trip.id)).toEqual(['japan', 'iberia', 'lisbon']);
    const [japan, iberia, lisbon] = body;
    expect(japan!.chips).toContainEqual({ label: '2 to sort out', tone: 'amber' });
    expect(japan!.unread).toBe(5);
    expect(iberia!.chips).toContainEqual({ label: 'Vote open', tone: 'primary' });
    expect(lisbon!.chips).toContainEqual({ label: 'All agreed', tone: 'green' });

    const asPriya = await server.request<TripSummary[]>('GET', '/api/trips', { as: 'priya' });
    expect(asPriya.body.map((summary) => summary.trip.id)).toEqual(['iberia']);
  });

  it('rejects unknown personas, non-members and unknown endpoints with JSON errors', async () => {
    const unknown = await server.request('GET', '/api/trips', { as: 'nobody' });
    expect(unknown.status).toBe(400);
    expect(unknown.body).toMatchObject({ code: 'unknown_member' });

    const notMember = await server.request('GET', '/api/trips/japan', { as: 'priya' });
    expect(notMember.status).toBe(403);
    expect(notMember.body).toMatchObject({ code: 'not_member' });

    const missing = await server.request('GET', '/api/nothing-here');
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ code: 'no_endpoint' });

    const badBody = await server.request('POST', '/api/trips/japan/messages', { body: { text: '' } });
    expect(badBody.status).toBe(400);
    expect(badBody.body).toMatchObject({ code: 'invalid_body' });
  });

  it('returns the Japan bundle with the stage, digest and conflicts', async () => {
    const japan = await bundle('japan');
    expect(japan.trip.stage).toBe('sorting');
    expect(japan.messages).toHaveLength(13);
    expect(japan.wishes).toHaveLength(9);
    expect(japan.ideas).toHaveLength(10);
    expect(japan.conflicts.map((item) => item.id)).toEqual(['c-budget-ryokan', 'c-pace-nara']);
    expect(japan.conflicts[0]!.facts[1]).toEqual({ value: '$150', label: 'Your max / night', ownerId: 'alex' });
    expect(japan.digest.items.map((item) => item.label)).toEqual(['5 messages', '3 new ideas', '1 wish to confirm', '1 new conflict']);
  });
});

describe('chat and organizer', () => {
  it('turns a new message into an idea and chips', async () => {
    const sent = await server.request<Message>('POST', '/api/trips/japan/messages', { body: { text: 'Can we add a sushi lunch at Tsukiji?' } });
    expect(sent.status).toBe(201);
    await organizerIdle();
    const japan = await bundle('japan');
    const message = japan.messages.find((item) => item.id === sent.body.id)!;
    const idea = japan.ideas.find((item) => item.title === 'Sushi lunch at Tsukiji');
    expect(idea).toMatchObject({ category: 'food', city: 'Tokyo', sharedBy: 'alex', status: 'new' });
    expect(idea!.source).toMatchObject({ kind: 'chat', messageId: sent.body.id, quote: 'sushi lunch at Tsukiji' });
    expect(message.chips).toContainEqual({ kind: 'idea', refId: idea!.id, label: 'Sushi lunch at Tsukiji' });
    const wish = japan.wishes.find((item) => item.source.messageId === sent.body.id)!;
    expect(wish).toMatchObject({ memberId: 'alex', type: 'mustDo', status: 'suggested' });
    expect(message.chips).toContainEqual({ kind: 'wish', refId: wish.id, label: 'Sushi lunch at Tsukiji' });
  });

  it('captures a budget as a suggested wish that only its owner can confirm', async () => {
    const sent = await server.request<Message>('POST', '/api/trips/japan/messages', { as: 'ken', body: { text: 'For me, no more than $120 a night please.' } });
    await organizerIdle();
    const japan = await bundle('japan', 'ken');
    const wish = japan.wishes.find((item) => item.source.messageId === sent.body.id)!;
    expect(wish).toMatchObject({ memberId: 'ken', type: 'budget', status: 'suggested', label: '$120/night max', certainty: 'extracted' });
    expect(wish.value?.money).toEqual({ amount: 120, currency: 'USD', per: 'night' });

    const confirmed = await server.request('PATCH', `/api/trips/japan/wishes/${wish.id}`, { as: 'ken', body: { status: 'confirmed' } });
    expect(confirmed.status).toBe(200);
  });

  it('keeps "Sync now" idempotent on the seeded chat', async () => {
    const first = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ newIdeas: 0, newWishes: 0, newConflicts: 0 });
    const iberia = await server.request<SyncResult>('POST', '/api/trips/iberia/sync');
    expect(iberia.body).toMatchObject({ newIdeas: 0, newConflicts: 0 });
    const lisbon = await server.request<SyncResult>('POST', '/api/trips/lisbon/sync');
    expect(lisbon.body).toMatchObject({ newIdeas: 0, newConflicts: 0 });
    expect((await bundle('lisbon')).plans).toHaveLength(2);
  });
});

describe('Japan: decide, plan, change, approve', () => {
  it('runs the main demo flow end to end', async () => {
    const resolve = (cid: string, suggestionId: string) =>
      server.request<Conflict>('POST', `/api/trips/japan/conflicts/${cid}/resolve`, { body: { suggestionId } });
    expect((await resolve('c-budget-ryokan', 'c-budget-ryokan-s1')).body.status).toBe('resolved');
    expect((await server.request<Conflict>('POST', '/api/trips/japan/conflicts/c-budget-ryokan/undo')).body.status).toBe('open');
    await resolve('c-budget-ryokan', 'c-budget-ryokan-s1');
    await resolve('c-pace-nara', 'c-pace-nara-s1');

    const more = await server.request<Conflict>('POST', '/api/trips/japan/conflicts/c-pace-nara/more');
    expect(more.body.suggestions).toHaveLength(4);

    const draft = await server.request<PlanVersion>('POST', '/api/trips/japan/plans', { body: {} });
    expect(draft.status).toBe(201);
    expect(draft.body).toMatchObject({ version: 1, status: 'draft', title: 'Balanced Split-Stay' });
    expect(draft.body.days.map((day) => day.date)).toEqual(['2027-06-14', '2027-06-15', '2027-06-16', '2027-06-17', '2027-06-18', '2027-06-19']);
    expect(draft.body.days.map((day) => day.city)).toEqual(['Tokyo', 'Tokyo', 'Tokyo', 'Kyoto', 'Kyoto', 'Kyoto']);
    expect(draft.body.days[4]!.title).toBe('Nara + Fushimi Inari');
    expect(draft.body.fairness.group).toBeGreaterThanOrEqual(70);

    const shared = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/share');
    expect(shared.body.status).toBe('voting');

    const actions = await server.request<{ id: string; enabled: boolean }[]>('GET', '/api/demo/japan/actions');
    expect(actions.body.find((action) => action.id === 'ken-eases-nara')?.enabled).toBe(true);
    const eased = await server.request('POST', '/api/demo/japan/ken-eases-nara');
    expect(eased.status).toBe(200);

    const japan = await bundle('japan');
    const v2 = japan.plans.find((plan) => plan.version === 2)!;
    expect(v2).toMatchObject({ status: 'draft', basedOn: 1, changeRequest: { by: 'ken' } });
    const announcement = japan.messages.filter((message) => message.kind === 'ai').at(-1)!;
    expect(announcement.text).toMatch(/^Ken asked to ease Friday\. I drafted v2: /);
    expect(announcement.action).toEqual({ label: 'Review v2', to: '/trips/japan/plan/compare/1/2' });

    const diff = await server.request<PlanDiff>('GET', '/api/trips/japan/plans/compare/1/2');
    const changes = Object.fromEntries(diff.body.days.map((day) => [day.date, day.change]));
    expect(changes['2027-06-18']).toBe('Eased');
    expect(changes['2027-06-19']).toBe('Moved');

    await server.request('POST', '/api/trips/japan/plans/2/share');
    await server.request('POST', '/api/demo/japan/others-approve');
    const approved = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/2/respond', { body: { response: 'approved' } });
    expect(approved.body.status).toBe('approved');
    expect((await bundle('japan')).trip.stage).toBe('agreed');

    const stay = approved.body.days.flatMap((day) => day.items).find((item) => item.kind === 'stay')!;
    const booked = await server.request<PlanVersion>('PATCH', `/api/trips/japan/plans/2/items/${stay.id}/booking`, {
      body: { assigneeId: 'sarah', status: 'booked' },
    });
    expect(booked.body.days.flatMap((day) => day.items).find((item) => item.id === stay.id)?.booking).toMatchObject({ assigneeId: 'sarah', status: 'booked' });

    const ics = await fetch(`${server.url}/api/trips/japan/plans/2/ics`);
    expect(ics.headers.get('content-type')).toContain('text/calendar');
    const calendar = await ics.text();
    expect(calendar.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(calendar).toContain('BEGIN:VEVENT');
    expect(calendar.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
  });
});

describe('Iberia: tie-breaker', () => {
  it('decides on Seville → Lisbon after the compromise round', async () => {
    await server.request('POST', '/api/trips/iberia/polls/p-where/vote', { body: { optionId: 'spain' } });
    const picks = await server.request('POST', '/api/demo/iberia/everyone-picks');
    expect(picks.status).toBe(200);
    const tied = (await bundle('iberia')).polls[0]!;
    expect(tied.tieBreaker?.picks).toEqual({ tom: 'p-where-t1', jonas: 'p-where-t1', priya: 'p-where-t2' });

    const decided = await server.request<PollView>('POST', '/api/trips/iberia/polls/p-where/pick', { body: { suggestionId: 'p-where-t1' } });
    expect(decided.body.status).toBe('decided');
    const iberia = await bundle('iberia');
    expect(iberia.trip.destinations).toEqual(['Seville', 'Lisbon']);
    expect(iberia.trip.destinationUndecided).toBe(false);

    const draft = await server.request<PlanVersion>('POST', '/api/trips/iberia/plans', { body: {} });
    expect(draft.body.title).toBe('Seville → Lisbon');
    expect(draft.body.days.map((day) => day.city)).toEqual(['Seville', 'Seville', 'Seville', 'Lisbon', 'Lisbon', 'Lisbon', 'Lisbon']);
  });

  it('decides directly when there is a winner', async () => {
    const vote = await server.request<PollView>('POST', '/api/trips/iberia/polls/p-where/vote', { body: { optionId: 'portugal' } });
    expect(vote.body.status).toBe('decided');
    expect(vote.body.decidedOptionId).toBe('portugal');
    expect((await bundle('iberia')).trip.destinations).toEqual(['Porto', 'Lisbon']);
  });
});

describe('the remaining endpoints', () => {
  it('profile, data export and deleting my trip data', async () => {
    const profile = await server.request<{ diet: string; permissions: { aiProcessing: boolean } }>('GET', '/api/profile', { as: 'mia' });
    expect(profile.body.diet).toBe('vegetarian');
    const patched = await server.request<{ permissions: { aiProcessing: boolean; chat: boolean } }>('PATCH', '/api/profile', {
      as: 'mia',
      body: { permissions: { aiProcessing: false } },
    });
    expect(patched.body.permissions).toMatchObject({ aiProcessing: false, chat: true });
    const rejected = await server.request('PATCH', '/api/profile', { as: 'mia', body: { gender: 'x' } });
    expect(rejected.status).toBe(400);

    // With AI processing off, Mia's messages are not read by the organizer.
    const sent = await server.request<Message>('POST', '/api/trips/japan/messages', { as: 'mia', body: { text: 'My max is $90 a night' } });
    await organizerIdle();
    expect((await bundle('japan', 'mia')).wishes.some((wish) => wish.source.messageId === sent.body.id)).toBe(false);

    const exported = await server.request<{ member: { id: string }; trips: { tripId: string; wishes: unknown[] }[] }>('GET', '/api/profile/export', { as: 'mia' });
    expect(exported.headers.get('content-disposition')).toContain('fairvoyage-mia-data.json');
    expect(exported.body.member.id).toBe('mia');
    expect(exported.body.trips.map((trip) => trip.tripId).sort()).toEqual(['japan', 'lisbon']);

    const deleted = await server.request<{ ok: boolean; removed: number }>('DELETE', '/api/profile/trip-data/japan', { as: 'mia' });
    expect(deleted.body).toEqual({ ok: true, removed: 2 });
    const japan = await bundle('japan', 'mia');
    expect(japan.wishes.some((wish) => wish.memberId === 'mia')).toBe(false);
    expect(japan.conflicts.map((item) => item.id)).toEqual(['c-budget-ryokan']);
  });

  it('ideas: add, edit (verified), vote, skip', async () => {
    const added = await server.request<{ id: string; category: string; links: { kind: string }[] }>('POST', '/api/trips/japan/ideas', {
      body: { text: 'https://www.booking.com/hotel/jp/fv-demo-kyoto-inn.html' },
    });
    expect(added.status).toBe(201);
    expect(added.body.category).toBe('stay');

    const edited = await server.request<{ price: { status: string; verifiedBy: string } }>('PATCH', '/api/trips/japan/ideas/japan-i-teamlab-planets', {
      body: { price: { amount: 30, currency: 'USD', per: 'person' }, status: 'shortlisted' },
    });
    expect(edited.body.price).toMatchObject({ status: 'verified', verifiedBy: 'alex' });

    const voted = await server.request<{ votes: string[] }>('POST', '/api/trips/japan/ideas/japan-i-teamlab-planets/vote', { body: { on: true } });
    expect(voted.body.votes).toEqual(['ken', 'alex']);

    const skipped = await server.request('DELETE', '/api/trips/japan/ideas/japan-i-img-2041');
    expect(skipped.body).toEqual({ ok: true });
    const sync = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(sync.body.newIdeas).toBe(0);
    expect((await bundle('japan')).ideas.some((idea) => idea.id === 'japan-i-img-2041' || !idea.readable)).toBe(false);
  });

  it('conflicts: keep flagged and unflag; polls: ask the group', async () => {
    expect((await server.request<Conflict>('POST', '/api/trips/japan/conflicts/c-pace-nara/flag')).body.status).toBe('flagged');
    expect((await server.request<Conflict>('POST', '/api/trips/japan/conflicts/c-pace-nara/unflag')).body.status).toBe('open');

    const poll = await server.request<PollView>('POST', '/api/trips/japan/polls', {
      body: { question: 'Ramen or sushi on day 1?', options: ['Ramen', { label: 'Sushi', description: 'Tsukiji' }] },
    });
    expect(poll.status).toBe(201);
    expect(poll.body).toMatchObject({ blind: true, status: 'open', votedMemberIds: [] });
    expect(poll.body.options.map((option) => option.id)).toEqual(['ramen', 'sushi']);
  });

  it('plans: lock a day and restore an older version', async () => {
    const v1 = (await server.request<PlanVersion>('POST', '/api/trips/japan/plans', { body: {} })).body;
    const locked = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/lock', { body: { date: '2027-06-15', locked: true } });
    expect(locked.body.days[1]!.locked).toBe(true);
    const restored = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/restore');
    expect(restored.status).toBe(201);
    expect(restored.body).toMatchObject({ version: 2, basedOn: 1, status: 'draft' });
    expect(restored.body.days.map((day) => day.title)).toEqual(v1.days.map((day) => day.title));
    expect((await bundle('japan')).plans.find((plan) => plan.version === 1)?.status).toBe('superseded');
  });

  it('marks a trip as read and explains a missing sample file', async () => {
    const read = await server.request('POST', '/api/trips/japan/read');
    expect(read.body).toEqual({ ok: true });
    expect((await bundle('japan')).digest.newMessages).toBe(0);
    const sample = await server.request('GET', '/api/samples/whatsapp');
    expect([200, 404]).toContain(sample.status);
  });
});

describe('new trips', () => {
  it('creates a blank trip with new members', async () => {
    const created = await server.request<{ id: string; memberIds: string[] }>('POST', '/api/trips', {
      body: { name: 'Ski weekend', destinations: ['Zermatt'], dateWindow: { from: '2027-01-15', to: '2027-01-17' }, memberNames: ['Sarah', 'Lena'], start: 'blank' },
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe('ski-weekend');
    expect(created.body.memberIds).toEqual(['alex', 'sarah', 'lena']);
    const trip = await bundle('ski-weekend');
    expect(trip.messages[0]!.text).toBe('Alex created Ski weekend · Zermatt · Jan 15–17 · 3 members');
  });

  it('imports a WhatsApp export and organizes it in one go', async () => {
    const text = [
      '[14.06.27, 10:12:33] Anna: ‎Messages and calls are end-to-end encrypted.',
      '[14.06.27, 10:13:01] Anna: Guesthouse for Reykjavik https://www.booking.com/hotel/is/fv-demo-guesthouse.html',
      '[14.06.27, 10:14:10] Ben: My budget is €140 a night, max',
      '[14.06.27, 10:15:00] Ben: ‎image omitted',
      '[14.06.27, 10:16:45] Chris: Can we do the Blue Lagoon?',
      'Tickets sell out fast',
    ].join('\n');
    const parsed = await server.request<{ authors: string[]; messageCount: number }>('POST', '/api/trips/import/parse', { body: { text } });
    expect(parsed.body).toMatchObject({ authors: ['Anna', 'Ben', 'Chris'], messageCount: 4 });

    const imported = await server.request<ImportResult>('POST', '/api/trips/import', {
      body: { name: 'Iceland Road Trip', destinations: ['Reykjavik'], text, mapping: { Anna: { newName: 'Anna' }, Ben: { newName: 'Ben' } } },
    });
    expect(imported.status).toBe(201);
    expect(imported.body.trip.source).toBe('whatsapp-import');
    expect(imported.body.organized.ideas).toBeGreaterThanOrEqual(2);
    const trip = await bundle(imported.body.trip.id);
    expect(trip.ideas.some((idea) => !idea.readable)).toBe(true);
    expect(trip.messages.some((message) => message.text.includes('Tickets sell out fast'))).toBe(true);
    expect(trip.members.map((member) => member.name)).toEqual(['Alex', 'Anna', 'Ben', 'Chris']);
  });
});

describe('hardening', () => {
  it('sends basic security headers', async () => {
    const { headers } = await server.request('GET', '/api/health');
    expect(headers.get('x-content-type-options')).toBe('nosniff');
    expect(headers.get('x-frame-options')).toBe('DENY');
    expect(headers.get('referrer-policy')).toBe('same-origin');
  });

  it('refuses changes sent by a page on another site, but not by the app itself or by scripts', async () => {
    const reset = (site?: string) =>
      fetch(`${server.url}/api/admin/reset`, { method: 'POST', headers: site ? { 'sec-fetch-site': site } : {} });
    const crossSite = await reset('cross-site');
    expect(crossSite.status).toBe(403);
    expect(await crossSite.json()).toMatchObject({ code: 'cross_site' });
    expect((await reset('same-site')).status).toBe(403);
    expect((await reset('same-origin')).status).toBe(200);
    expect((await reset()).status).toBe(200);
    // Reading is fine from anywhere.
    const read = await fetch(`${server.url}/api/health`, { headers: { 'sec-fetch-site': 'cross-site' } });
    expect(read.status).toBe(200);
  });

  it('only suggests more options to people who have AI processing on', async () => {
    await server.request('PATCH', '/api/profile', { body: { permissions: { aiProcessing: false } } });
    const off = await server.request('POST', '/api/trips/japan/conflicts/c-budget-ryokan/more');
    expect(off.status).toBe(409);
    expect(off.body).toMatchObject({ code: 'ai_off' });
    expect((await server.request('POST', '/api/trips/japan/conflicts/c-budget-ryokan/more', { as: 'sarah' })).status).toBe(200);
  });
});
