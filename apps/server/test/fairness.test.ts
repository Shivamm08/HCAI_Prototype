import { describe, expect, it } from 'vitest';
import type { Idea, PlanDay, PlanItem, Trip, Wish } from '@fairvoyage/shared';
import { evaluateWish, FAIRNESS_METHOD_TEXT, longTravelDays, score } from '../src/domain/fairness';

// A hand-made two-member trip, so the arithmetic of SPEC 7.4 can be checked line by line.

const trip: Trip = {
  id: 't',
  name: 'Test trip',
  destinations: ['Tokyo', 'Kyoto'],
  destinationUndecided: false,
  dateWindow: { from: '2027-06-14', to: '2027-06-16' },
  currency: 'USD',
  memberIds: ['ann', 'ben'],
  createdBy: 'ann',
  createdAt: '2026-11-28T10:00:00.000Z',
  stage: 'planning',
  lastActivityAt: '2026-11-28T10:00:00.000Z',
  source: 'app',
};

let wishCount = 0;
function wish(memberId: string, type: Wish['type'], label: string, strength: Wish['strength'], value?: Wish['value'], status: Wish['status'] = 'confirmed'): Wish {
  wishCount += 1;
  return {
    id: `w${wishCount}`,
    tripId: 't',
    memberId,
    type,
    label,
    ...(value ? { value } : {}),
    strength,
    status,
    visibility: 'group',
    certainty: 'verified',
    source: { kind: 'manual' },
    createdAt: trip.createdAt,
    updatedAt: trip.createdAt,
  };
}

function item(id: string, kind: PlanItem['kind'], title: string, extra: Partial<PlanItem> = {}): PlanItem {
  return { id, kind, title, links: [], source: 'template', ...extra };
}

const stay = (id: string, title: string, nights: number, amount: number): PlanItem =>
  item(id, 'stay', title, { sub: `${nights} nights`, price: { value: { amount, currency: 'USD', per: 'night' }, status: 'estimated' } });

/** Ann: $150/night hard (met: avg $145) and boutique stays soft (partly). Ben: 2 plans/day hard (one day over) and Nara soft (met). */
function workedExample(): { days: PlanDay[]; wishes: Wish[] } {
  const wishes = [
    wish('ann', 'budget', '$150/night max', 'hard', { money: { amount: 150, currency: 'USD', per: 'night' } }),
    wish('ann', 'stayStyle', 'Boutique stays', 'soft', { text: 'Boutique' }),
    wish('ben', 'pace', 'Max 2 plans/day', 'hard', { maxPerDay: 2 }),
    wish('ben', 'mustDo', 'Nara day trip', 'soft', { place: 'Nara' }),
    // Not counted: suggested and dismissed wishes.
    wish('ben', 'mustDo', 'Sumo match', 'soft', { text: 'sumo' }, 'suggested'),
    wish('ann', 'mustDo', 'Skytree', 'soft', { text: 'skytree' }, 'dismissed'),
  ];
  const days: PlanDay[] = [
    { date: '2027-06-14', city: 'Tokyo', title: 'Arrive', locked: false, items: [stay('d1-i1', 'Tokyo hotel', 1, 125), item('d1-i2', 'sight', 'Senso-ji')] },
    {
      date: '2027-06-15',
      city: 'Kyoto',
      title: 'Busy day',
      locked: false,
      items: [
        stay('d2-i1', 'Mid-range ryokan', 1, 165),
        item('d2-i2', 'sight', 'Nara deer park & Tōdai-ji', { city: 'Nara' }),
        item('d2-i3', 'sight', 'Fushimi Inari'),
        item('d2-i4', 'activity', 'Tea ceremony'),
        item('d2-i5', 'food', 'Nishiki Market'),
      ],
    },
    { date: '2027-06-16', city: 'Kyoto', title: 'Fly home', locked: false, items: [item('d3-i1', 'transit', 'Fly home', { time: '16:00' })] },
  ];
  return { days, wishes };
}

