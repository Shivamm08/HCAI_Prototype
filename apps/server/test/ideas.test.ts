import type { Idea, Message, SyncResult, TripBundle } from '@fairvoyage/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IdeaCandidate } from '../src/ai/types';
import {
  addIdeaFromText,
  deleteIdea,
  findDuplicateIdea,
  ideaFor,
  ideaKeys,
  normalizeUrl,
  titleKey,
  undoIdeaChange,
  updateIdea,
  upsertIdeaFromCandidate,
  voteIdea,
} from '../src/domain/ideas';
import { syncTrip } from '../src/domain/organizer';
import { store } from '../src/store';
import { organizerIdle, startTestServer, useDemoConfig, type TestServer } from './helpers';

// The ideas organizer (SPEC 3.5): dedupe, manual adds, verified edits, votes,
// statuses, skips that stay skipped, Undo, diet warnings and the HTTP API.

const GION_URL = 'https://www.booking.com/searchresults.html?ss=Gion%20ryokan%20Kyoto';

const candidate = (fields: Partial<IdeaCandidate> & Pick<IdeaCandidate, 'title'>): IdeaCandidate => ({
  category: 'other',
  categoryReason: 'Other · test',
  links: [],
  quote: fields.title,
  readable: true,
  ...fields,
});

const idea = (id: string): Idea => store.requireIdea('japan', id);
const mia = (viewer: string) => ideaFor(idea('japan-i-ichiran'), store.requireTripState('japan'), viewer);

describe('dedupe keys', () => {
  it('normalizes links: scheme, www, case, trailing slash, tracking and encoding', () => {
    expect(normalizeUrl('https://www.Booking.com/searchresults.html?ss=Gion%20ryokan%20Kyoto&aid=123#top')).toBe(
      'booking.com/searchresults.html?ss=gion ryokan kyoto',
    );
    expect(normalizeUrl('http://booking.com/searchresults.html?ss=Gion+Ryokan+Kyoto')).toBe(normalizeUrl(GION_URL));
    expect(normalizeUrl('https://www.instagram.com/reel/fv-demo-fushimi/?igsh=abc')).toBe('instagram.com/reel/fv-demo-fushimi');
    expect(normalizeUrl('teamlab.art/e/planets/')).toBe('teamlab.art/e/planets');
    expect(normalizeUrl('https://maps.google.com/?q=b&a=1')).toBe('maps.google.com?a=1&q=b');
  });

  it('compares titles without accents, punctuation or case', () => {
    expect(titleKey('Nara deer park & Tōdai-ji')).toBe('nara deer park and todai ji');
    expect(titleKey('  Shinkansen Tokyo→Kyoto ')).toBe('shinkansen tokyo kyoto');
  });

  it('skips generic titles and keys unreadable files by message and name', () => {
    expect(ideaKeys({ title: 'Searchresults', links: [{ url: 'https://booking.com/a' }] })).toEqual(['url:booking.com/a']);
    expect(ideaKeys({ title: 'IMG_2041.jpg', links: [], readable: false, messageId: 'm9' })).toEqual(['file:m9:img 2041 jpg']);
  });
});

