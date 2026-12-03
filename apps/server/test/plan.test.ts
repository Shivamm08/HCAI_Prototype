import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlanVersion, TripBundle } from '@fairvoyage/shared';
import { resolve } from '../src/domain/conflicts';
import { plansOn } from '../src/domain/fairness';
import { voteIdea } from '../src/domain/ideas';
import { createDraft, draft, respond, sharePlan } from '../src/domain/plan';
import { updateWish } from '../src/domain/wishes';
import { store } from '../src/store';
import { organizerIdle, startTestServer, useDemoConfig, type TestServer } from './helpers';

/** The demo walk-through up to "All sorted. Draft the plan?" (SPEC 12, steps 2–5). */
function sortOutJapan(): void {
  updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { status: 'confirmed' });
  voteIdea('japan', 'japan-i-teamlab-planets', 'alex', true);
  resolve('japan', 'c-budget-ryokan', 'c-budget-ryokan-s1', 'alex');
  resolve('japan', 'c-pace-nara', 'c-pace-nara-s1', 'alex');
}

describe('plan.draft: the Japan plan with both #1 suggestions accepted (SPEC 7.5)', () => {
  beforeEach(async () => {
    useDemoConfig();
    await organizerIdle();
    store.reset();
    sortOutJapan();
  });

  it('has the day shape of the SPEC table', () => {
    const plan = draft(store.requireTripState('japan'));
    expect(plan.title).toBe('Balanced Split-Stay');
    expect(plan.days.map((day) => [day.date, day.city])).toEqual([
      ['2027-06-14', 'Tokyo'],
      ['2027-06-15', 'Tokyo'],
      ['2027-06-16', 'Tokyo'],
      ['2027-06-17', 'Kyoto'],
      ['2027-06-18', 'Kyoto'],
      ['2027-06-19', 'Kyoto'],
    ]);
    const titles = plan.days.map((day) => day.title);
    expect(titles[0]).toBe('Arrive · Shinjuku evening');
    expect(titles[1]).toBe('Asakusa & Ueno');
    expect(titles[2]).toMatch(/^Shibuya food walk & teamLab/);
    expect(titles[3]).toBe('Shinkansen · Ryokan check-in');
    expect(titles[4]).toBe('Nara + Fushimi Inari');
    expect(titles[5]).toBe('Kiyomizu-dera · fly home');

    const thursday = plan.days[3]!.items.map((item) => item.title);
    expect(thursday).toEqual(expect.arrayContaining(['Shinkansen to Kyoto', 'Nishiki Market', 'Shojin ryori dinner']));
  });

  it('scores about 85–92% and names the lowest member', () => {
    const { fairness } = draft(store.requireTripState('japan'));
    expect(fairness.group).toBeGreaterThanOrEqual(85);
    expect(fairness.group).toBeLessThanOrEqual(92);
    expect(fairness.lowest.memberId).toBe('ken');
    expect(fairness.perMember.ken!.givesUp[0]!.reason).toMatch(/Friday is a long day/);
    expect(fairness.breaksHardLimit).toEqual([]);
  });

  it('follows the accepted compromises, the strictest pace and the vegetarian diet', () => {
    const plan = draft(store.requireTripState('japan'));
    const items = plan.days.flatMap((day) => day.items);
    const stays = items.filter((item) => item.kind === 'stay');
    expect(stays.map((item) => [item.title, item.sub])).toEqual([
      ['Tokyo hotel', '3 nights · $125/night'],
      ['Mid-range ryokan, Kyoto', '2 nights · $175/night'],
    ]);
    expect(stays.every((item) => item.solvedBy?.includes('c-budget-ryokan') && item.booking?.status === 'todo')).toBe(true);
    const nara = items.find((item) => item.title.startsWith('Nara deer park'))!;
    expect(nara.solvedBy).toEqual(['c-pace-nara']);
    expect(nara.city).toBe('Nara');

    // Ken's hard limit: at most 2 sights or activities a day (food does not count).
    for (const day of plan.days) expect(plansOn(day).length).toBeLessThanOrEqual(2);

    // Ichiran is flagged for Mia, who gets a vegetarian alternative at the same time.
    const ichiran = items.find((item) => item.title === 'Ichiran Shibuya')!;
    expect(ichiran.participants).toEqual(['alex', 'sarah', 'ken']);
    const alternative = items.find((item) => item.participants?.join() === 'mia' && item.kind === 'food')!;
    expect(alternative.time).toBe(ichiran.time);

    // FairVoyage's own suggestions are marked, with estimated prices only.
    const templates = items.filter((item) => item.source === 'template' && item.price);
    expect(templates.length).toBeGreaterThan(0);
    expect(templates.every((item) => item.price!.status === 'estimated')).toBe(true);
    // Item ids are stable: "d<day>-i<n>".
    expect(plan.days[3]!.items.map((item) => item.id)).toEqual(plan.days[3]!.items.map((_, index) => `d4-i${index + 1}`));
  });

  it('is deterministic and keeps locked days unchanged', () => {
    const state = store.requireTripState('japan');
    expect(draft(state)).toEqual(draft(state));

    const v1 = createDraft('japan', 'alex');
    const tuesday = structuredClone(v1.days[1]!);
    tuesday.items.push({ id: 'd2-i9', kind: 'free', title: 'Karaoke', links: [], source: 'template', time: '21:00' });
    v1.days[1] = { ...tuesday, locked: true };
    const next = draft(state, { basedOn: v1, lockedDays: ['2027-06-15'] });
    expect(next.days[1]).toEqual({ ...tuesday, locked: true });
  });
});

