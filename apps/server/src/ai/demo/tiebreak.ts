// Demo AI tie-breaker (SPEC 8.1 and 7.3): the seeded compromises for the Iberia vote,
// otherwise split the time between the two tied options, a third place someone already
// wished for, or a base with day trips when the two are close (else "now and next time").

import { normalizeText, plural, type Fit, type MemberId } from '@fairvoyage/shared';
import { IBERIA_POLL_ID, IBERIA_TIEBREAK_SUGGESTIONS } from '../../seed';
import type { SuggestionCandidate, TieBreakInput } from '../types';
import { cityNamed, findCities, mapsLink, transitBetween } from './gazetteer';
import { nameOf, tripNights } from './templates';

type Option = TieBreakInput['poll']['options'][number];

/** Known cities an option stands for ("Portugal · Porto & Lisbon" → Porto, Lisbon), else its label. */
function citiesOf(option: Option): string[] {
  const named = findCities(`${option.label} · ${option.description ?? ''}`)
    .map((found) => found.item)
    .filter((city) => !city.region)
    .map((city) => city.name);
  return named.length > 0 ? [...new Set(named)] : [option.label];
}

/** "about 1 h 45 min" → 105 */
function minutesOf(duration: string): number {
  const hours = Number(/(\d+)\s*h/.exec(duration)?.[1] ?? 0);
  const minutes = Number(/(\d+)\s*min/.exec(duration)?.[1] ?? 0);
  return hours * 60 + minutes;
}

function fitsOf(entries: [readonly MemberId[], Fit][]): Partial<Record<MemberId, Fit>> {
  const fits: Partial<Record<MemberId, Fit>> = {};
  for (const [ids, fit] of entries) for (const id of ids) fits[id] = fit;
  return fits;
}

/** 2–3 compromises for a tied vote. */
export function tieBreak(input: TieBreakInput): SuggestionCandidate[] {
  const count = Math.max(2, Math.min(3, input.limit));
  if (input.poll.id === IBERIA_POLL_ID && input.trip.id === 'iberia') {
    return IBERIA_TIEBREAK_SUGGESTIONS.slice(0, count).map((seed) => ({ ...structuredClone(seed), engine: 'rule' }));
  }
  const { trip, poll, results, wishes } = input;
  const ranked = [...poll.options].sort((a, b) => (results[b.id]?.length ?? 0) - (results[a.id]?.length ?? 0));
  const [a, b] = ranked;
  if (!a || !b) return [];
  const votersA = results[a.id] ?? [];
  const votersB = results[b.id] ?? [];
  const citiesA = citiesOf(a);
  const cityA = citiesA[0]!;
  const cityB = citiesOf(b).find((city) => city !== cityA) ?? b.label;
  const N = tripNights(trip);
  const first = Math.ceil(N / 2);
  const second = N - first;
  const travel = transitBetween(cityA, cityB);
  const out: SuggestionCandidate[] = [];

  out.push({
    title: `${cityA} first, then ${cityB}`,
    lines: [
      { label: `${cityA} · ${plural(first, 'night')}`, value: a.label === cityA ? 'First half' : a.label },
      { label: `${cityB} · ${plural(second, 'night')}`, value: b.label === cityB ? 'Second half' : b.label },
      ...(travel ? [{ label: 'Travel in between', value: `${travel.title}, ${travel.duration}` }] : []),
    ],
    fits: fitsOf([[[...votersA, ...votersB], 'partly']]),
    why: `Both sides get half the trip: ${a.label} and ${b.label}.`,
    tradeOff: travel ? `One travel day in the middle (${travel.duration}).` : 'One travel day in the middle.',
    links: [mapsLink(cityA, `Maps · ${cityA}`), mapsLink(cityB, `Maps · ${cityB}`), ...(travel?.links ?? [])],
    effects: {
      planTitle: `${cityA} → ${cityB}`,
      destinations: [cityA, cityB],
      cities: [
        { city: cityA, nights: first },
        { city: cityB, nights: second },
      ],
    },
  });

  // A third place someone already wished for, outside both options.
  const taken = new Set([...citiesA, ...citiesOf(b), a.label, b.label].map(normalizeText));
  const wishedFor = new Map<string, MemberId[]>();
  for (const wish of wishes) {
    if (wish.type !== 'destination') continue;
    const city = cityNamed(wish.value?.place ?? wish.value?.text ?? wish.label) ?? findCities(wish.label)[0]?.item;
    if (!city || city.region || taken.has(normalizeText(city.name))) continue;
    wishedFor.set(city.name, [...(wishedFor.get(city.name) ?? []), wish.memberId]);
  }
  const third = [...wishedFor.entries()].sort((x, y) => y[1].length - x[1].length)[0];
  if (third) {
    const [place, wishers] = third;
    const names = [...new Set(wishers)].map((id) => nameOf(trip, id));
    out.push({
      title: `Meet in the middle: ${place}`,
      lines: [
        { label: `${place} · ${plural(N, 'night')}`, value: `${names.join(' and ')} wished for it` },
        { label: `${a.label} and ${b.label}`, value: 'Next time' },
      ],
      fits: { ...fitsOf([[[...votersA, ...votersB], 'partly']]), ...fitsOf([[wishers, 'fits']]) },
      why: `${names.join(' and ')} already asked for ${place}, so neither side has to give in to the other.`,
      tradeOff: 'Neither first choice wins.',
      links: [mapsLink(place, `Maps · ${place}`)],
      effects: { planTitle: place, destinations: [place], cities: [{ city: place, nights: N }] },
    });
  }

  if (travel && minutesOf(travel.duration) <= 120) {
    out.push({
      title: `Base in ${cityA}, day trips to ${cityB}`,
      lines: [
        { label: `Stay in ${cityA}`, value: plural(N, 'night') },
        { label: `Day trips to ${cityB}`, value: travel.duration },
      ],
      fits: fitsOf([[votersA, 'fits'], [votersB, 'partly']]),
      why: `${cityB} is close enough for day trips, so nobody packs up twice.`,
      tradeOff: `No nights in ${cityB}.`,
      links: [mapsLink(cityA, `Maps · ${cityA}`), ...travel.links],
      effects: { planTitle: `${cityA} + ${cityB} day trips`, destinations: [cityA], cities: [{ city: cityA, nights: N }], dayTrips: [{ from: cityA, place: cityB }] },
    });
  } else {
    out.push({
      title: `${a.label} now, ${b.label} next time`,
      lines: [
        { label: a.label, value: 'This trip' },
        { label: b.label, value: 'Next trip, first say' },
      ],
      fits: fitsOf([[votersA, 'fits'], [votersB, 'partly']]),
      why: 'One clear plan now, and the other side gets first say next time.',
      tradeOff: `${votersB.map((id) => nameOf(trip, id)).join(' and ') || 'The other side'} wait for ${b.label}.`,
      links: [mapsLink(cityA, `Maps · ${cityA}`)],
      effects: { planTitle: a.label, destinations: citiesA },
    });
  }
  return out.slice(0, count).map((candidate) => ({ ...candidate, engine: 'rule' }));
}
