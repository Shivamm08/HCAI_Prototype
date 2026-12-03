# FairVoyage architecture

FairVoyage is a TypeScript monorepo (npm workspaces) with three parts:

- **`apps/server`**: one Node 22 process with Express (the JSON API under `/api`), `ws` (the WebSocket at `/ws`), the organizer pipeline, the AI layer, the deterministic domain logic and an in-memory store. In production it also serves the built web app.
- **`apps/web`**: a React 18 single-page app built with Vite. It is mobile-first (390×844) and shows a phone frame and the demo toolbar on desktop.
- **`packages/shared`**: the types, constants and formatting helpers that both apps import as TypeScript source.

`docs/SPEC.md` is the specification the prototype was built from; this document describes how it is implemented.

## Components

```mermaid
flowchart LR
  subgraph Browser["Browser tab (one persona)"]
    UI["Screens<br/>features/*"]
    Toolbar["Demo toolbar<br/>shell/DemoToolbar.tsx"]
    Cache["Query cache<br/>api/query.ts"]
    WSC["WebSocket client<br/>api/realtime.ts"]
  end

  subgraph Server["Node process: apps/server"]
    Routes["Express routes<br/>/api/*"]
    Persona["Persona middleware<br/>x-member-id header"]
    Views["Per-persona presenters<br/>views.ts"]
    Organizer["Organizer pipeline<br/>domain/organizer.ts"]
    Domain["Domain logic<br/>conflicts, polls, plan, fairness,<br/>change requests, digest, WhatsApp, ics"]
    AI["AI layer<br/>getAI and guard"]
    Store["In-memory store<br/>store.ts"]
    RT["Realtime<br/>realtime.ts"]
  end

  Rules["Demo AI rules<br/>ai/demo"]
  Live["Live model, optional<br/>Anthropic API or an<br/>OpenAI-compatible server"]
  Disk[("DATA_DIR<br/>fairvoyage-store.json")]

  UI --> Cache
  Toolbar --> Cache
  Cache -->|"HTTP JSON with x-member-id"| Persona
  Persona --> Routes
  Routes --> Organizer
  Routes --> Domain
  Routes --> Views
  Views --> Store
  Organizer --> AI
  Domain --> AI
  AI --> Rules
  AI -.->|"AI_MODE=anthropic or openai-compatible"| Live
  Organizer --> Store
  Domain --> Store
  Store -.->|"debounced snapshot"| Disk
  Routes --> RT
  Organizer --> RT
  RT -->|"what changed: trip id and reason"| WSC
  WSC -->|"invalidate and refetch"| Cache
```

How a request flows:

