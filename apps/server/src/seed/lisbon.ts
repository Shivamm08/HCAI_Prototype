import type { Idea, Message, PlanDay, PlanItem, PlanVersion, SourceRef, Trip, Wish } from '@fairvoyage/shared';
import type { TripState } from '../store';
import {
  bookingLink,
  chatSource,
  eur,
  extractedDetail,
  fairness,
  ideaDefaults,
  mapsLink,
  profileSource,
  templateSource,
} from './helpers';

// SPEC 6.4, Trip C: "Lisbon in May", a finished example. Plan v1 was shared, Mia asked
// to move Sintra, FairVoyage drafted v2 and everyone agreed on it (about 88% fair).

const TRIP = 'lisbon';

const AT = {
  m01: '2026-11-10T08:00:00.000Z',
  m02: '2026-11-10T08:05:00.000Z',
  m03: '2026-11-10T09:30:00.000Z',
  m04: '2026-11-10T12:00:00.000Z',
  v1: '2026-11-12T09:55:00.000Z',
  m05: '2026-11-12T10:00:00.000Z',
  m06: '2026-11-12T18:20:00.000Z',
  m07: '2026-11-12T18:21:00.000Z',
  m08: '2026-11-13T09:00:00.000Z',
  m09: '2026-11-14T20:00:00.000Z',
} as const;

const FLAT_URL = 'https://www.booking.com/searchresults.html?ss=Alfama%20apartment%20Lisbon';

function messages(): Message[] {
  const base = { tripId: TRIP, source: 'app' as const };
  return [
    { ...base, id: 'lisbon-m01', authorId: 'system', kind: 'system', at: AT.m01, text: 'Sarah created Lisbon in May · Lisbon · May 7–9 · 3 members' },
    {
      ...base,
      id: 'lisbon-m02',
      authorId: 'sarah',
      kind: 'text',
      at: AT.m02,
      text: 'Pastéis de Belém is non-negotiable 😄',
      chips: [{ kind: 'wish', refId: 'lisbon-w-sarah-pasteis', label: 'Pastéis de Belém' }],
    },
    {
      ...base,
      id: 'lisbon-m03',
      authorId: 'mia',
      kind: 'text',
      at: AT.m03,
      text: 'Vegetarian as always! Can we do a viewpoint walk in Alfama?',
      chips: [
        { kind: 'wish', refId: 'lisbon-w-mia-veg', label: 'Vegetarian' },
        { kind: 'wish', refId: 'lisbon-w-mia-alfama', label: 'Alfama viewpoint walk' },
      ],
    },
    {
      ...base,
      id: 'lisbon-m04',
      authorId: 'alex',
      kind: 'text',
      at: AT.m04,
      text: 'Max €120 a night for me. Found this flat in Alfama',
      link: { url: FLAT_URL, site: 'booking.com', title: 'Alfama apartment with river view', priceText: '€115 / night' },
      chips: [
        { kind: 'wish', refId: 'lisbon-w-alex-budget', label: '€120/night max' },
        { kind: 'idea', refId: 'lisbon-i-alfama-flat', label: 'Alfama apartment' },
      ],
    },
    {
      ...base,
      id: 'lisbon-m05',
      authorId: 'fairvoyage',
      kind: 'ai',
      at: AT.m05,
      text: 'Sarah shared Plan v1 · Lisbon long weekend · 82% fair',
      action: { label: 'Open plan', to: '/trips/lisbon/plan/v/1' },
    },
    { ...base, id: 'lisbon-m06', authorId: 'mia', kind: 'text', at: AT.m06, text: 'Friday is a lot for me, can we move Sintra to Sunday?' },
    {
      ...base,
      id: 'lisbon-m07',
      authorId: 'fairvoyage',
      kind: 'ai',
      at: AT.m07,
      text: 'Mia asked to move Sintra. I drafted v2: Sintra moves to Sunday morning.',
      action: { label: 'Review v2', to: '/trips/lisbon/plan/compare/1/2' },
    },
    {
      ...base,
      id: 'lisbon-m08',
      authorId: 'fairvoyage',
      kind: 'ai',
      at: AT.m08,
      text: 'Sarah shared Plan v2 · Lisbon long weekend · 88% fair',
      action: { label: 'Open plan', to: '/trips/lisbon/plan/v/2' },
    },
    {
      ...base,
      id: 'lisbon-m09',
      authorId: 'fairvoyage',
      kind: 'ai',
      at: AT.m09,
      text: 'Everyone agreed on v2 🎉',
      action: { label: 'Open final plan', to: '/trips/lisbon/plan' },
    },
  ];
}

