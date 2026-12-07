# FairVoyage: build specification (focused prototype)

This file specifies the narrowed FairVoyage prototype aligned with the pre-trip task analysis and final report ("do one thing well": pre-trip idea organization and group decision-making only). Also see:

- `docs/reference/evidence-and-feedback.md`: user-research evidence and feedback behind each design choice.
- `docs/reference/course-principles.md`: course principles embodied in the design.

## 0. What we are building

FairVoyage helps a group of friends move from a messy group chat to an agreed pre-trip plan that everyone understands and accepts.

- **AI's job:** it reads the chat continuously, captures each person's wishes (budget, dates, pace, diet, must-dos), organizes shared links, reels and screenshots into categorized idea cards, detects conflicts, proposes at most three explained compromises (including a tie-breaker when a vote is split), and drafts a lightweight day-by-day plan with a qualitative per-person **Gets / Gives up** breakdown.
- **Humans' job:** confirm what the AI captured, choose among suggestions, request changes and approve plan versions, with Undo and version restore available throughout.

It is a mobile-first web app with a Node backend, real-time sync between browser tabs (so a demo can show several group members) and Docker packaging. It works fully offline in **Demo AI mode**, which uses deterministic rules and needs no API key. An optional **Live AI mode** calls an LLM.

### Non-goals (out of scope)

- Booking execution, booking task checklists ("who books what"), confirmation link tracking, or real payments.
- Calendar file export.
- External chat-file import or voice dictation.
- Numeric fairness percentages or rings (which create false precision); trade-offs are shown qualitatively per person instead.
- User accounts or authentication (demo personas instead).
- During-trip re-planning and post-trip expense splitting.

## 1. Product principles (apply everywhere)

1. **Lives where the group talks.** The chat is home. Ideas and wishes are captured *from* the chat, and decisions are posted back *into* it as messages with action buttons. Members who rarely open the other tabs still see what changed and can act with one tap.
2. **The AI suggests and people decide.**
   - Every AI-captured wish starts as **"Suggested from chat"** and needs its owner to tap **Confirm**, **Edit** or **Dismiss**.
   - Every AI suggestion has **Accept**, **Suggest another** and **Keep flagged**.
   - Ignoring a suggestion never accepts it.
3. **Show the why and the source.**
   - Every AI chip, card and suggestion can show where it came from (quoted message, link preview, profile) and why (category reason, fit per member, trade-off).
   - AI-generated content always carries a small "AI" sparkle badge.
4. **Honest uncertainty.**
   - Details are labelled **Extracted** (stated in the source), **Estimated** (inferred), **Not found** (left empty, with an "Add" button) or **Verified** (confirmed by a person).
   - The system never invents prices or opening hours.
   - It says "Couldn't read this screenshot" instead of guessing.
5. **Transparent by default, private by choice.**
   - Wishes are visible to the group by default.
   - Any wish can be switched to **Private**. Others then see "1 private limit" and only whether an option fits.
   - Budgets can also be shared openly (e.g., "max €400 all-in, happy to sleep in a hostel").
6. **Qualitative trade-offs, contestable plans.**
   - Plans show what each member **Gets** and **Gives up** in plain words, with no numeric percentage score.
   - Hard limits are never broken silently; a broken hard limit blocks approval until the affected person explicitly accepts it.
   - Anyone can request a change, creating a new plan version (`v1` → `v2`).
7. **Recoverable.** Every screen has Back. Accept, dismiss, vote and approve show an **Undo** toast for 6 s. Plan versions can be compared, restored or reopened.
8. **Low cognitive load.** Chips, icons and cards instead of paragraphs. At most 3 options at a time. Progressive disclosure: details live in bottom sheets.

## 2. Information architecture and routes

Mobile layout at 390×844, centred in a phone frame on desktop. On narrow viewports (under 500px) it goes full-screen without the frame.

**Demo toolbar.** On desktop, a slim toolbar sits *outside* the phone frame, at the top of the page:

- **Viewing as:** an avatar menu for Alex, Sarah, Ken, Mia and the other seeded members.
- **AI mode:** a badge, "Demo AI" or "Live AI · model".
- **Reset demo:** with a confirm step.
- **Demo actions:** a menu of helper actions listed per scenario in section 6.

**Bottom navigation** (product UI) has two tabs: **Trips** and **Profile**. On trip screens a top bar shows Back, the trip name, member avatars and a segmented control with four trip tabs: **Chat · Ideas · Decide · Plan**. A thin progress line under the tabs shows the trip's stage: Gathering → Sorting out → Planning → Agreed.

