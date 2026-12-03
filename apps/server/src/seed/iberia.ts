import type { Idea, Message, SourceRef, Trip, Wish } from '@fairvoyage/shared';
import type { StoredPoll, TripState } from '../store';
import {
  bookingLink,
  chatSource,
  estimatedCost,
  eur,
  extractedDetail,
  ideaDefaults,
  mapsLink,
  mapsSearchUrl,
  type SuggestionSeed,
} from './helpers';

// SPEC 6.3, Trip B: "Summer in Iberia", the tie-breaker and transparency story.
// The destination vote is blind: tom → spain, priya → portugal, jonas → portugal,
// and Alex has not voted yet. Alex voting Spain makes it 2–2, which opens the tie-breaker.

const TRIP = 'iberia';

const AT = {
  m01: '2026-11-29T15:00:00.000Z',
  m02: '2026-11-29T15:04:00.000Z',
  m03: '2026-11-29T16:20:00.000Z',
  m04: '2026-11-29T18:02:00.000Z',
  m05: '2026-11-29T18:03:00.000Z',
  m06: '2026-11-30T10:15:00.000Z',
  m07: '2026-11-30T12:40:00.000Z',
  m08: '2026-11-30T17:25:00.000Z',
  m09: '2026-11-30T19:50:00.000Z',
  m10: '2026-11-30T21:00:00.000Z',
} as const;

const SEVILLE_TAPAS_URL = mapsSearchUrl('tapas Seville');
const RIBEIRA_URL = mapsSearchUrl('Ribeira Porto');
const BENAGIL_URL = mapsSearchUrl('Benagil Cave Algarve');
const PORTO_HOSTELS_URL = 'https://www.hostelworld.com/hostels/europe/portugal/porto/';

/** The poll that drives the tie-breaker story. */
export const IBERIA_POLL_ID = 'p-where';

/** What the demo provider proposes when the Iberia vote ends 2–2 (SPEC 6.3). */
export const IBERIA_TIEBREAK_SUGGESTIONS: SuggestionSeed[] = [
  {
    title: 'Start in Seville, end in Lisbon',
    lines: [
      { label: 'Seville · 3 nights', value: 'Tapas + Cádiz beach day' },
      { label: 'Lisbon · 3 nights', value: 'Bus about 7 h or flight about €60' },
      { label: 'Priya joins', value: 'Jul 12' },
    ],
    total: { label: 'Est. per person', value: '€380' },
    fits: { tom: 'fits', priya: 'partly', jonas: 'fits', alex: 'fits' },
    why: 'Everyone gets something they asked for: tapas and a beach day for Tom, Seville for Alex, Lisbon for Priya, and hostels keep Jonas under €400.',
    tradeOff: "One long travel day. Priya's Porto wish moves to next time.",
    links: [mapsLink('tapas Seville', 'Maps · Seville'), mapsLink('Lisbon', 'Maps · Lisbon')],
    estimatedCost: estimatedCost(eur(380, 'person')),
    effects: {
      planTitle: 'Seville → Lisbon',
      destinations: ['Seville', 'Lisbon'],
      cities: [
        { city: 'Seville', nights: 3 },
        { city: 'Lisbon', nights: 3 },
      ],
      dayTrips: [{ from: 'Seville', place: 'Cádiz', note: 'beach day' }],
      hostelFor: ['jonas'],
      lateJoin: [{ memberId: 'priya', from: '2027-07-12' }],
    },
  },
  {
    title: 'Porto + Galicia',
    lines: [
      { label: 'Porto · 3 nights', value: 'Ribeira and the river' },
      { label: 'Vigo or Santiago · 2 nights', value: 'Islas Cíes beaches' },
    ],
    total: { label: 'Est. per person', value: '€330' },
    fits: { priya: 'fits', jonas: 'fits', tom: 'partly', alex: 'partly' },
    why: "Porto for Priya, the cheapest option for Jonas, and beaches near Vigo for Tom.",
    tradeOff: 'Cooler water; Seville is skipped.',
    links: [mapsLink('Ribeira Porto', 'Maps · Porto'), mapsLink('Islas Cies Vigo', 'Maps · Islas Cíes')],
    estimatedCost: estimatedCost(eur(330, 'person')),
    effects: {
      planTitle: 'Porto + Galicia',
      destinations: ['Porto', 'Vigo'],
      cities: [
        { city: 'Porto', nights: 3 },
        { city: 'Vigo', nights: 2 },
      ],
    },
  },
  {
    title: 'Algarve coast + Seville day trip',
    lines: [
      { label: 'Lagos · 4 nights', value: 'Beaches, Benagil boat tour' },
      { label: 'Seville day trip', value: 'A long day by bus or car' },
    ],
    total: { label: 'Est. per person', value: '€395' },
    fits: { tom: 'fits', jonas: 'partly', priya: 'partly', alex: 'partly' },
    why: "Tom's beach wish comes first, and Alex still sees Seville for a day.",
    tradeOff: 'Very little city time; the budget is tight for Jonas.',
    links: [mapsLink('Lagos Portugal beaches', 'Maps · Lagos'), mapsLink('Benagil Cave Algarve', 'Maps · Benagil')],
    estimatedCost: estimatedCost(eur(395, 'person')),
    effects: {
      planTitle: 'Algarve coast',
      destinations: ['Lagos'],
      cities: [{ city: 'Lagos', nights: 4 }],
      dayTrips: [{ from: 'Lagos', place: 'Seville' }],
    },
  },
];

