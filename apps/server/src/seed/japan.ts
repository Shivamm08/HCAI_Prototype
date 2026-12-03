import type { Conflict, Idea, Message, SourceRef, Trip, Wish } from '@fairvoyage/shared';
import type { TripState } from '../store';
import {
  bookingLink,
  chatSource,
  estimatedCost,
  estimatedDetail,
  extractedDetail,
  ideaDefaults,
  mapsLink,
  profileSource,
  socialLink,
  ticketsLink,
  usd,
  withIds,
  type SuggestionSeed,
} from './helpers';

// Demo Trip A: "Japan Trip", the main pre-trip organization and decision-making scenario.
//
// Alex's read marker sits at message 8, so on first open Alex's catch-up card shows
// 5 newer messages (9-13), 3 new ideas (Shojin ryori, Shinkansen, Nishiki Market;
// the unreadable screenshot is not counted as an idea), 1 wish to confirm (Shibuya
// food walk) and 1 new conflict (Pace vs. Nara day, found in the organizer run that
// posted message 13).

const TRIP = 'japan';

const AT = {
  m01: '2026-11-28T09:00:00.000Z',
  m02: '2026-11-28T09:12:00.000Z',
  m03: '2026-11-28T09:20:00.000Z',
  m04: '2026-11-28T10:05:00.000Z',
  m05: '2026-11-28T11:30:00.000Z',
  m06: '2026-11-29T08:45:00.000Z',
  m07: '2026-11-29T12:10:00.000Z',
  m08: '2026-11-29T18:40:00.000Z',
  m09: '2026-11-30T09:05:00.000Z',
  m10: '2026-11-30T14:20:00.000Z',
  m11: '2026-11-30T19:15:00.000Z',
  m12: '2026-12-01T08:30:00.000Z',
  m13: '2026-12-01T09:00:00.000Z',
} as const;

const GION_URL = 'https://www.booking.com/searchresults.html?ss=Gion%20ryokan%20Kyoto';
const FUSHIMI_REEL_URL = 'https://www.instagram.com/reel/fv-demo-fushimi/';
const TEAMLAB_URL = 'https://www.teamlab.art/e/planets/';
const ICHIRAN_URL = 'https://www.google.com/maps/search/?api=1&query=Ichiran%20Shibuya';
const SHOJIN_URL = 'https://www.google.com/maps/search/?api=1&query=Shojin%20ryori%20Kyoto';
const bookingSearch = (query: string): string => `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(query)}`;

// ---------- Suggestions (the demo provider returns these for the two seeded conflicts) ----------

