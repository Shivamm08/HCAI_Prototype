import type { Message, PollView, TripBundle, TripSummary } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QUIET_UNDO_MS } from '../src/domain/conflicts';
import { castVote, createPoll, decidesDestinations, destinationsOf, isRevealed, pickCompromise, toPollView } from '../src/domain/polls';
import { store, type StoredPoll } from '../src/store';
import { startTestServer, useDemoConfig, type TestServer } from './helpers';

// Blind votes, the automatic reveal, the AI tie-breaker and its second round (SPEC 3.6 and 7.3).
// The most important promise: nobody learns anyone else's choice before everyone has voted.

const IBERIA = ['alex', 'priya', 'tom', 'jonas'];
const later = (ms: number) => store.setClock(() => new Date(Date.now() + ms));

describe('poll views', () => {
  beforeEach(() => {
    useDemoConfig();
    store.reset();
  });

  const seeded = (): StoredPoll => store.requirePoll('iberia', 'p-where');

  it('shows a blind open poll only as who has voted plus the viewer’s own vote', () => {
    for (const viewer of IBERIA) {
      const view = toPollView(seeded(), viewer, IBERIA);
      expect(view).not.toHaveProperty('votes');
      expect(view.results).toBeUndefined();
      expect(view.votedMemberIds).toEqual(['priya', 'tom', 'jonas']);
      expect(view.myVote).toBe(seeded().votes[viewer]);
      // The view is a copy: changing it never touches the stored votes.
      expect(JSON.stringify(view)).not.toMatch(/"(spain|portugal)"\s*:\s*\[/);
    }
    expect(isRevealed(seeded(), IBERIA)).toBe(false);
  });

  it('shows results of an open poll that is not blind, and of a blind poll once everyone voted', () => {
    const open = { ...structuredClone(seeded()), blind: false };
    expect(toPollView(open, 'alex', IBERIA).results).toEqual({ spain: ['tom'], portugal: ['priya', 'jonas'] });
    const everyone = { ...structuredClone(seeded()), votes: { ...seeded().votes, alex: 'spain' } };
    expect(isRevealed(everyone, IBERIA)).toBe(true);
    expect(toPollView(everyone, 'tom', IBERIA).results).toEqual({ spain: ['alex', 'tom'], portugal: ['priya', 'jonas'] });
  });

  it('ignores votes of people who left the trip', () => {
    const poll = { ...structuredClone(seeded()), votes: { ...seeded().votes, alex: 'spain', sarah: 'spain' } };
    expect(toPollView(poll, 'alex', IBERIA).votedMemberIds).toEqual(IBERIA);
    expect(toPollView(poll, 'alex', IBERIA).results?.spain).toEqual(['alex', 'tom']);
  });

  it('reads destinations from the winning option', () => {
    expect(destinationsOf('Portugal', 'Porto & Lisbon')).toEqual(['Porto', 'Lisbon']);
    expect(destinationsOf('Spain', 'Seville & Andalusian coast')).toEqual(['Seville']);
    expect(destinationsOf('Brazil', 'Rio de Janeiro, São Paulo')).toEqual(['Rio de Janeiro', 'São Paulo']);
    expect(destinationsOf('Iceland')).toEqual(['Iceland']);
    expect(destinationsOf('Coast', 'beaches and sun')).toEqual(['Coast']);
  });

  it('only lets destination votes set the trip’s destinations', () => {
    expect(decidesDestinations({}, { destinationUndecided: true })).toBe(true);
    expect(decidesDestinations({}, { destinationUndecided: false })).toBe(false);
    expect(decidesDestinations({ topic: 'other' }, { destinationUndecided: true })).toBe(false);
    expect(decidesDestinations({ topic: 'destination' }, { destinationUndecided: false })).toBe(true);
  });
});

describe('polls API', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startTestServer();
    store.setClock(() => new Date());
  });
  afterEach(async () => {
    store.setClock(() => new Date());
    await server.close();
  });

  const bundle = async (as = 'alex', tripId = 'iberia') => (await server.request<TripBundle>('GET', `/api/trips/${tripId}`, { as })).body;
  const pollOf = (trip: TripBundle, id = 'p-where'): PollView => trip.polls.find((poll) => poll.id === id)!;
  const vote = (as: string, optionId: string | null, pollId = 'p-where') =>
    server.request<PollView>('POST', `/api/trips/iberia/polls/${pollId}/vote`, { as, body: { optionId } });
  const pick = (as: string, suggestionId: string | null) =>
    server.request<PollView>('POST', '/api/trips/iberia/polls/p-where/pick', { as, body: { suggestionId } });
  const aiMessages = (trip: TripBundle): Message[] => trip.messages.filter((message) => message.authorId === 'fairvoyage');

  describe('blind voting', () => {
    it('never leaks a choice before everyone voted: not in polls, chips, messages, activity or the trips list', async () => {
      const activityBefore = store.requireTripState('iberia').activity.length;
      const messagesBefore = store.requireTripState('iberia').messages.length;
      await vote('tom', 'portugal');
      await vote('tom', 'spain');
      // Casting a blind vote leaves no trace anyone else can read.
      expect(store.requireTripState('iberia').activity).toHaveLength(activityBefore);
      expect(store.requireTripState('iberia').messages).toHaveLength(messagesBefore);
      for (const persona of IBERIA) {
        const raw = await server.request<TripBundle>('GET', '/api/trips/iberia', { as: persona });
        const poll = pollOf(raw.body);
        expect(poll.results).toBeUndefined();
        expect(poll).not.toHaveProperty('votes');
        expect(poll.myVote).toBe({ alex: undefined, priya: 'portugal', tom: 'spain', jonas: 'portugal' }[persona]);
        const pollJson = JSON.stringify(JSON.parse(raw.text).polls);
        expect(pollJson).not.toMatch(/"votes"|"results"/);
        // Messages and the digest never name anybody's option either.
        const others = raw.body.messages.filter((message) => message.authorId === 'fairvoyage' || message.kind === 'system');
        expect(others.map((message) => message.text).join(' ')).not.toMatch(/\b(voted|chose|picked) (Spain|Portugal)\b/i);
        expect(JSON.stringify(raw.body.digest)).not.toMatch(/spain|portugal/i);

        const trips = await server.request<TripSummary[]>('GET', '/api/trips', { as: persona });
        expect(JSON.stringify(trips.body)).not.toMatch(/"(spain|portugal)"/);
      }
    });

    it('lets people change and take back their vote until it is decided', async () => {
      expect((await vote('tom', 'portugal')).body).toMatchObject({ myVote: 'portugal', status: 'open' });
      const retracted = await vote('jonas', null);
      expect(retracted.body.myVote).toBeUndefined();
      expect(retracted.body.votedMemberIds).toEqual(['priya', 'tom']);
      expect(retracted.body.results).toBeUndefined();
    });

    it('reveals automatically and decides when there is a winner', async () => {
      const decided = await vote('alex', 'portugal');
      expect(decided.body).toMatchObject({ status: 'decided', decidedOptionId: 'portugal' });
      expect(decided.body.results).toEqual({ spain: ['tom'], portugal: ['alex', 'priya', 'jonas'] });

      const iberia = await bundle('tom');
      expect(iberia.trip).toMatchObject({ destinations: ['Porto', 'Lisbon'], destinationUndecided: false });
      expect(aiMessages(iberia).at(-1)).toMatchObject({
        text: 'Portugal it is, 3–1. Tom\'s “Beach + tapas” still counts in the plan. I set the trip to Porto and Lisbon, so you can draft the plan.',
        action: { label: 'Draft the plan', to: '/trips/iberia/plan' },
      });
      // Votes are no longer secret, but nobody can vote any more.
      const refused = await vote('tom', 'portugal');
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'poll_decided' });
    });

    it('lets the member whose vote decided it undo that vote for a short while', async () => {
      const before = (await bundle()).messages.length;
      await vote('alex', 'portugal');
      const undone = await vote('alex', null);
      expect(undone.status).toBe(200);
      expect(undone.body).toMatchObject({ status: 'open', votedMemberIds: ['priya', 'tom', 'jonas'] });
      expect(undone.body.results).toBeUndefined();
      expect(undone.body.decidedOptionId).toBeUndefined();
      const iberia = await bundle();
      expect(iberia.trip).toMatchObject({ destinations: [], destinationUndecided: true });
      expect(iberia.messages).toHaveLength(before);
    });

    it('does not let anyone else, or anyone later, undo a decision', async () => {
      await vote('alex', 'portugal');
      expect((await vote('tom', null)).status).toBe(409);
      later(QUIET_UNDO_MS + 1000);
      expect((await vote('alex', null)).body).toMatchObject({ code: 'poll_decided' });
    });

    it('keeps the decision once a plan was drafted from it', async () => {
      await vote('alex', 'portugal');
      expect((await server.request('POST', '/api/trips/iberia/plans', { body: {} })).status).toBe(201);
      later(1000);
      expect((await vote('alex', null)).status).toBe(409);
    });
  });

  describe('tie-breaker', () => {
    it('opens on a 2–2 tie with 3 compromises that fit-check every member', async () => {
      const tied = await vote('alex', 'spain');
      expect(tied.body.status).toBe('tied');
      expect(tied.body.results).toEqual({ spain: ['alex', 'tom'], portugal: ['priya', 'jonas'] });
      const suggestions = tied.body.tieBreaker!.suggestions;
      expect(suggestions.map((suggestion) => suggestion.id)).toEqual(['p-where-t1', 'p-where-t2', 'p-where-t3']);
      expect(suggestions.map((suggestion) => suggestion.title)).toEqual([
        'Start in Seville, end in Lisbon',
        'Porto + Galicia',
        'Algarve coast + Seville day trip',
      ]);
      for (const suggestion of suggestions) {
        expect(Object.keys(suggestion.fits).sort()).toEqual([...IBERIA].sort());
        expect(suggestion.estimatedCost).toMatchObject({ certainty: 'estimated', perPerson: { currency: 'EUR' } });
        expect(suggestion.why.length).toBeGreaterThan(0);
        expect(suggestion.tradeOff.length).toBeGreaterThan(0);
      }
      expect(suggestions[0]!.fits).toEqual({ alex: 'fits', priya: 'partly', tom: 'fits', jonas: 'fits' });
      expect(tied.body.tieBreaker!.picks).toEqual({});

      const message = aiMessages(await bundle('priya')).at(-1)!;
      expect(message.text).toBe("It's a tie, 2–2. I suggested 3 compromises. Pick the one you can live with.");
      expect(message.action).toEqual({ label: 'See compromises', to: '/trips/iberia/decide/polls/p-where' });
      expect((await bundle('alex')).trip.stage).toBe('sorting');
    });

    it('needs a tie before anyone can pick', async () => {
      const refused = await pick('alex', 'p-where-t1');
      expect(refused.status).toBe(409);
      expect(refused.body).toMatchObject({ code: 'not_tied' });
    });

    it('decides on a strict majority of picks (not blind), updates the trip and says so in the chat', async () => {
      await vote('alex', 'spain');
      expect((await pick('tom', 'p-where-t1')).body.tieBreaker?.picks).toEqual({ tom: 'p-where-t1' });
      expect((await pick('priya', 'p-where-t2')).body.status).toBe('tied');
      expect((await pick('jonas', 'p-where-t1')).body.status).toBe('tied');
      expect((await pick('nobody-here', 'p-where-t1')).status).toBe(400);
      expect((await pick('alex', 'p-where-t9')).body).toMatchObject({ code: 'suggestion_not_found' });

      const decided = await pick('alex', 'p-where-t1');
      expect(decided.body).toMatchObject({ status: 'decided', decidedSuggestionId: 'p-where-t1' });
      const iberia = await bundle('jonas');
      expect(iberia.trip).toMatchObject({ destinations: ['Seville', 'Lisbon'], destinationUndecided: false });
      expect(aiMessages(iberia).at(-1)).toMatchObject({
        text:
          'The group picked “Start in Seville, end in Lisbon” (3 of 4). Trade-off: One long travel day. ' +
          "Priya's Porto wish moves to next time. I set the trip to Seville and Lisbon, so you can draft the plan.",
        action: { label: 'Draft the plan', to: '/trips/iberia/plan' },
      });
      expect(iberia.trip.stage).toBe('planning');
      expect((await pick('priya', 'p-where-t1')).body).toMatchObject({ code: 'poll_decided' });
    });

    it('lets the member whose pick decided it undo the pick', async () => {
      await vote('alex', 'spain');
      await server.request('POST', '/api/demo/iberia/everyone-picks', { as: 'alex' });
      const messages = (await bundle()).messages.length;
      await pick('alex', 'p-where-t1');
      const undone = await pick('alex', null);
      expect(undone.body).toMatchObject({ status: 'tied', tieBreaker: { picks: { tom: 'p-where-t1', jonas: 'p-where-t1', priya: 'p-where-t2' } } });
      expect(undone.body.decidedSuggestionId).toBeUndefined();
      const iberia = await bundle();
      expect(iberia.trip).toMatchObject({ destinations: [], destinationUndecided: true });
      expect(iberia.messages).toHaveLength(messages);
      // A vote cannot undo a pick.
      await pick('alex', 'p-where-t1');
      expect((await vote('alex', null)).body).toMatchObject({ code: 'poll_decided' });
    });

    it('goes "Back to options": a changed vote can settle the tie directly', async () => {
      await vote('alex', 'spain');
      await pick('priya', 'p-where-t2');
      const decided = await vote('tom', 'portugal');
      expect(decided.body).toMatchObject({ status: 'decided', decidedOptionId: 'portugal' });
      expect((await bundle()).trip.destinations).toEqual(['Porto', 'Lisbon']);
    });

    it('hides results again when a vote is taken back, and restores the same tie when it comes back', async () => {
      const before = (await bundle()).messages.length;
      await vote('alex', 'spain');
      await pick('tom', 'p-where-t1');
      const reopened = await vote('alex', null);
      expect(reopened.body).toMatchObject({ status: 'open' });
      expect(reopened.body.results).toBeUndefined();
      expect(reopened.body.tieBreaker).toBeUndefined();
      expect((await bundle()).messages).toHaveLength(before);

      const tiedAgain = await vote('alex', 'spain');
      expect(tiedAgain.body.tieBreaker?.picks).toEqual({ tom: 'p-where-t1' });
      expect((await bundle()).messages).toHaveLength(before + 1);
    });

    it('masks private amounts in the compromises for everyone but the owner', async () => {
      await server.request('PATCH', '/api/trips/iberia/wishes/iberia-w-jonas-budget', { as: 'jonas', body: { visibility: 'private' } });
      await vote('alex', 'spain');
      const asTom = pollOf(await bundle('tom')).tieBreaker!.suggestions[0]!;
      expect(asTom.why).not.toContain('€400');
      expect(asTom.why).toContain('a private limit');
      const asJonas = pollOf(await bundle('jonas')).tieBreaker!.suggestions[0]!;
      expect(asJonas.why).toContain('€400');
    });
  });

  describe('Ask the group', () => {
    it('creates a blind poll by default and announces it in the chat', async () => {
      const created = await server.request<PollView>('POST', '/api/trips/japan/polls', {
        as: 'ken',
        body: { question: 'Ramen or sushi on day 1?', options: ['Ramen', { label: 'Sushi', description: 'Tsukiji' }, 'Both'] },
      });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ question: 'Ramen or sushi on day 1?', blind: true, status: 'open', createdBy: 'ken', votedMemberIds: [] });
      expect(created.body.options).toEqual([
        { id: 'ramen', label: 'Ramen' },
        { id: 'sushi', label: 'Sushi', description: 'Tsukiji' },
        { id: 'both', label: 'Both' },
      ]);
      const japan = await bundle('alex', 'japan');
      expect(japan.messages.at(-1)).toMatchObject({
        authorId: 'fairvoyage',
        text: 'Ken started a vote: Ramen or sushi on day 1? Votes stay hidden until everyone has voted.',
        action: { label: 'Vote', to: `/trips/japan/decide/polls/${created.body.id}` },
      });
    });

    it('validates the question and 2–4 different options', async () => {
      const ask = (body: unknown) => server.request<{ code: string }>('POST', '/api/trips/japan/polls', { body });
      expect((await ask({ question: '', options: ['A', 'B'] })).status).toBe(400);
      expect((await ask({ question: 'Q?', options: ['A'] })).status).toBe(400);
      expect((await ask({ question: 'Q?', options: ['A', 'B', 'C', 'D', 'E'] })).status).toBe(400);
      expect((await ask({ question: 'Q?', options: ['Ramen', ' ramen '] })).body).toMatchObject({ code: 'duplicate_options' });
      expect((await ask({ question: 'Q?', options: ['A', 'B'], topic: 'weather' })).status).toBe(400);
    });

    it('shows a poll that is not blind as votes come in, and never changes destinations for other topics', async () => {
      const created = await server.request<PollView>('POST', '/api/trips/japan/polls', {
        as: 'alex',
        body: { question: 'Ramen or sushi?', options: ['Ramen', 'Sushi'], blind: false },
      });
      const id = created.body.id;
      const first = await server.request<PollView>('POST', `/api/trips/japan/polls/${id}/vote`, { as: 'alex', body: { optionId: 'sushi' } });
      expect(first.body.results).toEqual({ ramen: [], sushi: ['alex'] });
      for (const persona of ['sarah', 'ken', 'mia']) {
        await server.request('POST', `/api/trips/japan/polls/${id}/vote`, { as: persona, body: { optionId: 'sushi' } });
      }
      const japan = await bundle('alex', 'japan');
      expect(pollOf(japan, id)).toMatchObject({ status: 'decided', decidedOptionId: 'sushi' });
      expect(japan.trip.destinations).toEqual(['Tokyo', 'Kyoto']);
      expect(japan.messages.at(-1)).toMatchObject({ text: 'Sushi it is, 4–0.', action: { label: 'See the result' } });
    });

    it('lets an undecided trip ask about something else without touching its destinations', async () => {
      const created = await server.request<PollView>('POST', '/api/trips/iberia/polls', {
        as: 'tom',
        body: { question: 'Hostel or hotel?', options: ['Hostel', 'Hotel'], topic: 'other' },
      });
      for (const persona of IBERIA) await vote(persona, 'hostel', created.body.id);
      expect((await bundle()).trip).toMatchObject({ destinations: [], destinationUndecided: true });
    });
  });

  describe('domain functions', () => {
    it('cast and pick as other members (used by demo actions)', async () => {
      await castVote('iberia', 'p-where', 'alex', 'spain');
      await pickCompromise('iberia', 'p-where', 'tom', 'p-where-t3');
      await pickCompromise('iberia', 'p-where', 'jonas', 'p-where-t3');
      const poll = await pickCompromise('iberia', 'p-where', 'priya', 'p-where-t3');
      expect(poll.status).toBe('decided');
      expect(store.getTrip('iberia').destinations).toEqual(['Lagos']);
      expect(() => createPoll('iberia', 'tom', { question: 'One?', options: ['Only'] })).toThrow(/2 to 4 options/);
    });
  });
});