function messages(): Message[] {
  const base = { tripId: TRIP, source: 'app' as const };
  return [
    { ...base, id: 'iberia-m01', authorId: 'system', kind: 'system', at: AT.m01, text: 'Tom created Summer in Iberia · Jul 10–16 · 4 members' },
    {
      ...base,
      id: 'iberia-m02',
      authorId: 'tom',
      kind: 'text',
      at: AT.m02,
      text: 'Beach + tapas please! Spain 🙌',
      chips: [
        { kind: 'wish', refId: 'iberia-w-tom-spain', label: 'Spain' },
        { kind: 'wish', refId: 'iberia-w-tom-beach', label: 'Beach + tapas' },
      ],
    },
    {
      ...base,
      id: 'iberia-m03',
      authorId: 'priya',
      kind: 'text',
      at: AT.m03,
      text: 'Porto has been on my list forever. I can only do Jul 12–16 though.',
      chips: [
        { kind: 'wish', refId: 'iberia-w-priya-dates', label: 'Jul 12–16' },
        { kind: 'wish', refId: 'iberia-w-priya-porto', label: 'Porto' },
      ],
    },
    {
      ...base,
      id: 'iberia-m04',
      authorId: 'jonas',
      kind: 'text',
      at: AT.m04,
      text: "Heads up: I'm broke this summer, max €400 all-in. Happy to sleep in a hostel while you're in the hotel 😅",
      chips: [
        { kind: 'wish', refId: 'iberia-w-jonas-budget', label: '€400 all-in' },
        { kind: 'wish', refId: 'iberia-w-jonas-hostel', label: 'Hostel is fine' },
      ],
    },
    {
      ...base,
      id: 'iberia-m05',
      authorId: 'jonas',
      kind: 'text',
      at: AT.m05,
      text: 'Portugal is cheaper honestly',
      chips: [{ kind: 'wish', refId: 'iberia-w-jonas-portugal', label: 'Portugal' }],
    },
    {
      ...base,
      id: 'iberia-m06',
      authorId: 'alex',
      kind: 'text',
      at: AT.m06,
      text: 'Seville looks amazing',
      link: { url: SEVILLE_TAPAS_URL, site: 'google.com/maps', title: 'Tapas in Seville' },
      chips: [
        { kind: 'wish', refId: 'iberia-w-alex-seville', label: 'Seville' },
        { kind: 'idea', refId: 'iberia-i-tapas-seville', label: 'Tapas in Seville' },
      ],
    },
    {
      ...base,
      id: 'iberia-m07',
      authorId: 'priya',
      kind: 'text',
      at: AT.m07,
      text: RIBEIRA_URL,
      link: { url: RIBEIRA_URL, site: 'google.com/maps', title: 'Ribeira, Porto' },
      chips: [{ kind: 'idea', refId: 'iberia-i-ribeira', label: 'Ribeira' }],
    },
    {
      ...base,
      id: 'iberia-m08',
      authorId: 'tom',
      kind: 'text',
      at: AT.m08,
      text: 'Benagil cave boat tour, €35, looks unreal',
      link: { url: BENAGIL_URL, site: 'google.com/maps', title: 'Benagil Cave, Algarve' },
      chips: [{ kind: 'idea', refId: 'iberia-i-benagil', label: 'Benagil cave boat tour' }],
    },
    {
      ...base,
      id: 'iberia-m09',
      authorId: 'jonas',
      kind: 'text',
      at: AT.m09,
      text: PORTO_HOSTELS_URL,
      link: { url: PORTO_HOSTELS_URL, site: 'hostelworld.com', title: 'Porto hostels', priceText: 'from €24 / night' },
      chips: [{ kind: 'idea', refId: 'iberia-i-porto-hostels', label: 'Porto hostels' }],
    },
    {
      ...base,
      id: 'iberia-m10',
      authorId: 'fairvoyage',
      kind: 'ai',
      at: AT.m10,
      text: 'Where should we go? I started a vote. Votes stay hidden until everyone has voted.',
      action: { label: 'Vote', to: `/trips/iberia/decide/polls/${IBERIA_POLL_ID}` },
    },
  ];
}

