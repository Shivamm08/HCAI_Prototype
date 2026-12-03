// Suggestion templates per conflict kind (SPEC 8.1): what the demo rules propose for
// conflicts that are not seeded. Numbers come from the conflict's facts, the trip
// window and the shared ideas. Prices the rules work out are marked "about" and
// carry an estimated cost, so the domain can check them against everyone's budgets.

import {
  daysBetween,
  formatAmount,
  formatDate,
  formatDateRange,
  normalizeText,
  plural,
  type Currency,
  type Fit,
  type MemberId,
} from '@fairvoyage/shared';
import type { IdeaSummary, SuggestInput, SuggestionCandidate, TripContext } from '../types';
import { bookingSearchLink, cityNamed, mapsLink, transitBetween } from './gazetteer';
import { dateRangeIn } from './text';

export type TemplateInput = Omit<SuggestInput, 'excludeTitles' | 'limit'>;

interface Amount {
  amount: number;
  currency: Currency;
}

/** "$220", "€1,200", "CHF 90" → amount and currency. */
export function parseAmount(value: string): Amount | undefined {
  const match = /(CHF\s?|\$|€)\s?(\d[\d,]*(?:\.\d+)?)/.exec(value);
  if (!match) return undefined;
  const symbol = match[1]!.trim();
  const currency: Currency | undefined = symbol === '$' ? 'USD' : symbol === '€' ? 'EUR' : symbol === 'CHF' ? 'CHF' : undefined;
  const amount = Number(match[2]!.replace(/,/g, ''));
  return currency && Number.isFinite(amount) ? { amount, currency } : undefined;
}

const floor5 = (value: number): number => Math.floor(value / 5) * 5;
const round5 = (value: number): number => Math.round(value / 5) * 5;
const nightsWord = (count: number): string => plural(count, 'night');

export const nameOf = (trip: TripContext, id: MemberId | undefined): string =>
  trip.members.find((member) => member.id === id)?.name ?? 'Someone';

/** Nights in the trip window (at least 2, so splits make sense). */
export const tripNights = (trip: TripContext): number => Math.max(2, daysBetween(trip.dateWindow.from, trip.dateWindow.to));

function fitsFor(entries: [MemberId | undefined, Fit][]): Partial<Record<MemberId, Fit>> {
  const fits: Partial<Record<MemberId, Fit>> = {};
  for (const [id, fit] of entries) if (id) fits[id] = fit;
  return fits;
}

const sameText = (a: string | undefined, b: string | undefined): boolean =>
  a !== undefined && b !== undefined && normalizeText(a) === normalizeText(b);

// ---------- Budget vs. a stay ----------