/** Per seeded conflict: the 3 shown first, then 2 more for "Suggest another" (5 in total). */
export const JAPAN_CONFLICT_SUGGESTIONS: Record<string, SuggestionSeed[]> = {
  'c-budget-ryokan': [
    {
      title: 'Split the stay',
      lines: [
        { label: 'Tokyo hotel · 3 nights', value: '$125' },
        { label: 'Kyoto mid-range ryokan · 2 nights', value: '$175' },
      ],
      total: { label: 'Average', value: '$145' },
      fits: { alex: 'fits', sarah: 'partly', ken: 'fits', mia: 'fits' },
      why: "Keeps a ryokan in Kyoto and the average under Alex's $150 limit.",
      tradeOff: 'Sarah gets a mid-range ryokan, not Gion.',
      links: [bookingLink(bookingSearch('Kyoto ryokan'), 'Booking.com · Kyoto'), bookingLink(bookingSearch('Tokyo hotel'), 'Booking.com · Tokyo')],
      estimatedCost: estimatedCost(usd(145, 'night')),
      effects: {
        split: [
          { city: 'Tokyo', nights: 3, price: 125, stay: 'Tokyo hotel' },
          { city: 'Kyoto', nights: 2, price: 175, stay: 'Mid-range ryokan' },
        ],
      },
    },
    {
      title: 'One special night',
      lines: [
        { label: 'Gion Ryokan · 1 night', value: '$220' },
        { label: 'Business hotel · 4 nights', value: '$130' },
      ],
      total: { label: 'Average', value: '$148' },
      fits: { alex: 'fits', sarah: 'partly', ken: 'fits', mia: 'fits' },
      why: "Sarah still gets a night at the Gion Ryokan, and the average stays under Alex's $150.",
      tradeOff: 'Only one ryokan night.',
      links: [bookingLink(GION_URL, 'Booking.com · Gion'), bookingLink(bookingSearch('business hotel Tokyo'), 'Booking.com · Tokyo')],
      estimatedCost: estimatedCost(usd(148, 'night')),
      effects: {
        split: [
          { city: 'Tokyo', nights: 3, price: 130, stay: 'Business hotel' },
          { city: 'Kyoto', nights: 1, price: 220, stay: 'Gion Ryokan', ideaId: 'japan-i-gion-ryokan' },
          { city: 'Kyoto', nights: 1, price: 130, stay: 'Business hotel' },
        ],
      },
    },
    {
      title: 'Different stays for two nights',
      lines: [
        { label: 'Sarah · Gion Ryokan · 2 nights', value: '$220' },
        { label: 'Others · machiya nearby · 2 nights', value: '$140' },
        { label: 'Tokyo hotel · 3 nights', value: '$136' },
      ],
      total: { label: 'Average for Alex', value: '$138' },
      fits: { alex: 'fits', sarah: 'fits', ken: 'fits', mia: 'fits' },
      why: 'Sarah books the Gion Ryokan for herself while the others stay in a cheaper machiya a short walk away.',
      tradeOff: 'The group sleeps apart for 2 nights; Sarah pays her own difference.',
      links: [bookingLink(GION_URL, 'Booking.com · Gion'), bookingLink(bookingSearch('machiya Kyoto Gion'), 'Booking.com · Machiya')],
      estimatedCost: estimatedCost(usd(138, 'night')),
      effects: {
        split: [
          { city: 'Tokyo', nights: 3, price: 136, stay: 'Tokyo hotel' },
          { city: 'Kyoto', nights: 2, price: 140, stay: 'Kyoto machiya' },
        ],
        separateStays: [{ memberId: 'sarah', city: 'Kyoto', nights: 2, price: 220, stay: 'Gion Ryokan', ideaId: 'japan-i-gion-ryokan' }],
      },
    },
    {
      title: 'Two ryokan nights, simpler Tokyo',
      lines: [
        { label: 'Simple Tokyo hotel · 3 nights', value: '$95' },
        { label: 'Gion Ryokan · 2 nights', value: '$220' },
      ],
      total: { label: 'Average', value: '$145' },
      fits: { alex: 'fits', sarah: 'fits', ken: 'partly', mia: 'fits' },
      why: 'Sarah gets the Gion Ryokan and the average still stays under $150.',
      tradeOff: 'The Tokyo nights are basic, so Ken gives up his business hotel.',
      links: [bookingLink(GION_URL, 'Booking.com · Gion'), bookingLink(bookingSearch('budget hotel Tokyo'), 'Booking.com · Tokyo')],
      estimatedCost: estimatedCost(usd(145, 'night')),
      effects: {
        split: [
          { city: 'Tokyo', nights: 3, price: 95, stay: 'Simple Tokyo hotel' },
          { city: 'Kyoto', nights: 2, price: 220, stay: 'Gion Ryokan', ideaId: 'japan-i-gion-ryokan' },
        ],
      },
    },
    {
      title: 'Ryokan near Kyoto Station',
      lines: [
        { label: 'Tokyo hotel · 3 nights', value: '$125' },
        { label: 'Ryokan-style inn near Kyoto Station · 2 nights', value: 'about $160' },
      ],
      total: { label: 'Average', value: 'about $139' },
      fits: { alex: 'fits', sarah: 'partly', ken: 'fits', mia: 'fits' },
      why: 'A traditional stay for less, close to the trains.',
      tradeOff: 'Further from Gion, and the price is an estimate until someone checks.',
      links: [bookingLink(bookingSearch('ryokan Kyoto Station'), 'Booking.com · Kyoto Station')],
      estimatedCost: estimatedCost(usd(139, 'night')),
      effects: {
        split: [
          { city: 'Tokyo', nights: 3, price: 125, stay: 'Tokyo hotel' },
          { city: 'Kyoto', nights: 2, price: 160, stay: 'Ryokan-style inn near Kyoto Station' },
        ],
      },
    },
  ],
  'c-pace-nara': [
    {
      title: 'Nara + Fushimi Inari',
      lines: [
        { label: 'Nara deer park & Tōdai-ji', value: 'Morning' },
        { label: 'Fushimi Inari on the way back', value: 'Afternoon' },
      ],
      total: { label: 'Plans that day', value: '2' },
      fits: { alex: 'fits', sarah: 'fits', ken: 'fits', mia: 'fits' },
      why: "Fushimi Inari is on the train line back from Nara, so the day stays within Ken's 2 plans.",
      tradeOff: 'Day 5 is a long one for Ken.',
      links: [mapsLink('Nara Park', 'Maps · Nara'), mapsLink('Fushimi Inari Taisha', 'Maps · Fushimi Inari')],
      effects: {
        dayTrip: { place: 'Nara', ideaId: 'japan-i-nara', combineWith: 'japan-i-fushimi-inari', plansThatDay: 2 },
      },
    },
    {
      title: 'Half-day Nara',
      lines: [
        { label: 'Nara deer park & Tōdai-ji', value: 'Morning' },
        { label: 'Ken: free afternoon in Kyoto', value: 'Afternoon' },
      ],
      total: { label: 'Plans for Ken', value: '1' },
      fits: { alex: 'fits', sarah: 'fits', ken: 'fits', mia: 'partly' },
      why: 'Mia gets Nara and Ken gets a slow afternoon.',
      tradeOff: 'The group splits up for the afternoon.',
      links: [mapsLink('Nara Park', 'Maps · Nara')],
      effects: { dayTrip: { place: 'Nara', ideaId: 'japan-i-nara', halfDay: true, freeAfternoonFor: ['ken'] } },
    },
    {
      title: 'Swap a temple day',
      lines: [{ label: 'Nara replaces Kiyomizu-dera', value: 'Saturday' }],
      total: { label: 'Plans that day', value: '2' },
      fits: { alex: 'fits', sarah: 'partly', ken: 'fits', mia: 'fits' },
      why: 'Nara takes the place of another temple visit, so no day gets busier.',
      tradeOff: 'Kiyomizu-dera is dropped.',
      links: [mapsLink('Nara Park', 'Maps · Nara')],
      effects: { dayTrip: { place: 'Nara', ideaId: 'japan-i-nara', replaces: 'Kiyomizu-dera' } },
    },
    {
      title: 'Nara on the travel day',
      lines: [
        { label: 'Shinkansen to Kyoto', value: 'Morning' },
        { label: 'Nara deer park & Tōdai-ji', value: 'Afternoon' },
      ],
      total: { label: 'Plans that day', value: '2' },
      fits: { alex: 'fits', sarah: 'fits', ken: 'partly', mia: 'fits' },
      why: 'The travel day has no other sights, so Nara fits without adding a busy day.',
      tradeOff: 'A long day, with the train ride first.',
      links: [mapsLink('Nara Park', 'Maps · Nara')],
      effects: { dayTrip: { place: 'Nara', ideaId: 'japan-i-nara', onTravelDay: true } },
    },
    {
      title: 'Optional Nara day',
      lines: [
        { label: 'Mia and anyone keen: Nara', value: 'Friday' },
        { label: 'Ken: slow day in Kyoto', value: 'Friday' },
      ],
      total: { label: 'Plans for Ken', value: '1' },
      fits: { alex: 'fits', sarah: 'fits', ken: 'fits', mia: 'fits' },
      why: 'Nobody has to rush, and Nara still happens.',
      tradeOff: 'Not everyone shares the Nara day.',
      links: [mapsLink('Nara Park', 'Maps · Nara')],
      effects: { dayTrip: { place: 'Nara', ideaId: 'japan-i-nara', optional: true, stayBehind: ['ken'] } },
    },
  ],
};