describe('plan versions over the API (SPEC 3.7)', () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startTestServer();
  });
  afterAll(async () => {
    await server.close();
  });
  beforeEach(async () => {
    await organizerIdle();
    store.reset();
    sortOutJapan();
  });

  const bundle = async (tripId: string, as = 'alex') => (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;

  it('shares v1 in the chat, collects approvals and announces the agreement', async () => {
    const v1 = (await server.request<PlanVersion>('POST', '/api/trips/japan/plans', { body: {} })).body;
    expect(v1.status).toBe('draft');
    const shared = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/share');
    expect(shared.body.status).toBe('voting');
    const message = (await bundle('japan')).messages.at(-1)!;
    expect(message.text).toBe(`Alex shared Plan v1 · Balanced Split-Stay · ${v1.fairness.group}% fair`);
    expect(message.action).toEqual({ label: 'Open plan', to: '/trips/japan/plan' });
    expect((await bundle('japan')).trip.stage).toBe('voting');

    for (const member of ['sarah', 'ken']) {
      await server.request('POST', '/api/trips/japan/plans/1/respond', { as: member, body: { response: 'approved' } });
    }
    await server.request('POST', '/api/trips/japan/plans/1/respond', { as: 'mia', body: { response: 'canLiveWith' } });
    const last = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/respond', { body: { response: 'approved' } });
    expect(last.body.status).toBe('approved');
    const agreed = await bundle('japan');
    expect(agreed.trip.stage).toBe('agreed');
    expect(agreed.messages.at(-1)).toMatchObject({ text: 'Everyone agreed on v1 🎉', action: { label: 'Open final plan', to: '/trips/japan/plan' } });

    // "Undo my response" right after the last approval reopens the vote and takes the message back.
    const undone = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/respond', { body: { response: 'pending' } });
    expect(undone.body.status).toBe('voting');
    expect(undone.body.approvals.alex).toBe('pending');
    expect((await bundle('japan')).messages.some((item) => item.text === 'Everyone agreed on v1 🎉')).toBe(false);
  });

  it('only lets people respond while a version is up for approval', async () => {
    await server.request('POST', '/api/trips/japan/plans', { body: {} });
    const early = await server.request<{ code: string }>('POST', '/api/trips/japan/plans/1/respond', { body: { response: 'approved' } });
    expect(early.status).toBe(409);
    expect(early.body.code).toBe('not_voting');
  });

  it('protects deal-breakers: a broken hard limit needs "I accept this" before approving', async () => {
    updateWish('japan', 'japan-w-alex-budget', 'alex', { value: { money: { amount: 120, currency: 'USD', per: 'night' } } });
    const v1 = (await server.request<PlanVersion>('POST', '/api/trips/japan/plans', { body: {} })).body;
    expect(v1.fairness.breaksHardLimit).toEqual([{ memberId: 'alex', wishId: 'japan-w-alex-budget' }]);
    await server.request('POST', '/api/trips/japan/plans/1/share');

    const refused = await server.request<{ code: string }>('POST', '/api/trips/japan/plans/1/respond', { body: { response: 'approved' } });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('limit_not_accepted');
    const notMine = await server.request<{ code: string }>('POST', '/api/trips/japan/plans/1/accept', { as: 'sarah', body: { accepted: true } });
    expect(notMine.body.code).toBe('no_broken_limit');

    const accepted = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/accept', { body: { accepted: true } });
    expect(accepted.body.fairness.breaksHardLimit[0]!.acceptedAt).toBeTruthy();
    const approved = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/respond', { body: { response: 'approved' } });
    expect(approved.body.approvals.alex).toBe('approved');

    // Taking the acceptance back also takes back the approval that depended on it.
    const withdrawn = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/accept', { body: { accepted: false } });
    expect(withdrawn.body.approvals.alex).toBe('pending');
  });

  it('keeps booking tasks on stays and transit, and reopens a final plan as a new draft', async () => {
    const v1 = createDraft('japan', 'alex');
    sharePlan('japan', 1, 'alex');
    for (const member of ['alex', 'sarah', 'ken', 'mia']) respond('japan', 1, member, 'approved');
    const ryokan = v1.days.flatMap((day) => day.items).find((item) => item.title.startsWith('Mid-range ryokan'))!;
    const booked = await server.request<PlanVersion>('PATCH', `/api/trips/japan/plans/1/items/${ryokan.id}/booking`, {
      body: { assigneeId: 'sarah', status: 'booked', confirmationUrl: 'https://www.booking.com/confirmation/123' },
    });
    expect(booked.status).toBe(200);
    expect(booked.body.days.flatMap((day) => day.items).find((item) => item.id === ryokan.id)!.booking).toEqual({
      assigneeId: 'sarah',
      status: 'booked',
      confirmationUrl: 'https://www.booking.com/confirmation/123',
    });
    const sight = v1.days[1]!.items.find((item) => item.kind === 'sight')!;
    const notBookable = await server.request<{ code: string }>('PATCH', `/api/trips/japan/plans/1/items/${sight.id}/booking`, { body: { status: 'booked' } });
    expect(notBookable.body.code).toBe('not_bookable');
    const stranger = await server.request<{ code: string }>('PATCH', `/api/trips/japan/plans/1/items/${ryokan.id}/booking`, { body: { assigneeId: 'tom' } });
    expect(stranger.status).toBe(400);
    const badLink = await server.request('PATCH', `/api/trips/japan/plans/1/items/${ryokan.id}/booking`, { body: { confirmationUrl: 'javascript:alert(1)' } });
    expect(badLink.status).toBe(400);

    const reopened = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/restore');
    expect(reopened.body).toMatchObject({ version: 2, status: 'draft', basedOn: 1 });
    expect((await bundle('japan')).messages.at(-1)!.text).toBe('Alex reopened the plan. v2 is a new draft based on the final v1.');
  });
});

