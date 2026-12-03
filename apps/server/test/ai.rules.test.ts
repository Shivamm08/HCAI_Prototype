import { beforeEach, describe, expect, it } from 'vitest';
import { ideaSummariesOf, tripContextOf, wishSummariesOf } from '../src/ai';
import { categorize, suggest, tieBreak } from '../src/ai/demo';
import { guardExtraction, guardIdea, guardWish } from '../src/ai/guard';
import type { ExtractResult, SuggestInput, TieBreakInput } from '../src/ai/types';
import { store } from '../src/store';
import { useDemoConfig } from './helpers';

beforeEach(() => {
  useDemoConfig();
  store.reset();
});

describe('categorize', () => {
  it('reads stays from booking sites and stay words', () => {
    expect(categorize({ url: 'https://www.booking.com/searchresults.html?ss=Gion', site: 'booking.com', title: 'Gion Ryokan, Kyoto' })).toEqual({
      category: 'stay',
      reason: "Stay · booking.com link and the word 'ryokan'",
    });
    expect(categorize({ clause: 'Happy to sleep in a hostel' }).category).toBe('stay');
  });

  it('reads food from a Maps link plus a food word', () => {
    expect(categorize({ url: 'https://www.google.com/maps/search/?api=1&query=Ichiran%20Shibuya', site: 'google.com', title: 'Ichiran ramen Shibuya' })).toEqual({
      category: 'food',
      reason: "Food · Maps link and the word 'ramen'",
    });
  });

  it('reads social posts by their caption', () => {
    const result = categorize({ url: 'https://www.instagram.com/reel/abc/', site: 'instagram.com', title: 'Fushimi Inari Taisha at sunrise' });
    expect(result.category).toBe('sight');
    expect(result.reason).toMatch(/^Sight · Instagram/);
  });

  it('reads transport and activity words', () => {
    expect(categorize({ clause: 'one Shinkansen ticket Tokyo→Kyoto' }).category).toBe('transport');
    expect(categorize({ clause: 'Benagil cave boat tour' }).category).toBe('activity');
  });

  it('says "Other" with a reason when nothing is clear', () => {
    expect(categorize({ clause: 'this looks fun' })).toEqual({ category: 'other', reason: 'Other · no clear clues yet' });
  });
});

describe('guard', () => {
  const message = { text: 'My max is $150 a night. Found Gion Ryokan for $220 / night!' };

  it('drops a candidate whose quote is not in the message', () => {
    const sources = [message.text];
    expect(guardWish({ memberId: 'alex', type: 'budget', label: '$150/night max', strength: 'hard', quote: 'my max is $150 a night', certainty: 'extracted' }, sources)).toBeDefined();
    expect(guardWish({ memberId: 'alex', type: 'budget', label: '$100/night max', strength: 'hard', quote: 'max is $100 a night', certainty: 'extracted' }, sources)).toBeUndefined();
    expect(guardIdea({ title: 'Park Hyatt', category: 'stay', categoryReason: 'Stay · test', links: [], quote: 'Park Hyatt Tokyo', readable: true }, sources)).toBeUndefined();
  });

  it('marks a number that is not in its quote as estimated', () => {
    const result: ExtractResult = {
      engine: 'ai',
      wishes: [
        { memberId: 'alex', type: 'budget', label: '$150/night max', strength: 'hard', value: { money: { amount: 150, currency: 'USD', per: 'night' } }, quote: 'My max is $150 a night', certainty: 'extracted' },
        { memberId: 'alex', type: 'budget', label: '$180/night max', strength: 'hard', value: { money: { amount: 180, currency: 'USD', per: 'night' } }, quote: 'My max is', certainty: 'extracted' },
      ],
      ideas: [
        {
          title: 'Gion Ryokan',
          category: 'stay',
          categoryReason: 'Stay · test',
          links: [],
          quote: 'Gion Ryokan',
          readable: true,
          price: { value: { amount: 220, currency: 'USD', per: 'night' }, status: 'extracted', quote: '$220 / night' },
          hours: { value: 'Open 24h', status: 'extracted', quote: 'Gion Ryokan' },
        },
        {
          title: 'Gion Ryokan deluxe',
          category: 'stay',
          categoryReason: 'Stay · test',
          links: [],
          quote: 'Gion Ryokan',
          readable: true,
          price: { value: { amount: 300, currency: 'USD', per: 'night' }, status: 'extracted', quote: '$220 / night' },
        },
      ],
    };
    const guarded = guardExtraction(result, message);
    expect(guarded.wishes.map((wish) => wish.certainty)).toEqual(['extracted', 'estimated']);
    expect(guarded.ideas[0]!.price).toMatchObject({ status: 'extracted' });
    expect(guarded.ideas[1]!.price).toMatchObject({ status: 'estimated' });
  });
});

