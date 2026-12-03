# FairVoyage web app

`@fairvoyage/web` is the mobile-first client: everything people see and tap. It is a single-page app built with React 18, React Router 6 and Vite 5, written in strict TypeScript with CSS modules. Icons come from lucide-react, and the font, Plus Jakarta Sans, is bundled so the app also works offline.

## Running it

Start it together with the API with `npm run dev` at the repository root, then open <http://localhost:5173> (see [How to run the app](../../README.md#how-to-run-the-app)). From the root you can also run:

| Command | What it does |
|---|---|
| `npm run dev -w @fairvoyage/web` | Only the web app. The API must already be running; Vite forwards `/api` and `/ws` to `VITE_API_TARGET` (default `http://localhost:8787`) |
| `npm run typecheck -w @fairvoyage/web` | Type-checks the app and its Vite config |
| `npm run build -w @fairvoyage/web` | Builds into `apps/web/dist`, which the server serves in production |

## Screens and routes

| Route | Screen |
|---|---|
| `/welcome` | Three welcome screens, ending with the consent step |
| `/trips` | The trips list, with search |
| `/trips/new` | New trip: start empty, import a WhatsApp export, or paste messages |
| `/trips/:tripId/chat` | The group chat with chips, the catch-up card and voice input |
| `/trips/:tripId/ideas` | Ideas grouped by category or by city, with certainty badges |
| `/trips/:tripId/decide` | Everyone's wishes, the votes and the conflicts |
| `/trips/:tripId/decide/conflicts/:conflictId` | One conflict, with up to three suggestions |
| `/trips/:tripId/decide/polls/:pollId` | A blind poll, its reveal and the tie-breaker |
| `/trips/:tripId/plan` | The plan: draft, fairness, approval and final plan |
| `/trips/:tripId/plan/v/:version` | One plan version |
| `/trips/:tripId/plan/compare/:from/:to` | The differences between two versions |
| `/profile` | Profile with the remembered travel style |
| `/profile/permissions` | Data permissions: AI processing, downloading and deleting your data |
| `/about-ai` | How FairVoyage's AI works |

The route table is in `src/routes.tsx`, and `src/paths.ts` builds these URLs.

## Folder guide

```
src/
  main.tsx, App.tsx   Entry point and app root
  routes.tsx          The route table; paths.ts builds URLs
  api/                Talking to the server
  state/              The persona ("Viewing as") and the first-run flag
  shell/              Phone frame, demo toolbar, layouts, About AI, error pages
  design/             Design tokens, global styles, shared components and icons
  features/           One folder per area: onboarding, trips, chat, ideas, decide, plan, profile
```

### Talking to the server (`src/api`)

- `client.ts` is a small `fetch` wrapper. Every request carries the persona in the `x-member-id` header.
- `endpoints.ts` has one typed function per API endpoint.
- `query.ts` is a small shared cache for GET requests, keyed by API path.
- `hooks.ts` builds data hooks on that cache. Each returns `{ data, loading, error, refreshing, refetch }`.
- `mutation.ts` shows a change on screen at once, before the server answers (optimistic updates).
- `realtime.ts` keeps one WebSocket per tab. The server only says what changed, and the affected data is fetched again. This is why a vote in one window appears in the other at once.

### Persona and first run (`src/state`)

- **Persona:** each browser tab acts as one group member. The choice is kept in sessionStorage, so two windows can show two members. `?as=mia` in the URL picks the member for that tab.
- **Store outside React:** the persona lives outside React (`personaStore.ts`), so the API client can read it.
- **First-run flag:** `onboarding.ts` keeps it (`fv.onboarded` in localStorage). Without it, the app opens `/welcome`.

### Shell (`src/shell`)

- **Phone frame and demo toolbar:** on screens wider than 500 px, `PhoneFrame` shows the app inside a phone frame. `DemoToolbar` sits above it with the persona switch, the AI mode badge, live sync status, demo actions and Reset demo. The toolbar is a presenter's tool, not part of the product.
- **Layouts:** `AppLayout` and `TripLayout` provide the bottom navigation and the trip header with the Chat · Ideas · Decide · Plan tabs.
- **About AI and error pages:** `AboutAI`, `NotFoundPage` and `RouteError` cover the rest.

### Design system (`src/design`)

The look follows the team's FairVoyage design (`docs/reference/fairvoyage-v1-screens/`):

- **Tokens:** `tokens.css` defines the colours, radii, spacing and type scale. The palette:
  - near-black text;
  - an indigo primary (`#5B67CA`);
  - green, amber, rose and sand tints for states such as "fits", "partly" and "conflict".
- **Shapes:** cards have 18–22 px corners, and chips and pills are fully rounded.
- **Shared components:** `components/` holds:
  - `Button`, `Card`, `Chip`, `Sheet` (bottom sheets), `Tabs`, `Toast` (with Undo) and `TopBar`;
  - `StatusBadge`, which shows Extracted, Estimated, Not found or Verified, and `FairnessRing`;
  - `Avatar`, `AvatarStack`, `Field`, `Switch`, `Notice`, `EmptyState`, `Skeleton` and more.

  `index.ts` exports them all.
- **Helpers:** `icons.tsx` maps icon names to lucide-react icons, and `cx.ts` joins class names.

Accessibility:

- **Labels:** every control has an accessible name.
- **Tap targets:** main buttons are at least 44 px high, and small chips at least 24 px.
- **Widths:** the layout works from 360 to 430 px wide.

### Features (`src/features`)

| Folder | Contents |
|---|---|
| `onboarding` | The welcome screens |
| `trips` | Trips list, new trip, the WhatsApp import flow, member matching |
| `chat` | Chat page, message list, composer with voice input (`useSpeechInput.ts`), catch-up card, chip and source sheets |
| `ideas` | Ideas list and cards, idea sheet with sources and details, add-idea and manual-entry sheets, Sync now |
| `decide` | Decide page (wishes, votes, conflicts), conflict page with the suggestion carousel, poll page with the tie-breaker |
| `plan` | Plan page, fairness panel and explanation, itinerary with lockable days, change request, version compare, approvals, final plan with booking tasks and the calendar export |
| `profile` | Profile, data permissions, About AI, deleting a trip's data |

## Adding a screen

1. Create the component in `src/features/<area>/`, with a CSS module next to it.
2. Add the route in `src/routes.tsx` and a URL helper in `src/paths.ts`.
3. Load data with the hooks in `src/api/hooks.ts`. Add a function to `src/api/endpoints.ts` if you need a new endpoint.
4. Use the shared components and the tokens rather than new colours or sizes.
5. Run `npm run typecheck` at the root.
