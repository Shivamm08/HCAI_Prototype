import type { Conflict, TripBundle, Wish } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createWish,
  ensureProfileWishes,
  findDuplicateWish,
  maskPrivateAmounts,
  maskSuggestionFor,
  maskWishFor,
  privateAmountsHiddenFrom,
  removeMemberWishes,
  updateWish,
  upsertWishFromCandidate,
  wishKey,
} from '../src/domain/wishes';
import { store } from '../src/store';
import { startTestServer, useDemoConfig, type TestServer } from './helpers';

// Wishes (SPEC 3.6, 7.1 step 3 and section 9): AI captures start as "Suggested from chat",
// only the owner changes a wish, and private wishes reach others only as "Private limit".

describe('wishes domain', () => {
  beforeEach(() => {
    useDemoConfig();
    store.reset();
  });

  it('dedupes by owner, type and normalized label, or by the message it came from', () => {
    expect(wishKey({ memberId: 'alex', type: 'budget', label: '  $150/Night MAX ' })).toBe(wishKey({ memberId: 'alex', type: 'budget', label: '$150/night max' }));
    expect(findDuplicateWish('japan', { memberId: 'alex', type: 'budget', label: '$150/NIGHT max' })?.id).toBe('japan-w-alex-budget');
    expect(findDuplicateWish('japan', { memberId: 'alex', type: 'budget', label: 'Under 150', messageId: 'japan-m03' })?.id).toBe('japan-w-alex-budget');
    expect(findDuplicateWish('japan', { memberId: 'ken', type: 'budget', label: '$150/night max' })).toBeUndefined();
  });

  it('stores AI captures as suggested, once, and only for members of the trip', () => {
    const candidate = { memberId: 'ken', type: 'mustDo' as const, label: 'Sumo morning', strength: 'soft' as const, quote: 'sumo', certainty: 'extracted' as const, value: { place: 'Tokyo' } };
    const first = upsertWishFromCandidate('japan', candidate, { messageId: 'japan-m07', engine: 'rule' })!;
    expect(first.created).toBe(true);
    expect(first.wish).toMatchObject({ status: 'suggested', visibility: 'group', certainty: 'extracted', source: { kind: 'chat', messageId: 'japan-m07', quote: 'sumo', engine: 'rule' } });
    expect(upsertWishFromCandidate('japan', candidate, { messageId: 'japan-m07', engine: 'rule' })).toMatchObject({ created: false, wish: { id: first.wish.id } });
    expect(upsertWishFromCandidate('japan', { ...candidate, memberId: 'tom' }, { engine: 'rule' })).toBeUndefined();
  });

  it('creates typed wishes confirmed and verified, and revives a dismissed copy instead of duplicating it', () => {
    const wish = createWish('japan', 'ken', { type: 'avoid', label: ' No early starts ', strength: 'soft', visibility: 'group' });
    expect(wish).toMatchObject({ memberId: 'ken', label: 'No early starts', status: 'confirmed', certainty: 'verified', source: { kind: 'manual' } });
    updateWish('japan', wish.id, 'ken', { status: 'dismissed' });
    const again = createWish('japan', 'ken', { type: 'avoid', label: 'no early starts', strength: 'hard', visibility: 'private' });
    expect(again.id).toBe(wish.id);
    expect(again).toMatchObject({ status: 'confirmed', strength: 'hard', visibility: 'private' });
    expect(store.listWishes('japan').filter((item) => item.memberId === 'ken' && item.type === 'avoid')).toHaveLength(1);
  });

  it('lets only the owner change a wish', () => {
    expect(() => updateWish('japan', 'japan-w-alex-budget', 'sarah', { status: 'dismissed' })).toThrow(/Only Alex can change this wish/);
    try {
      updateWish('japan', 'japan-w-alex-budget', 'sarah', { label: 'x' });
    } catch (error) {
      expect(error).toMatchObject({ status: 403, code: 'not_owner' });
    }
    expect(store.requireWish('japan', 'japan-w-alex-budget').status).toBe('confirmed');
  });

  it('confirms and verifies a suggested wish that its owner edits, and takes the verification back on Undo', () => {
    const edited = updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { label: 'Shibuya food tour', strength: 'hard' });
    expect(edited).toMatchObject({ label: 'Shibuya food tour', strength: 'hard', status: 'confirmed', certainty: 'verified' });
    const back = updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { label: 'Shibuya food walk', strength: 'soft', status: 'suggested' });
    expect(back).toMatchObject({ status: 'suggested', certainty: 'extracted' });

    const confirmed = updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { status: 'confirmed' });
    expect(confirmed.certainty).toBe('verified');
    expect(updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { status: 'suggested' }).certainty).toBe('extracted');
    // Switching Group / Private alone does not confirm anything.
    expect(updateWish('japan', 'japan-w-alex-foodwalk', 'alex', { visibility: 'private' })).toMatchObject({ status: 'suggested', visibility: 'private' });
  });

  it('clears a value with null', () => {
    expect(updateWish('japan', 'japan-w-mia-nara', 'mia', { value: null }).value).toBeUndefined();
    expect(updateWish('japan', 'japan-w-mia-nara', 'mia', { value: { place: 'Nara' } }).value).toEqual({ place: 'Nara' });
  });

  it('masks private wishes for everyone but the owner', () => {
    const wish = updateWish('japan', 'japan-w-alex-budget', 'alex', { visibility: 'private' });
    const seen = maskWishFor(wish, 'sarah');
    expect(seen).toMatchObject({ id: wish.id, memberId: 'alex', type: 'budget', label: 'Private limit', visibility: 'private', strength: 'hard', status: 'confirmed' });
    expect(seen.value).toBeUndefined();
    expect(seen.source).toEqual({ kind: 'chat', messageId: 'japan-m03' });
    expect(JSON.stringify(seen)).not.toContain('150');

    expect(maskWishFor(wish, 'alex')).toEqual(wish);
    expect(maskWishFor(wish, 'alex')).not.toBe(wish);
    const open = store.requireWish('japan', 'japan-w-sarah-ryokan');
    expect(maskWishFor(open, 'alex')).toEqual(open);
    // The stored wish keeps its true value for the domain logic.
    expect(store.requireWish('japan', 'japan-w-alex-budget').value?.money?.amount).toBe(150);
  });

  it('finds the private amounts each viewer must not see and masks them in texts', () => {
    updateWish('japan', 'japan-w-alex-budget', 'alex', { visibility: 'private' });
    const wishes = store.listWishes('japan');
    expect(privateAmountsHiddenFrom(wishes, 'sarah')).toEqual(['$150']);
    expect(privateAmountsHiddenFrom(wishes, 'alex')).toEqual([]);
    expect(privateAmountsHiddenFrom(wishes, null)).toEqual(['$150']);

    const amounts = ['$150'];
    expect(maskPrivateAmounts("Keeps the average under Alex's $150 limit.", amounts)).toBe("Keeps the average under Alex's private limit.");
    expect(maskPrivateAmounts("the average stays under Alex's $150.", amounts)).toBe("the average stays under Alex's private limit.");
    expect(maskPrivateAmounts('Max $150/night here', amounts)).toBe('Max a private limit here');
    expect(maskPrivateAmounts('A $1500 suite and a $150.50 dinner', amounts)).toBe('A $1500 suite and a $150.50 dinner');

    const suggestion = {
      id: 's',
      title: 'Under $150',
      lines: [{ label: 'Hotel', value: '$150' }],
      total: { label: 'Average', value: '$150' },
      fits: { alex: 'fits' as const },
      why: "Alex's $150 limit holds.",
      tradeOff: 'None at $150 a night.',
      links: [],
      engine: 'rule' as const,
    };
    const masked = maskSuggestionFor(suggestion, amounts);
    expect(JSON.stringify(masked)).not.toContain('$150');
    expect(masked.fits).toEqual({ alex: 'fits' });
    expect(maskSuggestionFor(suggestion, [])).toBe(suggestion);
  });

  it('adds remembered profile wishes once per member, as suggestions to confirm', () => {
    const state = store.requireTripState('japan');
    state.profileWishesAddedFor = ['alex', 'sarah', 'mia'];
    const added = ensureProfileWishes('japan');
    // Ken's "Relaxed pace · max 2 plans/day" is already a wish in this trip, so it is not added twice.
    expect(added.map((wish) => [wish.memberId, wish.type, wish.label])).toEqual([
      ['ken', 'stayStyle', 'Business hotel stays'],
      ['ken', 'budget', 'Usually up to $180/night'],
    ]);
    expect(added.every((wish) => wish.status === 'suggested' && wish.source.kind === 'profile')).toBe(true);
    expect(ensureProfileWishes('japan')).toEqual([]);

    store.updateProfile('mia', { useInEveryTrip: false });
    const fresh = store.requireTripState('iberia');
    fresh.profileWishesAddedFor = [];
    expect(ensureProfileWishes('iberia').some((wish) => wish.memberId === 'mia')).toBe(false);
  });

  it('removes all of a member’s wishes from one trip', () => {
    expect(removeMemberWishes('japan', 'mia')).toBe(2);
    expect(store.listWishes('japan').some((wish) => wish.memberId === 'mia')).toBe(false);
    expect(store.listWishes('iberia')).toHaveLength(8);
  });
});