function wish(
  id: string,
  memberId: string,
  type: Wish['type'],
  label: string,
  strength: Wish['strength'],
  status: Wish['status'],
  source: SourceRef,
  at: string,
  value?: Wish['value'],
): Wish {
  return {
    id,
    tripId: TRIP,
    memberId,
    type,
    label,
    ...(value ? { value } : {}),
    strength,
    status,
    visibility: 'group',
    certainty: status === 'confirmed' ? 'verified' : 'extracted',
    source,
    createdAt: at,
    updatedAt: at,
  };
}

function wishes(): Wish[] {
  return [
    wish('iberia-w-tom-spain', 'tom', 'destination', 'Prefers Spain', 'soft', 'confirmed', chatSource('iberia-m02', 'Spain'), AT.m02, { place: 'Spain' }),
    wish('iberia-w-tom-beach', 'tom', 'other', 'Beach + tapas', 'soft', 'confirmed', chatSource('iberia-m02', 'Beach + tapas please'), AT.m02, { text: 'beach, tapas' }),
    wish('iberia-w-priya-dates', 'priya', 'dates', 'Jul 12–16 only', 'hard', 'confirmed', chatSource('iberia-m03', 'I can only do Jul 12–16'), AT.m03, { from: '2027-07-12', to: '2027-07-16' }),
    wish('iberia-w-priya-porto', 'priya', 'destination', 'Porto', 'soft', 'confirmed', chatSource('iberia-m03', 'Porto has been on my list forever'), AT.m03, { place: 'Porto' }),
    // Shared openly on purpose (peer feedback: "one guy is broke and doesn't need to hide it").
    wish('iberia-w-jonas-budget', 'jonas', 'budget', '€400 all-in', 'hard', 'confirmed', chatSource('iberia-m04', 'max €400 all-in'), AT.m04, { money: eur(400, 'trip') }),
    wish('iberia-w-jonas-hostel', 'jonas', 'stayStyle', 'Hostel is fine', 'soft', 'confirmed', chatSource('iberia-m04', 'Happy to sleep in a hostel'), AT.m04, { text: 'Hostel' }),
    wish('iberia-w-jonas-portugal', 'jonas', 'destination', 'Portugal (cheaper)', 'soft', 'confirmed', chatSource('iberia-m05', 'Portugal is cheaper honestly'), AT.m05, { place: 'Portugal' }),
    wish('iberia-w-alex-seville', 'alex', 'destination', 'Seville', 'soft', 'suggested', chatSource('iberia-m06', 'Seville looks amazing'), AT.m06, { place: 'Seville' }),
  ];
}

