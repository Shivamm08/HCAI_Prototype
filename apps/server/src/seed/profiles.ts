import type { Member, MemberId, Profile } from '@fairvoyage/shared';
import { eur, usd } from './helpers';

// SPEC 6.1: the seeded contacts and their FairVoyage profiles.

export function seedMembers(): Member[] {
  return [
    { id: 'alex', name: 'Alex', initial: 'A', color: 'indigo' },
    { id: 'sarah', name: 'Sarah', initial: 'S', color: 'rose' },
    { id: 'ken', name: 'Ken', initial: 'K', color: 'green' },
    { id: 'mia', name: 'Mia', initial: 'M', color: 'sand' },
    { id: 'priya', name: 'Priya', initial: 'P', color: 'teal' },
    { id: 'tom', name: 'Tom', initial: 'T', color: 'violet' },
    { id: 'jonas', name: 'Jonas', initial: 'J', color: 'indigo', shade: 'alt' },
  ];
}

const allowEverything = (): Profile['permissions'] => ({ chat: true, calendar: true, bookingMaps: true, aiProcessing: true });

export function seedProfiles(): Record<MemberId, Profile> {
  const profiles: Profile[] = [
    {
      memberId: 'alex',
      homeAirport: 'ZRH',
      stayStyles: ['Boutique', 'Business hotel'],
      pace: 'balanced',
      interests: ['Museums', 'Local food', 'Easy transit'],
      diet: 'none',
      typicalBudget: usd(150, 'night'),
      learnedFromTrips: 4,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
    {
      memberId: 'sarah',
      homeAirport: 'ZRH',
      stayStyles: ['Ryokan', 'Boutique'],
      pace: 'balanced',
      interests: ['Onsen', 'Design', 'Temples'],
      diet: 'none',
      typicalBudget: usd(250, 'night'),
      learnedFromTrips: 3,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
    {
      memberId: 'ken',
      homeAirport: 'ZRH',
      stayStyles: ['Business hotel'],
      pace: 'relaxed',
      interests: ['Easy transit', 'Food'],
      diet: 'none',
      typicalBudget: usd(180, 'night'),
      learnedFromTrips: 2,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
    {
      memberId: 'mia',
      homeAirport: 'ZRH',
      stayStyles: ['Hostel', 'Boutique'],
      pace: 'packed',
      interests: ['Nature', 'Temples'],
      diet: 'vegetarian',
      typicalBudget: usd(160, 'night'),
      learnedFromTrips: 2,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
    {
      memberId: 'priya',
      homeAirport: 'ZRH',
      stayStyles: ['Apartment', 'Boutique'],
      pace: 'balanced',
      interests: ['Architecture', 'Food'],
      diet: 'none',
      typicalBudget: eur(90, 'night'),
      learnedFromTrips: 1,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
    {
      memberId: 'tom',
      homeAirport: 'ZRH',
      stayStyles: ['Resort', 'Apartment'],
      pace: 'relaxed',
      interests: ['Beach', 'Tapas'],
      diet: 'none',
      typicalBudget: eur(110, 'night'),
      learnedFromTrips: 2,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
    {
      memberId: 'jonas',
      homeAirport: 'ZRH',
      stayStyles: ['Hostel'],
      pace: 'packed',
      interests: ['Hiking', 'Cheap eats'],
      diet: 'none',
      typicalBudget: eur(400, 'trip'),
      learnedFromTrips: 1,
      useInEveryTrip: true,
      permissions: allowEverything(),
    },
  ];
  return Object.fromEntries(profiles.map((profile) => [profile.memberId, profile]));
}
