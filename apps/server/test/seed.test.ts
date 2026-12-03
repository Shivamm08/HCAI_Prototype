import { formatDateRange, weekdayShort, type Message } from '@fairvoyage/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { detect } from '../src/domain/conflicts';
import { forPersona } from '../src/domain/digest';
import { buildSeed } from '../src/seed';
import { store } from '../src/store';
import { useDemoConfig } from './helpers';

const seed = buildSeed();
const trips = Object.values(seed.trips);
const memberIds = new Set(seed.members.map((member) => member.id));

/** Everything a quote may be taken from: the text, the link preview and attachment names. */
function sourceTexts(message: Message): string[] {
  const link = message.link;
  return [
    message.text,
    ...(link ? [link.url, link.site, link.title, link.priceText ?? '', link.caption ?? ''] : []),
    ...(message.attachments ?? []).map((attachment) => attachment.name),
  ].filter(Boolean);
}

describe('seed data (SPEC section 6)', () => {
  beforeEach(() => {
    useDemoConfig();
    store.reset();
  });

  it('has the three demo trips with their members', () => {
    expect(Object.keys(seed.trips)).toEqual(['japan', 'iberia', 'lisbon']);
    expect(seed.trips.japan!.trip.memberIds).toEqual(['alex', 'sarah', 'ken', 'mia']);
    expect(seed.trips.iberia!.trip.memberIds).toEqual(['alex', 'priya', 'tom', 'jonas']);
    expect(seed.trips.lisbon!.trip.memberIds).toEqual(['alex', 'sarah', 'mia']);
    expect([...memberIds]).toEqual(['alex', 'sarah', 'ken', 'mia', 'priya', 'tom', 'jonas']);
    for (const id of memberIds) expect(seed.profiles[id]?.memberId).toBe(id);
  });

  it('uses unique ids for every entity', () => {
    const ids: string[] = [];
    for (const state of trips) {
      ids.push(state.trip.id);
      ids.push(...state.messages.map((message) => message.id));
      ids.push(...state.messages.flatMap((message) => (message.attachments ?? []).map((attachment) => attachment.id)));
      ids.push(...state.wishes.map((wish) => wish.id));
      ids.push(...state.ideas.map((idea) => idea.id));
      ids.push(...state.conflicts.map((item) => item.id));
      ids.push(...state.conflicts.flatMap((item) => item.suggestions.map((suggestion) => suggestion.id)));
      ids.push(...state.polls.map((poll) => poll.id));
      ids.push(...state.plans.map((plan) => plan.id));
      ids.push(...state.activity.map((event) => event.id));
      for (const plan of state.plans) {
        const itemIds = plan.days.flatMap((day) => day.items.map((item) => item.id));
        expect(new Set(itemIds).size).toBe(itemIds.length);
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('only references members that exist and belong to the trip', () => {
    for (const { trip, messages, wishes, ideas, conflicts, polls, plans, readMarkers } of trips) {
      const inTrip = (id: string): boolean => trip.memberIds.includes(id);
      for (const id of trip.memberIds) expect(memberIds.has(id), `${trip.id}: ${id}`).toBe(true);
      expect(inTrip(trip.createdBy)).toBe(true);
      for (const message of messages) expect(inTrip(message.authorId) || ['fairvoyage', 'system'].includes(message.authorId)).toBe(true);
      for (const wish of wishes) expect(inTrip(wish.memberId), wish.id).toBe(true);
      for (const idea of ideas) {
        expect(idea.sharedBy === 'fairvoyage' || inTrip(idea.sharedBy), idea.id).toBe(true);
        for (const voter of idea.votes) expect(inTrip(voter), `${idea.id} vote ${voter}`).toBe(true);
      }
      for (const item of conflicts) {
        for (const id of item.memberIds) expect(inTrip(id)).toBe(true);
        for (const fact of item.facts) if (fact.ownerId) expect(inTrip(fact.ownerId)).toBe(true);
        for (const suggestion of item.suggestions) for (const id of Object.keys(suggestion.fits)) expect(inTrip(id)).toBe(true);
      }
      for (const poll of polls) {
        expect(inTrip(poll.createdBy)).toBe(true);
        for (const id of Object.keys(poll.votes)) expect(inTrip(id)).toBe(true);
      }
      for (const plan of plans) {
        expect(Object.keys(plan.approvals).sort()).toEqual([...trip.memberIds].sort());
        for (const id of Object.keys(plan.fairness.perMember)) expect(inTrip(id)).toBe(true);
        for (const item of plan.days.flatMap((day) => day.items)) {
          if (item.booking?.assigneeId) expect(inTrip(item.booking.assigneeId)).toBe(true);
          for (const id of item.participants ?? []) expect(inTrip(id)).toBe(true);
        }
      }
      for (const id of Object.keys(readMarkers)) expect(inTrip(id)).toBe(true);
    }
  });

  it('takes every quote verbatim from its source message', () => {
    for (const state of trips) {
      const byId = new Map(state.messages.map((message) => [message.id, message]));
      const quoted = [...state.wishes, ...state.ideas].filter((item) => item.source.messageId);
      expect(quoted.length).toBeGreaterThan(0);
      for (const item of quoted) {
        const message = byId.get(item.source.messageId!);
        expect(message, `${item.id} → ${item.source.messageId}`).toBeDefined();
        const quote = item.source.quote!;
        expect(sourceTexts(message!).some((text) => text.includes(quote)), `${item.id}: "${quote}"`).toBe(true);
      }
      for (const idea of state.ideas) {
        const message = idea.source.messageId ? byId.get(idea.source.messageId) : undefined;
        for (const detail of [idea.price, idea.hours, idea.location]) {
          if (detail.status === 'notFound') expect(detail.value).toBeUndefined();
          if (detail.status === 'extracted') {
            expect(detail.sourceQuote, idea.id).toBeDefined();
            expect(sourceTexts(message!).some((text) => text.includes(detail.sourceQuote!)), `${idea.id}: ${detail.sourceQuote}`).toBe(true);
          }
        }
      }
      for (const wish of state.wishes.filter((item) => item.source.kind === 'profile')) expect(wish.source.messageId).toBeUndefined();
    }
  });

  it('points every chip and conflict at things that exist', () => {
    for (const state of trips) {
      const wishIds = new Set(state.wishes.map((wish) => wish.id));
      const ideaIds = new Set(state.ideas.map((idea) => idea.id));
      for (const chip of state.messages.flatMap((message) => message.chips ?? [])) {
        expect((chip.kind === 'wish' ? wishIds : ideaIds).has(chip.refId), chip.refId).toBe(true);
      }
      for (const item of state.conflicts) for (const id of item.wishIds) expect(wishIds.has(id), id).toBe(true);
      for (const plan of state.plans) {
        for (const item of plan.days.flatMap((day) => day.items)) if (item.ideaId) expect(ideaIds.has(item.ideaId), item.ideaId).toBe(true);
        for (const result of Object.values(plan.fairness.perMember).flatMap((member) => member.wishResults)) {
          expect(wishIds.has(result.wishId), result.wishId).toBe(true);
        }
      }
    }
  });

  it('computes weekday labels from the real 2027 dates', () => {
    expect(weekdayShort('2027-06-14')).toBe('Mon');
    expect(weekdayShort('2027-06-18')).toBe('Fri');
    expect(weekdayShort('2027-05-07')).toBe('Fri');
    expect(formatDateRange('2027-06-14', '2027-06-19')).toBe('Jun 14–19');
    for (const state of trips) expect(state.trip.dateWindow.from.startsWith('2027-')).toBe(true);
  });

  it('reproduces both Japan conflicts from the seeded wishes and ideas', () => {
    const state = store.requireTripState('japan');
    const detected = detect(state);
    expect(detected.map((item) => item.id).sort()).toEqual(['c-budget-ryokan', 'c-pace-nara']);
    for (const item of detected) {
      const seeded = state.conflicts.find((candidate) => candidate.id === item.id)!;
      expect(item.title).toBe(seeded.title);
      expect(item.memberIds).toEqual(seeded.memberIds);
      expect(item.wishIds).toEqual(seeded.wishIds);
      expect(item.facts).toEqual(seeded.facts);
    }
    expect(detect(store.requireTripState('iberia'))).toEqual([]);
  });

  it("gives Alex the Japan catch-up card from SPEC 6.2", () => {
    const digest = forPersona('japan', 'alex');
    expect(digest).toMatchObject({ newMessages: 5, newIdeas: 3, wishesToConfirm: 1, newConflicts: 1, firstNewMessageId: 'japan-m09' });
    expect(forPersona('japan', 'sarah')).toMatchObject({ newMessages: 0, newConflicts: 0 });
  });

  it('seeds Lisbon as an agreed plan v2 at about 88% fair', () => {
    const lisbon = seed.trips.lisbon!;
    const v2 = lisbon.plans.find((plan) => plan.version === 2)!;
    expect(v2.status).toBe('approved');
    expect(v2.fairness.group).toBe(88);
    expect(v2.days).toHaveLength(3);
    expect(lisbon.trip.stage).toBe('agreed');
  });
});