describe('suggestions', () => {
  function input(tripId: string, conflictId: string, overrides: Partial<SuggestInput> = {}): SuggestInput {
    const state = store.requireTripState(tripId);
    const conflict = state.conflicts.find((item) => item.id === conflictId)!;
    return {
      trip: tripContextOf(state),
      conflict: { id: conflict.id, kind: conflict.kind, title: conflict.title, memberIds: conflict.memberIds, facts: conflict.facts },
      wishes: wishSummariesOf(state.wishes),
      ideas: ideaSummariesOf(state.ideas),
      excludeTitles: [],
      limit: 5,
      ...overrides,
    };
  }

  it('returns the seeded suggestions for the seeded conflicts, skipping titles already shown', () => {
    expect(suggest(input('japan', 'c-budget-ryokan')).map((item) => item.title)).toEqual([
      'Split the stay',
      'One special night',
      'Different stays for two nights',
      'Two ryokan nights, simpler Tokyo',
      'Ryokan near Kyoto Station',
    ]);
    const more = suggest(input('japan', 'c-pace-nara', { excludeTitles: ['Nara + Fushimi Inari', 'Half-day Nara', 'Swap a temple day'], limit: 1 }));
    expect(more.map((item) => item.title)).toEqual(['Nara on the travel day']);
    expect(more[0]!.engine).toBe('rule');
  });

  it('works budget templates out from the facts when the conflict is not the seeded one', () => {
    const base = input('japan', 'c-budget-ryokan');
    const result = suggest({
      ...base,
      conflict: {
        ...base.conflict,
        memberIds: ['ken', 'sarah'],
        facts: [
          { value: '$220', label: "Sarah's Ryokan", ownerId: 'sarah' },
          { value: '$120', label: "Ken's max / night", ownerId: 'ken' },
        ],
      },
    });
    expect(result.map((item) => item.title)).toEqual(['Split the stay', 'One special night', 'Different stays for 2 nights', 'Cheaper ryokan outside the centre']);
    for (const item of result) {
      expect(item.why.length, item.title).toBeGreaterThan(10);
      expect(item.tradeOff.length, item.title).toBeGreaterThan(5);
      expect(item.estimatedCost?.perPerson.amount, item.title).toBeLessThanOrEqual(120);
      expect(item.fits?.ken, item.title).toBe('fits');
    }
    expect(result[0]!.why).toBe("Keeps a ryokan in Kyoto and the average under Ken's $120 limit.");
    expect(result[0]!.effects).toMatchObject({ split: [{ city: 'Tokyo' }, { city: 'Kyoto' }] });
    expect(result[1]!.effects).toMatchObject({ split: expect.arrayContaining([expect.objectContaining({ stay: 'Gion Ryokan', ideaId: 'japan-i-gion-ryokan', nights: 1 })]) });
  });

  it('has templates for dates, pace and cost conflicts', () => {
    const iberia = store.requireTripState('iberia');
    const trip = tripContextOf(iberia);
    const dates = suggest({
      trip,
      conflict: {
        id: 'c-dates',
        kind: 'dates',
        title: "Dates don't overlap",
        memberIds: ['priya', 'tom'],
        facts: [
          { value: 'Jul 12–16', label: "Priya's dates", ownerId: 'priya' },
          { value: 'Jul 10–14', label: "Tom's dates", ownerId: 'tom' },
        ],
      },
      wishes: [],
      ideas: [],
      excludeTitles: [],
      limit: 3,
    });
    expect(dates.map((item) => item.title)).toEqual(['Shorten to Jul 12–14', 'Priya joins on Jul 12', 'Pick new dates together']);
    expect(dates[1]!.lines).toEqual([
      { label: 'Priya joins', value: 'Jul 12' },
      { label: 'Tom leaves', value: 'Jul 14' },
    ]);

    const lisbon = store.requireTripState('lisbon');
    const pace = suggest({
      trip: tripContextOf(lisbon),
      conflict: {
        id: 'c-pace-sintra',
        kind: 'pace',
        title: 'Pace vs. Sintra day',
        memberIds: ['mia', 'alex'],
        facts: [
          { value: '2 / day', label: "Mia's max plans", ownerId: 'mia' },
          { value: '+1 city', label: "Alex's Sintra trip", ownerId: 'alex' },
        ],
      },
      wishes: wishSummariesOf(lisbon.wishes),
      ideas: ideaSummariesOf(lisbon.ideas),
      excludeTitles: [],
      limit: 5,
    });
    expect(pace.map((item) => item.title)).toContain('Half-day Sintra');
    expect(pace.map((item) => item.title)).toContain('Optional Sintra day');
    const half = pace.find((item) => item.title === 'Half-day Sintra')!;
    expect(half.effects).toMatchObject({ dayTrip: { place: 'Sintra', halfDay: true, freeAfternoonFor: ['mia'] } });

    const cost = suggest({
      trip,
      conflict: {
        id: 'c-cost-porto-lisbon',
        kind: 'budget',
        title: 'Budget vs. Porto & Lisbon',
        memberIds: ['jonas'],
        facts: [
          { value: '€450', label: 'Porto & Lisbon · est. per person' },
          { value: '€400', label: "Jonas's max / trip", ownerId: 'jonas' },
        ],
      },
      wishes: wishSummariesOf(iberia.wishes),
      ideas: [],
      excludeTitles: [],
      limit: 5,
    });
    expect(cost[0]).toMatchObject({ title: 'Hostels and guesthouses', estimatedCost: { perPerson: { amount: 360, currency: 'EUR', per: 'person' } } });
    expect(cost.every((item) => !item.title.includes('€400'))).toBe(true);
  });

  it('never repeats a title and stops at the limit', () => {
    const shown = ['Split the stay', 'One special night'];
    const result = suggest(input('japan', 'c-budget-ryokan', { excludeTitles: shown, limit: 2 }));
    expect(result).toHaveLength(2);
    expect(result.some((item) => shown.includes(item.title))).toBe(false);
  });
});

