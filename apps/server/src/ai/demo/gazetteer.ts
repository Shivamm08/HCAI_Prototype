// The demo gazetteer: a small, hand-checked city guide for the Demo AI (SPEC 7.5 and 8.1).
// It knows the demo's cities, their areas and some well-known places, so the rules can
// say "Food · a known market in Kyoto" and the plan can fill thin days with templates.
// Prices here are typical values, always shown as Estimated; extraction only uses the
// "free to enter" fact, because a guessed ticket price is worse than "Not found".

import type { Currency, ExternalLink, IdeaCategory, Money, PlanItemKind } from '@fairvoyage/shared';

// ---------- matching helpers ----------

/** A case-insensitive pattern with Unicode-aware word edges ("Þingvellir", "Belém"). */
function words(pattern: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'iu');
}

const money = (amount: number, currency: Currency, per?: Money['per']): Money => ({ amount, currency, ...(per ? { per } : {}) });
const usd = (amount: number, per?: Money['per']): Money => money(amount, 'USD', per);
const eur = (amount: number, per?: Money['per']): Money => money(amount, 'EUR', per);

export function mapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function mapsLink(query: string, label = 'Maps'): ExternalLink {
  return { label, url: mapsSearchUrl(query), kind: 'maps' };
}

export function bookingSearchLink(query: string, label = 'Booking.com'): ExternalLink {
  return { label, url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(query)}`, kind: 'booking' };
}

// ---------- data shapes ----------

export interface Country {
  name: string;
  match: RegExp;
}

export interface City {
  name: string;
  country: string;
  match: RegExp;
  currency: Currency;
  /** Main station, for Maps directions between cities. */
  station?: string;
  /** For places people visit from somewhere else ("Nara" from Kyoto). */
  dayTripFrom?: string[];
  /** The idea a day-trip wish turns into ("I'd love a day in Nara" → Nara deer park & Tōdai-ji). */
  highlight?: string;
  /** A region rather than a city (Algarve, Golden Circle). */
  region?: boolean;
}

export interface Area {
  name: string;
  city: string;
  match: RegExp;
  /** "a riverside neighbourhood", used in reasons: "Maps link to a riverside neighbourhood in Porto". */
  description: string;
}

export interface Place {
  name: string;
  match: RegExp;
  category: IdeaCategory;
  /** What it is, for reasons: "a known market in Kyoto". */
  kind: string;
  city: string;
  area?: string;
  /** Where the reason says it is, when that reads better than the city ("a known bakery in Belém"). */
  near?: string;
  /** Maps search text; defaults to "name city". */
  mapsQuery?: string;
  /** Usually free to enter: the only price fact extraction may add (as Estimated). */
  free?: boolean;
  /** Typical cost per person, for plan templates only (always Estimated). */
  price?: Money;
  /** Official site, so a raw link to it can be recognized. */
  website?: { url: string; host: RegExp };
  tags?: string[];
  /** A few words for reasons: "deer park and temple". */
  blurb?: string;
  /** For food: suits a vegetarian diet. */
  vegetarian?: boolean;
  /** Plan template kind; defaults from the category. */
  planKind?: PlanItemKind;
}

// ---------- countries ----------

export const COUNTRIES: Country[] = [
  { name: 'Japan', match: words('japan') },
  { name: 'Spain', match: words('spain|españa') },
  { name: 'Portugal', match: words('portugal') },
  { name: 'Iceland', match: words('iceland') },
  { name: 'Italy', match: words('italy') },
  { name: 'France', match: words('france') },
  { name: 'Greece', match: words('greece') },
  { name: 'Croatia', match: words('croatia') },
  { name: 'Morocco', match: words('morocco') },
  { name: 'Norway', match: words('norway') },
];

// ---------- cities ----------

export const CITIES: City[] = [
  { name: 'Tokyo', country: 'Japan', match: words('tokyo'), currency: 'USD', station: 'Tokyo Station' },
  { name: 'Kyoto', country: 'Japan', match: words('kyoto'), currency: 'USD', station: 'Kyoto Station' },
  {
    name: 'Nara',
    country: 'Japan',
    match: words('nara'),
    currency: 'USD',
    station: 'Kintetsu Nara Station',
    dayTripFrom: ['Kyoto', 'Osaka'],
    highlight: 'Nara deer park & Tōdai-ji',
  },
  { name: 'Osaka', country: 'Japan', match: words('osaka'), currency: 'USD', station: 'Shin-Osaka Station' },
  { name: 'Seville', country: 'Spain', match: words('seville|sevilla'), currency: 'EUR', station: 'Sevilla Santa Justa' },
  { name: 'Cádiz', country: 'Spain', match: words('c[aá]diz'), currency: 'EUR', dayTripFrom: ['Seville'], highlight: 'Cádiz beach day' },
  { name: 'Córdoba', country: 'Spain', match: words('c[oó]rdoba'), currency: 'EUR', dayTripFrom: ['Seville'], highlight: 'Mezquita of Córdoba' },
  { name: 'Madrid', country: 'Spain', match: words('madrid'), currency: 'EUR' },
  { name: 'Barcelona', country: 'Spain', match: words('barcelona'), currency: 'EUR' },
  { name: 'Vigo', country: 'Spain', match: words('vigo'), currency: 'EUR', station: 'Vigo-Urzaiz station' },
  {
    name: 'Santiago de Compostela',
    country: 'Spain',
    match: words('santiago(?:\\s+de\\s+compostela)?'),
    currency: 'EUR',
    dayTripFrom: ['Vigo', 'Porto'],
    highlight: 'Santiago de Compostela Cathedral',
  },
  { name: 'Lisbon', country: 'Portugal', match: words('lisbon|lisboa'), currency: 'EUR', station: 'Lisboa Oriente station' },
  { name: 'Sintra', country: 'Portugal', match: words('sintra'), currency: 'EUR', dayTripFrom: ['Lisbon'], highlight: 'Sintra & Pena Palace' },
  { name: 'Porto', country: 'Portugal', match: words('porto|oporto'), currency: 'EUR', station: 'Porto Campanhã station' },
  { name: 'Lagos', country: 'Portugal', match: words('lagos'), currency: 'EUR', station: 'Lagos bus station' },
  { name: 'Algarve', country: 'Portugal', match: words('algarve'), currency: 'EUR', region: true },
  { name: 'Reykjavik', country: 'Iceland', match: words('reykjav[ií]k'), currency: 'EUR', station: 'BSÍ Bus Terminal Reykjavik' },
  { name: 'Reykjanes', country: 'Iceland', match: words('reykjanes'), currency: 'EUR', region: true, dayTripFrom: ['Reykjavik'], highlight: 'Blue Lagoon' },
  { name: 'Golden Circle', country: 'Iceland', match: words('golden\\s+circle'), currency: 'EUR', region: true, dayTripFrom: ['Reykjavik'], highlight: 'Golden Circle' },
  { name: 'Vík', country: 'Iceland', match: words('v[ií]k(?:\\s+[ií]\\s+m[ýy]rdal)?'), currency: 'EUR', dayTripFrom: ['Reykjavik'], highlight: 'Reynisfjara black sand beach' },
  { name: 'Akureyri', country: 'Iceland', match: words('akureyri'), currency: 'EUR' },
];

// ---------- areas ----------

export const AREAS: Area[] = [
  // Tokyo
  { name: 'Shinjuku', city: 'Tokyo', match: words('shinjuku'), description: 'a busy district with evening food alleys' },
  { name: 'Shibuya', city: 'Tokyo', match: words('shibuya'), description: 'a lively shopping district' },
  { name: 'Asakusa', city: 'Tokyo', match: words('asakusa'), description: 'an old temple district' },
  { name: 'Ueno', city: 'Tokyo', match: words('ueno'), description: 'a district of parks and museums' },
  { name: 'Harajuku', city: 'Tokyo', match: words('harajuku'), description: 'a district for street fashion' },
  { name: 'Ginza', city: 'Tokyo', match: words('ginza'), description: 'an upmarket shopping district' },
  { name: 'Akihabara', city: 'Tokyo', match: words('akihabara'), description: 'the electronics and anime district' },
  { name: 'Toyosu', city: 'Tokyo', match: words('toyosu'), description: 'a waterfront district' },
  { name: 'Odaiba', city: 'Tokyo', match: words('odaiba'), description: 'an island district on the bay' },
  { name: 'Tsukiji', city: 'Tokyo', match: words('tsukiji'), description: 'the old fish market district' },
  { name: 'Azabudai', city: 'Tokyo', match: words('azabudai'), description: 'a new district near Roppongi' },
  { name: 'Roppongi', city: 'Tokyo', match: words('roppongi'), description: 'a district for art and nightlife' },
  // Kyoto
  { name: 'Gion', city: 'Kyoto', match: words('gion'), description: 'the old geisha district' },
  { name: 'Higashiyama', city: 'Kyoto', match: words('higashiyama'), description: 'a hillside temple district' },
  { name: 'Arashiyama', city: 'Kyoto', match: words('arashiyama'), description: 'a district of bamboo and temples' },
  { name: 'Fushimi', city: 'Kyoto', match: words('fushimi'), description: 'a district in the south of Kyoto' },
  { name: 'Nakagyo', city: 'Kyoto', match: words('nakagyo'), description: 'the city centre' },
  { name: 'Pontocho', city: 'Kyoto', match: words('ponto-?ch[oō]'), description: 'a narrow alley of restaurants' },
  // Seville
  { name: 'Triana', city: 'Seville', match: words('triana'), description: 'a neighbourhood across the river' },
  { name: 'Santa Cruz', city: 'Seville', match: words('santa\\s+cruz'), description: 'the old Jewish quarter' },
  // Lisbon
  { name: 'Alfama', city: 'Lisbon', match: words('alfama'), description: 'an old hillside neighbourhood' },
  { name: 'Belém', city: 'Lisbon', match: words('bel[ée]m'), description: 'a riverside district of monuments' },
  { name: 'Baixa', city: 'Lisbon', match: words('baixa'), description: 'the downtown grid' },
  { name: 'Chiado', city: 'Lisbon', match: words('chiado'), description: 'a district of cafés and theatres' },
  { name: 'Bairro Alto', city: 'Lisbon', match: words('bairro\\s+alto'), description: 'a nightlife neighbourhood' },
  { name: 'Cais do Sodré', city: 'Lisbon', match: words('cais\\s+do\\s+sodr[ée]'), description: 'a riverside district' },
  { name: 'Alcântara', city: 'Lisbon', match: words('alc[aâ]ntara'), description: 'a riverside district' },
  // Porto
  { name: 'Ribeira', city: 'Porto', match: words('ribeira'), description: 'a riverside neighbourhood' },
  { name: 'Gaia', city: 'Porto', match: words('(?:vila\\s+nova\\s+de\\s+)?gaia'), description: 'the port wine cellar district' },
  { name: 'Matosinhos', city: 'Porto', match: words('matosinhos'), description: 'a beach town next to Porto' },
  { name: 'Foz', city: 'Porto', match: words('foz(?:\\s+do\\s+douro)?'), description: 'the seaside end of Porto' },
  // Vigo
  { name: 'Casco Vello', city: 'Vigo', match: words('casco\\s+vello'), description: 'the old town' },
  // Algarve
  { name: 'Benagil', city: 'Algarve', match: words('benagil'), description: 'a fishing village with a famous sea cave' },
  // Reykjavik
  { name: 'Old Harbour', city: 'Reykjavik', match: words('old\\s+harbou?r'), description: 'the old harbour' },
  { name: 'Laugavegur', city: 'Reykjavik', match: words('laugavegur'), description: 'the main shopping street' },
];

// ---------- places ----------

export const PLACES: Place[] = [
  // Tokyo
  { name: 'Senso-ji', match: words('sens[oō]-?ji|asakusa\\s+(?:temple|shrine)'), category: 'sight', kind: 'temple', city: 'Tokyo', area: 'Asakusa', free: true, tags: ['temple'] },
  { name: 'Ueno Park', match: words('ueno\\s+park'), category: 'sight', kind: 'park', city: 'Tokyo', area: 'Ueno', free: true },
  { name: 'Meiji Shrine', match: words('meiji\\s+(?:shrine|jingu)'), category: 'sight', kind: 'shrine', city: 'Tokyo', area: 'Harajuku', free: true, tags: ['shrine'] },
  { name: 'Shibuya Crossing', match: words('shibuya\\s+(?:crossing|scramble)'), category: 'sight', kind: 'crossing', city: 'Tokyo', area: 'Shibuya', free: true },
  { name: 'Shinjuku Gyoen', match: words('shinjuku\\s+gyoen'), category: 'sight', kind: 'garden', city: 'Tokyo', area: 'Shinjuku', price: usd(4, 'person') },
  { name: 'Tokyo Skytree', match: words('(?:tokyo\\s+)?skytree'), category: 'sight', kind: 'tower', city: 'Tokyo', price: usd(22, 'person') },
  {
    name: 'teamLab Planets',
    match: words('team\\s?lab\\s+planets'),
    category: 'activity',
    kind: 'digital art museum',
    city: 'Tokyo',
    area: 'Toyosu',
    price: usd(25, 'person'),
    website: { url: 'https://www.teamlab.art/e/planets/', host: /(^|\.)teamlab\.art$/i },
    tags: ['book ahead'],
  },
  {
    name: 'teamLab Borderless',
    match: words('team\\s?lab\\s+borderless'),
    category: 'activity',
    kind: 'digital art museum',
    city: 'Tokyo',
    area: 'Azabudai',
    price: usd(30, 'person'),
    tags: ['book ahead'],
  },
  {
    name: 'Tsukiji Outer Market',
    match: words('tsukiji(?:\\s+(?:outer\\s+)?(?:fish\\s+)?market)?'),
    category: 'food',
    kind: 'market',
    city: 'Tokyo',
    area: 'Tsukiji',
    price: usd(20, 'person'),
    tags: ['market'],
  },
  { name: 'Ichiran Shibuya', match: words('ichiran'), category: 'food', kind: 'ramen shop', city: 'Tokyo', area: 'Shibuya', mapsQuery: 'Ichiran Shibuya', price: usd(10, 'person'), tags: ['ramen'] },
  { name: 'Omoide Yokocho', match: words('omoide\\s+yokoch[oō]'), category: 'food', kind: 'food alley', city: 'Tokyo', area: 'Shinjuku', price: usd(25, 'person'), tags: ['yakitori'] },
  { name: "T's TanTan", match: words("t['’]?s\\s+tan\\s?tan"), category: 'food', kind: 'vegan ramen shop', city: 'Tokyo', mapsQuery: "T's TanTan Tokyo Station", price: usd(10, 'person'), vegetarian: true, tags: ['vegan'] },
  // Kyoto
  {
    name: 'Fushimi Inari Taisha',
    match: words('fushimi\\s+inari(?:\\s+taisha|\\s+shrine)?|inari\\s+taisha'),
    category: 'sight',
    kind: 'shrine',
    city: 'Kyoto',
    area: 'Fushimi',
    free: true,
    blurb: 'thousands of torii gates',
    tags: ['shrine'],
  },
  { name: 'Kiyomizu-dera', match: words('kiyomizu(?:-?dera)?'), category: 'sight', kind: 'temple', city: 'Kyoto', area: 'Higashiyama', price: usd(3, 'person'), tags: ['temple'] },
  { name: 'Kinkaku-ji', match: words('kinkaku-?ji|golden\\s+pavilion'), category: 'sight', kind: 'temple', city: 'Kyoto', price: usd(4, 'person'), blurb: 'the Golden Pavilion', tags: ['temple'] },
  { name: 'Ginkaku-ji', match: words('ginkaku-?ji|silver\\s+pavilion'), category: 'sight', kind: 'temple', city: 'Kyoto', price: usd(4, 'person'), tags: ['temple'] },
  {
    name: 'Arashiyama Bamboo Grove',
    match: words('(?:arashiyama\\s+)?bamboo\\s+(?:grove|forest)'),
    category: 'sight',
    kind: 'bamboo grove',
    city: 'Kyoto',
    area: 'Arashiyama',
    free: true,
  },
  { name: 'Tenryu-ji', match: words('tenry[uū]-?ji'), category: 'sight', kind: 'temple', city: 'Kyoto', area: 'Arashiyama', price: usd(4, 'person'), tags: ['temple'] },
  { name: "Philosopher's Path", match: words("philosopher['’]?s\\s+(?:path|walk)"), category: 'sight', kind: 'canal walk', city: 'Kyoto', free: true },
  { name: 'Nishiki Market', match: words('nishiki(?:\\s+market)?'), category: 'food', kind: 'market', city: 'Kyoto', area: 'Nakagyo', price: usd(15, 'person'), tags: ['market'] },
  // Nara
  {
    name: 'Nara deer park & Tōdai-ji',
    match: words('t[oō]dai-?ji|nara\\s+(?:deer\\s+)?park|deer\\s+park'),
    category: 'sight',
    kind: 'park and temple',
    city: 'Nara',
    mapsQuery: 'Nara Park',
    price: usd(5, 'person'),
    blurb: 'deer park and temple',
    tags: ['temple'],
  },
  { name: 'Kasuga Taisha', match: words('kasuga(?:\\s+taisha)?'), category: 'sight', kind: 'shrine', city: 'Nara', price: usd(4, 'person'), tags: ['shrine'] },
  // Seville and around
  { name: 'Real Alcázar', match: words('(?:real\\s+)?alc[aá]zar'), category: 'sight', kind: 'palace', city: 'Seville', area: 'Santa Cruz', price: eur(15, 'person') },
  { name: 'Plaza de España', match: words('plaza\\s+de\\s+espa[ñn]a'), category: 'sight', kind: 'square', city: 'Seville', free: true },
  { name: 'Seville Cathedral', match: words('(?:seville|sevilla)\\s+cathedral|giralda'), category: 'sight', kind: 'cathedral', city: 'Seville', area: 'Santa Cruz', price: eur(13, 'person') },
  { name: 'Metropol Parasol', match: words('metropol\\s+parasol|las\\s+setas'), category: 'sight', kind: 'viewpoint', city: 'Seville', price: eur(15, 'person') },
  { name: 'El Rinconcillo', match: words('el\\s+rinconcillo'), category: 'food', kind: 'tapas bar', city: 'Seville', price: eur(20, 'person'), tags: ['tapas'] },
  { name: 'Cádiz beach day', match: words('la\\s+caleta'), category: 'sight', kind: 'beach', city: 'Cádiz', mapsQuery: 'Playa de la Caleta Cadiz', free: true, tags: ['beach'] },
  { name: 'Mezquita of Córdoba', match: words('mezquita'), category: 'sight', kind: 'mosque-cathedral', city: 'Córdoba', price: eur(13, 'person') },
  // Lisbon and Sintra
  { name: 'Belém Tower', match: words('bel[ée]m\\s+tower|torre\\s+de\\s+bel[ée]m'), category: 'sight', kind: 'tower', city: 'Lisbon', area: 'Belém', price: eur(10, 'person') },
  { name: 'Jerónimos Monastery', match: words('jer[oó]nimos(?:\\s+monastery)?'), category: 'sight', kind: 'monastery', city: 'Lisbon', area: 'Belém', price: eur(12, 'person') },
  {
    name: 'Pastéis de Belém',
    match: words('past[ée]is\\s+de\\s+bel[ée]m'),
    category: 'food',
    kind: 'bakery',
    city: 'Lisbon',
    area: 'Belém',
    near: 'Belém',
    mapsQuery: 'Pasteis de Belem Lisbon',
    price: eur(5, 'person'),
    vegetarian: true,
    tags: ['custard tarts'],
  },
  { name: 'Miradouro de Santa Luzia', match: words('(?:miradouro\\s+(?:de\\s+)?)?santa\\s+luzia'), category: 'sight', kind: 'viewpoint', city: 'Lisbon', area: 'Alfama', free: true },
  { name: 'São Jorge Castle', match: words('s[ãa]o\\s+jorge(?:\\s+castle)?|castelo\\s+de\\s+s[ãa]o\\s+jorge'), category: 'sight', kind: 'castle', city: 'Lisbon', area: 'Alfama', price: eur(15, 'person') },
  { name: 'National Tile Museum', match: words('(?:national\\s+)?tile\\s+museum|azulejo\\s+museum'), category: 'sight', kind: 'museum', city: 'Lisbon', price: eur(8, 'person') },
  { name: 'LX Factory', match: words('lx\\s+factory'), category: 'sight', kind: 'creative hub', city: 'Lisbon', area: 'Alcântara', free: true },
  { name: 'Tram 28', match: words('tram\\s*28'), category: 'activity', kind: 'tram ride', city: 'Lisbon', price: eur(3, 'person'), planKind: 'activity' },
  { name: 'Time Out Market', match: words('time\\s*out\\s+market'), category: 'food', kind: 'food hall', city: 'Lisbon', area: 'Cais do Sodré', price: eur(15, 'person'), vegetarian: true },
  { name: 'Sintra & Pena Palace', match: words('pena\\s+palace|pal[aá]cio\\s+da\\s+pena'), category: 'sight', kind: 'palace', city: 'Sintra', mapsQuery: 'Pena Palace Sintra', price: eur(20, 'person') },
  { name: 'Quinta da Regaleira', match: words('quinta\\s+da\\s+regaleira'), category: 'sight', kind: 'palace garden', city: 'Sintra', price: eur(15, 'person') },
  // Porto
  { name: 'Livraria Lello', match: words('livraria\\s+lello|lello\\s+bookshop'), category: 'sight', kind: 'bookshop', city: 'Porto', price: eur(10, 'person') },
  { name: 'Dom Luís I Bridge', match: words('dom\\s+lu[ií]s(?:\\s+i)?(?:\\s+bridge)?|ponte\\s+(?:dom\\s+)?lu[ií]s'), category: 'sight', kind: 'bridge', city: 'Porto', area: 'Ribeira', free: true },
  { name: 'Clérigos Tower', match: words('cl[ée]rigos(?:\\s+tower)?'), category: 'sight', kind: 'tower', city: 'Porto', price: eur(8, 'person') },
  {
    name: 'Port wine cellars',
    match: words('port\\s+(?:wine\\s+)?(?:cellars?|tasting|lodges?)|wine\\s+cellars?\\s+in\\s+gaia'),
    category: 'activity',
    kind: 'wine tasting',
    city: 'Porto',
    area: 'Gaia',
    price: eur(20, 'person'),
  },
  { name: 'Bolhão Market', match: words('bolh[ãa]o(?:\\s+market)?'), category: 'food', kind: 'market', city: 'Porto', price: eur(12, 'person'), vegetarian: true },
  { name: 'Matosinhos beach', match: words('matosinhos\\s+beach|praia\\s+de\\s+matosinhos'), category: 'sight', kind: 'beach', city: 'Porto', area: 'Matosinhos', free: true, tags: ['beach'] },
  // Vigo and Galicia
  { name: 'Islas Cíes', match: words('islas\\s+c[ií]es|c[ií]es\\s+islands'), category: 'sight', kind: 'island beaches', city: 'Vigo', price: eur(20, 'person'), tags: ['beach'] },
  { name: 'Rúa das Ostras', match: words('r[úu]a\\s+das\\s+ostras'), category: 'food', kind: 'oyster street', city: 'Vigo', area: 'Casco Vello', price: eur(20, 'person') },
  { name: 'Santiago de Compostela Cathedral', match: words('santiago\\s+cathedral|catedral\\s+de\\s+santiago'), category: 'sight', kind: 'cathedral', city: 'Santiago de Compostela', free: true },
  // Algarve
  { name: 'Ponta da Piedade', match: words('ponta\\s+da\\s+piedade'), category: 'sight', kind: 'sea cliffs', city: 'Lagos', free: true, tags: ['beach'] },
  { name: 'Praia Dona Ana', match: words('(?:praia\\s+)?dona\\s+ana(?:\\s+beach)?'), category: 'sight', kind: 'beach', city: 'Lagos', free: true, tags: ['beach'] },
  { name: 'Benagil Cave', match: words('benagil(?:\\s+(?:sea\\s+)?cave)?'), category: 'sight', kind: 'sea cave', city: 'Algarve', area: 'Benagil', mapsQuery: 'Benagil Cave Algarve', price: eur(35, 'person'), tags: ['beach'] },
  // Iceland
  { name: 'Hallgrímskirkja', match: words('hallgr[ií]mskirkja'), category: 'sight', kind: 'church', city: 'Reykjavik', price: eur(9, 'person') },
  { name: 'Harpa', match: words('harpa(?:\\s+concert\\s+hall)?'), category: 'sight', kind: 'concert hall', city: 'Reykjavik', area: 'Old Harbour', free: true },
  { name: 'Sun Voyager', match: words('sun\\s+voyager|s[oó]lfar'), category: 'sight', kind: 'sculpture', city: 'Reykjavik', free: true },
  {
    name: 'Blue Lagoon',
    match: words('blue\\s+lagoon'),
    category: 'activity',
    kind: 'geothermal spa',
    city: 'Reykjanes',
    mapsQuery: 'Blue Lagoon Iceland',
    price: eur(75, 'person'),
    website: { url: 'https://www.bluelagoon.com/', host: /(^|\.)bluelagoon\.(com|is)$/i },
    tags: ['book ahead'],
  },
  { name: 'Sky Lagoon', match: words('sky\\s+lagoon'), category: 'activity', kind: 'geothermal spa', city: 'Reykjavik', price: eur(70, 'person') },
  {
    name: 'Golden Circle',
    match: words('golden\\s+circle'),
    category: 'activity',
    kind: 'day route',
    city: 'Golden Circle',
    mapsQuery: 'Thingvellir National Park',
    blurb: 'Þingvellir, Geysir and Gullfoss',
  },
  { name: 'Þingvellir', match: words('(?:þ|th)ingvellir'), category: 'sight', kind: 'national park', city: 'Golden Circle', mapsQuery: 'Thingvellir National Park', free: true },
  { name: 'Geysir', match: words('geysir|strokkur'), category: 'sight', kind: 'geyser', city: 'Golden Circle', free: true },
  { name: 'Gullfoss', match: words('gullfoss'), category: 'sight', kind: 'waterfall', city: 'Golden Circle', free: true },
  { name: 'Seljalandsfoss', match: words('seljalandsfoss'), category: 'sight', kind: 'waterfall', city: 'Vík', free: true },
  { name: 'Skógafoss', match: words('sk[oó]gafoss'), category: 'sight', kind: 'waterfall', city: 'Vík', free: true },
  { name: 'Reynisfjara black sand beach', match: words('reynisfjara|black\\s+sand\\s+beach'), category: 'sight', kind: 'beach', city: 'Vík', free: true, tags: ['beach'] },
  { name: 'Jökulsárlón glacier lagoon', match: words('j[oö]kuls[aá]rl[oó]n|glacier\\s+lagoon'), category: 'sight', kind: 'glacier lagoon', city: 'Vík', free: true },
  { name: 'Bæjarins Beztu Pylsur', match: words('b(?:æ|ae)jarins\\s+beztu(?:\\s+pylsur)?'), category: 'food', kind: 'hot dog stand', city: 'Reykjavik', price: eur(5, 'person') },
];

// ---------- lookups ----------

export interface Found<T> {
  item: T;
  /** The words as written in the text. */
  raw: string;
  index: number;
}

function earliest<T extends { match: RegExp }>(items: readonly T[], text: string): Found<T> | undefined {
  let best: Found<T> | undefined;
  for (const item of items) {
    const match = item.match.exec(text);
    if (!match) continue;
    if (!best || match.index < best.index || (match.index === best.index && match[0].length > best.raw.length)) {
      best = { item, raw: match[0], index: match.index };
    }
  }
  return best;
}

function all<T extends { match: RegExp }>(items: readonly T[], text: string): Found<T>[] {
  const found: Found<T>[] = [];
  for (const item of items) {
    const match = item.match.exec(text);
    if (match) found.push({ item, raw: match[0], index: match.index });
  }
  return found.sort((a, b) => a.index - b.index || b.raw.length - a.raw.length);
}

/** The first known place named in the text (longest match wins at the same position). */
export const findPlace = (text: string): Found<Place> | undefined => earliest(PLACES, text);
/** Every known place named in the text, in order, without overlaps. */
export function findPlaces(text: string): Found<Place>[] {
  const result: Found<Place>[] = [];
  for (const found of all(PLACES, text)) {
    const last = result.at(-1);
    if (last && found.index < last.index + last.raw.length) continue;
    result.push(found);
  }
  return result;
}
export const findCity = (text: string): Found<City> | undefined => earliest(CITIES, text);
export const findCities = (text: string): Found<City>[] => all(CITIES, text);
export const findArea = (text: string): Found<Area> | undefined => earliest(AREAS, text);
export const findCountry = (text: string): Found<Country> | undefined => earliest(COUNTRIES, text);

const byName = <T extends { name: string; match: RegExp }>(items: readonly T[], name: string | undefined): T | undefined => {
  if (!name) return undefined;
  const wanted = name.trim().toLowerCase();
  return items.find((item) => item.name.toLowerCase() === wanted || item.match.test(name));
};

export const cityNamed = (name: string | undefined): City | undefined => byName(CITIES, name);
export const placeNamed = (name: string | undefined): Place | undefined => byName(PLACES, name);
export const areaNamed = (name: string | undefined): Area | undefined => byName(AREAS, name);
export const countryNamed = (name: string | undefined): Country | undefined => byName(COUNTRIES, name);

/** A known place behind a link's host name (bluelagoon.com → Blue Lagoon). */
export function placeForHost(host: string): Place | undefined {
  return PLACES.find((place) => place.website?.host.test(host));
}

/** "Fushimi Inari Taisha Kyoto": what to search for on Maps. */
export const mapsQueryOf = (place: Place): string => place.mapsQuery ?? `${place.name} ${place.city}`;

/** "Kyoto" for most places; "Belém" when the place says where it is in its own words. */
export const whereOf = (place: Place): string => place.near ?? place.city;

/** Places in an area that match a word ("viewpoint" in Alfama → Miradouro de Santa Luzia). */
export function placeInArea(area: string, kindWord: string): Place | undefined {
  const word = kindWord.toLowerCase();
  return PLACES.find((place) => place.area === area && place.kind.toLowerCase().includes(word));
}

/** Non-English words people use for kinds of places, for reasons: "a shrine ('Taisha')". */
export const GLOSSES: Record<string, string> = {
  taisha: 'shrine',
  jinja: 'shrine',
  jingu: 'shrine',
  dera: 'temple',
  ji: 'temple',
  miradouro: 'viewpoint',
  praia: 'beach',
  playa: 'beach',
  ryokan: 'Japanese inn',
  machiya: 'townhouse',
  onsen: 'hot spring',
  foss: 'waterfall',
};

// ---------- plan templates (SPEC 7.5: used when ideas are scarce) ----------

export interface TemplateItem {
  title: string;
  kind: PlanItemKind;
  area?: string;
  sub?: string;
  /** Typical cost per person; always Estimated. */
  price?: Money;
  links: ExternalLink[];
  vegetarian?: boolean;
  /** "Suggested by FairVoyage": templates never come from a person. */
  source: 'template';
}

export interface DayTemplate {
  title: string;
  items: TemplateItem[];
}

export interface CityTemplate {
  city: string;
  country: string;
  currency: Currency;
  /** First evening after arriving ("Shinjuku evening"). */
  arrival?: TemplateItem;
  days: DayTemplate[];
  food: TemplateItem[];
  /** A typical mid-range stay, per night (Estimated). */
  stay?: { title: string; area?: string; price: Money; links: ExternalLink[] };
  /** Day trips from this city ("Nara deer park & Tōdai-ji"). */
  dayTrips: DayTemplate[];
}

const PLAN_KIND: Record<IdeaCategory, PlanItemKind> = {
  stay: 'stay',
  food: 'food',
  sight: 'sight',
  activity: 'activity',
  transport: 'transit',
  other: 'activity',
};

function placeItem(name: string, sub?: string): TemplateItem {
  const place = placeNamed(name);
  if (!place) throw new Error(`Gazetteer template refers to an unknown place: ${name}`);
  return {
    title: place.name,
    kind: place.planKind ?? PLAN_KIND[place.category],
    ...(place.area ? { area: place.area } : {}),
    ...(sub ? { sub } : place.blurb ? { sub: place.blurb.charAt(0).toUpperCase() + place.blurb.slice(1) } : {}),
    ...(place.price ? { price: place.price } : place.free ? { price: money(0, CITY_CURRENCY[place.city] ?? 'EUR', 'person') } : {}),
    links: [mapsLink(mapsQueryOf(place))],
    ...(place.vegetarian ? { vegetarian: true } : {}),
    source: 'template',
  };
}

function freeItem(title: string, kind: PlanItemKind, query: string, fields: Partial<TemplateItem> = {}): TemplateItem {
  return { title, kind, links: [mapsLink(query)], source: 'template', ...fields };
}

const CITY_CURRENCY: Record<string, Currency> = Object.fromEntries(CITIES.map((city) => [city.name, city.currency]));

function stay(title: string, city: string, amount: number, area?: string): CityTemplate['stay'] {
  const currency = CITY_CURRENCY[city] ?? 'EUR';
  return { title, ...(area ? { area } : {}), price: money(amount, currency, 'night'), links: [bookingSearchLink(`${title} ${area ?? city}`)] };
}

const TEMPLATES: Record<string, () => Omit<CityTemplate, 'city' | 'country' | 'currency'>> = {
  Tokyo: () => ({
    arrival: freeItem('Shinjuku evening', 'food', 'Omoide Yokocho Shinjuku', { area: 'Shinjuku', sub: 'Food alleys near the station' }),
    days: [
      { title: 'Asakusa & Ueno', items: [placeItem('Senso-ji'), placeItem('Ueno Park')] },
      { title: 'Shibuya & Harajuku', items: [placeItem('Meiji Shrine'), placeItem('Shibuya Crossing')] },
      { title: 'Toyosu & teamLab', items: [placeItem('teamLab Planets')] },
    ],
    food: [placeItem('Tsukiji Outer Market', 'Sushi and street food for lunch'), placeItem("T's TanTan", 'Vegan ramen at Tokyo Station'), placeItem('Omoide Yokocho')],
    stay: stay('Tokyo hotel', 'Tokyo', 125, 'Shinjuku'),
    dayTrips: [],
  }),
  Kyoto: () => ({
    arrival: freeItem('Gion evening walk', 'sight', 'Gion Kyoto', { area: 'Gion', sub: 'Lantern-lit lanes of the old geisha district' }),
    days: [
      { title: 'Higashiyama temples', items: [placeItem('Kiyomizu-dera'), freeItem('Gion walk', 'sight', 'Gion Kyoto', { area: 'Gion' })] },
      { title: 'Arashiyama', items: [placeItem('Arashiyama Bamboo Grove'), placeItem('Tenryu-ji')] },
      { title: 'Fushimi Inari', items: [placeItem('Fushimi Inari Taisha', 'Go early, before the crowds')] },
      { title: 'Golden Pavilion', items: [placeItem('Kinkaku-ji')] },
    ],
    food: [
      placeItem('Nishiki Market', 'Lunch at the market stalls'),
      freeItem('Shojin ryori dinner', 'food', 'Shojin ryori Kyoto', { sub: 'Buddhist vegetarian cuisine', vegetarian: true, price: usd(40, 'person') }),
      freeItem('Pontocho dinner', 'food', 'Pontocho Kyoto', { area: 'Pontocho', price: usd(35, 'person') }),
    ],
    stay: stay('Mid-range ryokan', 'Kyoto', 175, 'Gion'),
    dayTrips: [{ title: 'Nara deer park & Tōdai-ji', items: [placeItem('Nara deer park & Tōdai-ji')] }],
  }),
  Nara: () => ({
    days: [{ title: 'Nara deer park & Tōdai-ji', items: [placeItem('Nara deer park & Tōdai-ji'), placeItem('Kasuga Taisha')] }],
    food: [freeItem('Vegetarian lunch in Naramachi', 'food', 'vegetarian restaurant Naramachi Nara', { vegetarian: true, price: usd(15, 'person') })],
    dayTrips: [],
  }),
  Seville: () => ({
    arrival: freeItem('Tapas in Triana', 'food', 'tapas Triana Seville', { area: 'Triana', price: eur(20, 'person') }),
    days: [
      { title: 'Alcázar & Santa Cruz', items: [placeItem('Real Alcázar'), placeItem('Seville Cathedral')] },
      { title: 'Plaza de España & the river', items: [placeItem('Plaza de España'), placeItem('Metropol Parasol')] },
      { title: 'Flamenco night', items: [freeItem('Flamenco show', 'activity', 'flamenco show Seville', { area: 'Santa Cruz', price: eur(25, 'person') })] },
    ],
    food: [placeItem('El Rinconcillo'), freeItem('Vegetarian tapas in the Alameda', 'food', 'vegetarian tapas Alameda Seville', { vegetarian: true, price: eur(18, 'person') })],
    stay: stay('Seville hotel', 'Seville', 110, 'Santa Cruz'),
    dayTrips: [{ title: 'Cádiz beach day', items: [placeItem('Cádiz beach day')] }],
  }),
  Lisbon: () => ({
    arrival: freeItem('Alfama evening', 'sight', 'Miradouro de Santa Luzia Lisbon', { area: 'Alfama', sub: 'Viewpoints and fado bars' }),
    days: [
      { title: 'Belém', items: [placeItem('Belém Tower'), placeItem('Jerónimos Monastery')] },
      { title: 'Alfama & the castle', items: [placeItem('São Jorge Castle'), placeItem('Tram 28')] },
      { title: 'Baixa & LX Factory', items: [placeItem('National Tile Museum'), placeItem('LX Factory')] },
    ],
    food: [placeItem('Pastéis de Belém', 'Custard tarts'), placeItem('Time Out Market')],
    stay: stay('Lisbon apartment', 'Lisbon', 115, 'Alfama'),
    dayTrips: [{ title: 'Sintra & Pena Palace', items: [placeItem('Sintra & Pena Palace'), placeItem('Quinta da Regaleira')] }],
  }),
  Porto: () => ({
    arrival: freeItem('Ribeira evening', 'sight', 'Ribeira Porto', { area: 'Ribeira', sub: 'Riverside walk at sunset' }),
    days: [
      { title: 'Ribeira & the bridge', items: [freeItem('Ribeira', 'sight', 'Ribeira Porto', { area: 'Ribeira' }), placeItem('Dom Luís I Bridge')] },
      { title: 'Lello & Clérigos', items: [placeItem('Livraria Lello'), placeItem('Clérigos Tower')] },
      { title: 'Port cellars in Gaia', items: [placeItem('Port wine cellars')] },
    ],
    food: [placeItem('Bolhão Market'), freeItem('Francesinha in Baixa', 'food', 'francesinha Porto', { price: eur(15, 'person') })],
    stay: stay('Porto hotel', 'Porto', 95, 'Ribeira'),
    dayTrips: [{ title: 'Matosinhos beach', items: [placeItem('Matosinhos beach')] }],
  }),
  Vigo: () => ({
    days: [
      { title: 'Islas Cíes boat trip', items: [placeItem('Islas Cíes', 'Ferry to the beaches; book ahead in summer')] },
      { title: 'Old town & oysters', items: [freeItem('Casco Vello walk', 'sight', 'Casco Vello Vigo', { area: 'Casco Vello' }), placeItem('Rúa das Ostras')] },
    ],
    food: [placeItem('Rúa das Ostras')],
    stay: stay('Vigo hotel', 'Vigo', 80),
    dayTrips: [{ title: 'Santiago de Compostela', items: [placeItem('Santiago de Compostela Cathedral')] }],
  }),
  Lagos: () => ({
    days: [
      { title: 'Ponta da Piedade', items: [placeItem('Ponta da Piedade'), placeItem('Praia Dona Ana')] },
      { title: 'Benagil boat tour', items: [freeItem('Benagil cave boat tour', 'activity', 'Benagil Cave Algarve', { price: eur(35, 'person') })] },
    ],
    food: [freeItem('Seafood in Lagos old town', 'food', 'seafood restaurant Lagos Portugal', { price: eur(25, 'person') })],
    stay: stay('Lagos guesthouse', 'Lagos', 85),
    dayTrips: [],
  }),
  Reykjavik: () => ({
    arrival: freeItem('Old Harbour evening', 'sight', 'Old Harbour Reykjavik', { area: 'Old Harbour' }),
    days: [
      { title: 'Hallgrímskirkja & Harpa', items: [placeItem('Hallgrímskirkja'), placeItem('Harpa'), placeItem('Sun Voyager')] },
      { title: 'Golden Circle', items: [placeItem('Þingvellir'), placeItem('Geysir'), placeItem('Gullfoss')] },
      { title: 'South coast waterfalls', items: [placeItem('Seljalandsfoss'), placeItem('Skógafoss'), placeItem('Reynisfjara black sand beach')] },
    ],
    food: [placeItem('Bæjarins Beztu Pylsur'), freeItem('Icelandic lamb soup', 'food', 'lamb soup Reykjavik', { price: eur(25, 'person') })],
    stay: stay('Reykjavik guesthouse', 'Reykjavik', 140),
    dayTrips: [{ title: 'Blue Lagoon', items: [placeItem('Blue Lagoon')] }],
  }),
};

/** Day titles, sights, food and a typical stay for a known city (SPEC 7.5), or undefined. */
export function cityTemplate(city: string): CityTemplate | undefined {
  const known = cityNamed(city);
  const build = known ? TEMPLATES[known.name] : undefined;
  if (!known || !build) return undefined;
  return { city: known.name, country: known.country, currency: known.currency, ...build() };
}

/** Cities with full templates. */
export const TEMPLATE_CITIES: readonly string[] = Object.keys(TEMPLATES);

// ---------- getting between cities ----------

export interface Transit {
  title: string;
  /** "about 2 h 15 min". */
  duration: string;
  price?: Money;
  links: ExternalLink[];
}

const TRANSIT: { from: string; to: string; mode: string; duration: string; price?: Money }[] = [
  { from: 'Tokyo', to: 'Kyoto', mode: 'Shinkansen', duration: 'about 2 h 15 min', price: usd(100, 'one-way') },
  { from: 'Kyoto', to: 'Nara', mode: 'Train', duration: 'about 45 min', price: usd(5, 'one-way') },
  { from: 'Kyoto', to: 'Osaka', mode: 'Train', duration: 'about 30 min', price: usd(5, 'one-way') },
  { from: 'Seville', to: 'Lisbon', mode: 'Bus', duration: 'about 7 h', price: eur(40, 'one-way') },
  { from: 'Seville', to: 'Cádiz', mode: 'Train', duration: 'about 1 h 45 min', price: eur(15, 'one-way') },
  { from: 'Lisbon', to: 'Porto', mode: 'Train', duration: 'about 3 h', price: eur(30, 'one-way') },
  { from: 'Lisbon', to: 'Sintra', mode: 'Train', duration: 'about 40 min', price: eur(3, 'one-way') },
  { from: 'Lisbon', to: 'Lagos', mode: 'Train', duration: 'about 4 h', price: eur(25, 'one-way') },
  { from: 'Porto', to: 'Vigo', mode: 'Bus', duration: 'about 2 h 30 min', price: eur(15, 'one-way') },
  { from: 'Lagos', to: 'Seville', mode: 'Bus', duration: 'about 4 h 30 min', price: eur(25, 'one-way') },
  { from: 'Reykjavik', to: 'Vík', mode: 'Car', duration: 'about 2 h 30 min' },
  { from: 'Reykjavik', to: 'Reykjanes', mode: 'Bus', duration: 'about 50 min', price: eur(25, 'one-way') },
];

/** How to get from one known city to another (either direction), or undefined. */
export function transitBetween(from: string, to: string): Transit | undefined {
  const a = cityNamed(from)?.name ?? from;
  const b = cityNamed(to)?.name ?? to;
  const route = TRANSIT.find((item) => (item.from === a && item.to === b) || (item.from === b && item.to === a));
  if (!route) return undefined;
  const stationA = cityNamed(a)?.station ?? a;
  const stationB = cityNamed(b)?.station ?? b;
  return {
    title: `${route.mode} ${a}→${b}`,
    duration: route.duration,
    ...(route.price ? { price: route.price } : {}),
    links: [mapsLink(`${stationA} to ${stationB}`)],
  };
}