describe('domain', () => {
  beforeEach(async () => {
    useDemoConfig();
    await organizerIdle();
    store.reset();
  });

  it('finds duplicates by normalized link or title, but not by generic titles', () => {
    expect(findDuplicateIdea('japan', candidate({ title: 'Something else', links: [{ label: 'Booking.com', url: `${GION_URL}&aid=9`, kind: 'booking' }] }))?.id).toBe(
      'japan-i-gion-ryokan',
    );
    expect(findDuplicateIdea('japan', candidate({ title: 'fushimi inari  TAISHA' }))?.id).toBe('japan-i-fushimi-inari');
    expect(findDuplicateIdea('japan', candidate({ title: 'Searchresults', url: 'https://www.booking.com/searchresults.html?ss=Osaka' }))).toBeUndefined();
  });

  it('stores organizer candidates once, with the source and an import marker for imported messages', () => {
    const message = store.addMessage('japan', { authorId: 'ken', text: 'Golden Gai bars?', kind: 'text', source: 'import' });
    const found = candidate({ title: 'Golden Gai', category: 'food', categoryReason: "Food · the word 'bars'", quote: 'Golden Gai bars' });
    const first = upsertIdeaFromCandidate('japan', found, { messageId: message.id, sharedBy: 'ken', engine: 'rule', at: message.at });
    expect(first?.created).toBe(true);
    expect(first?.idea).toMatchObject({ categoryReason: "Food · the word 'bars'", status: 'new', votes: [], sharedBy: 'ken' });
    expect(first?.idea.source).toMatchObject({ kind: 'import', messageId: message.id, quote: 'Golden Gai bars', engine: 'rule' });
    expect(first?.idea.price).toEqual({ status: 'notFound' });
    const again = upsertIdeaFromCandidate('japan', found, { messageId: message.id, sharedBy: 'ken', engine: 'rule' });
    expect(again).toMatchObject({ created: false, idea: { id: first?.idea.id } });
  });

  it('never brings back a skipped idea, and removes its chips from the chat', async () => {
    deleteIdea('japan', 'japan-i-img-2041', 'alex');
    expect(store.getIdea('japan', 'japan-i-img-2041')).toBeUndefined();
    expect(store.requireMessage('japan', 'japan-m09').chips ?? []).toEqual([]);
    const result = await syncTrip('japan');
    expect(result.newIdeas).toBe(0);
    expect(store.listIdeas('japan').some((item) => !item.readable)).toBe(false);
  });

  it('adds a pasted link through the extraction and tells the chat', async () => {
    const before = store.listMessages('japan').length;
    const added = await addIdeaFromText('japan', 'alex', 'https://www.booking.com/hotel/jp/fv-demo-kyoto-inn.html');
    expect(added.created).toBe(true);
    expect(added.idea).toMatchObject({ category: 'stay', sharedBy: 'alex', status: 'new' });
    expect(added.idea.categoryReason).toMatch(/^Stay · booking\.com link/);
    expect(added.idea.source).toMatchObject({ kind: 'manual', engine: 'rule' });
    expect(added.idea.links[0]).toMatchObject({ kind: 'booking' });
    const posted = store.listMessages('japan').at(-1)!;
    expect(store.listMessages('japan')).toHaveLength(before + 1);
    expect(posted).toMatchObject({ authorId: 'fairvoyage', kind: 'ai', action: { to: `/trips/japan/ideas?idea=${added.idea.id}` } });

    const again = await addIdeaFromText('japan', 'sarah', 'https://booking.com/hotel/jp/fv-demo-kyoto-inn.html?aid=7');
    expect(again).toMatchObject({ created: false, idea: { id: added.idea.id } });
  });

  it('adds known places with their city, and unknown names honestly as "Other"', async () => {
    const temple = await addIdeaFromText('japan', 'mia', 'Kiyomizu-dera');
    expect(temple.idea).toMatchObject({ title: 'Kiyomizu-dera', category: 'sight', city: 'Kyoto' });

    const unknown = await addIdeaFromText('japan', 'ken', 'golden gai');
    expect(unknown.idea).toMatchObject({ title: 'Golden gai', category: 'other' });
    expect(unknown.idea.categoryReason).toMatch(/pick a category/);
    expect(unknown.idea.price).toEqual({ status: 'notFound' });
    expect(unknown.idea.links).toEqual([expect.objectContaining({ kind: 'maps' })]);
    expect(unknown.idea.source.engine).toBeUndefined();
  });

  it('does not run the AI on adds by someone who turned AI processing off', async () => {
    store.updateProfile('ken', { permissions: { aiProcessing: false } });
    const added = await addIdeaFromText('japan', 'ken', 'Kiyomizu-dera');
    expect(added.idea.category).toBe('other');
    expect(added.idea.categoryReason).toMatch(/AI is off/);
    expect(added.idea.source.engine).toBeUndefined();

    // A link with a few words: the words name it, and the link stays a Website button.
    const linked = await addIdeaFromText('japan', 'ken', 'https://example.com/stays/kyoto-42 cheap guesthouse');
    expect(linked.idea.title).toBe('Cheap guesthouse');
    expect(linked.idea.links).toEqual([{ label: 'Website', url: 'https://example.com/stays/kyoto-42', kind: 'website' }]);
    const bare = await addIdeaFromText('japan', 'ken', 'https://www.example.org/tour');
    expect(bare.idea.title).toBe('example.org');
  });

  it('marks edited details as verified by the editor and clears with null', () => {
    const edited = updateIdea('japan', 'japan-i-teamlab-planets', 'sarah', {
      price: { amount: 30, currency: 'USD', per: 'person' },
      hours: ' 9:00–21:00 ',
    });
    expect(edited.price).toEqual({ value: { amount: 30, currency: 'USD', per: 'person' }, status: 'verified', verifiedBy: 'sarah' });
    expect(edited.hours).toEqual({ value: '9:00–21:00', status: 'verified', verifiedBy: 'sarah' });
    expect(updateIdea('japan', 'japan-i-teamlab-planets', 'sarah', { price: null }).price).toEqual({ status: 'notFound' });
  });

  it('explains category changes and turns a described screenshot into a normal idea', () => {
    const moved = updateIdea('japan', 'japan-i-food-walk', 'alex', { category: 'food' });
    expect(moved.categoryReason).toBe('Food · moved here by Alex (was Activity)');

    const filled = updateIdea('japan', 'japan-i-img-2041', 'mia', { title: 'Arashiyama bamboo grove', category: 'sight', city: 'Kyoto' });
    expect(filled).toMatchObject({ readable: true, title: 'Arashiyama bamboo grove', category: 'sight', city: 'Kyoto' });
    expect(filled.categoryReason).toBe('Sight · added by hand by Mia from IMG_2041.jpg');
    expect(store.requireMessage('japan', 'japan-m09').chips).toEqual([{ kind: 'idea', refId: 'japan-i-img-2041', label: 'Arashiyama bamboo grove' }]);
  });

  it('keeps votes unique and in order', () => {
    expect(voteIdea('japan', 'japan-i-teamlab-planets', 'alex', true).votes).toEqual(['ken', 'alex']);
    expect(voteIdea('japan', 'japan-i-teamlab-planets', 'alex', true).votes).toEqual(['ken', 'alex']);
    expect(voteIdea('japan', 'japan-i-teamlab-planets', 'ken', false).votes).toEqual(['alex']);
  });

  it('undoes an edit back to the original detail, but not fields someone changed since', () => {
    updateIdea('japan', 'japan-i-gion-ryokan', 'alex', { price: { amount: 200, currency: 'USD', per: 'night' }, status: 'maybe' });
    updateIdea('japan', 'japan-i-gion-ryokan', 'sarah', { status: 'shortlisted' });
    const undone = undoIdeaChange('japan', 'japan-i-gion-ryokan', 'alex');
    expect(undone.idea?.price).toEqual({ value: { amount: 220, currency: 'USD', per: 'night' }, status: 'extracted', sourceQuote: '$220 / night' });
    expect(undone.idea?.status).toBe('shortlisted');
    expect(() => undoIdeaChange('japan', 'japan-i-gion-ryokan', 'alex')).toThrow(/nothing to undo/);
  });

  it('undoes a skip: the idea, its chip and the organizer memory come back', async () => {
    deleteIdea('japan', 'japan-i-img-2041', 'mia');
    const undone = undoIdeaChange('japan', 'japan-i-img-2041', 'mia');
    expect(undone).toMatchObject({ undone: 'delete', idea: { id: 'japan-i-img-2041', readable: false } });
    expect(store.requireMessage('japan', 'japan-m09').chips).toEqual([{ kind: 'idea', refId: 'japan-i-img-2041', label: 'Screenshot to check' }]);
    expect(store.requireTripState('japan').deletedIdeaKeys).toEqual([]);
    expect((await syncTrip('japan')).newIdeas).toBe(0);
    expect(store.listIdeas('japan').filter((item) => item.id === 'japan-i-img-2041')).toHaveLength(1);
  });

  it('undoes an add: the idea and its chat message disappear', async () => {
    const before = store.listMessages('japan').length;
    const added = await addIdeaFromText('japan', 'alex', 'Kiyomizu-dera');
    expect(undoIdeaChange('japan', added.idea.id, 'alex')).toEqual({ undone: 'create' });
    expect(store.getIdea('japan', added.idea.id)).toBeUndefined();
    expect(store.listMessages('japan')).toHaveLength(before);
  });

  it('only lets people undo their own changes', () => {
    updateIdea('japan', 'japan-i-nishiki', 'alex', { status: 'shortlisted' });
    expect(() => undoIdeaChange('japan', 'japan-i-nishiki', 'ken')).toThrow(/nothing to undo/);
  });
});

