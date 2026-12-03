import type { Conflict, Suggestion, TripBundle, Wish } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  QUIET_UNDO_MS,
  budgetFit,
  costFromText,
  detect,
  moreSuggestions,
  recheck,
  resolve,
  toSuggestion,
  undo,
} from '../src/domain/conflicts';
import { createPoll } from '../src/domain/polls';
import { store } from '../src/store';
import { startTestServer, useDemoConfig, type TestServer } from './helpers';

// Conflict detection (SPEC 7.2) and the Accept / Suggest another / Keep flagged
// flow of SPEC 3.6, with the chat messages that tell people who only read the chat.

const japan = () => store.requireTripState('japan');
const iberia = () => store.requireTripState('iberia');
const wishOf = (tripId: string, id: string): Wish => store.requireWish(tripId, id);
const later = (ms: number) => store.setClock(() => new Date(Date.now() + ms));

beforeEach(async () => {
  useDemoConfig();
  store.reset();
  store.setClock(() => new Date());
});

afterEach(() => {
  store.setClock(() => new Date());
});

describe('detect (SPEC 7.2)', () => {
  it('reproduces both seeded Japan conflicts with stable ids, titles, members and facts', () => {
    const seeded = japan().conflicts.map(({ id, kind, title, memberIds, wishIds, facts }) => ({ id, kind, title, memberIds, wishIds, facts }));
    expect(detect(japan())).toEqual(seeded);
    expect(detect(japan()).map((item) => item.title)).toEqual(['Budget vs. Ryokan', 'Pace vs. Nara day']);
  });

  it('finds nothing in the Iberia and Lisbon seeds', () => {
    expect(detect(iberia())).toEqual([]);
    expect(detect(store.requireTripState('lisbon'))).toEqual([]);
  });

  it('only counts confirmed wishes of current members', () => {
    store.updateWish('japan', 'japan-w-alex-budget', { status: 'suggested' });
    store.updateWish('japan', 'japan-w-ken-pace', { status: 'dismissed' });
    expect(detect(japan())).toEqual([]);

    store.updateWish('japan', 'japan-w-alex-budget', { status: 'confirmed' });
    store.updateTrip('japan', { memberIds: ['sarah', 'ken', 'mia'] });
    expect(detect(japan()).map((item) => item.id)).toEqual([]);
  });

  describe('budget vs. stay', () => {
    it('needs a per-night price above a hard per-night budget, in the same currency', () => {
      store.updateWish('japan', 'japan-w-alex-budget', { value: { money: { amount: 250, currency: 'USD', per: 'night' } } });
      expect(detect(japan()).map((item) => item.id)).not.toContain('c-budget-ryokan');

      store.updateWish('japan', 'japan-w-alex-budget', { value: { money: { amount: 150, currency: 'EUR', per: 'night' } } });
      expect(detect(japan()).map((item) => item.id)).not.toContain('c-budget-ryokan');

      store.updateWish('japan', 'japan-w-alex-budget', { value: { money: { amount: 150, currency: 'USD', per: 'night' } }, strength: 'soft' });
      expect(detect(japan()).map((item) => item.id)).not.toContain('c-budget-ryokan');
    });

    it('ignores dropped and unreadable stays', () => {
      store.updateIdea('japan', 'japan-i-gion-ryokan', { status: 'dropped' });
      expect(detect(japan()).map((item) => item.id)).toEqual(['c-pace-nara']);
      store.updateIdea('japan', 'japan-i-gion-ryokan', { status: 'shortlisted', readable: false });
      expect(detect(japan()).map((item) => item.id)).toEqual(['c-pace-nara']);
    });

    it('puts everyone over budget in one conflict per stay and shows the lowest limit', () => {
      store.addWish('japan', {
        memberId: 'ken',
        type: 'budget',
        label: '$120/night max',
        strength: 'hard',
        status: 'confirmed',
        visibility: 'group',
        certainty: 'verified',
        source: { kind: 'manual' },
        value: { money: { amount: 120, currency: 'USD', per: 'night' } },
      });
      const found = detect(japan()).find((item) => item.id === 'c-budget-ryokan')!;
      expect(found.memberIds).toEqual(['alex', 'ken', 'sarah']);
      expect(found.facts).toEqual([
        { value: '$220', label: "Sarah's Ryokan", ownerId: 'sarah' },
        { value: '$120', label: "Ken's max / night", ownerId: 'ken' },
      ]);
    });

    it('falls back to whoever shared the stay when no wish mentions it', () => {
      store.updateWish('japan', 'japan-w-sarah-ryokan', { status: 'dismissed' });
      const found = detect(japan()).find((item) => item.id === 'c-budget-ryokan')!;
      expect(found.memberIds).toEqual(['alex', 'sarah']);
      expect(found.wishIds).toEqual(['japan-w-alex-budget']);
    });
  });

  describe('dates', () => {
    const addDates = (tripId: string, memberId: string, from: string, to: string) =>
      store.addWish(tripId, {
        memberId,
        type: 'dates',
        label: `${from}–${to} only`,
        strength: 'hard',
        status: 'confirmed',
        visibility: 'group',
        certainty: 'verified',
        source: { kind: 'manual' },
        value: { from, to },
      });

    it('is not a conflict when only one person has narrower dates (they join later)', () => {
      expect(detect(iberia()).some((item) => item.kind === 'dates')).toBe(false);
      addDates('iberia', 'tom', '2027-07-10', '2027-07-16');
      expect(detect(iberia()).some((item) => item.kind === 'dates')).toBe(false);
    });

    it('flags dates that leave less than the trip together', () => {
      addDates('iberia', 'tom', '2027-07-10', '2027-07-13');
      const found = detect(iberia()).find((item) => item.id === 'c-dates')!;
      expect(found).toMatchObject({ kind: 'dates', title: "Dates don't overlap", memberIds: ['priya', 'tom'] });
      expect(found.facts).toEqual([
        { value: 'Jul 12–16', label: "Priya's dates", ownerId: 'priya' },
        { value: 'Jul 10–13', label: "Tom's dates", ownerId: 'tom' },
      ]);
    });

    it('flags dates with no shared day at all', () => {
      addDates('iberia', 'jonas', '2027-07-10', '2027-07-11');
      expect(detect(iberia()).find((item) => item.id === 'c-dates')?.memberIds).toEqual(['priya', 'jonas']);
    });
  });

  describe('pace vs. must-do', () => {
    it('ignores a must-do inside a destination (Shibuya is in Tokyo)', () => {
      store.updateWish('japan', 'japan-w-alex-foodwalk', { status: 'confirmed' });
      expect(detect(japan()).map((item) => item.id)).toEqual(['c-budget-ryokan', 'c-pace-nara']);
    });

    it('needs a hard limit under what a day trip takes', () => {
      store.updateWish('japan', 'japan-w-ken-pace', { strength: 'soft' });
      expect(detect(japan()).map((item) => item.id)).toEqual(['c-budget-ryokan']);
      store.updateWish('japan', 'japan-w-ken-pace', { strength: 'hard', value: { maxPerDay: 3 } });
      expect(detect(japan()).map((item) => item.id)).toEqual(['c-budget-ryokan']);
    });
  });

  describe('budget vs. destination', () => {
    it('appears once an option has a known cost above a hard per-trip budget', () => {
      expect(costFromText('Porto & Lisbon · about €450 per person')).toEqual({ amount: 450, currency: 'EUR', per: 'person' });
      expect(costFromText('$1,200 total')).toEqual({ amount: 1200, currency: 'USD', per: 'person' });
      expect(costFromText('Porto & Lisbon')).toBeUndefined();

      createPoll('iberia', 'tom', {
        question: 'Which coast?',
        options: [{ label: 'Algarve', description: 'Lagos · about €450 per person' }, { label: 'Costa Brava' }],
        topic: 'destination',
      });
      const found = detect(iberia()).find((item) => item.id === 'c-cost-algarve')!;
      expect(found).toMatchObject({ kind: 'budget', title: 'Budget vs. Algarve', memberIds: ['jonas'] });
      expect(found.facts).toEqual([
        { value: '€450', label: 'Algarve · est. per person' },
        { value: '€400', label: "Jonas's max / trip", ownerId: 'jonas' },
      ]);
    });
  });
});