| Route | Screen |
|---|---|
| `/welcome` | 3-step onboarding (first run only; stored in localStorage `fv.onboarded`) |
| `/` → `/trips` | Trips list |
| `/trips/new` | New trip (name, destinations or blind vote, date window, members) |
| `/trips/:tripId/chat` | Group chat (Home tab) |
| `/trips/:tripId/ideas` | Ideas organizer |
| `/trips/:tripId/decide` | Wishes, votes and conflicts |
| `/trips/:tripId/decide/conflicts/:conflictId` | Conflict detail with up to 3 compromise options |
| `/trips/:tripId/decide/polls/:pollId` | Blind vote, reveal, and tie-breaker |
| `/trips/:tripId/plan` | Current plan: draft, voting or agreed summary |
| `/trips/:tripId/plan/v/:version` | A specific plan version |
| `/trips/:tripId/plan/compare/:from/:to` | Version comparison (`v1` vs. `v2`) |
| `/profile` | Profile |
| `/profile/permissions` | Data permissions |
| `/about-ai` | "How FairVoyage's AI works" (also opened as a sheet from AI badges) |

## 3. Screens and behaviour

### 3.1 Welcome / onboarding (`/welcome`)

Three steps with dots, Back, Next and Skip:

1. **"Plan in the chat you already use."** Drop links, budgets and dates into one group chat while FairVoyage keeps track of every wish and idea.
2. **"FairVoyage keeps track for you."** Wishes and ideas are picked up from the chat. You confirm what's right (`"Suggested from chat · $150/night max"`).
3. **"Fair options, everyone agrees."** At most 3 options, each with its trade-offs. Nothing is final until the group approves.

Then a persona and consent card ("FairVoyage can read your trip chats and the links you share. You can change this anytime in Profile → Data permissions.") with **Get started** and **Review permissions**.

### 3.2 Trips list (`/trips`)

- Search field, trip cards with unread counts and status chips (`"2 to sort out"`, `"Vote open"`, `"Plan v2 · Voting"`, `"All agreed"`), and a **New trip** button.
- Tapping a card opens the trip's **Chat**.

### 3.3 New trip (`/trips/new`)

- Group name, destinations chip input (or **Let the group vote** toggle, which creates a blind destination poll), date window, and members picker (seeded contacts plus custom names).
- Primary button: **Create trip & open chat**.

### 3.4 Chat (`/trips/:tripId/chat`)

- **Pinned trip banner** under the tabs (`"6 wishes · 2 to sort out · No plan yet"`), jumping to Decide or Plan.
- **Catch-up card:** `"Since you were here: 5 messages · 3 new ideas · 1 wish to confirm · 1 new conflict"`, with deep links and **Mark read**.
- **Messages & AI chips:** wish and idea chips appear under messages. Suggested wishes show a dotted outline; tapping opens a bottom sheet with the exact source quote, certainty badge, owner, visibility, and **Confirm / Edit / Dismiss** (author only; others see `"Waiting for {Owner} to confirm"`).
- **AI messages** from FairVoyage announce conflicts, votes, plan drafts and approvals with one-tap action buttons.
- **Composer:** text input and send button.

### 3.5 Ideas organizer (`/trips/:tripId/ideas`)

- **Sync status row** with **Sync now** (idempotent).
- **Group-by toggle:** **Category** (`Stays · Food · Sights · Activities · Transport · Other`) or **City / area**.
- **Idea cards:** category icon, title, city/area, sharer credit, up to three detail rows with certainty badges (`Extracted`, `Estimated`, `Not found`, `Verified`), thumbs-up votes, status chip (`Shortlisted`, `Maybe`, `Dropped`), and external source links (`Booking.com`, `Maps`, `Website`, `Tickets`).
- **Detail sheet:** `"Why it's here"` category reason, quoted source message, inline `Add` / `Confirm` / `Edit` controls with Undo, dietary warnings, and category override.
- **Unreadable screenshot card:** `"Couldn't read this screenshot"` with **Add details manually** and **Skip**.

### 3.6 Decide (`/trips/:tripId/decide`)

- **Wishes per member:** visible by default, with lock icons for hard limits, history icons for profile-remembered wishes, dotted outlines for unconfirmed suggestions, and an opt-in **Private** toggle (`"1 private limit"` to others).
- **Blind votes & tie-breaker (`/decide/polls/:pollId`):** votes stay hidden on the server until everyone has voted. A tie triggers up to 3 explained AI compromises with per-member fit, estimated cost (`Estimated`), `"Why this works"`, and trade-off; a majority pick in the open second round decides.
- **Conflicts (`/decide/conflicts/:id`):** two fact tiles and a carousel of at most 3 compromise cards at a time (up to 5 total via **Suggest another**), each showing line items, per-member fit, `"Why"`, and `"Trade-off"`, with **Accept & update plan** (plus Undo) and **Keep flagged**.

### 3.7 Plan (`/trips/:tripId/plan`)

