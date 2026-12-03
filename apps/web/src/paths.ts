// Client routes (SPEC section 2). Use these builders instead of writing paths by hand.
// Server-made routes (message actions, digest items) are plain strings and can be passed to navigate() directly.

const enc = encodeURIComponent;

export const paths = {
  home: '/',
  welcome: '/welcome',
  trips: '/trips',
  newTrip: '/trips/new',
  trip: (tripId: string) => `/trips/${enc(tripId)}`,
  chat: (tripId: string) => `/trips/${enc(tripId)}/chat`,
  ideas: (tripId: string) => `/trips/${enc(tripId)}/ideas`,
  decide: (tripId: string) => `/trips/${enc(tripId)}/decide`,
  conflict: (tripId: string, conflictId: string) => `/trips/${enc(tripId)}/decide/conflicts/${enc(conflictId)}`,
  poll: (tripId: string, pollId: string) => `/trips/${enc(tripId)}/decide/polls/${enc(pollId)}`,
  plan: (tripId: string) => `/trips/${enc(tripId)}/plan`,
  planVersion: (tripId: string, version: number) => `/trips/${enc(tripId)}/plan/v/${version}`,
  compare: (tripId: string, from: number, to: number) => `/trips/${enc(tripId)}/plan/compare/${from}/${to}`,
  profile: '/profile',
  permissions: '/profile/permissions',
  aboutAI: '/about-ai',
} as const;