// ---------- Messages ----------

function messages(): Message[] {
  const base = { tripId: TRIP, source: 'app' as const };
  return [
    {
      ...base,
      id: 'japan-m01',
      authorId: 'system',
      kind: 'system',
      at: AT.m01,
      text: 'Alex created Japan Trip · Tokyo & Kyoto · Jun 14–19 · 4 members',
    },
    {
      ...base,
      id: 'japan-m02',
      authorId: 'sarah',
      kind: 'text',
      at: AT.m02,
      text: 'Found our Kyoto stay! I can only do Jun 14–19.',
      link: { url: GION_URL, site: 'booking.com', title: 'Gion Ryokan, Kyoto', priceText: '$220 / night' },
      chips: [
        { kind: 'wish', refId: 'japan-w-sarah-ryokan', label: 'Kyoto Ryokan' },
        { kind: 'wish', refId: 'japan-w-sarah-dates', label: 'Jun 14–19' },
        { kind: 'idea', refId: 'japan-i-gion-ryokan', label: 'Gion Ryokan' },
      ],
    },
    {
      ...base,
      id: 'japan-m03',
      authorId: 'alex',
      kind: 'text',
      at: AT.m03,
      text: 'Love it, but my max is $150 a night.',
      chips: [{ kind: 'wish', refId: 'japan-w-alex-budget', label: '$150/night max' }],
    },
    {
      ...base,
      id: 'japan-m04',
      authorId: 'ken',
      kind: 'text',
      at: AT.m04,
      text: "I'm in. Just nothing too rushed, please.",
      chips: [{ kind: 'wish', refId: 'japan-w-ken-pace', label: 'Relaxed pace' }],
    },
    {
      ...base,
      id: 'japan-m05',
      authorId: 'mia',
      kind: 'text',
      at: AT.m05,
      text: "Vegetarian here, and I'd love a day in Nara!",
      chips: [
        { kind: 'wish', refId: 'japan-w-mia-veg', label: 'Vegetarian' },
        { kind: 'wish', refId: 'japan-w-mia-nara', label: 'Nara day' },
      ],
    },
    {
      ...base,
      id: 'japan-m06',
      authorId: 'mia',
      kind: 'text',
      at: AT.m06,
      text: 'This reel 😍 sunrise at Fushimi Inari',
      link: { url: FUSHIMI_REEL_URL, site: 'instagram.com', title: 'Fushimi Inari Taisha at sunrise', caption: 'open 24h, go early' },
      chips: [{ kind: 'idea', refId: 'japan-i-fushimi-inari', label: 'Fushimi Inari Taisha' }],
    },
    {
      ...base,
      id: 'japan-m07',
      authorId: 'ken',
      kind: 'text',
      at: AT.m07,
      text: 'teamLab Planets looks fun, tickets sell out',
      link: { url: TEAMLAB_URL, site: 'teamlab.art', title: 'teamLab Planets TOKYO' },
      chips: [{ kind: 'idea', refId: 'japan-i-teamlab-planets', label: 'teamLab Planets' }],
    },
    {
      ...base,
      id: 'japan-m08',
      authorId: 'alex',
      kind: 'text',
      at: AT.m08,
      text: 'Food walk in Shibuya? And Ichiran ramen is a must',
      link: { url: ICHIRAN_URL, site: 'google.com/maps', title: 'Ichiran Shibuya' },
      chips: [
        { kind: 'wish', refId: 'japan-w-alex-foodwalk', label: 'Shibuya food walk' },
        { kind: 'idea', refId: 'japan-i-ichiran', label: 'Ichiran Shibuya' },
      ],
    },
    {
      ...base,
      id: 'japan-m09',
      authorId: 'mia',
      kind: 'text',
      at: AT.m09,
      text: '',
      attachments: [{ id: 'japan-a-img-2041', kind: 'image', name: 'IMG_2041.jpg', readable: false }],
      chips: [{ kind: 'idea', refId: 'japan-i-img-2041', label: 'Screenshot to check' }],
    },
    {
      ...base,
      id: 'japan-m10',
      authorId: 'sarah',
      kind: 'text',
      at: AT.m10,
      text: "Shojin ryori dinner in Kyoto? It's all vegetarian 🌱",
      link: { url: SHOJIN_URL, site: 'google.com/maps', title: 'Shojin ryori, Kyoto' },
      chips: [{ kind: 'idea', refId: 'japan-i-shojin-ryori', label: 'Shojin ryori dinner' }],
    },
    {
      ...base,
      id: 'japan-m11',
      authorId: 'ken',
      kind: 'text',
      at: AT.m11,
      text: 'JR Pass or just one Shinkansen ticket Tokyo→Kyoto? About $100 one way I think',
      chips: [{ kind: 'idea', refId: 'japan-i-shinkansen', label: 'Shinkansen Tokyo→Kyoto' }],
    },
    {
      ...base,
      id: 'japan-m12',
      authorId: 'alex',
      kind: 'text',
      at: AT.m12,
      text: 'Nishiki Market for lunch one day',
      chips: [{ kind: 'idea', refId: 'japan-i-nishiki', label: 'Nishiki Market' }],
    },
    {
      ...base,
      id: 'japan-m13',
      authorId: 'fairvoyage',
      kind: 'ai',
      at: AT.m13,
      text: '6 wishes noted · 2 to sort out',
      action: { label: 'Work it out together', to: '/trips/japan/decide' },
    },
  ];
}