describe('suggestions', () => {
  it('fills in missing fits and lowers fits that an estimated cost rules out', () => {
    const wishes = iberia().wishes;
    const candidate = {
      title: 'Expensive coast',
      lines: [],
      why: 'Sun.',
      tradeOff: 'Pricey.',
      estimatedCost: { perPerson: { amount: 460, currency: 'EUR' as const, per: 'person' as const }, certainty: 'estimated' as const },
    };
    const suggestion = toSuggestion({ id: 'c-x', memberIds: ['tom'] }, candidate, 1, ['alex', 'tom', 'jonas'], wishes);
    expect(suggestion).toMatchObject({ id: 'c-x-s2', engine: 'rule', links: [] });
    // Unknown fits: "partly" for people in the conflict, "fits" for others; Jonas is 15% over his hard €400.
    expect(suggestion.fits).toEqual({ alex: 'fits', tom: 'partly', jonas: 'no' });

    const near = { amount: 430, currency: 'EUR' as const, per: 'person' as const };
    expect(budgetFit('jonas', near, wishes)).toBe('partly');
    expect(budgetFit('jonas', { amount: 380, currency: 'EUR', per: 'person' }, wishes)).toBe('fits');
    expect(budgetFit('jonas', { amount: 900, currency: 'USD', per: 'person' }, wishes)).toBe('fits');
  });

  it('gives "Suggest another" up to 5 suggestions, then explains that there are no more', async () => {
    expect(japan().conflicts[0]!.suggestions).toHaveLength(3);
    await moreSuggestions('japan', 'c-budget-ryokan');
    const item = await moreSuggestions('japan', 'c-budget-ryokan');
    expect(item.suggestions.map((suggestion) => suggestion.id)).toEqual([1, 2, 3, 4, 5].map((n) => `c-budget-ryokan-s${n}`));
    expect(new Set(item.suggestions.map((suggestion) => suggestion.title)).size).toBe(5);
    await expect(moreSuggestions('japan', 'c-budget-ryokan')).rejects.toMatchObject({ status: 409, code: 'no_more_suggestions' });
  });
});