function wish(
  id: string,
  memberId: string,
  type: Wish['type'],
  label: string,
  strength: Wish['strength'],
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
    status: 'confirmed',
    visibility: 'group',
    certainty: 'verified',
    source,
    createdAt: at,
    updatedAt: at,
  };
}

function wishes(): Wish[] {
  return [
    wish('lisbon-w-alex-budget', 'alex', 'budget', '€120/night max', 'hard', chatSource('lisbon-m04', 'Max €120 a night'), AT.m04, { money: eur(120, 'night') }),
    wish('lisbon-w-alex-stay', 'alex', 'stayStyle', 'Boutique stays', 'soft', profileSource(), AT.m01, { text: 'Boutique' }),
    wish('lisbon-w-alex-museums', 'alex', 'other', 'Museums', 'soft', profileSource(), AT.m01, { text: 'Museums' }),
    wish('lisbon-w-sarah-pasteis', 'sarah', 'mustDo', 'Pastéis de Belém', 'soft', chatSource('lisbon-m02', 'Pastéis de Belém is non-negotiable'), AT.m02, { place: 'Belém', text: 'Pastéis de Belém' }),
    wish('lisbon-w-sarah-stay', 'sarah', 'stayStyle', 'Boutique stays', 'soft', profileSource(), AT.m01, { text: 'Boutique' }),
    wish('lisbon-w-mia-veg', 'mia', 'diet', 'Vegetarian', 'hard', chatSource('lisbon-m03', 'Vegetarian as always'), AT.m03, { diet: 'vegetarian' }),
    wish('lisbon-w-mia-alfama', 'mia', 'mustDo', 'Alfama viewpoint walk', 'soft', chatSource('lisbon-m03', 'Can we do a viewpoint walk in Alfama'), AT.m03, { place: 'Alfama', text: 'viewpoint walk' }),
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
      id: 'lisbon-i-pasteis',
      title: 'Pastéis de Belém',
      category: 'food',
      categoryReason: 'Food · a known bakery in Belém',
      city: 'Lisbon',
      area: 'Belém',
      links: [mapsLink('Pasteis de Belem Lisbon')],
      sharedBy: 'sarah',
      source: chatSource('lisbon-m02', 'Pastéis de Belém'),
      status: 'shortlisted',
      votes: ['sarah', 'alex', 'mia'],
      tags: ['custard tarts'],
      createdAt: AT.m02,
    }),
    idea({
      id: 'lisbon-i-alfama-walk',
      title: 'Alfama viewpoint walk',
      category: 'sight',
      categoryReason: "Sight · the words 'viewpoint walk'",
      city: 'Lisbon',
      area: 'Alfama',
      links: [mapsLink('Miradouro de Santa Luzia Lisbon')],
      sharedBy: 'mia',
      source: chatSource('lisbon-m03', 'a viewpoint walk in Alfama'),
      status: 'shortlisted',
      votes: ['mia', 'sarah'],
      createdAt: AT.m03,
    }),
    idea({
      id: 'lisbon-i-alfama-flat',
      title: 'Alfama apartment',
      category: 'stay',
      categoryReason: "Stay · booking.com link and the word 'flat'",
      city: 'Lisbon',
      area: 'Alfama',
      price: extractedDetail(eur(115, 'night'), '€115 / night'),
      location: extractedDetail('Alfama, Lisbon', 'Alfama'),
      links: [bookingLink(FLAT_URL)],
      sharedBy: 'alex',
      source: chatSource('lisbon-m04', 'Alfama apartment with river view'),
      status: 'shortlisted',
      votes: ['alex', 'mia'],
      tags: ['river view'],
      createdAt: AT.m04,
    }),
    idea({
      id: 'lisbon-i-sintra',
      title: 'Sintra & Pena Palace',
      category: 'sight',
      categoryReason: 'Sight · suggested by FairVoyage as a day trip from Lisbon',
      city: 'Sintra',
      links: [mapsLink('Pena Palace Sintra')],
      sharedBy: 'fairvoyage',
      source: templateSource(),
      status: 'shortlisted',
      votes: ['sarah', 'mia'],
      createdAt: AT.m04,
    }),
    idea({
      id: 'lisbon-i-tile-museum',
      title: 'National Tile Museum',
      category: 'sight',
      categoryReason: "Sight · suggested by FairVoyage from Alex's interest in museums",
      city: 'Lisbon',
      links: [mapsLink('National Tile Museum Lisbon')],
      sharedBy: 'fairvoyage',
      source: templateSource(),
      status: 'shortlisted',
      votes: ['alex'],
      createdAt: AT.m04,
    }),
  ];
}