// ---------- Wishes ----------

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
    wish('japan-w-alex-budget', 'alex', 'budget', '$150/night max', 'hard', 'confirmed', chatSource('japan-m03', 'my max is $150 a night'), AT.m03, { money: usd(150, 'night') }),
    wish('japan-w-alex-stay', 'alex', 'stayStyle', 'Boutique stays', 'soft', 'confirmed', profileSource(), AT.m01, { text: 'Boutique' }),
    wish('japan-w-alex-foodwalk', 'alex', 'mustDo', 'Shibuya food walk', 'soft', 'suggested', chatSource('japan-m08', 'Food walk in Shibuya'), AT.m08, { place: 'Shibuya', text: 'food walk' }),
    wish('japan-w-sarah-dates', 'sarah', 'dates', 'Jun 14–19 only', 'hard', 'confirmed', chatSource('japan-m02', 'I can only do Jun 14–19'), AT.m02, { from: '2027-06-14', to: '2027-06-19' }),
    wish('japan-w-sarah-ryokan', 'sarah', 'stayStyle', 'Kyoto Ryokan', 'soft', 'confirmed', chatSource('japan-m02', 'Found our Kyoto stay'), AT.m02, { place: 'Kyoto', text: 'Ryokan' }),
    wish('japan-w-ken-pace', 'ken', 'pace', 'Relaxed pace · max 2 plans/day', 'hard', 'confirmed', chatSource('japan-m04', 'nothing too rushed'), AT.m04, { maxPerDay: 2 }),
    wish('japan-w-ken-transit', 'ken', 'other', 'Easy transit', 'soft', 'confirmed', profileSource(), AT.m01, { text: 'Easy transit' }),
    wish('japan-w-mia-veg', 'mia', 'diet', 'Vegetarian', 'hard', 'confirmed', chatSource('japan-m05', 'Vegetarian here'), AT.m05, { diet: 'vegetarian' }),
    wish('japan-w-mia-nara', 'mia', 'mustDo', 'Nara day trip', 'soft', 'confirmed', chatSource('japan-m05', "I'd love a day in Nara"), AT.m05, { place: 'Nara' }),
  ];
}