describe('plan.draft after the Iberia tie-breaker (SPEC 6.3)', () => {
  it('follows the decided compromise: Seville then Lisbon, hostels for Jonas, Priya joins on Jul 12', async () => {
    const server = await startTestServer();
    try {
      await server.request('POST', '/api/trips/iberia/polls/p-where/vote', { body: { optionId: 'spain' } });
      await server.request('POST', '/api/demo/iberia/everyone-picks');
      await server.request('POST', '/api/trips/iberia/polls/p-where/pick', { body: { suggestionId: 'p-where-t1' } });
      const early = await server.request<PlanVersion>('POST', '/api/trips/iberia/plans', { body: {} });
      expect(early.status).toBe(201);
      const plan = early.body;
      expect(plan.title).toBe('Seville → Lisbon');
      expect([...new Set(plan.days.map((day) => day.city))]).toEqual(['Seville', 'Lisbon']);
      const items = plan.days.flatMap((day) => day.items);
      const hostels = items.filter((item) => item.kind === 'stay' && item.participants?.join() === 'jonas');
      expect(hostels.map((item) => item.title)).toEqual(['Hostel in Seville', 'Hostel in Lisbon']);
      expect(items.find((item) => item.title === 'Priya joins in Seville')?.participants).toEqual(['priya']);
      expect(items.some((item) => /Cádiz/.test(item.title) && item.city === 'Cádiz')).toBe(true);
      expect(plan.fairness.breaksHardLimit).toEqual([]);
      expect(plan.fairness.perMember.jonas!.gets).toContain('€400 all-in');
    } finally {
      await server.close();
    }
  });
});