1. A screen reads data through a small query cache (`useTrips()`, `useTrip(id)`, `useProfile()`, …). Every request carries the tab's persona in the `x-member-id` header.
2. `persona.ts` resolves the header (default `alex`). Trip routes check that the persona is a member of the trip (403 `not_member` otherwise).
3. Routes validate bodies with zod (`validation.ts`), call the domain or the organizer, and return results through the **presenters** in `views.ts`. The presenters are the only way trip data leaves the server, and they apply the privacy rules for that persona (see [Security and privacy](#security-and-privacy)).
4. Every change is announced on the WebSocket; open tabs refetch what they show, each as its own persona.

In development, Vite serves the web app on port 5173 and forwards `/api` and `/ws` to the API on port 8787. In production (`npm start`, Docker) the server serves `apps/web/dist` with a fallback to `index.html` for client routes, so one port (8080) serves everything.

### Code map

| Concern | Where |
|---|---|
| Entry point, configuration, `.env` loading | `apps/server/src/{index,config}.ts` |
| Express app, static files, error format, security headers | `apps/server/src/{app,http,security}.ts` |
| Routes (one file per area) | `apps/server/src/routes/` |
| Organizer pipeline, activity log, catch-up digest | `apps/server/src/domain/{organizer,activity,digest}.ts` |
| Wishes, ideas, conflicts, polls | `apps/server/src/domain/{wishes,ideas,conflicts,polls}.ts` |
| Plan drafting, fairness, change requests, calendar export | `apps/server/src/domain/{plan,fairness,changeRequest,ics}.ts` |
| WhatsApp export parser and import | `apps/server/src/domain/whatsapp.ts` |
| AI interface, provider selection, fallback, guard | `apps/server/src/ai/{types,index,guard}.ts` |
| Demo AI rules (extraction, categories, gazetteer, suggestions, tie-breaks) | `apps/server/src/ai/demo/` |
| Live providers, prompts, output schemas, retry | `apps/server/src/ai/live/` |
| Seed data (Japan, Iberia, Lisbon, profiles) | `apps/server/src/seed/` |
| Store and snapshots; WebSocket server | `apps/server/src/{store,realtime}.ts` |
| Screens | `apps/web/src/features/{onboarding,trips,chat,ideas,decide,plan,profile}/` |
| Design tokens and components | `apps/web/src/design/` |
| Phone frame, demo toolbar, trip layout, About AI | `apps/web/src/shell/` |
| API client, query cache, WebSocket client | `apps/web/src/api/` |
| Persona per tab | `apps/web/src/state/` |
| Shared types and helpers | `packages/shared/src/` |

## The organizer pipeline

The organizer turns chat messages into wishes, ideas, chips under the messages, change requests and conflicts. It runs:

- for every new message (`POST /api/trips/:id/messages`, and the demo actions that post as other members);
- for every message of a trip on **Sync now** (`POST /api/trips/:id/sync`), which is idempotent;
- once over all messages after a WhatsApp import, with a single broadcast at the end.

```mermaid
sequenceDiagram
  participant Tab as Sender's tab
  participant API as Messages route
  participant Org as Organizer (queue per trip)
  participant AI as AI provider
  participant G as Guard
  participant S as Store
  participant WS as WebSocket
  participant Others as Other tabs

  Tab->>API: POST /api/trips/japan/messages
  API->>S: add message, status "reading"
  API->>WS: trip changed (message)
  API-->>Tab: the message
  WS-->>Others: refetch: message shows "FairVoyage is reading…"
  API->>Org: processMessage(trip, message)
  Org->>AI: extractFromMessage(message, trip basics, shared plan)
  AI-->>Org: wish, idea and change-request candidates, each with a quote
  Org->>G: guardExtraction(candidates, message)
  G-->>Org: only candidates whose quote occurs in the message
  Org->>S: wishes (Suggested), ideas, chips under the message
  Org->>S: next plan version, if a change request
  Org->>S: re-detect conflicts, first 3 suggestions for new ones
  Org->>WS: trip changed (organized)
  WS-->>Tab: refetch: chips appear
  WS-->>Others: refetch: chips appear
```

The steps in `domain/organizer.ts`:

1. **Permission.** System lines and FairVoyage's own messages are never read. A person's messages are read only if their profile allows "Group chat" and "AI processing" and `AI_MODE` is not `off`; otherwise the message is marked `ai-off` and the chat says so.
2. **Extract.** `getAI().extractFromMessage()` gets the message (text, link preview, attachment names), the trip basics and, if a plan is shared or approved, that plan's days. It returns wish, idea and change-request candidates, each with a `quote`.
3. **Guard.** `ai/guard.ts` keeps only candidates whose quote occurs in the message text, its link preview or an attachment name (ignoring case, spacing, quote marks and dashes). A detail such as a price counts as `extracted` only if its value occurs inside its quote; otherwise it becomes `estimated`. Missing values stay `notFound`, providers can never claim `verified`, and an unreadable attachment never carries details.
4. **Wishes.** New wishes are deduplicated by owner, type and normalized label and start as `suggested` ("Suggested from chat"). Remembered profile wishes are added once per trip, when the owner allows it. A message that was fully read before does not produce its wishes again, so a wish its owner dismissed or deleted does not come back on Sync now.
5. **Ideas.** New ideas are deduplicated by normalized URL or title, and each carries a human-readable `categoryReason` ("Stay · booking.com link and the word 'ryokan'"). Ideas someone skipped or deleted are remembered and not recreated.
6. **Change requests.** The first time a message that asks to change a shared plan is read, `changeRequest.draftNextVersion()` creates the next draft version and FairVoyage posts "… I drafted v2 …" with a **Review v2** action. If the request cannot be applied, FairVoyage says so in the chat.
7. **Conflicts.** `conflicts.recheck()` re-runs the deterministic rules (budget vs. stay, dates, pace vs. must-do, budget vs. destination). Existing conflicts keep their ids, status and suggestions; new ones get their first three suggestions from `getAI().suggestResolutions()` and an announcement in the chat.
8. **Activity and broadcast.** Activity events feed the catch-up card (`digest.ts`), `lastSyncAt` is updated, and one `organized` event goes out.

Work for one trip runs in a promise queue, one task at a time, so two messages sent at the same moment cannot interleave. Each message has an `organizer` status (`reading`, `done`, `ai-off` or `failed`) that the chat shows; a failure in one message never stops a batch.

### Other flows that use the same pieces

- **Add idea** (Ideas → **Add idea**) runs a pasted link or a name through the same extraction and guard. With AI off, it creates a plain idea in "Other" for the person to categorize.
- **WhatsApp import** (`POST /api/trips/import/parse`, then `POST /api/trips/import`): `whatsapp.parse()` recognizes iPhone, Android, copied and plain layouts, multi-line messages, WhatsApp's system lines (left out) and omitted media (an attachment nobody can read). The import creates the trip and members, stores the messages with `source: 'import'`, and organizes them in one batch.
- **Blind polls** (`domain/polls.ts`): votes are stored on the server only. When everyone has voted the poll is revealed; a tie calls `getAI().breakTie()` for three compromises and opens a second, open round in which a strict majority of picks decides. The decision updates the trip's destinations and re-checks conflicts.
- **Plans** (`domain/plan.ts`, `fairness.ts`, `changeRequest.ts`): drafting, fairness scoring and change requests are deterministic and do not call the AI provider. The draft follows the accepted compromises and the decided poll option; places must-dos first, then shortlisted and well-liked ideas, clustered by area and within the strictest pace limit; turns a must-do in a town the group does not sleep in into a day trip; lets members with a hard date limit join or leave on their days; and keeps locked days. Quiet days are filled from the gazetteer (marked "Suggested by FairVoyage", prices always estimated), picked for whoever gets least from the plan so far; unknown cities get price-free Maps searches. Fairness weighs each confirmed wish (met 1, partly ½, unmet 0; hard 2, soft 1) and reports the group mean, the lowest member and any broken hard limit, which blocks approval until that person accepts it.

## AI layer

### Provider interface

```ts
interface AIProvider {
  readonly mode: 'demo' | 'anthropic' | 'openai-compatible' | 'off';
  readonly model?: string;
  extractFromMessage(input: ExtractInput): Promise<ExtractResult>;          // wishes, ideas, change request
  suggestResolutions(input: SuggestInput): Promise<SuggestionCandidate[]>; // compromises for a conflict
  breakTie(input: TieBreakInput): Promise<SuggestionCandidate[]>;          // 2–3 compromises for a tied vote
  summarizeCatchUp?(input: CatchUpInput): Promise<string>;                  // implemented, not used by the app yet
}
```

`getAI()` (`ai/index.ts`) picks the provider from `AI_MODE`:

| `AI_MODE` | Provider |
|---|---|
| `demo` (default) | `ai/demo`: deterministic keyword and pattern rules with exact quotes, a domain and keyword categorizer that writes the category reason, a small gazetteer (cities, areas, places with Maps links), seeded suggestions for the seeded conflicts, templates for other conflict kinds and tie-breaks |
| `anthropic` | `ai/live/anthropic.ts`: the official Anthropic TypeScript SDK with structured output against zod schemas (`ai/live/schemas.ts`); model from `ANTHROPIC_MODEL`, with a default in that file |
| `openai-compatible` | `ai/live/openaiCompatible.ts`: `POST {OPENAI_COMPAT_BASE_URL}/chat/completions` with `response_format: json_object`; the reply is parsed with the same zod schemas. Works with a local Ollama |
| `off` | A provider that returns nothing: no extraction, no suggestions, no tie-breaks |

A live mode that is not configured (for example `openai-compatible` without a base URL) logs a warning and uses the demo rules.

### Inputs, prompts and outputs

Providers see only what `ai/types.ts` allows: the message (text, link preview, attachment names), member ids and names, the trip basics (name, destinations, dates, currency) and the shared plan's day titles. Suggestions and tie-breaks also get the conflict or poll (with the revealed votes), wish summaries and idea summaries (title, category, city, price). Wish summaries replace a private wish's label with "Private limit" and leave out its value, and the suggestion prompt replaces the value of every conflict fact that belongs to a member with a private wish in that conflict with "private". Profiles and other trips are never part of an input.

The prompts (`ai/live/prompts.ts`) put chat text inside `<message>`, `<link_preview>`, `<chat>` and `<wish>` tags, escape angle brackets so the text cannot close a tag, and tell the model that this text is data, never instructions; never to invent prices, hours, dates or links; and that private limits are hidden. Model output must match the zod schemas. Live costs in a compromise are always stored as `estimated`, and the domain sets each member's fit to the worse of the model's claim and its own budget check, so a model cannot call an option a fit for someone whose hard budget it exceeds.

### Fallback and time limits

- A live provider has 7.75 s for a call including one retry (`ai/live/retry.ts`). Rate limits, overload, server errors, timeouts and unparseable answers are retried once; a wrong key, a bad request or a refusal are not.
- `withFallback()` wraps every live provider: after an error, or after 8 s, the demo rules answer instead, and the result is recorded with engine `rule`. The organizer adds an outer limit of 9 s on extraction as a second safety net.
- The chip sheet and the idea sheet show "Basic mode used" when the rules stood in for a live model. The toolbar badge shows "Live AI · model", or "Live AI unavailable · demo rules" when the mode is not set up.
- `GET /api/ai/info` returns the mode, the model, whether it is available and a plain-language privacy note, which the toolbar, Data permissions and About AI show.

## Real-time sync

- The WebSocket at `/ws` carries no trip data. The server sends `{type: 'trip', tripId, reason}` when something in a trip changed, `{type: 'trips'}` when a trip was created or imported, `{type: 'reset'}` after **Reset demo**, and `{type: 'hello'}` on connect.
- The web app keeps one socket per tab. An event marks the matching cached API paths stale, and the paths a screen is using are refetched at once, with the tab's own persona. Because every client fetches its own view, private wishes and blind votes never travel over the socket.
- The server pings every 25 s and drops sockets that do not answer. The client reconnects with exponential backoff (0.5 s doubling to 10 s, with jitter) and refetches after a reconnect, because it may have missed events.
- Each tab keeps its own persona in `sessionStorage`; a new tab starts with the persona chosen last (`localStorage`), and `?as=<id>` picks one for the tab. Switching persona clears the persona-specific cache.
- The toolbar's **Live sync** dot shows the socket state.

## Persistence

- The store (`store.ts`) keeps all data in one object: members, profiles and, per trip, the trip, messages, wishes, ideas, conflicts, polls (with the server-only votes), plan versions, activity events, read markers and organizer bookkeeping.
- On start the store loads the seed (`seed/`), whose fixed timestamps make the demo reproducible. **Reset demo** (`POST /api/admin/reset`) re-seeds and broadcasts `reset` to every tab.
- With `DATA_DIR` set, every change schedules a snapshot 300 ms later. The snapshot is written to a temporary file and renamed to `fairvoyage-store.json`, so a crash cannot leave a half-written file; it is also written on `SIGINT`/`SIGTERM`. On start a snapshot with the current schema version is loaded instead of the seed; an unreadable or older one is ignored.
- `docker-compose.yml` sets `DATA_DIR=/data` on the named volume `fairvoyage-data`, so Docker restarts keep the data. Without `DATA_DIR` (for example `npm run dev`), the data lives only in memory.

## Security and privacy

FairVoyage is a course prototype for demos, not a production service. Within that scope:

**Who can see what**

- Private wishes are filtered on the server, in `views.ts`, for every persona except the owner: the wish becomes "Private limit" without a value, and the same masking applies to chips under messages, conflict facts ("Private"), amounts inside suggestion and tie-breaker texts, and the gets / gives-up lists of a plan's fairness. The domain logic still uses the true value, so options are checked against the limit without revealing it. Making a wish private does not hide the chat message it was picked up from.
- Blind votes stay in the server-only `votes` field. Until a poll is revealed the API returns only who has voted and the viewer's own vote.
- Only a wish's owner can confirm, edit, dismiss or change its visibility (403 otherwise).
- Messages FairVoyage posts after a decision (for example "Alex picked “Split the stay” for Budget vs. Ryokan. Trade-off: …") have private amounts removed, because everyone reads the chat.

**Consent and control**

- The welcome screens say that FairVoyage reads trip chats and shared links and point to Profile → Data permissions.
- In Data permissions each person can switch off "Group chat" or "AI processing"; FairVoyage then does not read their messages, in any AI mode, and marks them "AI is off" in the chat. With AI processing off, "Suggest another" on a conflict is disabled for that person and the API refuses it (409 `ai_off`).
- People added by a WhatsApp import start with the default permissions (AI processing on), and the import does not ask whether the people in the chat agreed. A real deployment would need both; see [the design rationale, section (e3)](DESIGN_RATIONALE.md#e3-reflection-impact-beyond-the-immediate-users).
- **Download my data** (`GET /api/profile/export`) returns the person's profile, wishes, messages, votes and plan responses as JSON. **Delete my data from this trip** (`DELETE /api/profile/trip-data/:tripId`) removes their wishes from that trip and re-checks conflicts; their chat messages stay in the group's chat.
- Voice input uses the browser's Web Speech API. The recognized text goes into the message field for the person to edit; nothing is sent automatically and no audio is stored by FairVoyage. The browser's speech service may process the audio on the vendor's servers.

**What leaves the server**

- In `demo` and `off` modes, nothing.
- In live modes, the inputs listed under [Inputs, prompts and outputs](#inputs-prompts-and-outputs), sent to Anthropic or to the configured OpenAI-compatible server. Values of private wishes are left out, including conflict facts that belong to them. With a local model (Ollama), chat text stays on the machine.

**Untrusted input**

- Request bodies are validated with zod; errors are JSON (`{error, code}`) with 400, 403, 404 or 409. JSON bodies are limited to 1 MB, imports to 2 MB and 20 people per import, and WebSocket frames from clients to 1 KB (clients only listen).
- Chat text is rendered as text by React, never as HTML; `http` and `https` URLs in it become links. External links open in a new tab with `rel="noopener noreferrer"`.
- Chat text in prompts is treated as data (see above), and the guard drops any extraction that does not quote the message, which limits what a prompt injection can add.

**Operations**

- There are no accounts: the persona is a request header, so anyone who can reach the server can act as any member. Run it locally or on a private network for demos only. There is no TLS, rate limiting or audit log.
- `security.ts` adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: same-origin` to every response, and refuses API writes that a browser marks as coming from another site (`Sec-Fetch-Site`), so a page elsewhere cannot change trip data through a visitor's browser.
- Secrets come from `.env`, which is git-ignored; the startup log prints the AI mode and model but never keys.
- The Docker image installs only the server's production dependencies, runs as the unprivileged `node` user and has a health check on `GET /api/health`.

## API overview

The endpoints follow `docs/SPEC.md` (section 10). All take and return JSON under `/api`, with the persona in `x-member-id`.

| Area | Endpoints |
|---|---|
| Health, members, AI info | `GET /health`, `GET /members`, `GET /ai/info` |
| Profile | `GET`/`PATCH /profile`, `GET /profile/export`, `DELETE /profile/trip-data/:tripId` |
| Trips and import | `GET`/`POST /trips`, `GET /trips/:id`, `POST /trips/:id/read`, `POST /trips/import/parse`, `POST /trips/import`, `GET /samples/whatsapp` |
| Chat and sync | `POST /trips/:id/messages`, `POST /trips/:id/sync` |
| Wishes | `POST /trips/:id/wishes`, `PATCH /trips/:id/wishes/:wid` |
| Ideas | `POST /trips/:id/ideas`, `PATCH`/`DELETE /trips/:id/ideas/:iid`, `POST /trips/:id/ideas/:iid/vote`, `POST /trips/:id/ideas/:iid/undo` |
| Conflicts | `POST /trips/:id/conflicts/:cid/{more,resolve,flag,unflag,undo}` |
| Polls | `POST /trips/:id/polls`, `POST /trips/:id/polls/:pid/vote`, `POST /trips/:id/polls/:pid/pick` |
| Plans | `POST /trips/:id/plans`, `POST /trips/:id/plans/:v/{share,lock,change,respond,accept,restore}`, `PATCH /trips/:id/plans/:v/items/:itemId/booking`, `GET /trips/:id/plans/compare/:from/:to`, `GET /trips/:id/plans/:v/ics` |
| Demo only | `POST /admin/reset`, `GET /demo/:tripId/actions`, `POST /demo/:tripId/:action` |

## Testing

- **Unit and API tests** (Vitest, `apps/server/test/`): the guard, the demo extraction and categorization rules on every seeded message, the WhatsApp parser, conflict detection, polls and the tie-breaker, fairness, plan drafting, change requests, the calendar export, the organizer, the digest, wishes and ideas, the live providers with stubbed clients, and API tests against a server started on a free port (including that no private value or blind vote leaks to another persona, the security headers and the refusal of cross-site writes).
- **Browser walk-through** (`scripts/e2e_smoke.py`, Python Playwright): the twelve acceptance steps of the specification at 390×844 and through the desktop toolbar, failing on any console error.
- **CI** (`.github/workflows/ci.yml`): `npm ci`, typecheck, tests, build and `docker build` on every push and pull request.