// ---------- Ideas ----------

function ideas(): Idea[] {
  const idea = (fields: Partial<Idea> & Pick<Idea, 'id' | 'title' | 'category' | 'categoryReason' | 'sharedBy' | 'source' | 'status' | 'createdAt'>): Idea => ({
    ...ideaDefaults(),
    tripId: TRIP,
    updatedAt: fields.createdAt,
    ...fields,
  });
  return [
    idea({
      id: 'japan-i-gion-ryokan',
      title: 'Gion Ryokan',
      category: 'stay',
      categoryReason: "Stay · booking.com link and the word 'ryokan'",
      city: 'Kyoto',
      area: 'Gion',
      price: extractedDetail(usd(220, 'night'), '$220 / night'),
      location: extractedDetail('Gion, Kyoto', 'Gion Ryokan, Kyoto'),
      links: [bookingLink(GION_URL), mapsLink('Gion Ryokan Kyoto')],
      sharedBy: 'sarah',
      source: chatSource('japan-m02', 'Gion Ryokan, Kyoto'),
      status: 'shortlisted',
      votes: ['sarah', 'mia'],
      tags: ['ryokan'],
      createdAt: AT.m02,
    }),
    idea({
      id: 'japan-i-fushimi-inari',
      title: 'Fushimi Inari Taisha',
      category: 'sight',
      categoryReason: "Sight · Instagram reel about a shrine ('Taisha')",
      city: 'Kyoto',
      area: 'Fushimi',
      price: estimatedDetail(usd(0)),
      hours: extractedDetail('Open 24h', 'open 24h'),
      location: estimatedDetail('Fushimi, Kyoto'),
      links: [socialLink(FUSHIMI_REEL_URL, 'Instagram'), mapsLink('Fushimi Inari Taisha Kyoto')],
      sharedBy: 'mia',
      source: chatSource('japan-m06', 'sunrise at Fushimi Inari'),
      status: 'shortlisted',
      votes: ['mia', 'sarah', 'ken'],
      tags: ['shrine', 'go early'],
      createdAt: AT.m06,
    }),
    idea({
      id: 'japan-i-teamlab-planets',
      title: 'teamLab Planets',
      category: 'activity',
      categoryReason: "Activity · teamlab.art link and the word 'tickets'",
      city: 'Tokyo',
      area: 'Toyosu',
      location: estimatedDetail('Toyosu, Tokyo'),
      links: [ticketsLink(TEAMLAB_URL), mapsLink('teamLab Planets Tokyo')],
      sharedBy: 'ken',
      source: chatSource('japan-m07', 'teamLab Planets looks fun'),
      status: 'new',
      votes: ['ken'],
      tags: ['book ahead'],
      createdAt: AT.m07,
    }),
    idea({
      id: 'japan-i-ichiran',
      title: 'Ichiran Shibuya',
      category: 'food',
      categoryReason: "Food · Maps link and the word 'ramen'",
      city: 'Tokyo',
      area: 'Shibuya',
      location: estimatedDetail('Shibuya, Tokyo'),
      links: [mapsLink('Ichiran Shibuya')],
      sharedBy: 'alex',
      source: chatSource('japan-m08', 'Ichiran ramen is a must'),
      status: 'maybe',
      votes: ['alex', 'ken'],
      tags: ['ramen'],
      warnings: [
        {
          text: "Pork-based broth; may not suit Mia's vegetarian diet. Check the menu.",
          certainty: 'estimated',
          aboutMemberId: 'mia',
        },
      ],
      createdAt: AT.m08,
    }),
    idea({
      id: 'japan-i-food-walk',
      title: 'Shibuya food walk',
      category: 'activity',
      categoryReason: "Activity · the words 'food walk'",
      city: 'Tokyo',
      area: 'Shibuya',
      links: [mapsLink('Shibuya food walk')],
      sharedBy: 'alex',
      source: chatSource('japan-m08', 'Food walk in Shibuya'),
      status: 'shortlisted',
      votes: ['alex'],
      createdAt: AT.m08,
    }),
    idea({
      id: 'japan-i-img-2041',
      title: 'IMG_2041.jpg',
      category: 'other',
      categoryReason: "Couldn't read this screenshot, so it isn't sorted yet.",
      readable: false,
      sharedBy: 'mia',
      source: chatSource('japan-m09', 'IMG_2041.jpg'),
      status: 'new',
      createdAt: AT.m09,
    }),
    idea({
      id: 'japan-i-shojin-ryori',
      title: 'Shojin ryori dinner',
      category: 'food',
      categoryReason: "Food · Maps link and the word 'dinner'",
      city: 'Kyoto',
      links: [mapsLink('Shojin ryori Kyoto')],
      sharedBy: 'sarah',
      source: chatSource('japan-m10', 'Shojin ryori dinner in Kyoto'),
      status: 'shortlisted',
      votes: ['sarah', 'mia'],
      tags: ['vegetarian'],
      createdAt: AT.m10,
    }),
    idea({
      id: 'japan-i-shinkansen',
      title: 'Shinkansen Tokyo→Kyoto',
      category: 'transport',
      categoryReason: "Transport · the words 'Shinkansen' and 'JR Pass'",
      city: 'Tokyo→Kyoto',
      price: estimatedDetail(usd(100, 'one-way'), 'About $100 one way I think'),
      links: [mapsLink('Tokyo Station to Kyoto Station')],
      sharedBy: 'ken',
      source: chatSource('japan-m11', 'one Shinkansen ticket Tokyo→Kyoto'),
      status: 'new',
      votes: ['ken'],
      createdAt: AT.m11,
    }),
    idea({
      id: 'japan-i-nishiki',
      title: 'Nishiki Market',
      category: 'food',
      categoryReason: "Food · a known market in Kyoto and the word 'lunch'",
      city: 'Kyoto',
      area: 'Nakagyo',
      location: estimatedDetail('Nakagyo, Kyoto'),
      links: [mapsLink('Nishiki Market Kyoto')],
      sharedBy: 'alex',
      source: chatSource('japan-m12', 'Nishiki Market for lunch'),
      status: 'new',
      votes: ['alex'],
      createdAt: AT.m12,
    }),
    idea({
      id: 'japan-i-nara',
      title: 'Nara deer park & Tōdai-ji',
      category: 'sight',
      categoryReason: "Sight · added from Mia's wish 'Nara day trip' (deer park and temple)",
      city: 'Nara',
      links: [mapsLink('Nara Park'), mapsLink('Todai-ji Nara', 'Maps · Tōdai-ji')],
      sharedBy: 'fairvoyage',
      source: { kind: 'wish', messageId: 'japan-m05', quote: "I'd love a day in Nara", engine: 'rule' },
      status: 'shortlisted',
      votes: ['mia'],
      createdAt: AT.m05,
    }),
  ];
}