describe('recheck', () => {
  it('creates new conflicts with 3 suggestions and an activity event, and removes ones that no longer apply', async () => {
    store.updateWish('japan', 'japan-w-alex-budget', { status: 'dismissed' });
    const removed = await recheck('japan');
    expect(removed).toMatchObject({ created: [], removed: ['c-budget-ryokan'], restored: [] });

    store.updateWish('japan', 'japan-w-ken-pace', { value: { maxPerDay: 2 } });
    store.addWish('japan', {
      memberId: 'ken',
      type: 'budget',
      label: '$100/night max',
      strength: 'hard',
      status: 'confirmed',
      visibility: 'group',
      certainty: 'verified',
      source: { kind: 'manual' },
      value: { money: { amount: 100, currency: 'USD', per: 'night' } },
    });
    later(QUIET_UNDO_MS + 1000);
    const result = await recheck('japan');
    expect(result.created.map((item) => item.id)).toEqual(['c-budget-ryokan']);
    expect(result.created[0]!.memberIds).toEqual(['ken', 'sarah']);
    expect(result.created[0]!.suggestions).toHaveLength(3);
    expect(japan().activity.at(-1)).toMatchObject({ type: 'conflict', refId: 'c-budget-ryokan', text: 'New conflict: Budget vs. Ryokan' });
  });

  it('keeps resolved conflicts as history and updates the facts of open ones', async () => {
    resolve('japan', 'c-pace-nara', 'c-pace-nara-s1', 'mia');
    store.updateWish('japan', 'japan-w-ken-pace', { status: 'dismissed' });
    store.updateWish('japan', 'japan-w-alex-budget', { value: { money: { amount: 180, currency: 'USD', per: 'night' } } });
    const result = await recheck('japan');
    expect(result.removed).toEqual([]);
    expect(result.updated).toEqual(['c-budget-ryokan']);
    expect(store.requireConflict('japan', 'c-pace-nara').status).toBe('resolved');
    expect(store.requireConflict('japan', 'c-budget-ryokan').facts[1]).toEqual({ value: '$180', label: "Alex's max / night", ownerId: 'alex' });
  });

  it('quietly restores a conflict when the wish change is undone soon after', async () => {
    await moreSuggestions('japan', 'c-budget-ryokan');
    store.updateConflict('japan', 'c-budget-ryokan', { status: 'flagged' });
    store.updateWish('japan', 'japan-w-alex-budget', { status: 'dismissed' });
    await recheck('japan');
    store.updateWish('japan', 'japan-w-alex-budget', { status: 'confirmed' });
    const result = await recheck('japan');
    expect(result).toMatchObject({ created: [], restored: ['c-budget-ryokan'] });
    const back = store.requireConflict('japan', 'c-budget-ryokan');
    expect(back.status).toBe('flagged');
    expect(back.suggestions).toHaveLength(4);
    expect(back.createdAt).toBe('2026-11-28T09:20:00.000Z');
    expect(japan().conflicts.map((item) => item.id)).toEqual(['c-budget-ryokan', 'c-pace-nara']);
  });

  it('starts over when the conflict comes back much later', async () => {
    store.updateWish('japan', 'japan-w-alex-budget', { status: 'dismissed' });
    await recheck('japan');
    store.updateWish('japan', 'japan-w-alex-budget', { status: 'confirmed' });
    later(QUIET_UNDO_MS + 1000);
    const result = await recheck('japan');
    expect(result.created.map((item) => item.id)).toEqual(['c-budget-ryokan']);
    expect(result.restored).toEqual([]);
  });
});