/** "Budget vs. Ryokan": facts are the stay's price (owner wants it) and the lowest per-night limit. */
function budgetVsStay({ trip, conflict, ideas }: TemplateInput): SuggestionCandidate[] {
  const [stayFact, limitFact] = conflict.facts;
  const price = stayFact ? parseAmount(stayFact.value) : undefined;
  const limit = limitFact ? parseAmount(limitFact.value) : undefined;
  if (!stayFact || !limitFact || !price || !limit || price.currency !== limit.currency || price.amount <= limit.amount) return [];
  const currency = price.currency;
  const fmt = (amount: number): string => formatAmount(amount, currency);
  const P = price.amount;
  const L = limit.amount;

  const wanter = stayFact.ownerId ?? conflict.memberIds.at(-1);
  const limitedId = limitFact.ownerId ?? conflict.memberIds.find((id) => id !== wanter);
  const limited = conflict.memberIds.filter((id) => id !== wanter);
  const wanterName = nameOf(trip, wanter);
  const limitedName = nameOf(trip, limitedId);

  // "Sarah's Ryokan" → "Ryokan"
  const short = stayFact.label.replace(/^.*?['’]s\s+/u, '').trim() || 'Stay';
  const kind = short.toLowerCase();
  const stays = ideas.filter((idea) => idea.category === 'stay' && idea.price?.amount === P && idea.price.currency === currency);
  const idea = stays.find((item) => normalizeText(item.title).includes(normalizeText(short))) ?? stays[0];
  const stayTitle = idea?.title ?? `the ${kind}`;
  const city = idea?.city ?? trip.destinations.at(-1);
  const otherCity = trip.destinations.find((name) => !sameText(name, city));
  const where = city ? ` in ${city}` : '';

  const N = tripNights(trip);
  const k = otherCity ? Math.max(1, Math.min(N - 1, Math.round(N * 0.4))) : Math.max(1, Math.floor(N / 2));
  const rest = N - k;
  const restLabel = (stay: string): string => `${otherCity ? `${otherCity} ${stay}` : `${stay[0]!.toUpperCase()}${stay.slice(1)}`} · ${nightsWord(rest)}`;
  const restCity = otherCity ?? city ?? 'Stay';
  const cityOf = city ?? otherCity ?? 'Stay';
  const floor = floor5(L * 0.5);
  const ideaRef = idea ? { ideaId: idea.id } : {};
  const memberFits = (wanterFit: Fit, limitFit: Fit): Partial<Record<MemberId, Fit>> =>
    fitsFor([[wanter, wanterFit], ...limited.map((id): [MemberId, Fit] => [id, limitFit])]);
  const perNight = (amount: number): SuggestionCandidate['estimatedCost'] => ({ perPerson: { amount, currency, per: 'night' }, certainty: 'estimated' });

  const out: SuggestionCandidate[] = [];

  // 1. Split the stay: a mid-range version for part of the trip, a cheaper stay for the rest.
  {
    const mid = Math.max(L, Math.min(P - 5, round5(P * 0.8)));
    const cheap = Math.max(floor, floor5((L * N - mid * k) / rest - 5));
    const average = Math.round((cheap * rest + mid * k) / N);
    out.push({
      title: 'Split the stay',
      lines: [
        { label: restLabel('hotel'), value: fmt(cheap) },
        { label: `${city ? `${city} ` : ''}mid-range ${kind} · ${nightsWord(k)}`, value: fmt(mid) },
      ],
      total: { label: 'Average', value: fmt(average) },
      fits: memberFits('partly', average <= L ? 'fits' : 'partly'),
      why: `Keeps a ${kind}${where} and the average under ${limitedName}'s ${fmt(L)} limit.`,
      tradeOff: `${wanterName} gets a mid-range ${kind}, not ${stayTitle}.`,
      links: [bookingSearchLink(`${kind} ${cityOf}`, `Booking.com · ${cityOf}`), ...(otherCity ? [bookingSearchLink(`${otherCity} hotel`, `Booking.com · ${otherCity}`)] : [])],
      estimatedCost: perNight(average),
      effects: {
        split: [
          { city: restCity, nights: rest, price: cheap, stay: otherCity ? `${otherCity} hotel` : 'Hotel' },
          { city: cityOf, nights: k, price: mid, stay: `Mid-range ${kind}` },
        ],
      },
    });
  }

  // 2. One special night at the stay, simpler hotels for the others.
  {
    const simple = Math.max(floor, floor5((L * N - P) / (N - 1)));
    const average = Math.round((P + simple * (N - 1)) / N);
    out.push({
      title: 'One special night',
      lines: [
        { label: `${stayTitle} · 1 night`, value: fmt(P) },
        { label: `Simpler hotel · ${nightsWord(N - 1)}`, value: fmt(simple) },
      ],
      total: { label: 'Average', value: fmt(average) },
      fits: memberFits('partly', average <= L ? 'fits' : 'partly'),
      why: `${wanterName} still gets a night at ${stayTitle}, and the average stays under ${limitedName}'s ${fmt(L)}.`,
      tradeOff: `Only one ${kind} night.`,
      links: [bookingSearchLink(`${stayTitle} ${city ?? ''}`.trim(), `Booking.com · ${short}`), bookingSearchLink(`hotel ${restCity}`, `Booking.com · ${restCity}`)],
      estimatedCost: perNight(average),
      effects: {
        split: [
          ...(otherCity ? [{ city: otherCity, nights: rest, price: simple, stay: 'Simpler hotel' }] : []),
          { city: cityOf, nights: 1, price: P, stay: stayTitle, ...ideaRef },
          ...((otherCity ? k : N) - 1 > 0 ? [{ city: cityOf, nights: (otherCity ? k : N) - 1, price: simple, stay: 'Simpler hotel' }] : []),
        ],
      },
    });
  }

  // 3. Different stays: the person who wants it books it; the others stay nearby for less.
  {
    const nearby = Math.max(floor, floor5(L - 10));
    out.push({
      title: `Different stays for ${nightsWord(k)}`,
      lines: [
        { label: `${wanterName} · ${stayTitle} · ${nightsWord(k)}`, value: fmt(P) },
        { label: `Others · cheaper stay nearby · ${nightsWord(k)}`, value: `about ${fmt(nearby)}` },
        ...(otherCity ? [{ label: `${otherCity} hotel · ${nightsWord(rest)}`, value: `about ${fmt(nearby)}` }] : []),
      ],
      total: { label: `Average for ${limitedName}`, value: `about ${fmt(nearby)}` },
      fits: memberFits('fits', 'fits'),
      why: `${wanterName} books ${stayTitle} while the others stay somewhere cheaper a short walk away.`,
      tradeOff: `The group sleeps apart for ${nightsWord(k)}; ${wanterName} pays the difference.`,
      links: [bookingSearchLink(`${stayTitle} ${city ?? ''}`.trim(), `Booking.com · ${short}`), bookingSearchLink(`hotel near ${stayTitle}`, 'Booking.com · Nearby')],
      estimatedCost: perNight(nearby),
      effects: {
        split: [
          ...(otherCity ? [{ city: otherCity, nights: rest, price: nearby, stay: `${otherCity} hotel` }] : []),
          { city: cityOf, nights: otherCity ? k : N, price: nearby, stay: 'Cheaper stay nearby' },
        ],
        separateStays: [{ ...(wanter ? { memberId: wanter } : {}), city: cityOf, nights: k, price: P, stay: stayTitle, ...ideaRef }],
      },
    });
  }

  // 4. The same kind of stay in a cheaper area.
  {
    const area = Math.max(floor, floor5(L * 0.95));
    const restPrice = Math.max(floor, floor5(L * 0.9));
    const average = otherCity ? Math.round((area * k + restPrice * rest) / N) : area;
    out.push({
      title: `Cheaper ${kind} outside the centre`,
      lines: [
        { label: `${short} outside the centre · ${nightsWord(otherCity ? k : N)}`, value: `about ${fmt(area)}` },
        ...(otherCity ? [{ label: `${otherCity} hotel · ${nightsWord(rest)}`, value: `about ${fmt(restPrice)}` }] : []),
      ],
      total: { label: 'Average', value: `about ${fmt(average)}` },
      fits: memberFits('partly', 'fits'),
      why: `Keeps the ${kind} ${wanterName} wanted at a lower price.`,
      tradeOff: 'Longer trips into the centre, and the price is an estimate until someone checks.',
      links: [bookingSearchLink(`${kind} ${cityOf}`, `Booking.com · ${cityOf}`)],
      estimatedCost: perNight(average),
      effects: {
        split: [
          ...(otherCity ? [{ city: otherCity, nights: rest, price: restPrice, stay: `${otherCity} hotel` }] : []),
          { city: cityOf, nights: otherCity ? k : N, price: area, stay: `${short} outside the centre` },
        ],
      },
    });
  }
  return out;
}

// ---------- Budget vs. a destination (cost per person) ----------

/** "Budget vs. Porto & Lisbon": facts are the option's cost per person and the lowest per-trip limit. */
function budgetVsDestination({ trip, conflict }: TemplateInput): SuggestionCandidate[] {
  const [costFact, limitFact] = conflict.facts;
  const cost = costFact ? parseAmount(costFact.value) : undefined;
  const limit = limitFact ? parseAmount(limitFact.value) : undefined;
  if (!costFact || !limitFact || !cost || !limit || cost.currency !== limit.currency) return [];
  const currency = cost.currency;
  const fmt = (amount: number): string => formatAmount(amount, currency);
  const C = cost.amount;
  const L = limit.amount;
  const option = costFact.label.replace(/\s*·.*$/u, '').trim() || 'This option';
  const limitedId = limitFact.ownerId ?? conflict.memberIds[0];
  const limitedName = nameOf(trip, limitedId);
  const N = tripNights(trip);
  const perPerson = (amount: number): SuggestionCandidate['estimatedCost'] => ({ perPerson: { amount, currency, per: 'person' }, certainty: 'estimated' });
  const fitFor = (amount: number): Partial<Record<MemberId, Fit>> =>
    fitsFor(conflict.memberIds.map((id): [MemberId, Fit] => [id, amount <= L ? 'fits' : 'partly']));
  const out: SuggestionCandidate[] = [];

  const hostels = round5(C * 0.8);
  out.push({
    title: 'Hostels and guesthouses',
    lines: [
      { label: `${option} · hostel or guesthouse nights`, value: `about ${fmt(hostels)}` },
      { label: 'Private rooms where possible', value: 'Ask the hostel' },
    ],
    total: { label: 'Est. per person', value: `about ${fmt(hostels)}` },
    fits: fitFor(hostels),
    why: `Stays are the biggest cost, so cheaper beds bring ${option} closer to ${limitedName}'s ${fmt(L)}.`,
    tradeOff: 'Less privacy, and the price is an estimate until someone checks.',
    links: [{ label: 'Hostelworld', url: 'https://www.hostelworld.com/', kind: 'booking' }],
    estimatedCost: perPerson(hostels),
    effects: { hostelFor: conflict.memberIds },
  });

  if (N > 2) {
    const shorter = round5((C * (N - 1)) / N);
    out.push({
      title: 'One night shorter',
      lines: [{ label: `${option} · ${nightsWord(N - 1)}`, value: `about ${fmt(shorter)}` }],
      total: { label: 'Est. per person', value: `about ${fmt(shorter)}` },
      fits: fitFor(shorter),
      why: 'One night less takes a night of stay and food off everyone’s cost.',
      tradeOff: 'A shorter trip for everyone.',
      links: [],
      estimatedCost: perPerson(shorter),
      effects: { nights: N - 1 },
    });
  }

  const joinNights = Math.max(2, Math.min(N - 1, Math.floor((N * L) / C)));
  if (joinNights < N) {
    const partial = round5((C * joinNights) / N);
    out.push({
      title: `${limitedName} joins for ${nightsWord(joinNights)}`,
      lines: [
        { label: `${limitedName} · ${nightsWord(joinNights)}`, value: `about ${fmt(partial)}` },
        { label: 'Everyone else', value: 'The whole trip' },
      ],
      total: { label: `Est. for ${limitedName}`, value: `about ${fmt(partial)}` },
      fits: fitsFor(conflict.memberIds.map((id): [MemberId, Fit] => [id, 'partly'])),
      why: `${limitedName} still comes and pays only for the nights there.`,
      tradeOff: `${limitedName} misses ${nightsWord(N - joinNights)}.`,
      links: [],
      estimatedCost: perPerson(partial),
      effects: { partialStay: [{ ...(limitedId ? { memberId: limitedId } : {}), nights: joinNights }] },
    });
  }

  out.push({
    title: 'Cheaper travel between cities',
    lines: [{ label: 'Bus or train instead of flights', value: 'Usually cheaper' }],
    fits: fitsFor(conflict.memberIds.map((id): [MemberId, Fit] => [id, 'partly'])),
    why: 'Travel is often the second biggest cost after stays.',
    tradeOff: 'Longer travel days, and nobody has checked the prices yet.',
    links: [mapsLink(`${option} bus station`, 'Maps · Stations')],
  });
  return out;
}

// ---------- Dates ----------

function dateRangesOf({ trip, conflict, wishes }: TemplateInput): { memberId: MemberId; from: string; to: string }[] {
  return conflict.memberIds.flatMap((memberId, index) => {
    const wish = wishes.find((item) => item.memberId === memberId && item.type === 'dates' && item.value?.from && item.value.to);
    if (wish) return [{ memberId, from: wish.value!.from!, to: wish.value!.to! }];
    // A private wish arrives without its value: read the range from the conflict's fact instead.
    const fact = conflict.facts.find((item) => item.ownerId === memberId) ?? conflict.facts[index];
    const range = fact ? dateRangeIn(fact.value, trip.dateWindow) : undefined;
    return range ? [{ memberId, from: range.from, to: range.to }] : [];
  });
}

/** "Dates don't overlap": two members' hard date ranges leave less than the trip together. */
function datesTemplates(input: TemplateInput): SuggestionCandidate[] {
  const { trip, conflict } = input;
  const ranges = dateRangesOf(input);
  const out: SuggestionCandidate[] = [];
  const N = daysBetween(trip.dateWindow.from, trip.dateWindow.to);
  const everyone = (fit: Fit): Partial<Record<MemberId, Fit>> => fitsFor(trip.members.map((member): [MemberId, Fit] => [member.id, fit]));

  if (ranges.length >= 2) {
    const start = ranges.map((range) => range.from).sort().at(-1)!;
    const end = ranges.map((range) => range.to).sort()[0]!;
    const overlap = daysBetween(start, end);
    if (overlap >= 1) {
      out.push({
        title: `Shorten to ${formatDateRange(start, end)}`,
        lines: [
          { label: 'Trip dates', value: formatDateRange(start, end) },
          { label: 'Nights', value: `${overlap} instead of ${N}` },
        ],
        fits: everyone('fits'),
        why: 'Everyone can come for the whole trip.',
        tradeOff: `${nightsWord(Math.max(1, N - overlap))} shorter for everyone.`,
        links: [],
        effects: { dateWindow: { from: start, to: end } },
      });
    }

    const late = ranges.filter((range) => range.from > trip.dateWindow.from).sort((a, b) => b.from.localeCompare(a.from))[0];
    const early = ranges.filter((range) => range.to < trip.dateWindow.to && range.memberId !== late?.memberId).sort((a, b) => a.to.localeCompare(b.to))[0];
    if (late || early) {
      const lines = [
        ...(late ? [{ label: `${nameOf(trip, late.memberId)} joins`, value: formatDate(late.from) }] : []),
        ...(early ? [{ label: `${nameOf(trip, early.memberId)} leaves`, value: formatDate(early.to) }] : []),
      ];
      const missed = [
        ...(late ? [`${nameOf(trip, late.memberId)} misses ${plural(daysBetween(trip.dateWindow.from, late.from), 'day')} at the start`] : []),
        ...(early ? [`${nameOf(trip, early.memberId)} misses ${plural(daysBetween(early.to, trip.dateWindow.to), 'day')} at the end`] : []),
      ];
      out.push({
        title: late ? `${nameOf(trip, late.memberId)} joins on ${formatDate(late.from)}` : `${nameOf(trip, early!.memberId)} leaves on ${formatDate(early!.to)}`,
        lines,
        fits: fitsFor([...(late ? [[late.memberId, 'partly'] as [MemberId, Fit]] : []), ...(early ? [[early.memberId, 'partly'] as [MemberId, Fit]] : [])]),
        why: 'The trip keeps its length, and each person comes for the days they can do.',
        tradeOff: `${missed.join('; ')}.`,
        links: [],
        effects: {
          ...(late ? { lateJoin: [{ memberId: late.memberId, from: late.from }] } : {}),
          ...(early ? { earlyLeave: [{ memberId: early.memberId, to: early.to }] } : {}),
        },
      });
    }
  }

  out.push({
    title: 'Pick new dates together',
    lines: [
      { label: 'Next step', value: 'A quick date vote' },
      { label: 'Trip length', value: nightsWord(Math.max(1, N)) },
    ],
    fits: everyone('partly'),
    why: 'Another week may work for everyone; nobody has shared other dates yet.',
    tradeOff: 'Prices and plans change, and it takes a little longer.',
    links: [],
  });
  return out.map((candidate) => ({ ...candidate, fits: { ...fitsFor(conflict.memberIds.map((id): [MemberId, Fit] => [id, 'partly'])), ...candidate.fits } }));
}

// ---------- Pace vs. a day trip ----------

/** "Mia's Nara trip" → "Nara"; else "Pace vs. Nara day" → "Nara". */
function paceStop(conflict: TemplateInput['conflict']): string | undefined {
  const fromFact = conflict.facts[1]?.label.replace(/^.*?['’]s\s+/u, '').replace(/\s+(?:trip|day(?:\s+trip)?)$/iu, '').trim();
  if (fromFact) return fromFact;
  return /^Pace vs\.\s+(.+?)(?:\s+day)?$/u.exec(conflict.title)?.[1];
}

/** "Pace vs. Nara day": one member's hard max plans per day against another's day trip. */
function paceTemplates({ trip, conflict, ideas, wishes }: TemplateInput): SuggestionCandidate[] {
  const place = paceStop(conflict);
  if (!place) return [];
  const paceId = conflict.facts[0]?.ownerId ?? conflict.memberIds[0];
  const tripperId = conflict.facts[1]?.ownerId ?? conflict.memberIds.find((id) => id !== paceId);
  const paceName = nameOf(trip, paceId);
  const tripperName = nameOf(trip, tripperId);
  const max = Number(/(\d+)/.exec(conflict.facts[0]?.value ?? '')?.[1] ?? '2');
  const city = cityNamed(place);
  const base = city?.dayTripFrom?.find((name) => trip.destinations.some((dest) => sameText(dest, name))) ?? trip.destinations.at(-1) ?? 'the base';
  const highlight = city?.highlight ?? place;
  const placeKey = normalizeText(place);
  const isPlaceIdea = (idea: IdeaSummary): boolean =>
    sameText(idea.city, place) || normalizeText(idea.title).includes(placeKey);
  const placeIdea = ideas.find(isPlaceIdea);
  const ideaRef = placeIdea ? { ideaId: placeIdea.id } : {};
  const mustDoWords = wishes.filter((wish) => wish.type === 'mustDo').map((wish) => normalizeText(wish.value?.place ?? wish.value?.text ?? wish.label));
  const sightsInBase = ideas.filter(
    (idea) => (idea.category === 'sight' || idea.category === 'activity') && sameText(idea.city, base) && !isPlaceIdea(idea),
  );
  const placeLink = mapsLink(city?.highlight ? `${city.highlight} ${place}` : place, `Maps · ${place}`);
  const out: SuggestionCandidate[] = [];

  const nearby = sightsInBase.find((idea) => idea.category === 'sight');
  if (nearby && max >= 2) {
    out.push({
      title: `${place} + ${nearby.title}`,
      lines: [
        { label: highlight, value: 'Morning' },
        { label: `${nearby.title}, back in ${base}`, value: 'Afternoon' },
      ],
      total: { label: 'Plans that day', value: '2' },
      fits: fitsFor([[paceId, 'fits'], [tripperId, 'fits']]),
      why: `Both happen on one day, so the day stays within ${paceName}'s ${max} plans.`,
      tradeOff: `A long day for ${paceName}.`,
      links: [placeLink, mapsLink(`${nearby.title} ${base}`, `Maps · ${nearby.title}`)],
      effects: { dayTrip: { place, ...ideaRef, combineWith: nearby.id, plansThatDay: 2 } },
    });
  }

  out.push({
    title: `Half-day ${place}`,
    lines: [
      { label: highlight, value: 'Morning' },
      { label: `${paceName}: free afternoon in ${base}`, value: 'Afternoon' },
    ],
    total: { label: `Plans for ${paceName}`, value: '1' },
    fits: fitsFor([[paceId, 'fits'], [tripperId, 'partly']]),
    why: `${tripperName} gets ${place} and ${paceName} gets a slow afternoon.`,
    tradeOff: 'The group splits up for the afternoon.',
    links: [placeLink],
    effects: { dayTrip: { place, ...ideaRef, halfDay: true, ...(paceId ? { freeAfternoonFor: [paceId] } : {}) } },
  });

  const replaced = sightsInBase.find((idea) => idea !== nearby && !mustDoWords.some((words) => words.length >= 4 && normalizeText(idea.title).includes(words)));
  if (replaced) {
    out.push({
      title: `Swap ${replaced.title} for ${place}`,
      lines: [{ label: `${place} replaces ${replaced.title}`, value: 'Same day' }],
      total: { label: 'Plans that day', value: String(Math.min(max, 2)) },
      fits: fitsFor([[paceId, 'fits'], [tripperId, 'fits']]),
      why: `${place} takes the place of another visit, so no day gets busier.`,
      tradeOff: `${replaced.title} is dropped.`,
      links: [placeLink],
      effects: { dayTrip: { place, ...ideaRef, replaces: replaced.title } },
    });
  }

  out.push({
    title: `Optional ${place} day`,
    lines: [
      { label: `${tripperName} and anyone keen: ${place}`, value: 'One day' },
      { label: `${paceName}: slow day in ${base}`, value: 'Same day' },
    ],
    total: { label: `Plans for ${paceName}`, value: '1' },
    fits: fitsFor([[paceId, 'fits'], [tripperId, 'fits']]),
    why: `Nobody has to rush, and ${place} still happens.`,
    tradeOff: `Not everyone shares the ${place} day.`,
    links: [placeLink],
    effects: { dayTrip: { place, ...ideaRef, optional: true, ...(paceId ? { stayBehind: [paceId] } : {}) } },
  });

  const first = trip.destinations[0];
  const travel = first && !sameText(first, base) ? transitBetween(first, base) : undefined;
  if (travel) {
    out.push({
      title: `${place} on the travel day`,
      lines: [
        { label: `${travel.title} (${travel.duration})`, value: 'Morning' },
        { label: highlight, value: 'Afternoon' },
      ],
      total: { label: 'Plans that day', value: '2' },
      fits: fitsFor([[paceId, 'partly'], [tripperId, 'fits']]),
      why: `The travel day has no other sights, so ${place} fits without adding a busy day.`,
      tradeOff: 'A long day, with the train ride first.',
      links: [placeLink, ...travel.links],
      effects: { dayTrip: { place, ...ideaRef, onTravelDay: true } },
    });
  }
  return out;
}

// ---------- Anything else ----------

function otherTemplates({ trip, conflict }: TemplateInput): SuggestionCandidate[] {
  const names = conflict.memberIds.map((id) => nameOf(trip, id));
  return [
    {
      title: 'Split the time',
      lines: [{ label: 'Half the trip each way', value: 'Both wishes' }],
      why: `${names.join(' and ') || 'Both sides'} each get part of what they asked for.`,
      tradeOff: 'Neither wish gets the whole trip.',
    },
    {
      title: 'Ask the group in a vote',
      lines: [{ label: 'Quick vote', value: 'Everyone' }],
      why: 'A vote makes the decision clear and everyone has a say.',
      tradeOff: 'Takes a little longer.',
    },
  ];
}

/** The template suggestions for a conflict, best first (no ids; the domain adds them). */
export function templateSuggestions(input: TemplateInput): SuggestionCandidate[] {
  switch (input.conflict.kind) {
    case 'budget':
      return input.conflict.id.startsWith('c-cost-') || /est\. per person/i.test(input.conflict.facts[0]?.label ?? '')
        ? budgetVsDestination(input)
        : budgetVsStay(input);
    case 'dates':
      return datesTemplates(input);
    case 'pace':
      return paceTemplates(input);
    default:
      return otherTemplates(input);
  }
}
