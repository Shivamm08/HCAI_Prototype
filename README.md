# FairVoyage

From a messy group chat to a fair trip plan that everyone has agreed to.

FairVoyage is the final working prototype of our team project in the Human-Centered AI course at the University of Zurich (HS26). It runs offline in **Demo AI** mode, which uses deterministic rules and needs no API key.

**Contents:** [The problem](#the-problem) · [What FairVoyage does](#what-fairvoyage-does) · [How to run the app](#how-to-run-the-app) · [Demo guide](#demo-guide) · [AI modes and `.env`](#ai-modes-and-env) · [Project structure](#project-structure) · [Tests and CI](#tests-end-to-end-checks-and-ci) · [How it maps to the course](#how-it-maps-to-the-course) · [Known limitations](#known-limitations)

## The problem

When friends plan a trip together, one person usually ends up as the planner. In our task analysis (five interviews, P1–P5, consolidated into one sequence model), ideas arrived in the group chat as links, reels and screenshots "with no context. Like, where is it, how much is it, when is it open" (P1). The planner copied them into a list by hand, and "half my group won't even open" a shared board (P1). Budgets, dates and priorities stayed unspoken until they clashed: P5's preferred places became too costly, and P1 wished for a blind vote "so I don't have to play travel therapist in the middle of a vacation".

The task analysis set two design targets. **T1:** turn the links, reels and screenshots members post into one shared shortlist with price, location and opening times, without adding a tool that non-planners must open. **T2:** make each member's dates, budget and priorities visible early, and help the group reach an agreement everyone accepts, instead of relying on one planner to broker it.

## What FairVoyage does

FairVoyage stays in the group chat. It reads every new message and turns wishes (budget, dates, pace, diet, must-dos) into chips marked **Suggested from chat** that only their owner can confirm, edit or dismiss. Shared links, reels and screenshots become idea cards whose price, opening hours and location are labelled **Extracted**, **Estimated**, **Not found** or **Verified**; a value that is not in the source stays empty. When wishes clash, FairVoyage shows at most three compromises at a time, each with whom it fits, why it works and what it costs someone; a tied vote gets an AI tie-breaker. The day-by-day plan shows each member's fairness score with what they get and what they give up. Anyone can request a change, which creates a new plan version that the group compares and approves. The AI proposes and the group decides: accepting, voting and approving can be undone, and older plan versions can be restored.

## Screenshots

All screens are captured at 390×844 in Demo AI mode. The full set (38 screens) is in [`docs/screenshots/`](docs/screenshots/).

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/05-chat-catch-up-and-chips.png" width="190" alt="Group chat with the catch-up card and AI chips under messages"><br><sub>Chat: catch-up card and chips</sub></td>
    <td align="center"><img src="docs/screenshots/07-chat-confirm-suggested-wish.png" width="190" alt="Source sheet of a suggested wish with Confirm, Edit and Dismiss"><br><sub>A suggested wish and its source</sub></td>
    <td align="center"><img src="docs/screenshots/10-ideas-by-city.png" width="190" alt="Ideas grouped by city with certainty badges and an unreadable screenshot card"><br><sub>Ideas by city, certainty badges</sub></td>
    <td align="center"><img src="docs/screenshots/11-idea-detail-why-and-source.png" width="190" alt="Idea detail with the category reason and the quoted source message"><br><sub>Why it's here, and the source</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/13-decide-wishes.png" width="190" alt="Everyone's wishes per member with hard limits and a suggested wish"><br><sub>Decide: everyone's wishes</sub></td>
    <td align="center"><img src="docs/screenshots/15-conflict-suggestion.png" width="190" alt="Budget vs. Ryokan conflict with the Split the stay suggestion"><br><sub>A conflict and suggestion 1 of 3</sub></td>
    <td align="center"><img src="docs/screenshots/18-plan-v1-fairness.png" width="190" alt="Plan v1 with the group fairness ring and per-member scores"><br><sub>Plan v1 and its fairness</sub></td>
    <td align="center"><img src="docs/screenshots/20-fairness-explanation-sheet.png" width="190" alt="How is this calculated sheet"><br><sub>"How is this calculated?"</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/21-chat-change-request.png" width="190" alt="A change request in the chat and the AI message offering v2"><br><sub>A change request in the chat</sub></td>
    <td align="center"><img src="docs/screenshots/22-plan-diff-v1-to-v2.png" width="190" alt="Diff between plan v1 and v2 with fairness deltas"><br><sub>v1 → v2 diff</sub></td>
    <td align="center"><img src="docs/screenshots/28-poll-tie-breaker-compromises.png" width="190" alt="Tie-breaker compromises after a 2–2 blind vote"><br><sub>Tie-breaker after a blind vote</sub></td>
    <td align="center"><img src="docs/screenshots/33-import-result.png" width="190" alt="Result of importing a WhatsApp chat export"><br><sub>WhatsApp import result</sub></td>
  </tr>
</table>

## How to run the app

There are two ways to run FairVoyage:

- **With Docker** (easiest). You only need Docker Desktop, and one command builds and starts everything.
- **With Node.js** (for working on the code). Changes show up in the browser as soon as you save.

Both start the same app with the same demo data. Once installed, neither needs an API key or an internet connection: by default the app runs in **Demo AI** mode, which uses built-in rules instead of a language model (see [AI modes](#ai-modes-and-env)).

### 1. Get the code

```sh
git clone https://github.com/Shivamm08/HCAI_Prototype.git
cd HCAI_Prototype
```

You can also download it from GitHub with **Code → Download ZIP** and unzip it. Run all the commands below inside this folder, in a terminal (Terminal on macOS, PowerShell on Windows).

### 2a. Run with Docker (easiest)

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and start it. Wait until it shows that Docker is running.
2. Build and start the app:

   ```sh
   docker compose up --build
   ```

   The first build downloads the Node.js base image and the packages, which takes a few minutes. Later starts take seconds.
3. Open <http://localhost:8080> in your browser.
4. To stop, press `Ctrl+C` in the terminal, then run `docker compose down`.

The image (about 290 MB) contains the web app and the API, served by one Node.js process on port 8080. Docker keeps the app's data in a volume named `fairvoyage-data`, so after a restart you continue where you left off. **Reset demo** in the demo toolbar brings back the original demo trips; `docker compose down -v` deletes the saved data.

### 2b. Run with Node.js (for development)

1. Install [Node.js](https://nodejs.org/) 22 or newer and check it with `node -v`. If you use nvm, `nvm use` picks the version from `.nvmrc`.
2. Install the packages (once; about 200 MB in `node_modules`):

   ```sh
   npm install
   ```

3. Start the API and the web app together:

   ```sh
   npm run dev
   ```

4. Open <http://localhost:5173>. The API runs behind it on port 8787; Vite forwards `/api` and the `/ws` WebSocket to it.
5. Press `Ctrl+C` to stop.

The browser updates as soon as you save a file in `apps/web`. Saving a file in `apps/server` restarts the API, and because development data is kept in memory, the demo data then starts fresh.

To try the production build without Docker, run `npm run build`, then `npm start`, and open <http://localhost:8080>.

### What you will see

The app opens with three short welcome screens, then the trips list, where you are **Alex**. On a laptop the app sits in a phone frame with a slim **demo toolbar** above it, which switches between group members, runs demo actions and resets the data. On a phone, or in a window narrower than 500 px, the app fills the screen. The [demo guide](#demo-guide) below walks through the three demo trips.

### Commands

| Command | What it does |
|---|---|
| `docker compose up --build` | Builds the image and starts the app on port 8080 |
| `docker compose down` | Stops it (add `-v` to delete the saved data too) |
| `npm install` | Installs the packages of all workspaces |
| `npm run dev` | API (`tsx watch`) and web app (Vite) together, with live reload |
| `npm run typecheck` | TypeScript (`strict`) in every workspace |
| `npm test` | Server unit and API tests (Vitest) |
| `npm run build` | Builds the web app, then the server (`tsup`) |
| `npm start` | Serves the built web app and the API on `PORT` (default 8080) |

To run a second copy next to the first, change the ports: `PORT=8850 VITE_PORT=5250 npm run dev` (in Windows PowerShell: `$env:PORT=8850; $env:VITE_PORT=5250; npm run dev`). Vite then forwards to the API on `PORT`; `VITE_API_TARGET` overrides that target.

### Troubleshooting

| Problem | What to do |
|---|---|
| `Cannot connect to the Docker daemon`, or `docker` is not found | Start Docker Desktop (install it first) and wait until it is running. |
| `port is already allocated` (Docker) | Another program uses port 8080. Stop it, or change the left number of the `ports` line in `docker-compose.yml` (for example `"8090:8080"`) and open <http://localhost:8090>. |
| `EADDRINUSE` (npm) | Another program uses port 8787 or 5173, often an earlier `npm run dev` that is still running. Stop it, or use other ports as shown above. |
| `npm install` or `npm run dev` fails with syntax or engine errors | Your Node.js is too old: `node -v` must show v22 or newer. |
| The page shows an error or no trips | In development, open port 5173 (not 8787) and check that `npm run dev` is still running. With Docker, wait until `docker compose ps` shows the container as healthy. |
| The data looks wrong after trying things out | Use **Reset demo** in the demo toolbar. |
| Voice input does nothing | Voice input needs a browser with the Web Speech API, for example Chrome or Safari. |

## Demo guide

### Personas and the demo toolbar

There are no accounts. On a desktop browser the app is shown in a phone frame, with a slim **demo toolbar** above it. The toolbar is a presenter's tool, not part of the product:

- **Viewing as** switches the group member you act as. Each browser tab keeps its own persona, and the small arrow next to a name opens a new tab as that member. Two windows side by side therefore show two members, and changes appear in both at once.
- **The AI mode badge** ("Demo AI", "Live AI · model" or "AI off") opens "How FairVoyage's AI works".
- **Live sync** shows whether the WebSocket is connected.
- **Demo actions** let the other members act for the trip you have open (see below). A disabled action says what has to happen first.
- **Reset demo** restores the seeded data in every open tab and switches back to Alex. Tick "Show the welcome screens again" to replay the onboarding.

On a phone or a window narrower than 500 px the app fills the screen and the toolbar is hidden. Add `?as=<id>` to the URL (for example `?as=mia`) to choose the persona for that tab.

| Persona | Trips | Notes |
|---|---|---|
| Alex (`alex`, default) | Japan, Iberia, Lisbon | Hard budget of $150 a night |
| Sarah (`sarah`) | Japan, Lisbon | Found the Gion ryokan; can only do Jun 14–19 |
| Ken (`ken`) | Japan | Relaxed pace, at most 2 plans a day |
| Mia (`mia`) | Japan, Lisbon | Vegetarian; would love a day in Nara |
| Priya (`priya`) | Iberia | Porto fan; can only do Jul 12–16 |
| Tom (`tom`) | Iberia | Beach and tapas; created the trip |
| Jonas (`jonas`) | Iberia | €400 for the whole trip, happy to sleep in a hostel |

### Japan Trip: from chat to an agreed plan

Seeded at the "sorting out" stage: FairVoyage has already read the chat and found two conflicts. It holds nine wishes (six confirmed from the chat, which the chat counts as "6 wishes noted", two remembered from profiles and one waiting for Alex to confirm) and ten ideas, one of them an unreadable screenshot. As Alex:

1. **Chat.** The catch-up card lists what happened since Alex was last here. Tap a chip such as "$150/night max" to see the quoted source sentence, the certainty and who can see it; confirm Alex's suggested "Shibuya food walk". Send a message such as "Can we add a sushi lunch at Tsukiji?": a new idea chip appears under it within about a second.
2. **Ideas.** Switch between Category and City / area, open Gion Ryokan to see why it is a stay and where the $220 comes from, and skip or fill in the unreadable screenshot.
3. **Decide.** Open "Budget vs. Ryokan", accept "Split the stay" (try Undo), then accept "Nara + Fushimi Inari" for "Pace vs. Nara day".
4. **Plan.** Draft plan v1, open "How is this calculated?", then share v1 with the group.
5. **Demo actions → Ken asks to ease the Nara day.** Ken's message appears in the chat, FairVoyage drafts v2 and offers **Review v2**. Compare v1 and v2 and send v2 for a vote.
6. **Demo actions → Others approve the plan**, then approve v2 as Alex. The final plan has booking tasks ("Who books?") and an `.ics` calendar export.

Also available: **Sarah sends a new link** (a teamLab Borderless link, organized live).

### Summer in Iberia: blind vote and tie-breaker

Tom, Priya and Jonas have voted in the blind poll "Spain or Portugal?"; their choices stay hidden until everyone has voted. As Alex, open the chat's **Vote** button (or Decide → Votes):

- Vote **Spain** and the result is a 2–2 tie. FairVoyage proposes three compromises, each with a per-member fit, an estimated cost per person and its trade-off. Run **Demo actions → Everyone picks a compromise** (Tom and Jonas pick Seville → Lisbon, Priya picks Porto + Galicia), then pick "Start in Seville, end in Lisbon": with 3 of 4 picks the poll is decided, the trip's destinations are set and you can draft a plan.
- Vote **Portugal** instead and Portugal wins 3–1 without a tie-breaker.

Jonas shares his €400 limit openly ("I'm broke this summer"), which is the peer-feedback example for transparent wishes.

### Lisbon in May: a finished trip

An approved plan v2 (all three members agreed). It shows what "All agreed" looks like in the trips list and on the final plan.

### Importing a WhatsApp chat

FairVoyage imports WhatsApp's own **Export chat** files instead of running a bot inside WhatsApp (see [`docs/DESIGN_RATIONALE.md`](docs/DESIGN_RATIONALE.md#e-stakeholders-and-impact-beyond-the-immediate-users) for why).

1. Trips → **+** → give the trip a name → Start from **Import WhatsApp chat (.txt)**.
2. Choose a file, or **Use sample export** to load [`samples/whatsapp-sample-export.txt`](samples/whatsapp-sample-export.txt): an "Iceland Road Trip" chat in the iPhone format with 30 messages from 4 people, links, budget and date mentions, a multi-line message and one omitted photo.
3. The preview says "We found 30 messages from 4 people" and offers the dates the chat mentions. Under "Who is who", each name in the export gets a suggested member (Sarah Kim → Sarah, Alex Morgan → You); change any of them. Names set to "New member" join the trip, and "Leave out" leaves a person and their messages out of the import, for example someone who is not travelling (an import brings in at most 20 people).
4. **Import & organize.** The result reports the ideas and the wishes waiting for confirmation; the omitted photo becomes a "Couldn't read this screenshot" card.

The parser reads iPhone (`[18.11.26, 19:03:27] Name: text`) and Android (`18/11/2026, 19:03 - Name: text`) exports, messages copied from WhatsApp, and plain `Name: text` lines (**Paste messages**). Import a real chat only with the agreement of the people in it: it contains their messages too.

A five-minute script for the oral exam is in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).

## AI modes and `.env`

Copy `.env.example` to `.env` and change what you need. Never commit `.env`.

| Variable | Meaning |
|---|---|
| `AI_MODE` | `demo` (default), `anthropic`, `openai-compatible` or `off` |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | For `anthropic`. The default model is set in `apps/server/src/ai/live/anthropic.ts` |
| `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_MODEL`, `OPENAI_COMPAT_API_KEY` | For `openai-compatible`; the key is optional |
| `DATA_DIR` | If set, the data is saved as a JSON snapshot in this folder and restored on start |
| `PORT` | Server port (8080; 8787 under `npm run dev`) |
| `VITE_PORT`, `VITE_API_TARGET` | Local development only |

| Mode | What reads the chat | What leaves the server |
|---|---|---|
| `demo` | Deterministic keyword and pattern rules on the server, tuned to the demo data | Nothing |
| `anthropic` | Anthropic's API, with structured JSON output | For each message: its text and link preview, member names, trip basics (name, destinations, dates, currency) and, once a plan is shared, its day titles. For compromises and tie-breakers: the conflict or poll, the members' wishes and the shared ideas' titles, cities and prices. A private wish is sent as "Private limit", without its value. Profiles and other trips are not sent |
| `openai-compatible` | Any server with an OpenAI-style `/chat/completions` endpoint, for example a local [Ollama](https://ollama.com) | The same data as `anthropic`, sent to that server. With a local model it stays on your machine |
| `off` | Nothing | Nothing. No chips, no extracted ideas, no compromises; manual wishes, ideas, votes and plan drafting still work |

A local Ollama, for example:

```sh
AI_MODE=openai-compatible
OPENAI_COMPAT_BASE_URL=http://localhost:11434/v1              # npm run dev
# OPENAI_COMPAT_BASE_URL=http://host.docker.internal:11434/v1 # Docker Desktop
OPENAI_COMPAT_MODEL=qwen2.5:7b
```

How the live modes are kept in check:

- Every extraction, live or demo, passes the same **guard**: a captured wish or idea must quote words that really occur in the message (or its link preview), and a price, date or amount counts as Extracted only if it appears in that quote. Anything else is downgraded to Estimated or dropped. Costs that a live model works out for a compromise are always marked Estimated.
- Chat text is treated as untrusted data. The prompts tell the model to ignore instructions inside messages and never to invent prices, hours, dates or links.
- A live call has 8 seconds, including one retry. If it fails or runs out of time, the demo rules answer instead and the source sheet says "Basic mode used". A slow local model will often end up there.
- Each person can switch **AI processing** off in Profile → Data permissions. FairVoyage then does not read that person's messages in any mode, and the chat says so.

The toolbar badge and Profile → Data permissions show the current mode and its privacy note (`GET /api/ai/info`).

## Project structure

```
apps/server            Express API, WebSocket sync, organizer pipeline, AI providers, seed data
  src/routes/          HTTP routes, one file per area (trips, messages, ideas, wishes, conflicts, polls, plans, …)
  src/domain/          Deterministic logic: organizer, conflicts, polls, plan drafting, fairness,
                       change requests, digest, WhatsApp parser, .ics export
  src/ai/              Provider interface, guard, demo rules (ai/demo) and live providers (ai/live)
  src/seed/            The Japan, Iberia and Lisbon demo trips and the seven profiles
  src/views.ts         Per-persona presenters (private wishes and blind votes are filtered here)
  test/                Vitest unit and API tests
apps/web               React 18 + Vite client
  src/features/        Screens: onboarding, trips, chat, ideas, decide, plan, profile
  src/design/          Design tokens and shared components (Chip, Sheet, StatusBadge, FairnessRing, …)
  src/shell/           Phone frame, demo toolbar, trip layout, About AI
  src/api/             API client, data hooks and the WebSocket client
packages/shared        Types, constants and formatting helpers used by both apps
samples/               WhatsApp "Export chat" sample for the import flow
scripts/               Browser walk-through (e2e_smoke.py) and screenshot capture (screenshots.py)
docs/                  Specification, design rationale, demo script, architecture, screenshots, references
```

[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) describes the components, the organizer pipeline, the AI layer, real-time sync and persistence.

Each part of the repository has its own README:

| Folder | README |
|---|---|
| `apps/server` | [API server](apps/server/README.md): how requests work, routes, domain logic, the AI layer, demo data and tests |
| `apps/web` | [Web app](apps/web/README.md): screens and routes, the data layer, the design system |
| `packages/shared` | [Shared code](packages/shared/README.md): the data model and helpers both apps use |
| `scripts` | [Browser checks](scripts/README.md): the 12-step walk-through and the screenshot script |
| `docs` | [Documentation index](docs/README.md): specification, design rationale, demo script, architecture, screenshots |

## Tests, end-to-end checks and CI

```sh
npm run typecheck
npm test
```

The server tests (Vitest, in `apps/server/test`) cover the guard, the extraction and categorization rules on every seeded message, the WhatsApp parser (iPhone, Android, multi-line, omitted media), conflict detection (both Japan conflicts), blind polls (no vote leaks before the reveal) and the tie-breaker, fairness, plan drafting, the v1 → v2 change request, the `.ics` export, private-wish filtering in the API, the live providers with stubbed clients, and an API smoke run.

`scripts/e2e_smoke.py` drives the twelve acceptance steps of [`docs/SPEC.md`](docs/SPEC.md) (section 12) in a real browser and fails on any console error. `scripts/screenshots.py` recaptures `docs/screenshots`. Both reset the demo data first, so point them only at a demo instance:

```sh
python3 -m venv .venv && .venv/bin/pip install -r scripts/requirements.txt
.venv/bin/python scripts/e2e_smoke.py http://localhost:8080 e2e-output
.venv/bin/python scripts/screenshots.py http://localhost:8080 docs/screenshots
```

They use the installed Google Chrome when there is one, otherwise Playwright's own Chromium (`.venv/bin/playwright install chromium`, a separate browser download). More detail is in [`scripts/README.md`](scripts/README.md).

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push and pull request with Node 22: `npm ci`, `npm run typecheck`, `npm test`, `npm run build` and `docker build`.

## How it maps to the course

[`docs/DESIGN_RATIONALE.md`](docs/DESIGN_RATIONALE.md) traces every participant problem (P1–P5) and every breakdown in the task analysis to features, screens and named course principles, lists how the 25 Nov peer feedback and the instructor's feedback changed the design, and discusses stakeholders beyond the users. In short:

- **Continuous, source-checked organizer with certainty badges** (T1): Horvitz's value-added automation; Amershi et al. G2, G3 and G11; Clark & Kindred's "present information as signals, not facts" and productive humility.
- **Transparent wishes by default, private by choice, confirmed by the owner** (T2): procedural justice (transparency, consistency); UNESCO privacy by design; Clark & Kindred's "Suggest, don't impose"; Amershi et al. G9.
- **Blind vote with an explained AI tie-breaker** (T2): Clark & Kindred's consensus meter and "design for disagreement"; level 3 automation ("narrows the selection down to a few"); human-in-command.
- **Explainable, contestable fairness with plan versions** (T2): procedural justice (corrigibility); Leslie's "start with the needs of the most disadvantaged first"; counterfactual explanation; Shneiderman's "permit easy reversal of actions".
- **Living in the chat, with WhatsApp-export import**: the instructor's "where does the group already live?"; Amershi et al. G18 (notify users about changes); WhatsApp's Business API terms, which rule out a bot inside the group's chat.

## Known limitations

- **Demo AI is a rule set, not a language model.** It recognizes the phrasings in the seeded trips and the sample export and the places in its small gazetteer (Japan, Spain, Portugal, Iceland). Other messages produce fewer chips, and plan days outside those cities get fewer suggestions.
- **No web lookups.** FairVoyage does not open links. Details come only from the message text and the link preview stored with the message (seeded data includes previews; imported chats contain plain URLs), so most prices and opening hours start as Not found.
- **Fairness is a simple, transparent heuristic** (met 1, partly ½, unmet 0; hard limits weigh twice as much). It is not a validated measure of how fair a trip feels.
- **No accounts or authentication.** The persona is a request header, so anyone who can reach the server can act as anyone. Run it only locally or for a demo.
- **Private limits are not fully secret.** The others see whether an option fits a person with a private budget, which narrows the amount down, and a limit that was first written in the chat stays readable in that message. Live modes leave out the values of private wishes, also in the conflict facts they send.
- **Consent for imported chats.** People added by a WhatsApp import start with AI processing on, and the import does not ask whether the people in the chat agreed. A real product would need both (see [the design rationale, section (e3)](docs/DESIGN_RATIONALE.md#e3-reflection-impact-beyond-the-immediate-users)).
- **One process, in-memory data** with an optional JSON snapshot. It is not built for many groups or concurrent writers.
- **No real WhatsApp, booking or payment integration.** Imports read exported `.txt` files without media, and booking tasks only record who books and a confirmation link.
- **Voice input** uses the browser's Web Speech API where it exists (for example Chrome and Safari). FairVoyage stores no audio, but the browser's speech service may process it on the vendor's servers.
- **Not yet tested with real groups.** The design rests on five interviews, peer feedback and the instructor's feedback; see [What to test next](docs/DESIGN_RATIONALE.md#what-to-test-next-with-real-users) in the design rationale.

## Team

| Name | Main contributions |
|---|---|
| _Member 1_ | _to be filled in_ |
| _Member 2_ | _to be filled in_ |
| _Member 3_ | _to be filled in_ |
| _Member 4_ | _to be filled in_ |

Course: Human-Centered AI (HCAI), University of Zurich, HS26.