// ---------- Conflicts ----------

function conflicts(): Conflict[] {
  return [
    {
      id: 'c-budget-ryokan',
      tripId: TRIP,
      kind: 'budget',
      title: 'Budget vs. Ryokan',
      memberIds: ['alex', 'sarah'],
      wishIds: ['japan-w-alex-budget', 'japan-w-sarah-ryokan'],
      facts: [
        { value: '$220', label: "Sarah's Ryokan", ownerId: 'sarah' },
        { value: '$150', label: "Alex's max / night", ownerId: 'alex' },
      ],
      status: 'open',
      suggestions: withIds('c-budget-ryokan', JAPAN_CONFLICT_SUGGESTIONS['c-budget-ryokan']!.slice(0, 3)),
      createdAt: AT.m03,
    },
    {
      id: 'c-pace-nara',
      tripId: TRIP,
      kind: 'pace',
      title: 'Pace vs. Nara day',
      memberIds: ['ken', 'mia'],
      wishIds: ['japan-w-ken-pace', 'japan-w-mia-nara'],
      facts: [
        { value: '2 / day', label: "Ken's max plans", ownerId: 'ken' },
        { value: '+1 city', label: "Mia's Nara trip", ownerId: 'mia' },
      ],
      status: 'open',
      suggestions: withIds('c-pace-nara', JAPAN_CONFLICT_SUGGESTIONS['c-pace-nara']!.slice(0, 3)),
      createdAt: AT.m13,
    },
  ];
}