// ---------- Plan versions ----------

type ItemSeed = Omit<PlanItem, 'id' | 'links' | 'source'> & Partial<Pick<PlanItem, 'links' | 'source'>>;

function day(version: number, index: number, date: string, title: string, items: ItemSeed[], change?: PlanDay['change']): PlanDay {
  return {
    date,
    city: 'Lisbon',
    title,
    locked: false,
    ...(change ? { change } : {}),
    items: items.map((item, itemIndex) => ({
      source: item.ideaId ? 'idea' : 'template',
      links: [],
      ...item,
      id: `lisbon-v${version}-d${index}-i${itemIndex + 1}`,
    })),
  };
}

const flatStay = (booking: PlanItem['booking']): ItemSeed => ({
  time: '15:00',
  kind: 'stay',
  title: 'Alfama apartment',
  sub: '2 nights · €115/night',
  ideaId: 'lisbon-i-alfama-flat',
  links: [bookingLink(FLAT_URL)],
  price: extractedDetail(eur(115, 'night'), '€115 / night'),
  booking,
});

const belemDay = (version: number): PlanDay =>
  day(version, 2, '2027-05-08', 'Belém & tiles', [
    { time: '09:30', kind: 'food', title: 'Pastéis de Belém', sub: 'Custard tarts to start the day', ideaId: 'lisbon-i-pasteis', links: [mapsLink('Pasteis de Belem Lisbon')] },
    { time: '11:00', kind: 'sight', title: 'Jerónimos Monastery', sub: 'Next to the bakery', links: [mapsLink('Jeronimos Monastery Lisbon')] },
    { time: '15:00', kind: 'sight', title: 'National Tile Museum', ideaId: 'lisbon-i-tile-museum', links: [mapsLink('National Tile Museum Lisbon')] },
    { time: '19:30', kind: 'food', title: 'Dinner in Baixa', sub: 'Vegetarian options for Mia', links: [mapsLink('vegetarian restaurant Baixa Lisbon')] },
  ]);