describe('fairness.score (SPEC 7.4 worked example)', () => {
  it('weights hard 2 and soft 1, counts partly as half and reports the lowest member', () => {
    const { days, wishes } = workedExample();
    const fairness = score({ days }, { trip, wishes, ideas: [] });

    // Ann: (2 × 1 + 1 × 0.5) / 3 = 83.3 → 83
    expect(fairness.perMember.ann!.score).toBe(83);
    // Ben: (2 × 0.5 + 1 × 1) / 3 = 66.7 → 67 (one day has 3 plans: partly met)
    expect(fairness.perMember.ben!.score).toBe(67);
    expect(fairness.group).toBe(75);
    expect(fairness.lowest).toEqual({ memberId: 'ben', score: 67 });

    expect(fairness.perMember.ann!.gets).toEqual(['$150/night max']);
    expect(fairness.perMember.ann!.givesUp).toEqual([{ label: 'Boutique stays', reason: 'Tokyo hotel and Mid-range ryokan instead' }]);
    expect(fairness.perMember.ben!.gets).toEqual(['Nara day trip']);
    expect(fairness.perMember.ben!.givesUp[0]).toEqual({ label: 'Max 2 plans/day', reason: 'Tuesday has 3 plans' });
    expect(fairness.perMember.ben!.wishResults.map((result) => result.result)).toEqual(['partly', 'met']);
    expect(fairness.breaksHardLimit).toEqual([]);
    expect(fairness.method).toBe(FAIRNESS_METHOD_TEXT);
    expect(fairness.method).toMatch(/Hard limits weigh twice/);
  });

  it('marks a budget within 10% as partly met and a bigger miss as a broken hard limit', () => {
    const { days, wishes } = workedExample();
    const tighter = wishes.map((entry) => (entry.type === 'budget' ? { ...entry, value: { money: { amount: 135, currency: 'USD' as const, per: 'night' as const } } } : entry));
    const partly = score({ days }, { trip, wishes: tighter, ideas: [] });
    expect(partly.perMember.ann!.wishResults[0]!.result).toBe('partly');
    expect(partly.perMember.ann!.givesUp[0]!.reason).toBe('Avg. $145/night, a little over $135');
    expect(partly.breaksHardLimit).toEqual([]);

    const broke = wishes.map((entry) => (entry.type === 'budget' ? { ...entry, value: { money: { amount: 120, currency: 'USD' as const, per: 'night' as const } } } : entry));
    const unmet = score({ days }, { trip, wishes: broke, ideas: [] });
    expect(unmet.perMember.ann!.wishResults[0]!.result).toBe('unmet');
    expect(unmet.perMember.ann!.score).toBe(17);
    expect(unmet.breaksHardLimit).toEqual([{ memberId: 'ann', wishId: broke[0]!.id }]);
  });

  it('treats a hard date range as partly met when the member joins later, and unmet when the plan counts them in', () => {
    const dates = wish('ben', 'dates', 'Jun 15–16 only', 'hard', { from: '2027-06-15', to: '2027-06-16' });
    const { days } = workedExample();
    const joinsLater = structuredClone(days);
    for (const entry of joinsLater[0]!.items) entry.participants = ['ann'];
    expect(evaluateWish(dates, joinsLater, { trip, ideas: [] })).toEqual({ result: 'partly', reason: 'Joins on Jun 15, so misses a day' });
    expect(evaluateWish(dates, days, { trip, ideas: [] }).result).toBe('unmet');
  });

  it('meets a diet when unsuitable food has an alternative, and flags it otherwise', () => {
    const diet = wish('ben', 'diet', 'Vegetarian', 'hard', { diet: 'vegetarian' });
    const ramen: Idea = {
      id: 'i-ramen',
      tripId: 't',
      title: 'Ichiran',
      category: 'food',
      categoryReason: 'Food',
      price: { status: 'notFound' },
      hours: { status: 'notFound' },
      location: { status: 'notFound' },
      links: [],
      sharedBy: 'ann',
      source: { kind: 'manual' },
      status: 'shortlisted',
      votes: [],
      readable: true,
      warnings: [{ text: 'Pork broth', certainty: 'estimated', aboutMemberId: 'ben' }],
      tags: [],
      createdAt: trip.createdAt,
      updatedAt: trip.createdAt,
    };
    const { days } = workedExample();
    const flagged = structuredClone(days);
    flagged[0]!.items.push(item('d1-i3', 'food', 'Ichiran', { ideaId: 'i-ramen', source: 'idea' }));
    expect(evaluateWish(diet, flagged, { trip, ideas: [ramen] }).result).toBe('partly');

    const withAlternative = structuredClone(flagged);
    withAlternative[0]!.items[2]!.participants = ['ann'];
    withAlternative[0]!.items.push(item('d1-i4', 'food', 'Vegetarian ramen nearby', { participants: ['ben'] }));
    expect(evaluateWish(diet, withAlternative, { trip, ideas: [ramen] }).result).toBe('met');
  });

  it('counts a FairVoyage pick for a profile interest like a met nice-to-have', () => {
    const { days, wishes } = workedExample();
    const picked = structuredClone(days);
    picked[0]!.items[1]!.pickedFor = { memberId: 'ben', interest: 'temples' };
    const fairness = score({ days: picked }, { trip, wishes, ideas: [] });
    // Ben: (2 × 0.5 + 1 + 1) / 4 = 75
    expect(fairness.perMember.ben!.score).toBe(75);
    expect(fairness.perMember.ben!.gets).toContain('Senso-ji (temples)');
  });

  it('finds long travel days: a day trip plus another stop', () => {
    const { days } = workedExample();
    expect(longTravelDays(days).map((day) => day.date)).toEqual(['2027-06-15']);
  });
});
