import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlanDiff, PlanVersion, TripBundle } from '@fairvoyage/shared';
import { draftNextVersion, parseChangeRequest } from '../src/domain/changeRequest';
import { resolve } from '../src/domain/conflicts';
import { voteIdea } from '../src/domain/ideas';
import { createDraft, diffPlans, lockDay, sharePlan } from '../src/domain/plan';
import { updateWish } from '../src/domain/wishes';
import { store } from '../src/store';
import { organizerIdle, startTestServer, useDemoConfig, type TestServer } from './helpers';

const KEN = 'Friday with Nara and Fushimi Inari feels rushed for me.';

/** Steps 2–6 of the demo walk-through: Japan v1 drafted and shared. */
function sharedJapanV1(): PlanVersion {
  updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { status: 'confirmed' });
  voteIdea('japan', 'japan-i-teamlab-planets', 'alex', true);
  resolve('japan', 'c-budget-ryokan', 'c-budget-ryokan-s1', 'alex');
  resolve('japan', 'c-pace-nara', 'c-pace-nara-s1', 'alex');
  createDraft('japan', 'alex');
  return sharePlan('japan', 1, 'alex');
}

describe('changeRequest.parseChangeRequest (SPEC 7.6)', () => {
  beforeEach(async () => {
    useDemoConfig();
    await organizerIdle();
    store.reset();
  });

  it('finds the day by weekday, date, "day N" or item, and the intent', () => {
    const v1 = sharedJapanV1();
    expect(parseChangeRequest(KEN, v1)).toMatchObject({ intent: 'ease', dayIndex: 4 });
    expect(parseChangeRequest('Can we skip Kiyomizu-dera?', v1)).toMatchObject({ intent: 'drop', dayIndex: 5, itemIds: ['d6-i1'] });
    expect(parseChangeRequest('Move Senso-ji to Wednesday please', v1)).toMatchObject({ intent: 'move', dayIndex: 1, moveToIndex: 2 });
    expect(parseChangeRequest('Day 2 is too much', v1)).toMatchObject({ intent: 'ease', dayIndex: 1 });
    expect(parseChangeRequest('Jun 18 is exhausting', v1)).toMatchObject({ intent: 'ease', dayIndex: 4 });
    expect(parseChangeRequest('18 June feels slower would be nice', v1).dayIndex).toBe(4);
    expect(parseChangeRequest('Could we also add Nishiki on Friday?', v1)).toMatchObject({ intent: 'add', dayIndex: 4 });
    expect(parseChangeRequest('this all looks great', v1).dayIndex).toBeUndefined();
  });
});

describe('changeRequest.draftNextVersion: Ken eases Friday (SPEC 7.6)', () => {
  beforeEach(async () => {
    useDemoConfig();
    await organizerIdle();
    store.reset();
  });

  it('keeps Nara, moves Fushimi Inari to Saturday and drops Kiyomizu-dera', () => {
    const v1 = sharedJapanV1();
    const v2 = draftNextVersion('japan', v1, { by: 'ken', text: KEN });
    expect(v2).toMatchObject({ version: 2, status: 'draft', basedOn: 1, createdBy: 'fairvoyage', changeRequest: { by: 'ken', text: KEN } });
    expect(v2.summary).toBe('Nara stays, Fushimi Inari moves to Saturday.');

    const friday = v2.days[4]!;
    expect(friday).toMatchObject({ title: 'Nara, slow day + veggie lunch', change: 'Eased' });
    expect(friday.items.map((item) => item.title)).toEqual(['Nara deer park & Tōdai-ji', 'Vegetarian lunch in Naramachi']);
    const saturday = v2.days[5]!;
    expect(saturday).toMatchObject({ title: 'Fushimi Inari early · fly home', change: 'Moved' });
    expect(saturday.items.map((item) => item.title)).toEqual(['Fushimi Inari Taisha', 'Fly home']);
    expect(saturday.items.map((item) => item.id)).toEqual(['d6-i1', 'd6-i2']);
    expect(v2.days.slice(0, 4)).toEqual(v1.days.slice(0, 4));

    // Ken asked for the change, so his response to v1 says so.
    expect(store.requirePlan('japan', 1).approvals.ken).toBe('changeRequested');
  });

  it('produces a diff with badges, a note on what was dropped and updated per-member trade-offs', () => {
    const v1 = sharedJapanV1();
    const v2 = draftNextVersion('japan', v1, { by: 'ken', text: KEN });
    const diff = diffPlans(v1, v2);
    expect(diff.days.map((day) => day.change)).toEqual(['Same', 'Same', 'Same', 'Same', 'Eased', 'Moved']);
    expect(diff.notes).toEqual(['Kiyomizu-dera is dropped to free up Saturday.']);
    expect('fairnessDelta' in diff).toBe(false);
    expect(v1.fairness.perMember.ken!.givesUp.map((entry) => entry.label)).toContain('Easy transit');
    expect(v2.fairness.perMember.ken!.gets).toContain('Easy transit');
    expect(v2.fairness.perMember.alex).toEqual(v1.fairness.perMember.alex);
    expect(v2.fairness.perMember.mia).toEqual(v1.fairness.perMember.mia);
  });

  it('refuses locked days, unclear requests and must-do-only days', () => {
    const v1 = sharedJapanV1();
    lockDay('japan', 1, '2027-06-18', true);
    expect(() => draftNextVersion('japan', v1, { by: 'ken', text: KEN })).toThrowError(expect.objectContaining({ code: 'day_locked' }));
    lockDay('japan', 1, '2027-06-18', false);
    expect(() => draftNextVersion('japan', v1, { by: 'ken', text: 'hmm not sure' })).toThrowError(expect.objectContaining({ code: 'unclear_change' }));
    expect(() => draftNextVersion('japan', v1, { by: 'ken', text: 'Add the moon landing on Friday' })).toThrowError(
      expect.objectContaining({ code: 'unsupported_change' }),
    );
  });

  it('drops the item named in a "skip" request', () => {
    const v1 = sharedJapanV1();
    const v2 = draftNextVersion('japan', v1, { by: 'sarah', text: 'Can we skip Ueno Park on Tuesday?' });
    expect(v2.days[1]!.change).toBe('Dropped');
    expect(v2.days[1]!.items.some((item) => item.title === 'Ueno Park')).toBe(false);
    expect(v2.summary).toBe('Ueno Park is dropped from Tuesday.');
  });
});