function planV1(): PlanVersion {
  return {
    id: 'lisbon-plan-v1',
    tripId: TRIP,
    version: 1,
    title: 'Lisbon long weekend',
    summary: 'Three days in Lisbon with an afternoon in Sintra on the first day.',
    days: [
      day(1, 1, '2027-05-07', 'Arrive · Sintra afternoon', [
        { time: '12:00', kind: 'transit', title: 'Arrive in Lisbon', sub: 'Metro from the airport to Alfama', links: [mapsLink('Lisbon Airport to Alfama')], booking: { status: 'todo' } },
        { ...flatStay({ status: 'todo' }), time: '13:30' },
        { time: '14:30', kind: 'transit', title: 'Train to Sintra', sub: 'From Rossio station', links: [mapsLink('Rossio station Lisbon')] },
        { time: '15:30', kind: 'sight', title: 'Sintra & Pena Palace', ideaId: 'lisbon-i-sintra', links: [mapsLink('Pena Palace Sintra')] },
        { time: '20:30', kind: 'sight', title: 'Alfama viewpoint walk', sub: 'A short walk after dark', ideaId: 'lisbon-i-alfama-walk', links: [mapsLink('Miradouro de Santa Luzia Lisbon')] },
      ]),
      belemDay(1),
      day(1, 3, '2027-05-09', 'Free morning · fly home', [
        { time: '10:00', kind: 'free', title: 'Free morning in Baixa' },
        { time: '16:30', kind: 'transit', title: 'Fly home', sub: 'Lisbon airport', booking: { status: 'todo' } },
      ]),
    ],
    fairness: fairness({
      alex: {
        score: 88,
        gets: ['€120/night max', 'Museums'],
        givesUp: [{ label: 'Boutique stays', reason: 'An apartment in Alfama instead of a boutique hotel' }],
        wishResults: [
          { wishId: 'lisbon-w-alex-budget', result: 'met' },
          { wishId: 'lisbon-w-alex-stay', result: 'partly' },
          { wishId: 'lisbon-w-alex-museums', result: 'met' },
        ],
      },
      sarah: {
        score: 75,
        gets: ['Pastéis de Belém'],
        givesUp: [{ label: 'Boutique stays', reason: 'An apartment in Alfama instead of a boutique hotel' }],
        wishResults: [
          { wishId: 'lisbon-w-sarah-pasteis', result: 'met' },
          { wishId: 'lisbon-w-sarah-stay', result: 'partly' },
        ],
      },
      mia: {
        score: 83,
        gets: ['Vegetarian'],
        givesUp: [{ label: 'Alfama viewpoint walk', reason: 'Squeezed into a late evening after Sintra' }],
        wishResults: [
          { wishId: 'lisbon-w-mia-veg', result: 'met' },
          { wishId: 'lisbon-w-mia-alfama', result: 'partly' },
        ],
      },
    }),
    status: 'superseded',
    approvals: { alex: 'approved', sarah: 'approved', mia: 'changeRequested' },
    createdBy: 'sarah',
    createdAt: AT.v1,
  };
}