- **Draft & voting views:** header, qualitative **What each person gets & gives up** breakdown per member (expandable rows showing met wishes vs. trade-offs, plus hard-limit protection), day-by-day itinerary with day lock toggles, and **Share vN with the group**.
- **Change requests & comparison (`/plan/compare/:from/:to`):** triggered from Plan or directly from chat (e.g. `"Friday with Nara and Fushimi Inari feels rushed for me"`). Shows `Before` / `After` day tabs with `Eased`, `Moved`, `Added`, `Dropped` badges, explained dropped items, qualitative per-member trade-off shifts, **Send v2 for a vote**, and **Restore previous version**.
- **Group approval & agreed plan:** each member chooses **Approve**, **I can live with it**, or **Request a change** (with **Undo my response**). Once everyone agrees, the lightweight agreed summary shows **What each person gets & gives up**, day-by-day schedule with external reference links, version switcher, and **Reopen as new draft**.

### 3.8 Profile (`/profile`) and data permissions (`/profile/permissions`)

- **Profile:** name, home airport, preferred stay styles, pace, interests, diet, typical budget, and `"Use in every trip organizer"` toggle.
- **Data permissions:** **Group chat** and **AI processing** switches, plus **Download my data** and **Delete my data from this trip**.
- **About AI (`/about-ai`):** plain-language overview of what FairVoyage's AI does and does not do, active mode, certainty badges, and how to override or turn it off.

## 4. Tech stack and repository layout

- **Runtime:** Node 22 (`node:22-alpine` in Docker), npm workspaces, strict TypeScript across `packages/shared`, `apps/server`, and `apps/web`.
- **Server (`apps/server`):** Express 4, `ws` WebSockets, `zod` validation, `tsup` build, `vitest` test suite.
- **Web (`apps/web`):** React 18, React Router 6, Vite 5, CSS Modules + design tokens, `lucide-react`, `@fontsource/plus-jakarta-sans`.

## 5. Seeded demo scenarios (`apps/server/src/seed/*`)

1. **Japan Trip (`japan`):** Alex, Sarah, Ken, Mia (Tokyo & Kyoto, Jun 14–19, 2027). Demonstrates chat catch-up, author-confirmed `"Suggested from chat"` wishes, certainty badges, unreadable screenshot (`IMG_2041.jpg`), `Budget vs. Ryokan` and `Pace vs. Nara day` conflicts, `v1` → `v2` change request, qualitative **Gets / Gives up** trade-offs, and group approval.
2. **Summer in Iberia (`iberia`):** Alex, Priya, Tom, Jonas (Jul 10–16, 2027). Demonstrates open tight-budget constraints (`€400 all-in`), blind voting (`Spain or Portugal?`), and the 3-option AI tie-breaker.
3. **Lisbon in May (`lisbon`):** Alex, Sarah, Mia (May 7–9, 2027). Demonstrates an already agreed plan (`v2`) with version history (`v1` → `v2`) and qualitative per-person trade-offs.

## 6. HTTP API (`/api`, persona in `x-member-id`)

| Method & path | Purpose |
|---|---|
| `GET /health`, `GET /members`, `GET /ai/info` | Health check, members list, AI mode & privacy note |
| `GET`/`PATCH /profile`, `GET /profile/export`, `DELETE /profile/trip-data/:tripId` | Profile, permissions, JSON export, per-trip wish deletion |
| `GET`/`POST /trips`, `GET /trips/:id`, `POST /trips/:id/read` | List/create trips, load persona-filtered trip bundle, mark read |
| `POST /trips/:id/messages`, `POST /trips/:id/sync` | Send chat message, re-run idempotent organizer |
| `POST /trips/:id/wishes`, `PATCH /trips/:id/wishes/:wid` | Add or owner-update/confirm/dismiss wish |
| `POST /trips/:id/ideas`, `PATCH`/`DELETE /trips/:id/ideas/:iid`, `POST /trips/:id/ideas/:iid/{vote,undo}` | Manage ideas, details, votes, undo |
| `POST /trips/:id/conflicts/:cid/{more,resolve,flag,unflag,undo}` | Manage conflict compromises and resolutions |
| `POST /trips/:id/polls`, `POST /trips/:id/polls/:pid/{vote,pick}` | Create blind vote, cast vote, pick tie-breaker compromise |
| `POST /trips/:id/plans`, `POST /trips/:id/plans/:v/{share,lock,change,respond,accept,restore}`, `GET /trips/:id/plans/compare/:from/:to` | Draft, share, lock day, request change, approve, restore, compare plan versions |
| `POST /admin/reset`, `GET /demo/:tripId/actions`, `POST /demo/:tripId/:action` | Demo reset and scripted multi-member actions |