export function japanTrip(): TripState {
  const trip: Trip = {
    id: TRIP,
    name: 'Japan Trip',
    destinations: ['Tokyo', 'Kyoto'],
    destinationUndecided: false,
    dateWindow: { from: '2027-06-14', to: '2027-06-19' },
    currency: 'USD',
    memberIds: ['alex', 'sarah', 'ken', 'mia'],
    createdBy: 'alex',
    createdAt: AT.m01,
    stage: 'sorting',
    lastActivityAt: AT.m13,
    source: 'app',
  };
  const allMessages = messages();
  return {
    trip,
    messages: allMessages,
    wishes: wishes(),
    ideas: ideas(),
    conflicts: conflicts(),
    polls: [],
    plans: [],
    activity: [
      { id: 'japan-e01', tripId: TRIP, at: AT.m03, type: 'conflict', refId: 'c-budget-ryokan', text: 'New conflict: Budget vs. Ryokan', actorId: 'fairvoyage' },
      { id: 'japan-e02', tripId: TRIP, at: AT.m13, type: 'conflict', refId: 'c-pace-nara', text: 'New conflict: Pace vs. Nara day', actorId: 'fairvoyage' },
    ],
    readMarkers: {
      alex: { at: AT.m08, messageId: 'japan-m08' },
      sarah: { at: AT.m13, messageId: 'japan-m13' },
      ken: { at: AT.m13, messageId: 'japan-m13' },
      mia: { at: AT.m13, messageId: 'japan-m13' },
    },
    lastSyncAt: AT.m13,
    profileWishesAddedFor: [...trip.memberIds],
    deletedIdeaKeys: [],
    organizedMessageIds: allMessages.map((message) => message.id),
  };
}