function planV2(): PlanVersion {
  return {
    id: 'lisbon-plan-v2',
    tripId: TRIP,
    version: 2,
    title: 'Lisbon long weekend',
    summary: 'Three days in Lisbon; Sintra moves to Sunday morning so Friday stays easy.',
    days: [
      day(
        2,
        1,
        '2027-05-07',
        'Arrive · Alfama evening',
        [
          {
            time: '13:00',
            kind: 'transit',
            title: 'Arrive in Lisbon',
            sub: 'Metro from the airport to Alfama',
            links: [mapsLink('Lisbon Airport to Alfama')],
            booking: { assigneeId: 'sarah', status: 'booked' },
          },
          flatStay({ assigneeId: 'alex', status: 'booked' }),
          {
            time: '18:00',
            kind: 'sight',
            title: 'Alfama viewpoint walk',
            sub: 'Miradouro de Santa Luzia and Senhora do Monte',
            ideaId: 'lisbon-i-alfama-walk',
            links: [mapsLink('Miradouro de Santa Luzia Lisbon')],
          },
          { time: '20:00', kind: 'food', title: 'Dinner in Alfama', sub: 'Vegetarian options for Mia', links: [mapsLink('vegetarian restaurant Alfama Lisbon')] },
        ],
        'Eased',
      ),
      belemDay(2),
      day(
        2,
        3,
        '2027-05-09',
        'Sintra morning · fly home',
        [
          { time: '08:30', kind: 'transit', title: 'Train to Sintra', sub: 'From Rossio station', links: [mapsLink('Rossio station Lisbon')] },
          { time: '10:00', kind: 'sight', title: 'Sintra & Pena Palace', ideaId: 'lisbon-i-sintra', links: [mapsLink('Pena Palace Sintra')] },
          { time: '16:30', kind: 'transit', title: 'Fly home', sub: 'Lisbon airport', booking: { assigneeId: 'sarah', status: 'booked' } },
        ],
        'Moved',
      ),
    ],
    fairness: fairness({
      alex: {
        score: 88,
        gets: ['€120/night max', 'Museums'],
        givesUp: [{ label: 'Boutique stays', reason: 'An apartment in Alfama instead of a boutique hotel' }],
        wishResults: [
          { wishId: 'lisbon-w-alex-budget', result: 'met' },
          { wishId: 'lisbon-w-alex-stay', result: 'partly' },
          { wishId: 'lisbon-w-alex-museums', result: 'met' },
        ],
      },
      sarah: {
        score: 75,
        gets: ['Pastéis de Belém'],
        givesUp: [{ label: 'Boutique stays', reason: 'An apartment in Alfama instead of a boutique hotel' }],
        wishResults: [
          { wishId: 'lisbon-w-sarah-pasteis', result: 'met' },
          { wishId: 'lisbon-w-sarah-stay', result: 'partly' },
        ],
      },
      mia: {
        score: 100,
        gets: ['Vegetarian', 'Alfama viewpoint walk'],
        givesUp: [],
        wishResults: [
          { wishId: 'lisbon-w-mia-veg', result: 'met' },
          { wishId: 'lisbon-w-mia-alfama', result: 'met' },
        ],
      },
    }),
    status: 'approved',
    basedOn: 1,
    changeRequest: { by: 'mia', text: 'Friday is a lot for me, can we move Sintra to Sunday?', messageId: 'lisbon-m06' },
    approvals: { alex: 'approved', sarah: 'canLiveWith', mia: 'approved' },
    createdBy: 'fairvoyage',
    createdAt: AT.m07,
  };
}

export function lisbonTrip(): TripState {
  const trip: Trip = {
    id: TRIP,
    name: 'Lisbon in May',
    destinations: ['Lisbon'],
    destinationUndecided: false,
    dateWindow: { from: '2027-05-07', to: '2027-05-09' },
    currency: 'EUR',
    memberIds: ['alex', 'sarah', 'mia'],
    createdBy: 'sarah',
    createdAt: AT.m01,
    stage: 'agreed',
    lastActivityAt: AT.m09,
    source: 'app',
  };
  const allMessages = messages();
  const last = allMessages[allMessages.length - 1]!;
  const marker = { at: last.at, messageId: last.id };
  return {
    trip,
    messages: allMessages,
    wishes: wishes(),
    ideas: ideas(),
    conflicts: [],
    polls: [],
    plans: [planV1(), planV2()],
    activity: [
      { id: 'lisbon-e01', tripId: TRIP, at: AT.m05, type: 'plan', refId: 'lisbon-plan-v1', text: 'Sarah shared Plan v1', actorId: 'sarah' },
      { id: 'lisbon-e02', tripId: TRIP, at: AT.m07, type: 'plan', refId: 'lisbon-plan-v2', text: 'FairVoyage drafted Plan v2 after Mia asked for a change', actorId: 'fairvoyage' },
      { id: 'lisbon-e03', tripId: TRIP, at: AT.m08, type: 'plan', refId: 'lisbon-plan-v2', text: 'Sarah shared Plan v2', actorId: 'sarah' },
      { id: 'lisbon-e04', tripId: TRIP, at: AT.m09, type: 'plan', refId: 'lisbon-plan-v2', text: 'Everyone agreed on Plan v2', actorId: 'fairvoyage' },
    ],
    readMarkers: { alex: { ...marker }, sarah: { ...marker }, mia: { ...marker } },
    lastSyncAt: AT.m09,
    profileWishesAddedFor: [...trip.memberIds],
    deletedIdeaKeys: [],
    organizedMessageIds: allMessages.map((message) => message.id),
  };
}