function ideas(): Idea[] {
  const idea = (fields: Partial<Idea> & Pick<Idea, 'id' | 'title' | 'category' | 'categoryReason' | 'sharedBy' | 'source' | 'status' | 'createdAt'>): Idea => ({
    ...ideaDefaults(),
    tripId: TRIP,
    updatedAt: fields.createdAt,
    ...fields,
  });
  return [
    idea({
      id: 'iberia-i-tapas-seville',
      title: 'Tapas in Seville',
      category: 'food',
      categoryReason: "Food · Maps link and the word 'tapas'",
      city: 'Seville',
      links: [mapsLink('tapas Seville')],
      sharedBy: 'alex',
      source: chatSource('iberia-m06', 'Tapas in Seville'),
      status: 'new',
      votes: ['alex', 'tom'],
      tags: ['tapas'],
      createdAt: AT.m06,
    }),
    idea({
      id: 'iberia-i-ribeira',
      title: 'Ribeira',
      category: 'sight',
      categoryReason: 'Sight · Maps link to a riverside neighbourhood in Porto',
      city: 'Porto',
      area: 'Ribeira',
      location: extractedDetail('Ribeira, Porto', 'Ribeira, Porto'),
      links: [mapsLink('Ribeira Porto')],
      sharedBy: 'priya',
      source: chatSource('iberia-m07', 'Ribeira, Porto'),
      status: 'new',
      votes: ['priya'],
      createdAt: AT.m07,
    }),
    idea({
      id: 'iberia-i-benagil',
      title: 'Benagil cave boat tour',
      category: 'activity',
      categoryReason: "Activity · the words 'boat tour'",
      city: 'Algarve',
      area: 'Benagil',
      price: extractedDetail(eur(35, 'person'), '€35'),
      links: [mapsLink('Benagil Cave Algarve')],
      sharedBy: 'tom',
      source: chatSource('iberia-m08', 'Benagil cave boat tour'),
      status: 'new',
      votes: ['tom'],
      tags: ['beach'],
      createdAt: AT.m08,
    }),
    idea({
      id: 'iberia-i-porto-hostels',
      title: 'Porto hostels',
      category: 'stay',
      categoryReason: "Stay · hostelworld.com link and the word 'hostels'",
      city: 'Porto',
      price: extractedDetail(eur(24, 'night'), 'from €24 / night'),
      links: [bookingLink(PORTO_HOSTELS_URL, 'Hostelworld')],
      sharedBy: 'jonas',
      source: chatSource('iberia-m09', 'Porto hostels'),
      status: 'new',
      votes: ['jonas'],
      tags: ['hostel'],
      createdAt: AT.m09,
    }),
  ];
}

function polls(): StoredPoll[] {
  return [
    {
      id: IBERIA_POLL_ID,
      tripId: TRIP,
      question: 'Spain or Portugal?',
      options: [
        { id: 'spain', label: 'Spain', description: 'Seville & Andalusian coast' },
        { id: 'portugal', label: 'Portugal', description: 'Porto & Lisbon' },
      ],
      blind: true,
      createdBy: 'tom',
      status: 'open',
      votes: { tom: 'spain', priya: 'portugal', jonas: 'portugal' },
    },
  ];
}

export function iberiaTrip(): TripState {
  const trip: Trip = {
    id: TRIP,
    name: 'Summer in Iberia',
    destinations: [],
    destinationUndecided: true,
    dateWindow: { from: '2027-07-10', to: '2027-07-16' },
    currency: 'EUR',
    memberIds: ['alex', 'priya', 'tom', 'jonas'],
    createdBy: 'tom',
    createdAt: AT.m01,
    stage: 'gathering',
    lastActivityAt: AT.m10,
    source: 'app',
  };
  const allMessages = messages();
  return {
    trip,
    messages: allMessages,
    wishes: wishes(),
    ideas: ideas(),
    conflicts: [],
    polls: polls(),
    plans: [],
    activity: [
      { id: 'iberia-e01', tripId: TRIP, at: AT.m10, type: 'poll', refId: IBERIA_POLL_ID, text: 'Vote started: Spain or Portugal?', actorId: 'fairvoyage' },
    ],
    readMarkers: {
      alex: { at: AT.m06, messageId: 'iberia-m06' },
      priya: { at: AT.m10, messageId: 'iberia-m10' },
      tom: { at: AT.m10, messageId: 'iberia-m10' },
      jonas: { at: AT.m10, messageId: 'iberia-m10' },
    },
    lastSyncAt: AT.m10,
    profileWishesAddedFor: [...trip.memberIds],
    deletedIdeaKeys: [],
    organizedMessageIds: allMessages.map((message) => message.id),
  };
}