describe('conflicts API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  const bundle = async (as = 'alex') => (await server.request<TripBundle>('GET', '/api/trips/japan', { as })).body;
  const post = <T = Conflict>(path: string, body?: unknown, as = 'alex') =>
    server.request<T>('POST', `/api/trips/japan/conflicts/${path}`, { as, ...(body === undefined ? {} : { body }) });

  it('accepts a suggestion and tells the chat; a quick Undo takes the message back', async () => {
    const before = (await bundle()).messages.length;
    const accepted = await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s1' });
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({ status: 'resolved', resolution: { suggestionId: 'c-budget-ryokan-s1', by: 'alex' } });

    const afterAccept = await bundle('ken');
    expect(afterAccept.messages).toHaveLength(before + 1);
    expect(afterAccept.messages.at(-1)).toMatchObject({
      authorId: 'fairvoyage',
      kind: 'ai',
      text: 'Alex picked “Split the stay” for Budget vs. Ryokan. Trade-off: Sarah gets a mid-range ryokan, not Gion. 1 thing left to sort out.',
      action: { label: 'See the options', to: '/trips/japan/decide/conflicts/c-budget-ryokan' },
    });

    const undone = await post('c-budget-ryokan/undo');
    expect(undone.body.status).toBe('open');
    expect(undone.body.resolution).toBeUndefined();
    expect((await bundle()).messages).toHaveLength(before);
  });

  it('says in the chat when a conflict is reopened later', async () => {
    await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s2' });
    later(QUIET_UNDO_MS + 1000);
    await post('c-budget-ryokan/undo', undefined, 'sarah');
    const last = (await bundle()).messages.at(-1)!;
    expect(last.text).toBe('Sarah reopened Budget vs. Ryokan, so it is back on the list to sort out.');
  });

  it('offers to draft the plan once everything is sorted', async () => {
    await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s1' });
    await post('c-pace-nara/resolve', { suggestionId: 'c-pace-nara-s1' }, 'mia');
    const last = (await bundle()).messages.at(-1)!;
    expect(last.text).toMatch(/^Mia picked “Nara \+ Fushimi Inari” for Pace vs\. Nara day\. Trade-off: Day 5 is a long one for Ken\. All sorted, so we can draft the plan\.$/);
    expect(last.action).toEqual({ label: 'Draft the plan', to: '/trips/japan/plan' });
    expect((await bundle()).trip.stage).toBe('planning');
  });

  it('switches to another suggestion without leaving two chat messages', async () => {
    const before = (await bundle()).messages.length;
    await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s1' });
    const switched = await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s3' });
    expect(switched.body.resolution?.suggestionId).toBe('c-budget-ryokan-s3');
    const messages = (await bundle()).messages;
    expect(messages).toHaveLength(before + 1);
    expect(messages.at(-1)!.text).toContain('“Different stays for two nights”');
  });

  it('keeps flagged, unflags, and refuses to flag a sorted conflict', async () => {
    expect((await post('c-pace-nara/flag')).body.status).toBe('flagged');
    expect((await bundle()).conflicts.find((item) => item.id === 'c-pace-nara')?.status).toBe('flagged');
    expect((await post('c-pace-nara/unflag')).body.status).toBe('open');
    expect((await post('c-pace-nara/flag')).body.status).toBe('flagged');
    expect((await post('c-pace-nara/undo')).body.status).toBe('open');

    await post('c-pace-nara/resolve', { suggestionId: 'c-pace-nara-s2' });
    const refused = await post('c-pace-nara/flag');
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'conflict_resolved' });
  });

  it('answers with clear errors for unknown conflicts and suggestions, and non-members', async () => {
    expect((await post('c-nope/resolve', { suggestionId: 'x' })).body).toMatchObject({ code: 'conflict_not_found' });
    expect((await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s9' })).body).toMatchObject({ code: 'suggestion_not_found' });
    expect((await post('c-budget-ryokan/resolve', {})).status).toBe(400);
    expect((await post('c-budget-ryokan/flag', undefined, 'tom')).status).toBe(403);
  });

  it('returns 409 no_more_suggestions after the fifth suggestion', async () => {
    expect((await post('c-pace-nara/more')).body.suggestions).toHaveLength(4);
    expect((await post('c-pace-nara/more')).body.suggestions).toHaveLength(5);
    const refused = await post('c-pace-nara/more');
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'no_more_suggestions', error: 'No more options. Edit a wish or keep it flagged.' });
  });

  it('labels facts relative to the viewer', async () => {
    const asAlex = (await bundle('alex')).conflicts.find((item) => item.id === 'c-budget-ryokan')!;
    expect(asAlex.facts.map((fact) => fact.label)).toEqual(["Sarah's Ryokan", 'Your max / night']);
    const asSarah = (await bundle('sarah')).conflicts.find((item) => item.id === 'c-budget-ryokan')!;
    expect(asSarah.facts.map((fact) => fact.label)).toEqual(['Your Ryokan', "Alex's max / night"]);
    const asKen = (await bundle('ken')).conflicts.find((item) => item.id === 'c-pace-nara')!;
    expect(asKen.facts.map((fact) => fact.label)).toEqual(['Your max plans', "Mia's Nara trip"]);
  });

  it('never reveals a private budget, not in facts, suggestions or the chat', async () => {
    await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { visibility: 'private' } });
    await post('c-budget-ryokan/resolve', { suggestionId: 'c-budget-ryokan-s2' }, 'sarah');

    for (const persona of ['sarah', 'ken', 'mia']) {
      const seen = await bundle(persona);
      const conflict = seen.conflicts.find((item) => item.id === 'c-budget-ryokan')!;
      const json = JSON.stringify(conflict);
      expect(json).not.toContain('$150');
      const split = conflict.suggestions.find((item: Suggestion) => item.id === 'c-budget-ryokan-s1')!;
      expect(split.why).toBe("Keeps a ryokan in Kyoto and the average under Alex's private limit.");
      // Alex's own chat message still says it (people's messages are theirs); FairVoyage's never do.
      const fromFairVoyage = seen.messages.filter((message) => message.authorId === 'fairvoyage');
      expect(fromFairVoyage.at(-1)?.text).toContain('Sarah picked “One special night”');
      expect(fromFairVoyage.map((message) => message.text).join('\n')).not.toContain('$150');
    }
    const asAlex = (await bundle('alex')).conflicts.find((item) => item.id === 'c-budget-ryokan')!;
    expect(asAlex.suggestions[0]!.why).toContain("Alex's $150 limit");
  });

  it('undo() works without an actor too', () => {
    resolve('japan', 'c-budget-ryokan', 'c-budget-ryokan-s1', 'alex');
    expect(undo('japan', 'c-budget-ryokan').status).toBe('open');
  });
});