describe('wishes API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
  });
  afterEach(async () => {
    await server.close();
  });

  const bundle = async (as = 'alex', tripId = 'japan') => (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;
  const conflictIds = (trip: TripBundle) => trip.conflicts.map((item: Conflict) => item.id);

  it('adds a wish for the persona (201) and checks conflicts at once, telling the chat', async () => {
    const created = await server.request<Wish>('POST', '/api/trips/iberia/wishes', {
      as: 'tom',
      body: { type: 'dates', label: 'Jul 10–13 only', strength: 'hard', visibility: 'group', value: { from: '2027-07-10', to: '2027-07-13' } },
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ memberId: 'tom', status: 'confirmed', certainty: 'verified', source: { kind: 'manual' } });
    const iberia = await bundle('alex', 'iberia');
    expect(conflictIds(iberia)).toEqual(['c-dates']);
    expect(iberia.messages.at(-1)).toMatchObject({
      authorId: 'fairvoyage',
      text: "1 thing to sort out: Dates don't overlap",
      action: { label: 'Work it out together', to: '/trips/iberia/decide/conflicts/c-dates' },
    });
  });

  it('validates new wishes', async () => {
    const post = (body: unknown) => server.request('POST', '/api/trips/japan/wishes', { as: 'ken', body });
    expect((await post({ type: 'budget', label: '', strength: 'hard', visibility: 'group' })).status).toBe(400);
    expect((await post({ type: 'mood', label: 'Happy', strength: 'hard', visibility: 'group' })).status).toBe(400);
    expect((await post({ type: 'other', label: 'Sunsets', strength: 'medium', visibility: 'group' })).status).toBe(400);
    expect((await post({ type: 'other', label: 'Sunsets', strength: 'soft' })).status).toBe(201);
    expect((await server.request('POST', '/api/trips/japan/wishes', { as: 'tom', body: { type: 'other', label: 'x', strength: 'soft' } })).status).toBe(403);
  });

  it('confirms, dismisses and restores a wish; a dismissed limit ends its conflict and Undo brings it back quietly', async () => {
    const confirmed = await server.request<Wish>('PATCH', '/api/trips/japan/wishes/japan-w-alex-foodwalk', { as: 'alex', body: { status: 'confirmed' } });
    expect(confirmed.body).toMatchObject({ status: 'confirmed', certainty: 'verified' });
    expect((await bundle()).digest.wishesToConfirm).toBe(0);

    const messages = (await bundle()).messages.length;
    await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { status: 'dismissed' } });
    expect(conflictIds(await bundle())).toEqual(['c-pace-nara']);
    await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { status: 'confirmed' } });
    const japan = await bundle();
    expect(conflictIds(japan)).toEqual(['c-budget-ryokan', 'c-pace-nara']);
    expect(japan.conflicts[0]!.suggestions).toHaveLength(3);
    expect(japan.messages).toHaveLength(messages);
  });

  it('updates the conflict when the owner edits the limit, and ends it when the limit is raised enough', async () => {
    const patch = (amount: number) =>
      server.request<Wish>('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', {
        as: 'alex',
        body: { label: `$${amount}/night max`, value: { money: { amount, currency: 'USD', per: 'night' } } },
      });
    await patch(180);
    const facts = (await bundle('sarah')).conflicts.find((item) => item.id === 'c-budget-ryokan')!.facts;
    expect(facts).toContainEqual({ value: '$180', label: "Alex's max / night", ownerId: 'alex' });
    await patch(250);
    expect(conflictIds(await bundle())).toEqual(['c-pace-nara']);
  });

  it('refuses changes by anyone but the owner, with 403 not_owner', async () => {
    for (const persona of ['sarah', 'ken', 'mia']) {
      const response = await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: persona, body: { visibility: 'private' } });
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: 'not_owner' });
    }
    expect((await server.request('PATCH', '/api/trips/japan/wishes/nope', { as: 'alex', body: { status: 'confirmed' } })).body).toMatchObject({
      code: 'wish_not_found',
    });
    expect((await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { memberId: 'ken' } })).status).toBe(400);
  });

  it('shows a private wish to its owner in full and to everyone else as "Private limit"', async () => {
    const made = await server.request<Wish>('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { visibility: 'private' } });
    expect(made.body).toMatchObject({ label: '$150/night max', value: { money: { amount: 150 } } });

    for (const persona of ['sarah', 'ken', 'mia']) {
      const japan = await bundle(persona);
      const wish = japan.wishes.find((item) => item.id === 'japan-w-alex-budget')!;
      expect(wish).toMatchObject({ label: 'Private limit', visibility: 'private' });
      expect(wish.value).toBeUndefined();
      const chip = japan.messages.flatMap((message) => message.chips ?? []).find((item) => item.refId === 'japan-w-alex-budget');
      expect(chip?.label).toBe('Private limit');
    }
    const own = (await bundle('alex')).wishes.find((item) => item.id === 'japan-w-alex-budget')!;
    expect(own).toMatchObject({ label: '$150/night max', visibility: 'private' });

    // A private wish still counts: the conflict stays, without its amount.
    expect(conflictIds(await bundle('sarah'))).toContain('c-budget-ryokan');
  });

  it('answers a wish change with the masked view of the persona who made it', async () => {
    const response = await server.request<Wish>('POST', '/api/trips/japan/wishes', {
      as: 'mia',
      body: { type: 'budget', label: '$90/night max', strength: 'hard', visibility: 'private', value: { money: { amount: 90, currency: 'USD', per: 'night' } } },
    });
    expect(response.body.label).toBe('$90/night max');
    const conflict = (await bundle('sarah')).conflicts.find((item) => item.id === 'c-budget-ryokan')!;
    expect(conflict.memberIds).toEqual(['alex', 'mia', 'sarah']);
    // Mia's limit is the lowest, so the tile is hers, and it stays private for everyone else.
    expect(conflict.facts[1]).toEqual({ value: 'Private', label: "Mia's private limit", ownerId: 'mia' });
    expect(JSON.stringify(conflict)).not.toContain('$90');
  });
});