describe('tie-breaks', () => {
  it('returns the seeded compromises for the Iberia vote', () => {
    const iberia = store.requireTripState('iberia');
    const poll = iberia.polls[0]!;
    const result = tieBreak({
      trip: tripContextOf(iberia),
      poll: { id: poll.id, question: poll.question, options: poll.options },
      results: { spain: ['tom', 'alex'], portugal: ['priya', 'jonas'] },
      wishes: wishSummariesOf(iberia.wishes),
      limit: 3,
    });
    expect(result.map((item) => item.title)).toEqual(['Start in Seville, end in Lisbon', 'Porto + Galicia', 'Algarve coast + Seville day trip']);
  });

  it('splits the time, offers a third place someone wished for, and stays within 2–3 options', () => {
    const iberia = store.requireTripState('iberia');
    const input: TieBreakInput = {
      trip: { ...tripContextOf(iberia), destinationUndecided: true, destinations: [] },
      poll: {
        id: 'p-other',
        question: 'Lisbon or Seville?',
        options: [
          { id: 'lisbon', label: 'Lisbon' },
          { id: 'seville', label: 'Seville' },
        ],
      },
      results: { lisbon: ['priya', 'jonas'], seville: ['tom', 'alex'] },
      wishes: [{ id: 'w1', memberId: 'priya', type: 'destination', label: 'Porto', strength: 'soft', value: { place: 'Porto' }, private: false }],
      limit: 3,
    };
    const result = tieBreak(input);
    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({ title: 'Lisbon first, then Seville', effects: { destinations: ['Lisbon', 'Seville'] } });
    expect(result[0]!.lines.at(-1)).toEqual({ label: 'Travel in between', value: 'Bus Lisbon→Seville, about 7 h' });
    expect(result[1]).toMatchObject({ title: 'Meet in the middle: Porto', fits: { priya: 'fits', tom: 'partly' } });
    expect(result[2]!.title).toBe('Lisbon now, Seville next time');
  });
});