describe('diet warnings', () => {
  beforeEach(async () => {
    useDemoConfig();
    await organizerIdle();
    store.reset();
  });

  it('shows the Ichiran warning, in the second person for Mia', () => {
    expect(mia('alex').warnings).toEqual([
      { text: "Pork-based broth; may not suit Mia's vegetarian diet. Check the menu.", certainty: 'estimated', aboutMemberId: 'mia' },
    ]);
    expect(mia('mia').warnings[0]!.text).toBe('Pork-based broth; may not suit your vegetarian diet. Check the menu.');
  });

  it('warns about new food ideas, but not about vegetarian ones', async () => {
    const sushi = await addIdeaFromText('japan', 'alex', 'Can we add a sushi lunch at Tsukiji?');
    expect(sushi.idea.category).toBe('food');
    expect(sushi.idea.warnings).toEqual([
      { text: "Sushi is usually fish or seafood; may not suit Mia's vegetarian diet. Check the menu.", certainty: 'estimated', aboutMemberId: 'mia' },
    ]);
    const shojin = ideaFor(idea('japan-i-shojin-ryori'), store.requireTripState('japan'), 'alex');
    expect(shojin.warnings).toEqual([]);
  });

  it('keeps a private diet private', () => {
    store.updateWish('japan', 'japan-w-mia-veg', { visibility: 'private' });
    expect(mia('alex').warnings[0]!.text).toBe("May not suit Mia's private limit. Check the menu.");
    expect(mia('mia').warnings[0]!.text).toMatch(/your vegetarian diet/);
  });

  it('follows diet wishes added later', () => {
    store.addWish('japan', {
      memberId: 'ken',
      type: 'diet',
      label: 'Halal',
      value: { diet: 'halal' },
      strength: 'hard',
      status: 'confirmed',
      visibility: 'group',
      certainty: 'verified',
      source: { kind: 'manual' },
    });
    const ichiran = ideaFor(idea('japan-i-ichiran'), store.requireTripState('japan'), 'alex');
    expect(ichiran.warnings.map((warning) => warning.aboutMemberId)).toEqual(['mia', 'ken']);
    expect(ichiran.warnings[1]!.text).toBe("Ramen broth is often pork-based; may not suit Ken's halal diet. Check the menu.");
  });
});