describe('change requests from the chat and the API', () => {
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
  });

  it('Ken eases the Nara day in the chat: v2 is drafted and announced with "Review v2"', async () => {
    sharedJapanV1();
    const action = await server.request('POST', '/api/demo/japan/ken-eases-nara');
    expect(action.status).toBe(200);
    await organizerIdle();
    const japan = (await server.request<TripBundle>('GET', '/api/trips/japan')).body;
    const announcement = japan.messages.at(-1)!;
    expect(announcement.authorId).toBe('fairvoyage');
    expect(announcement.text).toBe('Ken asked to ease Friday. I drafted v2: Nara stays, Fushimi Inari moves to Saturday.');
    expect(announcement.action).toEqual({ label: 'Review v2', to: '/trips/japan/plan/compare/1/2' });
    expect(japan.currentPlanVersion).toBe(2);

    const diff = (await server.request<PlanDiff>('GET', '/api/trips/japan/plans/compare/1/2')).body;
    expect(diff.days.filter((day) => day.change !== 'Same').map((day) => day.change)).toEqual(['Eased', 'Moved']);

    // "Edit again": a reworded request on v1 replaces the v2 draft with v3.
    const again = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/1/change', {
      as: 'ken',
      body: { text: 'Friday feels rushed, could Fushimi Inari move to another day?' },
    });
    expect(again.status).toBe(201);
    expect(again.body.version).toBe(3);
    const plans = (await server.request<TripBundle>('GET', '/api/trips/japan')).body.plans;
    expect(plans.find((plan) => plan.version === 2)!.status).toBe('superseded');
    expect(plans.find((plan) => plan.version === 1)!.status).toBe('voting');

    const shared = await server.request<PlanVersion>('POST', '/api/trips/japan/plans/3/share');
    expect(shared.body.status).toBe('voting');
    const after = (await server.request<TripBundle>('GET', '/api/trips/japan')).body.plans;
    expect(after.find((plan) => plan.version === 1)!.status).toBe('superseded');
  });

  it('keeps a lone day trip when easing its day, respects date limits and refuses a move to a full day (Iberia)', async () => {
    await server.request('POST', '/api/trips/iberia/polls/p-where/vote', { body: { optionId: 'spain' } });
    await server.request('POST', '/api/demo/iberia/everyone-picks');
    await server.request('POST', '/api/trips/iberia/polls/p-where/pick', { body: { suggestionId: 'p-where-t1' } });
    const v1 = (await server.request<PlanVersion>('POST', '/api/trips/iberia/plans', { body: {} })).body;
    const monday = v1.days.findIndex((day) => day.title === 'Cádiz beach day');
    expect(monday).toBeGreaterThan(0);

    const eased = await server.request<PlanVersion>('POST', '/api/trips/iberia/plans/1/change', { body: { text: 'Can we make Monday easier?' } });
    expect(eased.status).toBe(201);
    const day = eased.body.days[monday]!;
    expect(day.change).toBe('Eased');
    expect(day.title).toMatch(/^Cádiz beach day, slow day/);
    expect(day.items.find((item) => item.title === 'Cádiz beach day')?.time).toBe('10:30');
    expect(eased.body.days.filter((entry) => entry.change).length).toBe(1);
    expect(eased.body.fairness.breaksHardLimit).toEqual([]);

    // A day trip takes the whole day: it can't squeeze into Sunday next to two other plans.
    const full = await server.request<{ code: string }>('POST', '/api/trips/iberia/plans/1/change', { body: { text: 'Move Cádiz beach day to Sunday' } });
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('nothing_to_change');
  });

  it('validates the request text', async () => {
    sharedJapanV1();
    const empty = await server.request<{ code: string }>('POST', '/api/trips/japan/plans/1/change', { body: { text: '  ' } });
    expect(empty.status).toBe(400);
    expect(empty.body.code).toBe('invalid_body');
    const badVersion = await server.request<{ code: string }>('POST', '/api/trips/japan/plans/one/change', { body: { text: 'Friday is a lot' } });
    expect(badVersion.body.code).toBe('invalid_version');
  });
});
