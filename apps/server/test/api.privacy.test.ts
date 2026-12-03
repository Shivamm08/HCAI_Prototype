import type { Conflict, PollView, TripBundle, Wish } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startTestServer, type TestServer } from './helpers';

// Two privacy promises of the API (SPEC 7.3 and 9):
// 1. blind votes never reach a client before everyone has voted;
// 2. private wishes reach other personas only as "Private limit".

let server: TestServer;

beforeEach(async () => {
  server = await startTestServer();
});

afterEach(async () => {
  await server.close();
});

const pollOf = (bundle: TripBundle): PollView => bundle.polls.find((poll) => poll.id === 'p-where')!;

describe('blind poll API', () => {
  it('never sends votes before everyone has voted, to any persona', async () => {
    const ownVotes: Record<string, string | undefined> = { alex: undefined, tom: 'spain', priya: 'portugal', jonas: 'portugal' };
    for (const [persona, own] of Object.entries(ownVotes)) {
      const { status, body, text } = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: persona });
      expect(status).toBe(200);
      const poll = pollOf(body);
      expect(poll.status).toBe('open');
      expect(poll.blind).toBe(true);
      expect([...poll.votedMemberIds].sort()).toEqual(['jonas', 'priya', 'tom']);
      expect(poll.myVote).toBe(own);
      expect(poll.results).toBeUndefined();
      expect(poll).not.toHaveProperty('votes');
      // Nothing in the raw poll JSON hints at anyone's choice ("votes" also exists on ideas, so check the poll part).
      const pollJson = JSON.stringify(JSON.parse(text).polls);
      expect(pollJson).not.toContain('"votes"');
      expect(pollJson).not.toContain('"results"');
    }
  });

  it('keeps a changed vote secret while the poll is still blind', async () => {
    const changed = await server.request<PollView>('POST', '/api/trips/iberia/polls/p-where/vote', { as: 'tom', body: { optionId: 'portugal' } });
    expect(changed.status).toBe(200);
    expect(changed.body.myVote).toBe('portugal');
    expect(changed.body.results).toBeUndefined();
    expect(changed.text).not.toContain('"votes"');

    const asPriya = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: 'priya' });
    expect(pollOf(asPriya.body).results).toBeUndefined();
    expect(pollOf(asPriya.body).myVote).toBe('portugal');
  });

  it('reveals the results when the last person votes and opens the tie-breaker on 2–2', async () => {
    const vote = await server.request<PollView>('POST', '/api/trips/iberia/polls/p-where/vote', { as: 'alex', body: { optionId: 'spain' } });
    expect(vote.status).toBe(200);
    expect(vote.body.status).toBe('tied');
    expect(vote.body.results).toEqual({ spain: ['alex', 'tom'], portugal: ['priya', 'jonas'] });
    expect(vote.body.tieBreaker?.suggestions.map((suggestion) => suggestion.title)).toEqual([
      'Start in Seville, end in Lisbon',
      'Porto + Galicia',
      'Algarve coast + Seville day trip',
    ]);
    expect(vote.text).not.toContain('"votes"');

    const asJonas = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: 'jonas' });
    expect(pollOf(asJonas.body).results).toEqual({ spain: ['alex', 'tom'], portugal: ['priya', 'jonas'] });
  });

  it('hides the results again when the last vote is taken back (Undo)', async () => {
    await server.request('POST', '/api/trips/iberia/polls/p-where/vote', { as: 'alex', body: { optionId: 'spain' } });
    const undone = await server.request<PollView>('POST', '/api/trips/iberia/polls/p-where/vote', { as: 'alex', body: { optionId: null } });
    expect(undone.status).toBe(200);
    expect(undone.body.status).toBe('open');
    expect(undone.body.results).toBeUndefined();
    expect(undone.body.tieBreaker).toBeUndefined();
    expect(undone.body.myVote).toBeUndefined();
    expect([...undone.body.votedMemberIds].sort()).toEqual(['jonas', 'priya', 'tom']);
  });

  it('rejects options that do not exist', async () => {
    const response = await server.request('POST', '/api/trips/iberia/polls/p-where/vote', { as: 'alex', body: { optionId: 'italy' } });
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ code: 'option_not_found' });
  });
});

describe('private wishes', () => {
  const jonasBudget = 'iberia-w-jonas-budget';

  it('are masked for other personas and complete for the owner', async () => {
    const patched = await server.request<Wish>('PATCH', `/api/trips/iberia/wishes/${jonasBudget}`, { as: 'jonas', body: { visibility: 'private' } });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({ visibility: 'private', label: '€400 all-in' });

    for (const persona of ['alex', 'tom', 'priya']) {
      const { body } = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: persona });
      const wish = body.wishes.find((item) => item.id === jonasBudget)!;
      expect(wish.label).toBe('Private limit');
      expect(wish.value).toBeUndefined();
      expect(wish.source.quote).toBeUndefined();
      expect(JSON.stringify(wish)).not.toContain('400');
      const chip = body.messages.flatMap((message) => message.chips ?? []).find((item) => item.refId === jonasBudget);
      expect(chip?.label).toBe('Private limit');
    }

    const asJonas = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: 'jonas' });
    const own = asJonas.body.wishes.find((item) => item.id === jonasBudget)!;
    expect(own.label).toBe('€400 all-in');
    expect(own.value?.money?.amount).toBe(400);
  });

  it('are visible to the group by default (transparent by default)', async () => {
    const { body } = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: 'alex' });
    expect(body.wishes.find((item) => item.id === jonasBudget)).toMatchObject({ label: '€400 all-in', visibility: 'group' });
  });

  it('can only be changed by their owner', async () => {
    const response = await server.request('PATCH', `/api/trips/iberia/wishes/${jonasBudget}`, { as: 'alex', body: { status: 'dismissed' } });
    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({ code: 'not_owner' });
  });

  it('do not leak through conflict facts', async () => {
    await server.request('PATCH', '/api/trips/japan/wishes/japan-w-alex-budget', { as: 'alex', body: { visibility: 'private' } });

    const asSarah = await server.request<TripBundle>('GET', '/api/trips/japan', { as: 'sarah' });
    const seenBySarah = asSarah.body.conflicts.find((item: Conflict) => item.id === 'c-budget-ryokan')!;
    expect(seenBySarah.facts).toContainEqual({ value: 'Private', label: "Alex's private limit", ownerId: 'alex' });
    expect(seenBySarah.facts).toContainEqual({ value: '$220', label: 'Your Ryokan', ownerId: 'sarah' });

    const asAlex = await server.request<TripBundle>('GET', '/api/trips/japan', { as: 'alex' });
    const seenByAlex = asAlex.body.conflicts.find((item: Conflict) => item.id === 'c-budget-ryokan')!;
    expect(seenByAlex.facts).toContainEqual({ value: '$150', label: 'Your max / night', ownerId: 'alex' });
  });
});