describe('ideas API', () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await startTestServer();
  });

  afterEach(async () => {
    await server.close();
  });

  const bundle = async (as = 'alex'): Promise<TripBundle> => (await server.request<TripBundle>('GET', '/api/trips/japan', { as })).body;

  it('adds an idea (201), returns the existing one for a duplicate (200) and validates the body', async () => {
    const first = await server.request<Idea>('POST', '/api/trips/japan/ideas', { body: { text: 'Kiyomizu-dera' }, as: 'sarah' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ title: 'Kiyomizu-dera', category: 'sight', sharedBy: 'sarah' });
    const again = await server.request<Idea>('POST', '/api/trips/japan/ideas', { body: { text: 'kiyomizu-dera' } });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.body.id);

    expect((await server.request('POST', '/api/trips/japan/ideas', { body: { text: '  ' } })).status).toBe(400);
    expect((await server.request('PATCH', '/api/trips/japan/ideas/japan-i-nishiki', { body: { votes: [] } })).status).toBe(400);
    expect((await server.request('POST', '/api/trips/japan/ideas', { body: { text: 'Kiyomizu' }, as: 'priya' })).status).toBe(403);
    expect((await server.request('PATCH', '/api/trips/japan/ideas/nope', { body: { status: 'maybe' } })).status).toBe(404);
  });

  it('edits, then undoes the edit through the Undo endpoint', async () => {
    const edited = await server.request<Idea>('PATCH', '/api/trips/japan/ideas/japan-i-shinkansen', {
      body: { price: { amount: 95, currency: 'USD', per: 'one-way' } },
      as: 'ken',
    });
    expect(edited.body.price).toMatchObject({ status: 'verified', verifiedBy: 'ken', value: { amount: 95 } });
    const undone = await server.request<Idea>('POST', '/api/trips/japan/ideas/japan-i-shinkansen/undo', { as: 'ken' });
    expect(undone.status).toBe(200);
    expect(undone.body.price).toEqual({ value: { amount: 100, currency: 'USD', per: 'one-way' }, status: 'estimated', sourceQuote: 'About $100 one way I think' });
    const nothing = await server.request('POST', '/api/trips/japan/ideas/japan-i-shinkansen/undo', { as: 'ken' });
    expect(nothing.status).toBe(409);
    expect(nothing.body).toMatchObject({ code: 'nothing_to_undo' });
  });

  it('skips the unreadable screenshot, keeps it skipped on sync, and can undo the skip', async () => {
    expect((await server.request('DELETE', '/api/trips/japan/ideas/japan-i-img-2041', { as: 'mia' })).body).toEqual({ ok: true });
    const sync = await server.request<SyncResult>('POST', '/api/trips/japan/sync', { as: 'mia' });
    expect(sync.status).toBe(200);
    expect(sync.body).toMatchObject({ newIdeas: 0, newWishes: 0, newConflicts: 0 });
    expect((await bundle()).ideas.some((item) => item.id === 'japan-i-img-2041')).toBe(false);

    const undone = await server.request<Idea>('POST', '/api/trips/japan/ideas/japan-i-img-2041/undo', { as: 'mia' });
    expect(undone.body).toMatchObject({ id: 'japan-i-img-2041', readable: false });
    const japan = await bundle();
    expect(japan.ideas.filter((item) => item.id === 'japan-i-img-2041')).toHaveLength(1);
    expect(japan.messages.find((message: Message) => message.id === 'japan-m09')?.chips).toHaveLength(1);
  });

  it('dropping the ryokan ends "Budget vs. Ryokan"; Undo brings it back without a new chat message', async () => {
    await server.request('PATCH', '/api/trips/japan/ideas/japan-i-gion-ryokan', { body: { status: 'dropped' } });
    expect((await bundle()).conflicts.map((item) => item.id)).toEqual(['c-pace-nara']);
    const messages = (await bundle()).messages.length;
    await server.request('POST', '/api/trips/japan/ideas/japan-i-gion-ryokan/undo');
    const japan = await bundle();
    expect(japan.conflicts.map((item) => item.id).sort()).toEqual(['c-budget-ryokan', 'c-pace-nara']);
    expect(japan.messages).toHaveLength(messages);
  });

  it('a pricier stay starts a conflict and the chat hears about it', async () => {
    await server.request('PATCH', '/api/trips/japan/ideas/japan-i-gion-ryokan', { body: { status: 'dropped' } });
    const added = await server.request<Idea>('POST', '/api/trips/japan/ideas', { body: { text: 'Can we add Hoshinoya Kyoto ryokan?' }, as: 'sarah' });
    await server.request('PATCH', `/api/trips/japan/ideas/${added.body.id}`, { body: { category: 'stay', price: { amount: 400, currency: 'USD', per: 'night' } }, as: 'sarah' });
    const japan = await bundle();
    expect(japan.conflicts.some((item) => item.title.startsWith('Budget vs.') && item.memberIds.includes('alex'))).toBe(true);
    expect(japan.messages.at(-1)).toMatchObject({ authorId: 'fairvoyage', action: { label: 'Work it out together' } });
  });

  it('votes per persona and shows warnings relative to the viewer', async () => {
    const voted = await server.request<Idea>('POST', '/api/trips/japan/ideas/japan-i-teamlab-planets/vote', { body: { on: true }, as: 'mia' });
    expect(voted.body.votes).toEqual(['ken', 'mia']);
    const asMia = await bundle('mia');
    expect(asMia.ideas.find((item) => item.id === 'japan-i-ichiran')?.warnings[0]?.text).toMatch(/your vegetarian diet/);
    const asAlex = await bundle('alex');
    expect(asAlex.ideas.find((item) => item.id === 'japan-i-ichiran')?.warnings[0]?.text).toMatch(/Mia's vegetarian diet/);
  });

  it('keeps "Sync now" idempotent after a new message', async () => {
    await server.request('POST', '/api/trips/japan/messages', { body: { text: 'Can we add a sushi lunch at Tsukiji?' } });
    await organizerIdle();
    const ideas = (await bundle()).ideas.length;
    const first = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    const second = await server.request<SyncResult>('POST', '/api/trips/japan/sync');
    expect(first.body.newIdeas).toBe(0);
    expect(second.body.newIdeas).toBe(0);
    expect(typeof second.body.lastSyncAt).toBe('string');
    expect((await bundle()).ideas).toHaveLength(ideas);
  });
});
