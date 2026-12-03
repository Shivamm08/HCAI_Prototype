# FairVoyage API server

`@fairvoyage/server` holds all trip data and runs the logic of the prototype:

- **Organizer:** it reads every new chat message and turns it into wish chips and idea cards.
- **Group decisions:** it finds conflicts between wishes, runs blind polls, drafts plans and scores their fairness.
- **Privacy:** it decides what each group member is allowed to see.
- **Live updates:** it tells every open browser tab when something changed.
- **Production:** it also serves the built web app, so one Node.js process on one port runs the whole prototype.

It uses Express 4, the `ws` WebSocket library and zod for input checks. Development runs on `tsx`, the production bundle is built with `tsup`, and the tests use Vitest.

## Running it

Usually you start the server together with the web app with `npm run dev` at the repository root (see [How to run the app](../../README.md#how-to-run-the-app)). From the root you can also run:

| Command | What it does |
|---|---|
| `npm run dev -w @fairvoyage/server` | Only the API, on <http://localhost:8787>, restarting when a file changes |
| `npm test` | All server tests, once |
| `npm run test:watch -w @fairvoyage/server` | The tests in watch mode |
| `npm run typecheck -w @fairvoyage/server` | Type-checks the server |
| `npm run build`, then `npm start` | Builds the web app and the server, then serves both on port 8080 |

Settings come from environment variables or a `.env` file at the repository root. They are listed under [AI modes and `.env`](../../README.md#ai-modes-and-env); `src/config.ts` reads them.

## How a request works

1. Every API route is under `/api` and uses JSON. `GET /api/health` answers `{"ok":true}`.
2. There are no accounts. The web app sends the group member it acts as in the `x-member-id` header (default `alex`), and `persona.ts` reads it.
3. Request bodies are checked with zod schemas before any logic runs. Shared schemas are in `validation.ts`, route-specific ones next to their routes.
4. The route calls the logic in `src/domain`, which reads and changes the in-memory store (`store.ts`).
5. Everything the API returns about a trip goes through the presenters in `views.ts`. They remove what this member must not see, such as the values of other people's private wishes, and the votes of a blind poll until everyone has voted.
6. After a change, `realtime.ts` sends a short message over the WebSocket at `/ws` saying what changed. Every open tab then reloads the data it shows, so all members see the change at once.
7. Errors carry an HTTP status (`http.ts`) and reach the browser as `{ error, code }`.

`security.ts` adds security headers and refuses write requests coming from other websites. The full endpoint list is in section 10 of [`docs/SPEC.md`](../../docs/SPEC.md).

## Folder guide

```
src/
  index.ts        Starts the HTTP server and attaches the WebSocket at /ws
  app.ts          The Express app: middleware, the /api routes and, in production, the built web app
  config.ts       Reads PORT, AI_MODE, DATA_DIR and the live AI settings
  persona.ts      Which group member a request acts as (x-member-id header)
  validation.ts   zod schemas shared by several routes
  views.ts        Presenters: what each member may see
  store.ts        The in-memory store; saves JSON snapshots when DATA_DIR is set
  realtime.ts     WebSocket notifications about what changed
  security.ts     Security headers and the cross-site write guard
  http.ts         Errors with an HTTP status
  routes/         HTTP routes, one file per area
  domain/         The logic, kept free of HTTP so that it can be unit-tested
  ai/             The AI layer: provider choice, guard, demo rules, live providers
  seed/           The demo data
test/             Vitest tests, one file per area
```

### Routes (`src/routes`)

| File | Area |
|---|---|
| `trips.ts` | Trips list, one trip, new trips and the WhatsApp import |
| `messages.ts` | Chat messages, the catch-up digest, read markers and Sync now |
| `ideas.ts` | Idea cards: add, edit, vote, skip and undo |
| `wishes.ts` | Wishes: confirm, edit, dismiss, private or shared |
| `conflicts.ts` | Conflicts and their suggested compromises |
| `polls.ts` | Blind polls, the reveal and the tie-breaker |
| `plans.ts` | Plan drafts, versions, change requests, approvals, booking tasks and the calendar export |
| `profile.ts` | Profiles and data permissions |
| `ai.ts` | The current AI mode and its privacy note (`GET /api/ai/info`) |
| `demo.ts` | Demo actions that let the other members act (for example "Others approve the plan") |
| `admin.ts` | Resets the demo data (`POST /api/admin/reset`) |

### Logic (`src/domain`)

| File | What it does |
|---|---|
| `organizer.ts` | Reads each new message, gets wishes and ideas from the AI layer and saves them as chips and idea cards |
| `wishes.ts` | Wishes from the chat and from profiles: confirm, edit, dismiss, and the private-wish rule |
| `ideas.ts` | The ideas list: removes duplicates, handles edits (an edited value becomes Verified), votes, skip and undo, and diet warnings |
| `conflicts.ts` | Finds wishes that clash (for example a budget against an expensive stay) and keeps their suggestions |
| `polls.ts` | Blind votes, the reveal, and the tie-breaker when a vote is tied |
| `plan.ts` | Drafts a day-by-day plan and keeps its versions |
| `fairness.ts` | Each member's fairness score, with what they get and what they give up |
| `changeRequest.ts` | Turns a request such as "Friday feels rushed" into the next plan version |
| `digest.ts` | The catch-up card: what happened since you last looked |
| `activity.ts` | The trip's activity log, which the digest reads, and the messages the app writes into the chat (FairVoyage's AI messages and grey system lines) |
| `whatsapp.ts` | Reads WhatsApp "Export chat" files (iPhone and Android formats) and pasted messages |
| `ics.ts` | Calendar export (`.ics`) of a plan version |

### AI layer (`src/ai`)

- `index.ts` picks the provider from `AI_MODE`: Demo AI by default, a live provider when one is configured, or none when the mode is `off`.
- `guard.ts` checks every extraction, live or demo. A wish or idea must quote words that really occur in the message (or its link preview), and a price, date or amount counts as Extracted only if it appears in that quote. Anything else becomes Estimated or is dropped.
- `demo/` is the rule engine behind Demo AI:
  - `extract.ts` runs the wish rules (`wishRules.ts`) and the idea rules (`ideaRules.ts`) over a message.
  - `categorize.ts` gives each idea a category, with a reason people can read.
  - `gazetteer.ts` is a small, hand-checked city guide for Japan, Spain, Portugal and Iceland.
  - `suggest.ts`, `templates.ts` and `tiebreak.ts` propose compromises for conflicts and tied votes.
  - `text.ts` holds text helpers.
- `live/` holds the optional live providers:
  - `anthropic.ts` uses Anthropic's API.
  - `openaiCompatible.ts` uses any OpenAI-style endpoint, for example a local Ollama.
  - `prompts.ts` holds the prompts.
  - `schemas.ts` holds the zod schemas the answers must match.
  - `retry.ts` gives each call a time budget and one retry. If a live call still fails, the demo rules answer instead.

[`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) explains the organizer pipeline and the AI layer in more depth.

### Demo data (`src/seed`)

| File | Contents |
|---|---|
| `japan.ts` | **Japan Trip** with Alex, Sarah, Ken and Mia (14–19 June 2027): the chat, wishes, ideas and two conflicts |
| `iberia.ts` | **Summer in Iberia** with Alex, Priya, Tom and Jonas: the blind poll "Spain or Portugal?", with three of four votes in |
| `lisbon.ts` | **Lisbon in May**: a finished trip with an approved plan v2 |
| `profiles.ts` | The seven member profiles |
| `index.ts`, `helpers.ts` | Load the trips into the store, plus shared helpers |

**Reset demo** in the app (or `POST /api/admin/reset`) loads this data again.

## Tests (`test/`)

`npm test` runs 18 test files. They cover:

- the guard and the demo rules on every seeded message;
- the live providers, with stubbed clients;
- the WhatsApp parser: iPhone, Android, multi-line messages and omitted media;
- conflict detection, blind polls (no vote leaks before the reveal) and the tie-breaker;
- wishes, ideas, plan drafting, fairness, change requests and the `.ics` export;
- the digest and profiles;
- private-wish filtering in the API;
- an API smoke run.

`test/helpers.ts` provides the demo configuration for tests (`useDemoConfig`) and starts the API on a free port for the API tests (`startTestServer`).

## Changing things

1. Put the logic in `src/domain/<area>.ts` and the HTTP part in `src/routes/<area>.ts`.
2. Return member-specific data through a presenter in `views.ts`.
3. Notify the open tabs through `realtime.ts`, so that other members see the change.
4. If the web app needs the data, add the types to `packages/shared` and a function to `apps/web/src/api/endpoints.ts`.
5. Add a test in `test/<area>.test.ts`, then run `npm run typecheck` and `npm test` at the root.
