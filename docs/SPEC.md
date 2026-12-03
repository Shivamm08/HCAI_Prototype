# FairVoyage: build specification (final prototype)

This file is the single source of truth for building the FairVoyage working prototype. Read the whole file before writing code. Also read:

- `docs/reference/evidence-and-feedback.md`: why each feature exists (interviews, instructor feedback, peer feedback, the team's PRD).
- `docs/reference/course-principles.md`: the design principles we must embody and later cite.
- `docs/reference/fairvoyage-v1-screens/*.png`: the team's visual design. Match its look and feel.

## 0. What we are building

FairVoyage helps a group of friends get from a messy group chat to a fair trip plan that everyone has agreed to.

- **AI's job:** it reads the chat continuously, captures each person's wishes (budget, dates, pace, diet, must-dos), organizes shared links, reels and screenshots into categorized idea cards, detects conflicts, proposes at most three explained compromises (including a tie-breaker when a vote is split), and drafts a day-by-day plan with a transparent fairness breakdown.
- **Humans' job:** confirm what the AI captured, choose among suggestions, change and approve plan versions, and can always go back or undo.

It is a mobile-first web app with a Node backend, real-time sync between browser tabs (so a demo can show several group members) and Docker packaging. It must work fully offline in **Demo AI mode**, which uses deterministic rules and needs no API key. An optional **Live AI mode** calls an LLM.

It must be polished enough to screenshot for the final report and to demo live in an oral exam.

### Non-goals

- Real payments or bookings.
- Real WhatsApp integration (we import WhatsApp's own "Export chat" `.txt` files instead).
- User accounts or authentication (demo personas instead).
- During-trip re-planning and expense splitting (out of scope in our task analysis).

## 1. Product principles (apply everywhere)

1. **Lives where the group talks.** The chat is home. Ideas and wishes are captured *from* the chat, and decisions are posted back *into* it as messages with action buttons. Members who never open the other tabs still see what changed and can act with one tap.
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
   - Wishes are visible to the group by default, as the peer feedback and the PRD ask.
   - Any wish can be switched to **Private**. Others then see "1 private limit" and only whether an option fits.
   - Budgets can be shared openly, which matches the peer-feedback example: "I'm broke, I'll take a hostel".
6. **Fair, explainable, contestable.**
   - Plans show each member's score, what they get and what they give up, plus a plain-language "How is this calculated?".
   - Hard limits are never broken silently.
   - Anyone can request a change, and that creates a new plan version.
7. **Recoverable.** Every screen has Back. Accept, dismiss, vote and approve show an **Undo** toast for 6 s. Plan versions can be compared and restored.
8. **Low cognitive load.** Chips, icons and cards instead of paragraphs. At most 3 options at a time. Progressive disclosure: details live in bottom sheets. Nothing is repeated across steps.

## 2. Information architecture and routes

Mobile layout at 390×844, centred in a "phone" frame on desktop. On narrow viewports (under 500px) it goes full-screen without the frame.

**Demo toolbar.** On desktop, a slim toolbar sits *outside* the phone frame, at the top of the page:

- **Viewing as:** an avatar menu for Alex, Sarah, Ken, Mia and the other seeded members.
- **AI mode:** a badge, "Demo AI" or "Live AI · model".
- **Reset demo:** with a confirm step.
- **Demo actions:** a menu of helper actions listed per scenario in section 6.

The toolbar is not part of the product UI, so it is hidden in screenshots taken at 390px.

**Bottom navigation** (product UI) has two tabs: **Trips** and **Profile**. On trip screens a top bar shows Back, the trip name, member avatars and a segmented control with four trip tabs.

Routes (React Router):

| Route | Screen |
|---|---|
| `/welcome` | 3-step onboarding (first run only; stored in localStorage `fv.onboarded`) |
| `/` → `/trips` | Trips list (chat list) |
| `/trips/new` | New trip, three ways to start: blank group chat, import a WhatsApp chat export, paste messages |
| `/trips/:tripId/chat` | Group chat |
| `/trips/:tripId/ideas` | Ideas organizer |
| `/trips/:tripId/decide` | Wishes, votes and conflicts |
| `/trips/:tripId/decide/conflicts/:conflictId` | Conflict detail with suggestions |
| `/trips/:tripId/decide/polls/:pollId` | Vote, then reveal, then tie-breaker |
| `/trips/:tripId/plan` | Current plan: draft, voting or final, depending on status |
| `/trips/:tripId/plan/v/:version` | A specific plan version |
| `/trips/:tripId/plan/compare/:from/:to` | Version diff |
| `/profile` | Profile |
| `/profile/permissions` | Data permissions |
| `/about-ai` | "How FairVoyage's AI works" (also opened as a sheet from AI badges) |

The four trip tabs are **Chat · Ideas · Decide · Plan**. A thin progress line under the tabs shows the trip's stage: Gathering → Sorting out → Planning → Agreed. The stage comes from `trip.stage`. This is the "4-step flow" of the PRD, made non-linear: users can jump between tabs, and every tab works on its own.

## 3. Screens and behaviour

### 3.1 Welcome / onboarding (`/welcome`)

Three swipeable steps with dots, Back and Next, plus "Skip":

1. **"Plan in the chat you already use."** Start a trip chat in FairVoyage, or import your WhatsApp group chat.
2. **"FairVoyage keeps track for you."** Wishes and ideas are picked up from the chat. You confirm what's right. It shows example chips: "Suggested from chat · $150/night max".
3. **"Fair options, everyone agrees."** At most 3 options, each with its trade-offs. Nothing is final until the group approves.

Then: "You'll be **Alex** in this demo" (avatar), plus a short consent card: "FairVoyage can read your trip chats and the links you share. You can change this anytime in Profile → Data permissions." Buttons: **Get started** and **Review permissions**.

A Welcome-back home (the team's screen 01) is shown at `/trips` as a header greeting, "Welcome, Alex", with "Continue Japan Trip" as a shortcut card.

### 3.2 Trips list (`/trips`)

- Search field.
- Trip cards with:
  - colour initial, name, last message preview and time;
  - an unread count;
  - status chips: "2 to sort out", "Vote open", "Plan v2 · 91% fair", "All agreed" or "Gathering wishes".
- A "+" button that goes to New trip.
- The footer note from the design: "Every trip has its own organizer and plan. They share one FairVoyage profile, so it remembers each friend's travel style."
- Tapping a card opens the trip's **Chat**.

### 3.3 New trip (`/trips/new`)

**Fields:**

- group name;
- destinations as a chip input, which may be left **"Undecided"** (that creates a destination vote);
- a date window (from and to);
- members (seeded contacts plus "Add name");
- "Start from": **Blank chat** | **Import WhatsApp chat (.txt)** | **Paste messages**.

**Import flow:**

- File picker, or a **"Use sample export"** button that loads `samples/whatsapp-sample-export.txt` through the API.
- Parse the file. Show "We found 38 messages from 4 people".
- Map each export name to a member (dropdowns; unknown names become new members).
- **Import & organize** then shows progress, followed by the result: "Organized 38 messages: 9 ideas, 7 wishes waiting for confirmation."
- Supported formats:
  - iOS: `[14.06.27, 10:12:33] Name: text`, also with `/` separators and 4-digit years;
  - Android: `14/06/2027, 10:12 - Name: text`;
  - multi-line messages;
  - system lines such as "Messages and calls are end-to-end encrypted" are skipped;
  - `<Media omitted>` and `image omitted` become an unreadable-attachment idea.

Primary button: **Create trip & open chat**.

### 3.4 Chat (`/trips/:tripId/chat`)

Matches the team's screens 04 and 11.

**Header:** Back, trip name, member names, avatars and the trip tabs.

**Pinned trip banner** under the tabs: "6 wishes · 2 to sort out · No plan yet". Tapping it opens Decide (or Plan when a plan exists). This covers the PRD's "trip banner jumps into planner".

**Catch-up card.** If there is activity since the persona's last visit, show at the top of the viewport: "Since you were here: 5 messages · 3 new ideas · 1 wish to confirm · 1 new conflict". Each item is a link (to the first new message, Ideas filtered to new, Decide → your wishes, the conflict). There is also a **Mark as read** control. This answers the peer feedback "you have to scroll up every time".

**Messages:**

- Bubbles in the design's style (own messages right, in indigo; others left, white, with name and avatar).
- Link messages show a link-preview card: site, title and price text if known.
- Under a message, **AI chips** for each captured wish or idea, for example "+ $150/night max" or "+ Kyoto Ryokan".
  - A chip whose owner is the current persona and whose status is `suggested` shows a dotted outline and a tiny "Confirm?".
  - Tapping a chip opens a **bottom sheet**:
    - the quoted source sentence, with the matched words highlighted;
    - what was captured (type, value, hard/soft);
    - a certainty badge;
    - the owner;
    - visibility (Group or Private);
    - buttons **Confirm / Edit / Dismiss** (owner only; other members see "Waiting for Mia to confirm");
    - an "Open in Decide" link.
  - Idea chips open the idea in Ideas.

**AI messages** from "FairVoyage" have a sparkle avatar and can carry an action button. Examples: "Ken asked to ease Friday. I drafted v2: Nara stays, Fushimi Inari moves to Saturday. [Review v2]". When the AI detects new conflicts: "2 things to sort out [Work it out together]".

**Composer:** text field, **mic button** and send.

- The mic uses the Web Speech API (`webkitSpeechRecognition` / `SpeechRecognition`) when available. It shows "Listening…" and live interim text *in the text field*; the user can edit it before sending. Nothing is sent automatically and no audio is stored. If the API is unavailable, the mic button shows a tooltip and sheet: "Voice input isn't supported in this browser. Type instead."
- Rationale: voice becomes persistent, editable text (the instructor's point that voice is transient).

**After a message is sent:**

- The server runs the organizer pipeline (section 7.1) and broadcasts the update.
- Chips appear under the message within about 1 s, with a subtle "FairVoyage is reading…" shimmer.
- Messages from other personas (other tabs, or the demo actions) appear live through the WebSocket.

**Sheet: "What FairVoyage picked up".** The tail of the chat shows a summary pill: "+ 6 wishes noted · 2 to sort out" (design screen 04). It opens a sheet that lists the captured wishes grouped by person.

### 3.5 Ideas organizer (`/trips/:tripId/ideas`)

This answers peer feedback P1: "not clear how it categorizes", "one-time operation", "add link to other web".

**Sync status row:** "Up to date · checked 10:12 · organizes new messages automatically". A **Sync now** button re-runs the organizer on all messages; it is idempotent and shows "No new ideas" or "+2 new ideas". After an import it shows "Imported from WhatsApp export".

**Group-by toggle:**

- **Category:** Stays · Food · Sights · Activities · Transport · Other.
- **City / area:** clusters by city, then area, following P1's "clusters, don't zig-zag".

**Category filter chips** with counts.

**Idea card** (compact):

- category icon tile, title, city/area;
- the person who shared it (avatar, "Sarah · 2h ago");
- up to three detail rows (price, hours, location), each with a status badge (Extracted / Estimated / Not found / Verified);
- a "New" dot if added since the last visit;
- votes, as a thumbs-up count with avatars, and a toggle for the current persona;
- a status chip: Shortlisted / Maybe / Dropped;
- an **Open ↗** external link button, or several: Booking.com / Maps / Website / Tickets.

**Expanded card** (tap; bottom sheet):

- **"Why it's here":** the category reason, for example "Stay · booking.com link and the word 'ryokan'". Includes a **Change category** control.
- **Source:** the quoted message, with "Jump to message".
- **Each detail:** its source sentence highlighted. Not-found details show **Add** (inline edit). Estimated details show **Confirm** or **Edit**.
- **Edit fields** inline, with **Save**, then an **Undo** toast.
- **Warnings**, for example "Ichiran: pork broth. May not suit Mia's vegetarian diet. Check the menu." These are AI warnings with a source. If unknown, say "not known".
- Shortlist / Maybe / Drop.

**Unreadable item card:** "Couldn't read this screenshot (IMG_2041.jpg from Mia)" with **Add manually** and **Skip**. It never invents data.

**Add idea** (+): paste a link or type a name. It runs the same extraction.

**Empty state:** "Share links, reels or screenshots in the chat. FairVoyage sorts them here."

### 3.6 Decide (`/trips/:tripId/decide`)

Three sections on one scrolling page, with sticky section chips: **Wishes · Votes · To sort out (n)**.

**Wishes, per member.** This matches design screen 06's "Wishes" list, but is transparent.

- **Each member row:** avatar, name, "(you)", and the wish chips.
- **Hard limit:** lock icon and amber style.
- **Remembered from profile:** history icon.
- **Suggested, not yet confirmed:** dotted style plus "awaiting Mia".
- **Private:** the eye-slash chip "1 private limit"; its value is visible only to the owner.
- **Edit**, for your own row, opens a sheet to add, edit, remove, change hard/soft or toggle Group/Private.
- **Legend:** lock = hard limit, history = remembered from past trips, dotted = suggested from chat.
- **Fairness note:** "Everyone's wishes count equally. Hard limits are never broken without the person agreeing."

**Votes (polls):**

- Cards: "Spain or Portugal?" · "3 of 4 voted · results hidden until everyone votes".
- A blind vote reflects P1's wish. Results are revealed when everyone has voted, which keeps the decision transparent.
- Detail page `/decide/polls/:pollId`, in four states:
  1. **Vote (blind):** big option cards (label, description, link to ideas for that option). Each member's status is shown as "voted" or "waiting", without revealing the choice.
  2. **Revealed:** a bar for each option, with the voters' avatars.
  3. **Tie:** "It's a tie, 2–2." Then the **AI tie-breaker**: 2–3 compromise cards, using the same card component as conflict suggestions (section 3.7), each with a per-member fit row, an estimated cost per person (badge "Estimated"), "Why this works" and a trade-off. Members pick a compromise in a quick second round (not blind). The trip creator can **Confirm choice** once a majority picks one, or everyone can hit "Back to options". **Undo** is available.
  4. **Decided:** the result chip. The trip destinations update and conflicts are re-checked.
- New poll button: "Ask the group" (question plus 2–4 options, blind toggle on by default).

**To sort out (conflicts).** Matches design screens 05, 07 and 08.

- Conflict rows: orange dot, title ("Budget vs. Ryokan") and members ("Alex · Sarah").
- Conflict detail page `/decide/conflicts/:id`:
  - progress "1 of 2";
  - a members line;
  - the title;
  - two fact tiles ("$220 · Sarah's Ryokan", "$150 · Your max / night"; labels are persona-relative: "Alex's max" when someone else is viewing);
  - a **suggestion carousel** "Suggestion 1 of 3" with dots and swipe/arrow;
  - **Suggestion card:**
    - title ("Split the stay");
    - line items (label / value);
    - a total row ("Average · $145") with fit chip(s) ("Fits both");
    - a per-member fit row (avatars with fits / partly / doesn't fit, shown as icon plus colour plus text);
    - "Why": one sentence;
    - "Trade-off: Sarah gets a mid-range ryokan, not Gion" (amber text);
    - external links, where relevant.
  - **Actions:**
    - **Accept & update plan:** resolves the conflict; toast "Plan updated · Undo"; then "Next conflict".
    - **Suggest another:** asks the AI for the next suggestion, up to 5 total; after that: "No more options. Edit a wish or keep it flagged."
    - **Keep flagged:** "Still flagged. The group gets a reminder before the plan is final." Shows **Unflag**.
  - When all conflicts are resolved, the banner reads: "All sorted. Draft the plan?" with the button **Draft plan v1**, which goes to Plan.

### 3.7 Plan (`/trips/:tripId/plan`)

Matches design screens 09, 10 and 12–14.

**No plan yet.** Empty state: "Sort out N things first", or **Draft plan v1** if there are no open conflicts. Users can also draft with open conflicts; those stay flagged in the plan.

**Draft view (v1):**

- **Header:** "Plan v1 · Draft", a title ("Balanced Split-Stay") and the dates.
- **Fairness ring.** Shows the group score, labelled "≈ 90% group fairness" (approximate, not false precision).
- **Lowest-member callout.** "Lowest: Ken 85%". Following the principle "start with the most disadvantaged".
- **"How is this calculated?"** opens a sheet with the formula in plain language (section 7.4) and each member's wishes marked met, partly met or not met.
- **Member rows.** Name, bar, %. Tapping one expands it to "Gets: …" (green) and "Gives up: …" (amber).
- **Itinerary.** A day list (DOW, date, title, city dot). Each day has a **lock** toggle: "Lock a day to keep it as is in future versions."
- **Tapping a day** opens a day sheet with its items:
  - time, kind icon, title, sub-line;
  - links such as Booking.com, Maps and Tickets;
  - "solved by" chips, for example "✓ Budget vs. Ryokan".
- **Actions:** **Share v1 with the group**. This posts an AI message in the chat, "Alex shared Plan v1 · Balanced Split-Stay · 90% fair [Open plan]", and sets the status to `voting`.

**Change requests:**

- **From Plan:** "Request a change" opens a text field.
- **From the chat:** any message the AI classifies as a change request on the current shared plan, for example "Friday with Nara and Fushimi Inari feels rushed for me".
- **What happens:**
  - The AI drafts v(n+1) with the deterministic engine and posts in the chat: "Ken asked to ease Friday. I drafted v2: … [Review v2]".
  - The diff view `/plan/compare/1/2` shows v1·Before / v2·After tabs, the changed days with badges (Eased, Moved, Added, Dropped) and "Group fairness 90% → 91%".
  - Member deltas are shown as chips: "Ken +10 · Sarah −5 · Alex, Mia same".
  - A dropped item is explained: "Kiyomizu-dera is dropped to free up Saturday."
  - Actions: **Send v2 for a vote**, or **Edit again**, which brings back the request text.
  - Older versions remain viewable and restorable ("Restore v1" creates v3 as a copy of v1).

**Approval** (`status: voting`):

- "Ready to approve?" and "3 of 4 approved".
- Member rows show Approved / Can live with it / Requested a change / Waiting.
- Buttons for the current persona: **Approve vN**, **I can live with it**, **Request a change**. After responding: **Undo my response**.
- When all members have approved or can live with it, the plan becomes `approved`, the trip stage becomes `agreed`, and the AI posts in the chat: "Everyone agreed on v2 🎉 [Open final plan]".

**Final plan** (`status: approved`; design screen 14):

- **Header:** "Your schedule" with the chip "✓ v2 · 91% fair", "Confirmed by all 4 · 2 conflicts solved", a horizontal **day picker**, and the items for the selected day.
- **Items:**
  - time, kind label (Transit / Stay / Food / Sight / Activity / Free time), title and sub-line;
  - link buttons (↗);
  - "solved by" chips;
  - participants, when not everyone joins ("Ken: free afternoon", "Jonas: hostel");
  - for stays and transit only, a **Booking task**: "Who books?" (assignee picker), a status (To book / Booked ✓) and an optional confirmation link field. This links confirmations to the plan (P1) and divides bookings (P5).
- **Export calendar (.ics)** downloads `GET /api/trips/:id/plans/:version/ics`.
- **Reopen**, which creates a new draft version from the final plan.

### 3.8 Profile (`/profile`) and data permissions (`/profile/permissions`)

Matches design screens 15 and 16.

**Profile:**

- Name and home airport. No gender field (data minimization).
- **Travel style:**
  - "Where I like to stay" chips (Boutique, Business hotel, Hostel, Resort, Ryokan, Apartment), multi-select;
  - Pace segmented control (Relaxed / Balanced / Packed);
  - interests (chips);
  - diet (None / Vegetarian / Vegan / Halal / Kosher / Other);
  - typical budget (amount, currency, per night or per trip).
- **"What FairVoyage remembers":** budget, learned from (profile plus N trips) and a **Use in every trip organizer** toggle. When on, profile wishes appear in new trips as "remembered" wishes, which still need confirmation per trip.

**Data permissions:**

- Group chat: messages and shared links.
- Calendar: your free dates only.
- Booking & Maps: open links you share.
- **AI processing:** "Demo AI: rules on this device / Live AI: sends trip chat text to {provider}. Off = no AI." When off, chips and suggestions are disabled and the UI says so.
- **Download my data** (a JSON of this persona's wishes, messages and votes).
- **Delete my data from this trip** (removes the persona's wishes; asks first).

**About AI** (`/about-ai`): what the AI does and doesn't do, the current mode, its limits ("can be wrong; prices are estimates; always check before booking"), the certainty badges, and how to correct it. Linked from every AI badge.

## 4. Visual design system (match `docs/reference/fairvoyage-v1-screens`)

**Font:** "Plus Jakarta Sans", bundled with `@fontsource/plus-jakarta-sans` (weights 400, 500, 600, 700, 800). No external font requests.

**Tokens** (CSS custom properties in `apps/web/src/design/tokens.css`):

```
--fv-ink: #1D1D1F;          --fv-ink-2: #48484C;      --fv-ink-3: #6E6E73;    --fv-ink-4: #8A8A8F;
--fv-bg: #F5F5F7;           --fv-bg-2: #EFEFF2;       --fv-card: #FFFFFF;     --fv-inset: #F7F7F9;
--fv-line: #E8E8ED;         --fv-line-2: #DCDCE2;     --fv-line-3: #C7C7CC;
--fv-primary: #5B67CA;      --fv-primary-press: #4F5BBF; --fv-primary-ink: #3E4AA3;
--fv-primary-tint: #E4E7F8; --fv-primary-tint-2: #ECEEFA; --fv-primary-soft: #8E96D8;
--fv-green-ink: #2F6A4B;    --fv-green: #3B7356;      --fv-green-tint: #E1F0E7; --fv-green-tint-2: #EAF4EE; --fv-green-soft: #7FB89A;
--fv-amber-ink: #8F531B;    --fv-amber: #B5703A;      --fv-amber-tint: #FBEFE3; --fv-amber-dot: #E9A66C;
--fv-rose-ink: #97384F;     --fv-rose-tint: #F7E3E8;  --fv-rose-soft: #C98A9A;
--fv-sand-ink: #77561A;     --fv-sand-tint: #F3ECDD;
--fv-radius-card: 20px; --fv-radius-tile: 16px; --fv-radius-chip: 999px; --fv-radius-sm: 12px;
--fv-shadow-1: 0 1px 4px rgba(29,29,31,.12); --fv-shadow-2: 0 4px 16px rgba(29,29,31,.08);
```

**Member colours** cycle through indigo, rose, green, sand, plus extra pairs (teal `#E0F2F1` / `#1F6F6A`, violet `#EEE6F8` / `#5E3E8F`).

**Type scale:**

- Page titles 32px / 800 / −0.025em.
- Section titles 26px / 800.
- Card titles 17px / 700.
- Body 15–16px / 500.
- Meta 13–13.5px / 500, colour `--fv-ink-3`.
- Labels 12px / 700, uppercase, tracking 0.04em, colour `--fv-ink-3` (for "GROUP NAME"-style labels).

**Components** (in `apps/web/src/design/components/`; reuse them everywhere):

- `Button`: variants primary, secondary (tint), ghost, danger; size lg is 56px tall with radius 18. Every button has a visible label.
- `Chip`: variants neutral, primary, amber (hard limit), green (fits), dashed (suggested), private (eye-slash); optional leading icon; optional onClick.
- `Card`, `InsetRow`, `Avatar` (initial plus member colour; sizes 24/32/40) and `AvatarStack`.
- `Tabs` (segmented control, as in the design's Chat / Organizer / Plan); `TopBar` (back, title, sub, right slot); `BottomNav`.
- `Sheet` (bottom sheet with grabber, focus trap, Esc to close) and `Toast` (with an action, used for Undo).
- `StatusBadge` (Extracted / Estimated / Not found / Verified, each with an icon and text, never colour alone) and `AIBadge` (sparkle plus "AI", which opens About AI).
- `FitRow` (per-member fit icons: check, half, x), `FairnessRing` (SVG ring), `ProgressLine` (trip stage), `ExternalLinkButton` (↗, `target=_blank`, `rel=noopener noreferrer`).
- `EmptyState`, `SectionHeader`, `Skeleton` / `Shimmer`.

**Icons:** `lucide-react`.

**Motion:** subtle 150–200 ms transitions; respect `prefers-reduced-motion`.

**Accessibility:**

- tap targets of at least 44px;
- `:focus-visible` rings;
- semantic buttons and links;
- `aria-label` on icon buttons;
- WCAG AA contrast;
- status always shown as icon or text in addition to colour;
- sheets are dialogs with focus management;
- live regions for "FairVoyage is reading…" and toasts.

## 5. Tech stack and repository layout

- **Runtime:** Node 22 (Docker `node:22-alpine`). Local development also works on newer Node versions.
- **npm workspaces** (root `package.json`, `"workspaces": ["apps/*", "packages/*"]`). Use npm only.
- **Language:** TypeScript (`strict: true`) everywhere.
- **Server** (`apps/server`): Express 4, `ws` for WebSockets and `zod` for validation.
  - Dev: `tsx watch`. Build: `tsup` bundling to `dist/index.js`. Production dependencies stay external and are installed in the runtime image.
  - Unit tests: `vitest`.
- **Web** (`apps/web`): React 18, React Router 6, Vite 5, TypeScript, CSS Modules plus global tokens, `lucide-react`, `@fontsource/plus-jakarta-sans`.
  - No UI framework and no Tailwind.
  - Data fetching uses a small custom hook layer with no extra library: `useTrips()`, `useTrip(id)`, `useProfile()`. They refetch on WebSocket events.
- **Shared** (`packages/shared`, package name `@fairvoyage/shared`): types, constants and pure helpers (date formatting, currency formatting, ids).
  - Consumed as TypeScript source: `"main": "src/index.ts"`, `"types": "src/index.ts"`. Vite and tsup compile it.

```
Final_Prototype/
  package.json  package-lock.json  tsconfig.base.json  .nvmrc(22)  .gitignore  .dockerignore  .env.example
  Dockerfile  docker-compose.yml  README.md
  .github/workflows/ci.yml
  packages/shared/src/{index.ts,types.ts,constants.ts,format.ts}
  apps/server/
    src/index.ts                 # express app: /api, /ws, static web/dist in production, SPA fallback
    src/config.ts                # env parsing (PORT, AI_MODE, keys, DATA_DIR, WEB_DIST)
    src/store.ts                 # in-memory store, getters/mutators, snapshot persistence, reset()
    src/realtime.ts              # ws server, broadcast(tripId, reason)
    src/persona.ts               # reads x-member-id header (default 'alex'); validates member exists
    src/seed/{index.ts,profiles.ts,japan.ts,iberia.ts,lisbon.ts}
    src/routes/{trips.ts,messages.ts,ideas.ts,wishes.ts,conflicts.ts,polls.ts,plans.ts,profile.ts,admin.ts,ai.ts,demo.ts}
    src/domain/{organizer.ts,ideas.ts,wishes.ts,conflicts.ts,polls.ts,plan.ts,fairness.ts,changeRequest.ts,digest.ts,whatsapp.ts,ics.ts,activity.ts}
    src/ai/{types.ts,index.ts,guard.ts}
    src/ai/demo/{index.ts,extract.ts,categorize.ts,suggest.ts,tiebreak.ts,gazetteer.ts,templates.ts}
    src/ai/live/{anthropic.ts,openaiCompatible.ts,prompts.ts,schemas.ts}
    test/*.test.ts
  apps/web/
    index.html  vite.config.ts
    src/main.tsx  src/App.tsx  src/routes.tsx
    src/api/{client.ts,hooks.ts,realtime.ts}
    src/state/persona.tsx        # current persona (localStorage fv.persona), header injection
    src/design/{tokens.css,global.css}  src/design/components/*.tsx(+ .module.css)
    src/shell/{PhoneFrame.tsx,DemoToolbar.tsx,TripLayout.tsx,AppLayout.tsx}
    src/features/onboarding/*  src/features/trips/*  src/features/chat/*  src/features/ideas/*
    src/features/decide/*  src/features/plan/*  src/features/profile/*
  samples/whatsapp-sample-export.txt
  scripts/{e2e_smoke.py,screenshots.py}   # Python + Playwright, using the system Chrome (channel="chrome")
  docs/{SPEC.md,DESIGN_RATIONALE.md,DEMO_SCRIPT.md,ARCHITECTURE.md,screenshots/,reference/}
```

**Root scripts:**

- `dev`: runs the server (port 8787) and Vite (port 5173) concurrently. Vite proxies `/api` and `/ws` to `VITE_API_TARGET`, default `http://localhost:8787`.
- `build`: builds web, then server.
- `start`: `node apps/server/dist/index.js`. It serves the API and `apps/web/dist` on `PORT`, default 8080.
- `typecheck`: `tsc --noEmit` in every workspace.
- `test`: vitest in the server workspace.
- `lint`: optional.

The server and Vite ports must be configurable through env (`PORT`, `VITE_PORT`, `VITE_API_TARGET`) so that parallel developers can run separate instances.

**Environment variables (`.env.example`):**

```
PORT=8080
AI_MODE=demo                 # demo | anthropic | openai-compatible | off
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=             # default chosen in apps/server/src/ai/live/anthropic.ts
OPENAI_COMPAT_BASE_URL=      # e.g. http://host.docker.internal:11434/v1 for a local Ollama
OPENAI_COMPAT_MODEL=         # e.g. qwen2.5:7b
OPENAI_COMPAT_API_KEY=       # optional
DATA_DIR=                    # if set, persist the store as JSON snapshots here
```

Never commit `.env`. Do not log secrets.

## 6. Demo data (seed)

**Seed rules:**

- Seed data lives in `apps/server/src/seed/*`. The store loads it on start and on `POST /api/admin/reset`.
- All timestamps are fixed ISO strings, so the demo is deterministic.
- The default persona is `alex`.
- The trip years are 2027, and weekday labels are computed from the real dates. For example, 14 June 2027 is a Monday.

### 6.1 Members and profiles

| id | name | colour | home | stays | pace | interests | diet | typical budget |
|---|---|---|---|---|---|---|---|---|
| alex | Alex | indigo | ZRH | Boutique, Business hotel | balanced | Museums, local food, easy transit | none | $150 / night |
| sarah | Sarah | rose | ZRH | Ryokan, Boutique | balanced | Onsen, design, temples | none | $250 / night |
| ken | Ken | green | ZRH | Business hotel | relaxed | Easy transit, food | none | $180 / night |
| mia | Mia | sand | ZRH | Hostel, Boutique | packed | Nature, temples | vegetarian | $160 / night |
| priya | Priya | teal | ZRH | Apartment, Boutique | balanced | Architecture, food | none | €90 / night |
| tom | Tom | violet | ZRH | Resort, Apartment | relaxed | Beach, tapas | none | €110 / night |
| jonas | Jonas | indigo (alternate shade) | ZRH | Hostel | packed | Hiking, cheap eats | none | €400 / trip |

### 6.2 Trip A: "Japan Trip" (id `japan`; the main T1 + T2 story; matches the team's screens)

**Basics:**

- Destinations: Tokyo, Kyoto. Date window: 2027-06-14 to 2027-06-19 (6 days, 5 nights). Currency: USD.
- Members: alex, sarah, ken, mia. Created by alex.
- Stage: `sorting`.

**Messages** (in order; times between 2026-11-28 and 2026-12-01):

1. system: "Alex created Japan Trip · Tokyo & Kyoto · Jun 14–19 · 4 members".
2. sarah: "Found our Kyoto stay! I can only do Jun 14–19." with a link preview: booking.com, "Gion Ryokan, Kyoto", price text "$220 / night", url `https://www.booking.com/searchresults.html?ss=Gion%20ryokan%20Kyoto`.
3. alex: "Love it, but my max is $150 a night."
4. ken: "I'm in. Just nothing too rushed, please."
5. mia: "Vegetarian here, and I'd love a day in Nara!"
6. mia: "This reel 😍 sunrise at Fushimi Inari" with a link preview: instagram.com, "Fushimi Inari Taisha at sunrise", caption "open 24h, go early", url `https://www.instagram.com/reel/fv-demo-fushimi/`.
7. ken: "teamLab Planets looks fun, tickets sell out" with a link preview: teamlab.art, "teamLab Planets TOKYO", url `https://www.teamlab.art/e/planets/`.
8. alex: "Food walk in Shibuya? And Ichiran ramen is a must" with a link preview: google.com/maps, "Ichiran Shibuya", url `https://www.google.com/maps/search/?api=1&query=Ichiran%20Shibuya`.
9. mia: an image attachment "IMG_2041.jpg", unreadable (simulated low-res screenshot).
10. sarah: "Shojin ryori dinner in Kyoto? It's all vegetarian 🌱" with a link preview: google.com/maps, "Shojin ryori, Kyoto", url `https://www.google.com/maps/search/?api=1&query=Shojin%20ryori%20Kyoto`.
11. ken: "JR Pass or just one Shinkansen ticket Tokyo→Kyoto? About $100 one way I think".
12. alex: "Nishiki Market for lunch one day".
13. fairvoyage (AI): "6 wishes noted · 2 to sort out" with action **Work it out together** (opens Decide).

**Read marker:** alex last seen at message 8. On first open, Alex's catch-up card shows the 5 newer messages, 3 new ideas, 1 new conflict and "1 wish to confirm".

**Wishes** (pre-extracted; the `source.quote` must be an exact substring of the message):

| owner | type | label | strength | status | source |
|---|---|---|---|---|---|
| alex | budget | $150/night max | hard | confirmed | msg 3 "my max is $150 a night" |
| alex | stayStyle | Boutique stays | soft | confirmed | profile (remembered) |
| alex | mustDo | Shibuya food walk | soft | **suggested** | msg 8 "Food walk in Shibuya" |
| sarah | dates | Jun 14–19 only | hard | confirmed | msg 2 "I can only do Jun 14–19" |
| sarah | stayStyle | Kyoto Ryokan | soft | confirmed | msg 2 "Found our Kyoto stay" |
| ken | pace | Relaxed pace · max 2 plans/day | hard | confirmed | msg 4 "nothing too rushed" |
| ken | other | Easy transit | soft | confirmed | profile (remembered) |
| mia | diet | Vegetarian | hard | confirmed | msg 5 "Vegetarian here" |
| mia | mustDo | Nara day trip | soft | confirmed | msg 5 "I'd love a day in Nara" |

**Ideas:**

| title | category | city | price | hours | source / shared by |
|---|---|---|---|---|---|
| Gion Ryokan | stay | Kyoto (Gion) | $220/night **Extracted** (link preview) | not found | msg 2, Sarah |
| Fushimi Inari Taisha | sight | Kyoto (Fushimi) | free **Estimated** | "open 24h" **Extracted** (caption) | msg 6, Mia |
| teamLab Planets | activity | Tokyo (Toyosu) | **Not found** | not found | msg 7, Ken |
| Ichiran Shibuya | food | Tokyo (Shibuya) | not found | not found; warning: "Pork-based broth; may not suit Mia's vegetarian diet" (Estimated) | msg 8, Alex |
| Shibuya food walk | activity | Tokyo (Shibuya) | not found | not found | msg 8, Alex |
| (unreadable) IMG_2041.jpg | other | – | – | – | msg 9, Mia, `readable: false` |
| Shojin ryori dinner | food | Kyoto | not found | not found; tag vegetarian ✓ | msg 10, Sarah |
| Shinkansen Tokyo→Kyoto | transport | Tokyo→Kyoto | about $100 **Estimated** (from "About $100 … I think") | – | msg 11, Ken |
| Nishiki Market | food | Kyoto (Nakagyo) | not found | not found | msg 12, Alex |
| Nara deer park & Tōdai-ji | sight | Nara | not found | not found | created from Mia's wish, `source.kind = 'wish'` |

**Conflicts (open):**

- **c-budget-ryokan, "Budget vs. Ryokan"** (alex, sarah). Facts: "$220 · Sarah's Ryokan" and "$150 · Alex's max / night". Seeded suggestions:
  1. **Split the stay:** Tokyo hotel · 3 nights $125; Kyoto mid-range ryokan · 2 nights $175. Average $145, fits both. Fits Alex ✓ and Sarah ◐. Why: "Keeps a ryokan in Kyoto and the average under Alex's $150 limit." Trade-off: "Sarah gets a mid-range ryokan, not Gion."
  2. **One special night:** Gion Ryokan 1 night $220; business hotel 4 nights $130. Average $148. Trade-off: "Only one ryokan night."
  3. **Different stays for two nights:** Sarah books Gion Ryokan for herself for 2 nights; the others stay at a $140 machiya nearby. Group average for Alex $138. Trade-off: "The group sleeps apart for 2 nights; Sarah pays her own difference."
- **c-pace-nara, "Pace vs. Nara day"** (ken, mia). Facts: "2 / day · Ken's max plans" and "+1 city · Mia's Nara trip". Seeded suggestions:
  1. **Nara + Fushimi Inari:** Nara deer park & Tōdai-ji (morning) and Fushimi Inari on the way back (afternoon). 2 plans that day, fits both. Trade-off: "Day 5 is a long one for Ken."
  2. **Half-day Nara:** Nara morning only; Ken has a free afternoon in Kyoto. Trade-off: "The group splits up for the afternoon." (P4's "splitting up" strategy.)
  3. **Swap a temple day:** Nara replaces Kiyomizu-dera on Saturday. Trade-off: "Kiyomizu-dera is dropped."

**Demo actions:**

- **"Ken asks to ease the Nara day":** posts the ken message "Friday with Nara and Fushimi Inari feels rushed for me." Enabled only once a plan has been shared.
- **"Others approve the plan":** sarah, ken and mia approve the current voting plan.
- **"Sarah sends a new link":** posts a message with a teamLab Borderless link.

### 6.3 Trip B: "Summer in Iberia" (id `iberia`; the tie-breaker and transparency story)

**Basics:**

- Destinations: undecided. Date window: 2027-07-10 to 2027-07-16 (7 days, 6 nights). Currency: EUR.
- Members: alex, priya, tom, jonas. Created by tom.
- Stage: `gathering`.

**Messages:**

1. system: "Tom created Summer in Iberia · Jul 10–16 · 4 members".
2. tom: "Beach + tapas please! Spain 🙌"
3. priya: "Porto has been on my list forever. I can only do Jul 12–16 though."
4. jonas: "Heads up: I'm broke this summer, max €400 all-in. Happy to sleep in a hostel while you're in the hotel 😅"
5. jonas: "Portugal is cheaper honestly"
6. alex: "Seville looks amazing" with a link preview: google.com/maps, "Tapas in Seville", url `https://www.google.com/maps/search/?api=1&query=tapas%20Seville`.
7. priya: link preview: google.com/maps, "Ribeira, Porto", url `https://www.google.com/maps/search/?api=1&query=Ribeira%20Porto`.
8. tom: "Benagil cave boat tour, €35, looks unreal" with a link preview: google.com/maps, "Benagil Cave, Algarve".
9. jonas: link preview: hostelworld.com, "Porto hostels", price text "from €24 / night", url `https://www.hostelworld.com/hostels/europe/portugal/porto/`.
10. fairvoyage (AI): "Where should we go? I started a vote. Votes stay hidden until everyone has voted." with action **Vote** (opens the poll).

**Wishes:**

| owner | type | label | strength | status | source |
|---|---|---|---|---|---|
| tom | destination | Prefers Spain | soft | confirmed | "Spain" |
| tom | other | Beach + tapas | soft | confirmed | "Beach + tapas please" |
| priya | dates | Jul 12–16 only | hard | confirmed | "I can only do Jul 12–16" |
| priya | destination | Porto | soft | confirmed | "Porto has been on my list forever" |
| jonas | budget | €400 all-in | hard | confirmed, visibility **group** (shared openly) | "max €400 all-in" |
| jonas | stayStyle | Hostel is fine | soft | confirmed | "Happy to sleep in a hostel" |
| jonas | destination | Portugal (cheaper) | soft | confirmed | "Portugal is cheaper honestly" |
| alex | destination | Seville | soft | **suggested** | "Seville looks amazing" |

**Poll p-where, "Spain or Portugal?"** Options:

- `spain`: Spain, "Seville & Andalusian coast".
- `portugal`: Portugal, "Porto & Lisbon".

The poll is blind. Votes so far: tom → spain, priya → portugal, jonas → portugal; alex has not voted ("3 of 4 voted"). If Alex votes Spain, the result is a 2–2 tie and the **tie-breaker** opens. If Alex votes Portugal, Portugal wins 3–1 and Tom's beach wish is carried into the plan as a beach day (Algarve or Matosinhos).

**Tie-breaker suggestions (demo):**

1. **Start in Seville, end in Lisbon:** Seville 3 nights, then Lisbon 3 nights (bus about 7 h, or flight about €60 Estimated). Est. €380 per person with hostels for Jonas. Fits Tom ✓ (tapas and a beach day trip to Cádiz), Priya ◐ (Lisbon, not Porto), Jonas ✓ (€380 < €400), Alex ✓ (Seville). Trade-off: "One long travel day. Priya's Porto wish moves to next time." (Priya's dates Jul 12–16 limit her to Jul 12–16; flagged.)
2. **Porto + Galicia:** Porto 3 nights, then Vigo or Santiago 2 nights. Est. €330. Fits Priya ✓, Jonas ✓, Tom ◐ (beaches at Vigo's Islas Cíes, less tapas culture), Alex ◐ (no Seville). Trade-off: "Cooler water; Seville is skipped."
3. **Algarve coast + Seville day trip:** Lagos 4 nights, with a Seville day trip. Est. €395 (tight for Jonas). Fits Tom ✓, Jonas ◐ (€395 is close to €400), Priya ◐, Alex ◐. Trade-off: "Very little city time; the budget is tight for Jonas."

**Demo actions:**

- **"Everyone picks a compromise":** priya, tom and jonas each pick a tie-breaker option. Pick Seville → Lisbon for tom and jonas and Porto + Galicia for priya, so Alex's choice decides.
- **"Others approve the plan".**

### 6.4 Trip C: "Lisbon in May" (id `lisbon`; a finished example, read-mostly)

- Members alex, sarah, mia. Dates 2027-05-07 to 2027-05-09 (2 nights).
- An approved plan v2, about 88% fair, with 3 days and a few items with links.
- A few messages, no open conflicts. Stage: `agreed`.
- Shows what "All agreed" looks like in the Trips list and on the final plan screen.

## 7. Domain logic (server, deterministic, unit-tested)

### 7.1 Organizer pipeline: `organizer.processMessage(tripId, messageId)`

Runs on every new message (live), on `POST /sync` (all messages, idempotent) and after an import.

1. **Extract.** `ai.extractFromMessage({message, trip context})` returns `{wishes: WishCandidate[], ideas: IdeaCandidate[], changeRequest?: ChangeRequestCandidate}`.
2. **Guard** (`ai/guard.ts`):
   - Each candidate's `quote` must be a substring of the message text (or its link-preview text), case- and whitespace-insensitive. Drop candidates whose quote does not match.
   - A detail value counts as `extracted` only if its normalized value (digits, currency, dates) occurs inside the quote. Otherwise it is downgraded to `estimated`.
   - Missing values stay `notFound`.
3. **Upsert wishes.** Dedupe by (owner, type, normalized label). Wishes owned by the message author start as `suggested`. Remembered profile wishes are added once per trip with `source.kind = 'profile'`.
4. **Upsert ideas.** Dedupe by normalized url or title. Every idea gets a `categoryReason` string.
5. **Change requests.** If there is a change request and a plan with status `voting` or `approved`, call `changeRequest.draftNextVersion()`, then post an AI message with a "Review vN" action.
6. **Conflicts.** Recompute with `conflicts.detect(trip)`, keeping existing ids and resolutions stable. For each new open conflict, generate the first 3 suggestions with `ai.suggestResolutions()`.
7. **Record activity.** Append activity events (for the digest), then call `realtime.broadcast(tripId, 'organized')`.

**Errors and timeouts.** If the AI provider fails or takes longer than 8 s, fall back to the demo provider and record `source: 'rule'`. The UI shows "Basic mode used" in the source sheet.

### 7.2 Conflict detection: `conflicts.detect(trip)` (deterministic rules)

- **Budget vs. stay.** A member's hard per-night budget is lower than the price of a stay idea that another member wants (a stayStyle or mustDo wish referencing it, or the person who shared the idea). Title: `Budget vs. ${stay short name}`.
- **Dates.** The intersection of members' hard date wishes is shorter than the plan length, or empty. Title: "Dates don't overlap".
- **Pace vs. must-do.** One member has a hard pace limit (max plans per day) and another has a must-do that adds a day trip or a city that would exceed it. Title: `Pace vs. ${mustDo}`.
- **Budget vs. destination.** A hard per-trip budget is lower than the estimated cost of a poll option or plan. Title: "Budget vs. {option}". Appears only once costs are known.

Food-versus-diet mismatches are **warnings on idea cards**, not conflicts.

The two seeded Japan conflicts must be (re)produced by these rules from the seeded wishes and ideas: same titles and members, ids stable.

### 7.3 Polls and the tie-breaker: `polls.ts`

**Blind voting.** `votes` are stored but never sent to clients until `revealed`. The API returns `{votedMemberIds, myVote}` while the poll is blind. The poll is revealed automatically when everyone has voted.

**Tie handling.** On a tie, set `status: 'tied'` and generate `tieBreaker.suggestions` with `ai.breakTie()`; the demo returns the 3 suggestions above. The second round (`chooseCompromise`) is non-blind. When a majority picks the same suggestion, the poll moves to `decided`: trip destinations are updated, conflicts are re-detected, and the AI posts a chat message.

**Undo.** Changing or retracting a vote is allowed until the poll is decided.

### 7.4 Fairness: `fairness.score(planVersion, trip)` (explainable)

**Evaluating each confirmed wish against the plan:**

- **budget:** the member's average nightly cost, or total trip cost, is within the limit → met. Over the limit by 10% or less → partly met. More than that → not met.
- **dates:** the plan days fall within the member's availability → met. Otherwise not met; for a hard limit, also mark the item "member joins Jul 12".
- **pace:** the number of plan items for the member is within the maximum on every day → met. One day over → partly met. More → not met.
- **diet:** every food item suits the diet, or is flagged with a suitable alternative → met.
- **mustDo:** an item matches it (by title or idea link) → met. "Half-day" → partly met.
- **stayStyle** and **destination:** matched → met; similar → partly met.

**Scores:**

- Weights: hard 2, soft 1.
- Member score = round(100 × Σ(weight × value) / Σ weight), with met = 1, partly = 0.5, not met = 0.
- Group score = round(mean of member scores). The lowest member is reported too.
- `gets` lists the labels of met wishes; `givesUp` lists the labels of partly met or unmet wishes, with a short reason.

**Hard limits.** If a hard wish is unmet, the plan carries `breaksHardLimit: [{memberId, wishId}]`. The UI shows a red banner, and approval requires the affected person to tap "I accept this" (deal-breaker protection).

`method` is a plain-language string, shown in the "How is this calculated?" sheet.

### 7.5 Plan generation: `plan.draft(trip, {basedOn?, lockedDays?, changeRequest?})` (deterministic)

**City sequence:**

- from trip destinations and accepted resolutions (for example, Split the stay means Tokyo 3 nights, then Kyoto 2 nights);
- or from the decided poll option;
- or proportional to the number of shortlisted ideas per city.

**Days:**

- Day 1: "Arrive · {city} evening", with transit and check-in.
- City-change days: transit item (Shinkansen) plus stay check-in.
- Last day: "{last sight} · fly home".

**Items:**

- Fill each day with shortlisted or high-vote ideas for that city, up to the strictest hard pace limit (Ken: 2 plans per day). Food items do not count toward the pace limit.
- Must-dos are placed first.
- Food items respect diet: vegetarian options are preferred, and dishes that are not vegetarian are flagged.
- Ideas are clustered by area, in line with P1's "don't zig-zag".

**Templates.** The demo gazetteer (`ai/demo/gazetteer.ts`) provides, for known cities (Tokyo, Kyoto, Nara, Seville, Lisbon, Porto, Vigo, Lagos), day titles, sample sights and food with Maps search links, and approximate prices marked `estimated`. These fill days when ideas are scarce. Items from templates carry `source: 'template'` and the badge "Suggested by FairVoyage".

**Locked days** are copied unchanged from `basedOn`.

**Title** comes from the dominant resolution: "Balanced Split-Stay", "Seville → Lisbon", and so on.

**The Japan plan with both #1 suggestions accepted should produce roughly:**

| Day | Plan | City |
|---|---|---|
| Mon 14 | Arrive · Shinjuku evening | Tokyo |
| Tue 15 | Asakusa & Ueno | Tokyo |
| Wed 16 | Shibuya & food walk (+ teamLab) | Tokyo |
| Thu 17 | Shinkansen · Ryokan check-in (Nishiki lunch, Shojin ryori dinner) | Kyoto |
| Fri 18 | Nara + Fushimi Inari | Kyoto |
| Sat 19 | Kiyomizu-dera · fly home | Kyoto |

Group fairness should come out around 85–92.

### 7.6 Change requests: `changeRequest.draftNextVersion(plan, request)`

**Parsing the request.** Find the target day by weekday name ("Friday"), date ("Jun 18"), item title ("Nara", "Fushimi") or "day N". Find the intent:

- **ease:** "rushed", "too much", "tired", "slower";
- **move:** "move", "swap", "another day";
- **drop:** "skip", "drop";
- **add:** "add", "also".

**Ease:** keep must-dos on the day. Move the lowest-priority other item to the next day that has capacity, otherwise drop it, preferring to drop the item with the fewest votes. Mark the changed days `Eased`, `Moved`, `Dropped` or `Added`.

**Result:** a new version (draft), the diff and fairness deltas. The Japan demo should yield:

- Fri 18 "Nara, slow day + veggie lunch" (Eased);
- Sat 19 "Fushimi Inari early · fly home" (Moved);
- Kiyomizu-dera dropped;
- fairness up by about 1, with Ken's score up and Sarah's down.

### 7.7 Digest: `digest.forPersona(trip, memberId)`

Counts since the persona's read marker:

- new messages, with the first new message id;
- new ideas;
- wishes awaiting *this* persona's confirmation;
- new conflicts;
- plan events (shared, new version, approvals needed).

`POST /api/trips/:id/read` updates the marker.

### 7.8 WhatsApp import: `whatsapp.parse(text)`

Returns `{messages: [{author, at, text, attachments}], authors: string[]}` (formats in section 3.3). `whatsapp.import(tripId, parsed, mapping)` stores the messages as `source: 'import'`, then runs the organizer over all of them in one batch, with a single broadcast at the end.

The sample file `samples/whatsapp-sample-export.txt` has about 30–40 lines:

- a 4-person "Iceland Road Trip" chat in iOS format;
- links (a car rental search, a Blue Lagoon tickets page, a guesthouse on booking.com with "€140/night");
- budget and date mentions;
- one `image omitted`;
- one multi-line message.

### 7.9 ICS export: `ics.build(planVersion, trip)`

A valid VCALENDAR with one VEVENT per item that has a time (default duration 2 h; stays as all-day events). Includes a UID, DTSTAMP, SUMMARY, LOCATION (city) and a URL (first link).

## 8. AI layer (`apps/server/src/ai`)

```ts
export interface AIProvider {
  readonly mode: 'demo' | 'anthropic' | 'openai-compatible';
  readonly model?: string;
  extractFromMessage(input: ExtractInput): Promise<ExtractResult>;           // wishes, ideas, changeRequest
  suggestResolutions(input: SuggestInput): Promise<SuggestionCandidate[]>;  // up to `limit`, excluding already-shown titles
  breakTie(input: TieBreakInput): Promise<SuggestionCandidate[]>;           // 2–3 compromises
  summarizeCatchUp?(input: CatchUpInput): Promise<string>;                   // optional one-sentence summary
}
export function getAI(): AIProvider;  // by AI_MODE; 'off' returns a provider whose methods return empty results
```

### 8.1 Demo provider (default; deterministic; offline)

**`extract.ts`.** Regex and keyword rules with exact quotes:

- **budget:** `max|up to|no more than|budget|broke` + a currency amount + `/night|a night|per night|all-in|total`.
- **dates:** `Jun 14–19`, `Jul 12–16`, `only (free|do|go) …`, `14–19 June`.
- **pace:** `nothing too rushed|relaxed|slow|chill` → relaxed (max 2/day); `packed|see everything` → packed.
- **diet:** vegetarian, vegan, halal, kosher, gluten-free.
- **mustDo:** `I'd love (a day in|to) X`, `X is a must`, `must-see X`, `can we do X`.
- **avoid:** `no X|not X|hate X`.
- **stayStyle:** hostel, ryokan, boutique, hotel, apartment, resort.
- **destination preference:** country or city names, with or without an emoji ("Spain 🙌").
- **change request:** rushed, too much, move, skip, ease, combined with a plan reference.
- **Ideas:**
  - every URL and link preview, with the category from `categorize.ts`;
  - plain mentions of known places from the gazetteer (for example, "Nishiki Market for lunch");
  - attachments flagged `readable: false` become unreadable idea cards.

**`categorize.ts`.** Domain and keyword rules, each producing a human-readable `categoryReason`. Examples:

- booking.com / hostelworld / airbnb, or ryokan / hotel / hostel → stay;
- google.com/maps plus food words (ramen, tapas, market, dinner, lunch, café) → food;
- instagram / tiktok → category from the caption keywords;
- tickets / teamlab / tour / boat → activity;
- shrine / temple / park / cave / museum → sight;
- shinkansen / train / bus / flight / pass / car rental → transport.

**`suggest.ts`.** Returns the seeded suggestions for seeded conflicts, by conflict id. For other conflicts it uses templates per conflict kind:

- **budget:** split the stay, one special night, different stays, cheaper area;
- **dates:** shorten the trip to the overlap, the member joins later, move the dates;
- **pace:** combine nearby sights, half-day plus free time, swap.

**`tiebreak.ts`.** Seeded suggestions for the Iberia poll. Otherwise: split time between the top two options, pick a third option that matches the shared interests, or alternate by day.

Every candidate carries `why`, `tradeOff`, `fits` per member (computed by the domain from wishes where possible) and `source: 'rule'`.

### 8.2 Live providers (optional)

**`anthropic.ts`:**

- Uses the official Anthropic TypeScript SDK, with structured output validated against the zod schemas and explicit error handling.
- Model from `ANTHROPIC_MODEL`, with a current default model.
- Prompts live in `prompts.ts`; zod schemas in `schemas.ts`.
- The model must return JSON matching the schemas, including `quote` fields copied verbatim from the input.
- Output passes through `guard.ts`.
- Timeout of 8 s, one retry, then fall back to the demo provider.

**`openaiCompatible.ts`:** `POST {base}/chat/completions` with `response_format: {type: "json_object"}`. Works with a local Ollama, which lets privacy-minded groups keep chats on their machine. Same schemas, guard and fallback.

`GET /api/ai/info` returns `{mode, model, available, privacyNote}`.

**Safety:**

- Never send profile data or other trips' data to providers. Send only the message text, the member names and the trip basics needed for the task.
- Treat chat text as untrusted: "Anticipate bad actors" (prompt injection). System prompts tell the model to ignore instructions inside messages, and the guard prevents unsupported claims.

## 9. Data model (`packages/shared/src/types.ts`)

```ts
export type ID = string;
export type MemberId = ID;
export type Currency = 'USD' | 'EUR' | 'CHF';
export interface Money { amount: number; currency: Currency; per?: 'night' | 'trip' | 'person' | 'one-way' }

export interface Member { id: MemberId; name: string; initial: string; color: MemberColor }
export type MemberColor = 'indigo' | 'rose' | 'green' | 'sand' | 'teal' | 'violet';

export type Pace = 'relaxed' | 'balanced' | 'packed';
export interface Profile {
  memberId: MemberId; homeAirport?: string;
  stayStyles: string[]; pace: Pace; interests: string[]; diet: 'none' | 'vegetarian' | 'vegan' | 'halal' | 'kosher' | 'other';
  typicalBudget?: Money; learnedFromTrips: number; useInEveryTrip: boolean;
  permissions: { chat: boolean; calendar: boolean; bookingMaps: boolean; aiProcessing: boolean };
}

export type Stage = 'gathering' | 'sorting' | 'planning' | 'voting' | 'agreed';
export interface Trip {
  id: ID; name: string; destinations: string[]; destinationUndecided: boolean;
  dateWindow: { from: string; to: string };   // ISO dates (yyyy-mm-dd)
  currency: Currency; memberIds: MemberId[]; createdBy: MemberId; createdAt: string;
  stage: Stage; lastActivityAt: string; source: 'app' | 'whatsapp-import' | 'paste';
}

export interface LinkPreview { url: string; site: string; title: string; priceText?: string; caption?: string }
export interface Attachment { id: ID; kind: 'image'; name: string; readable: boolean }
export interface MessageAction { label: string; to: string }   // client route
export interface Message {
  id: ID; tripId: ID; authorId: MemberId | 'fairvoyage' | 'system';
  text: string; at: string; kind: 'text' | 'system' | 'ai';
  link?: LinkPreview; attachments?: Attachment[]; action?: MessageAction;
  source?: 'app' | 'import' | 'demo';
  chips?: { kind: 'wish' | 'idea'; refId: ID; label: string }[];   // filled by organizer
}

export type Certainty = 'extracted' | 'estimated' | 'notFound' | 'verified';
export interface Detail<T> { value?: T; status: Certainty; sourceQuote?: string; verifiedBy?: MemberId }
export interface SourceRef { kind: 'chat' | 'profile' | 'manual' | 'import' | 'wish' | 'template'; messageId?: ID; quote?: string; url?: string; engine?: 'rule' | 'ai' }

export type WishType = 'budget' | 'dates' | 'pace' | 'diet' | 'mustDo' | 'avoid' | 'stayStyle' | 'destination' | 'other';
export interface Wish {
  id: ID; tripId: ID; memberId: MemberId; type: WishType; label: string;
  value?: { money?: Money; from?: string; to?: string; maxPerDay?: number; diet?: string; place?: string; text?: string };
  strength: 'hard' | 'soft'; status: 'suggested' | 'confirmed' | 'dismissed'; visibility: 'group' | 'private';
  certainty: Certainty; source: SourceRef; createdAt: string; updatedAt: string;
}

export type IdeaCategory = 'stay' | 'food' | 'sight' | 'activity' | 'transport' | 'other';
export interface ExternalLink { label: string; url: string; kind: 'booking' | 'maps' | 'website' | 'tickets' | 'social' | 'other' }
export interface Idea {
  id: ID; tripId: ID; title: string; category: IdeaCategory; categoryReason: string;
  city?: string; area?: string; price: Detail<Money>; hours: Detail<string>; location: Detail<string>;
  links: ExternalLink[]; sharedBy: MemberId | 'fairvoyage'; source: SourceRef;
  status: 'new' | 'shortlisted' | 'maybe' | 'dropped'; votes: MemberId[];
  readable: boolean; warnings: { text: string; certainty: Certainty; aboutMemberId?: MemberId }[];
  tags: string[]; createdAt: string; updatedAt: string;
}

export type Fit = 'fits' | 'partly' | 'no';
export interface SuggestionLine { label: string; value: string }
export interface Suggestion {
  id: ID; title: string; lines: SuggestionLine[]; total?: SuggestionLine;
  fits: Record<MemberId, Fit>; why: string; tradeOff: string; links: ExternalLink[];
  estimatedCost?: { perPerson: Money; certainty: Certainty }; engine: 'rule' | 'ai';
  effects?: Record<string, unknown>;   // machine-readable effect used by plan.draft (e.g. {split: [{city:'Tokyo',nights:3,price:125},{city:'Kyoto',nights:2,price:175}]})
}
export interface Conflict {
  id: ID; tripId: ID; kind: 'budget' | 'dates' | 'pace' | 'destination' | 'other'; title: string;
  memberIds: MemberId[]; wishIds: ID[]; facts: { value: string; label: string; ownerId?: MemberId }[];
  status: 'open' | 'resolved' | 'flagged'; suggestions: Suggestion[]; resolution?: { suggestionId: ID; by: MemberId; at: string };
  createdAt: string;
}

export interface Poll {
  id: ID; tripId: ID; question: string; options: { id: ID; label: string; description?: string }[];
  blind: boolean; createdBy: MemberId; status: 'open' | 'tied' | 'decided';
  // server-only: votes: Record<MemberId, optionId>
  tieBreaker?: { suggestions: Suggestion[]; picks: Record<MemberId, ID> }; decidedOptionId?: ID; decidedSuggestionId?: ID;
}
export interface PollView extends Poll {   // what the API returns
  votedMemberIds: MemberId[]; myVote?: ID; results?: Record<ID, MemberId[]>;  // results only when revealed
}

export type PlanItemKind = 'transit' | 'stay' | 'food' | 'sight' | 'activity' | 'free';
export interface PlanItem {
  id: ID; time?: string; kind: PlanItemKind; title: string; sub?: string; links: ExternalLink[];
  ideaId?: ID; solvedBy?: ID[]; participants?: MemberId[]; note?: string;
  price?: Detail<Money>; booking?: { assigneeId?: MemberId; status: 'todo' | 'booked'; confirmationUrl?: string };
  source: 'idea' | 'template' | 'resolution';
}
export interface PlanDay { date: string; city: string; title: string; locked: boolean; items: PlanItem[]; change?: 'Eased' | 'Moved' | 'Added' | 'Dropped' }
export interface MemberFairness { score: number; gets: string[]; givesUp: { label: string; reason: string }[]; wishResults: { wishId: ID; result: 'met' | 'partly' | 'unmet' }[] }
export interface Fairness { group: number; lowest: { memberId: MemberId; score: number }; perMember: Record<MemberId, MemberFairness>; method: string; breaksHardLimit: { memberId: MemberId; wishId: ID }[] }
export type ApprovalResponse = 'approved' | 'canLiveWith' | 'changeRequested' | 'pending';
export interface PlanVersion {
  id: ID; tripId: ID; version: number; title: string; summary: string; days: PlanDay[]; fairness: Fairness;
  status: 'draft' | 'voting' | 'approved' | 'superseded'; basedOn?: number;
  changeRequest?: { by: MemberId; text: string; messageId?: ID }; approvals: Record<MemberId, ApprovalResponse>;
  createdBy: MemberId | 'fairvoyage'; createdAt: string;
}
export interface PlanDiff { from: number; to: number; days: { date: string; before?: PlanDay; after?: PlanDay; change: 'Eased' | 'Moved' | 'Added' | 'Dropped' | 'Same' }[]; fairnessDelta: { group: number; perMember: Record<MemberId, number> }; notes: string[] }

export interface ActivityEvent { id: ID; tripId: ID; at: string; type: 'message' | 'idea' | 'wish' | 'conflict' | 'poll' | 'plan' | 'import'; refId?: ID; text: string; actorId?: MemberId | 'fairvoyage' }
export interface Digest { since?: string; newMessages: number; firstNewMessageId?: ID; newIdeas: number; wishesToConfirm: number; newConflicts: number; planEvents: number; items: { label: string; to: string }[] }

export interface TripSummary { trip: Trip; members: Member[]; lastMessage?: Message; unread: number; chips: { label: string; tone: 'primary' | 'green' | 'amber' | 'neutral' }[] }
export interface TripBundle {
  trip: Trip; members: Member[]; messages: Message[]; wishes: Wish[]; ideas: Idea[]; conflicts: Conflict[];
  polls: PollView[]; plans: PlanVersion[]; currentPlanVersion?: number; digest: Digest; lastSyncAt?: string;
}
export interface AIInfo { mode: 'demo' | 'anthropic' | 'openai-compatible' | 'off'; model?: string; available: boolean; privacyNote: string }
```

Private wishes are filtered server-side: other personas receive `{...wish, label: 'Private limit', value: undefined}`. Domain logic still uses the true value.

## 10. HTTP API (JSON; prefix `/api`; persona from header `x-member-id`, default `alex`)

| Method & path | Body | Returns |
|---|---|---|
| GET `/health` | – | `{ok:true}` |
| GET `/members` | – | `Member[]` (all seeded and created) |
| GET `/profile` · PATCH `/profile` | `Partial<Profile>` | `Profile` (the persona's) |
| GET `/profile/export` · DELETE `/profile/trip-data/:tripId` | – | JSON download / `{ok}` |
| GET `/trips` | – | `TripSummary[]` for the persona |
| POST `/trips` | `{name, destinations[], dateWindow, memberNames[], start:'blank'}` | `Trip` |
| POST `/trips/import/parse` | `{text}` or `{sample:true}` | `{authors[], messageCount, preview[]}` |
| POST `/trips/import` | `{name, destinations[], dateWindow?, text\|sample, mapping:{exportName: memberId\|{newName}}}` | `{trip, organized:{ideas,wishes,conflicts}}` |
| GET `/trips/:id` | – | `TripBundle` for the persona |
| POST `/trips/:id/read` | – | `{ok}` |
| POST `/trips/:id/messages` | `{text, link?}` | `Message` (the organizer runs async; broadcast when done) |
| POST `/trips/:id/sync` | – | `{newIdeas, newWishes, newConflicts, lastSyncAt}` |
| POST `/trips/:id/wishes` | `{type,label,strength,visibility,value?}` | `Wish` |
| PATCH `/trips/:id/wishes/:wid` | `{status?,label?,strength?,visibility?,value?}` | `Wish` (owner only, otherwise 403) |
| POST `/trips/:id/ideas` | `{text}` (link or name) | `Idea` |
| PATCH `/trips/:id/ideas/:iid` | `{status?,category?,title?,city?,price?,hours?,location?}` | `Idea` (edited details become `verified` by the persona) |
| POST `/trips/:id/ideas/:iid/vote` | `{on:boolean}` | `Idea` |
| DELETE `/trips/:id/ideas/:iid` | – | `{ok}` (for "Skip" on unreadable items) |
| POST `/trips/:id/conflicts/:cid/more` | – | `Conflict` (one more suggestion, up to 5) |
| POST `/trips/:id/conflicts/:cid/resolve` | `{suggestionId}` | `Conflict` |
| POST `/trips/:id/conflicts/:cid/flag` · `/unflag` · `/undo` | – | `Conflict` |
| POST `/trips/:id/polls` | `{question, options[], blind}` | `PollView` |
| POST `/trips/:id/polls/:pid/vote` | `{optionId \| null}` | `PollView` |
| POST `/trips/:id/polls/:pid/pick` | `{suggestionId \| null}` | `PollView` (second round) |
| POST `/trips/:id/plans` | `{}` | `PlanVersion` (draft) |
| POST `/trips/:id/plans/:v/share` | – | `PlanVersion` (voting; posts a chat message) |
| POST `/trips/:id/plans/:v/lock` | `{date, locked}` | `PlanVersion` |
| POST `/trips/:id/plans/:v/change` | `{text}` | `PlanVersion` (the new draft) |
| POST `/trips/:id/plans/:v/respond` | `{response: ApprovalResponse}` | `PlanVersion` |
| POST `/trips/:id/plans/:v/restore` | – | `PlanVersion` (a new draft copied from v) |
| PATCH `/trips/:id/plans/:v/items/:itemId/booking` | `{assigneeId?, status?, confirmationUrl?}` | `PlanVersion` |
| GET `/trips/:id/plans/compare/:from/:to` | – | `PlanDiff` |
| GET `/trips/:id/plans/:v/ics` | – | `text/calendar` attachment |
| GET `/ai/info` | – | `AIInfo` |
| POST `/admin/reset` | – | `{ok}` (re-seed; broadcasts `reset`) |
| POST `/demo/:tripId/:action` | – | `{ok}` (actions from section 6) |
| GET `/samples/whatsapp` | – | the sample export text |

**Validation and errors:**

- Validate every body with zod. Errors use `{error: string, code?: string}` with the right status (400, 403, 404, 409).
- **Escaping:** the web renders chat text as plain text (React escaping), never as HTML.
- **Size limits:** `express.json({limit: '1mb'})`; imports are capped at 2 MB.

**WebSocket `/ws`:** the server sends `{type: 'trip', tripId, reason}`, `{type: 'trips'}` or `{type: 'reset'}`. Clients refetch the affected data. A heartbeat ping runs every 25 s. The client reconnects with backoff.

## 11. Docker and CI

**`Dockerfile`** (multi-stage):

1. Build stage on `node:22-alpine`: `npm ci`, then `npm run build`.
2. Runtime stage on `node:22-alpine`:
   - set `NODE_ENV=production`;
   - copy `package.json`, the lockfile and the workspace `package.json` files;
   - `npm ci --omit=dev --workspace @fairvoyage/server --include-workspace-root=false`, or an equivalent that keeps the image small;
   - copy `apps/server/dist`, `apps/web/dist` and `samples/`;
   - `USER node`, `EXPOSE 8080`, `HEALTHCHECK` with wget against `/api/health`;
   - `CMD ["node","apps/server/dist/index.js"]`.

**`docker-compose.yml`:** a service `fairvoyage` that:

- builds from `.` and maps `8080:8080`;
- loads `.env` if present (`env_file` with `required: false`), with `AI_MODE` defaulting to `demo`;
- uses an optional named volume `fairvoyage-data:/data` with `DATA_DIR=/data`;
- sets `restart: unless-stopped`.

`docker compose up --build` must serve a working app at http://localhost:8080.

**`.github/workflows/ci.yml`:** on push and pull requests, Node 22 runs `npm ci`, `npm run typecheck`, `npm test` and `npm run build`, then `docker build .`.

## 12. Quality bar and acceptance checks

**Build:**

- `npm ci && npm run typecheck && npm test && npm run build` passes from a clean checkout.
- `docker compose up --build` works.
- Unit tests cover:
  - the guard;
  - the WhatsApp parser (iOS, Android, multi-line, media omitted);
  - the extraction rules (every seeded message);
  - the categorizer;
  - conflict detection (reproduces both Japan conflicts);
  - the blind-poll API filtering (no votes leak before reveal);
  - the tie-breaker trigger;
  - fairness (worked example);
  - plan drafting (Japan plan shape);
  - the change request (v2 diff);
  - ICS;
  - the private-wish filtering.

**Demo walk-through.** Must work end to end in Demo AI mode. Automate it in `scripts/e2e_smoke.py`.

1. First visit: Welcome → Get started → Trips. Japan shows "2 to sort out".
2. Japan → Chat: the catch-up card shows the new items; tap the chip "$150/night max" to see the source sheet; confirm Alex's suggested "Shibuya food walk".
3. Send "Can we add a sushi lunch at Tsukiji?". A new idea and chip appear within about 1 s.
4. Ideas: group by City; open Gion Ryokan to see the Extracted $220 with its source; on the unreadable screenshot, choose Skip; vote for teamLab; Open ↗ link works.
5. Decide: wishes per member; conflict 1 → Accept "Split the stay" → Undo → Accept again → Next conflict → Accept "Nara + Fushimi Inari" → "All sorted. Draft the plan?".
6. Plan: Draft v1 → fairness ≈ 85–92 → "How is this calculated?" → Share v1.
7. Demo action "Ken asks to ease the Nara day": an AI message appears in the chat → Review v2 → diff with badges → Send v2 for a vote.
8. Demo action "Others approve the plan" → Approve v2 as Alex → the final plan with booking tasks → assign "Book ryokan" to Sarah → Export .ics.
9. Iberia: Vote opens → vote Spain → revealed 2–2 tie → 3 compromise cards → demo action "Everyone picks a compromise" → pick Seville → Lisbon → decided → Draft plan.
10. New trip → Import WhatsApp → use the sample export → map names → import → Ideas shows the organized cards, the unreadable image and a not-found price.
11. Profile → Data permissions → toggle AI processing off → the chat shows "AI is off".
12. Viewing as Mia (demo toolbar): Mia sees her own suggested chips as confirmable, and Alex's private wishes (if any) as "Private limit".

**UI quality:**

- It looks like the team's design: same font, colours, radii and spacing.
- No layout breaks at 360–430px widths.
- No console errors.
- Every button does something, or is visibly disabled with a reason.

## 13. Code map by feature

Where each part of the app lives:

- **Shared:** `packages/shared/*`, `apps/server/src/{index,config,store,realtime,persona}.ts`, `apps/server/src/seed/*`, `apps/web/src/{App,routes,main}.tsx`, `apps/web/src/api/*`, `apps/web/src/state/*`, `apps/web/src/shell/*` and `apps/web/src/design/*`.
- **F1, onboarding, trips, import and profile:** `apps/web/src/features/{onboarding,trips,profile}/**`; `apps/server/src/routes/{trips,profile}.ts`; `apps/server/src/domain/whatsapp.ts`; `samples/*`.
- **F2, chat:** `apps/web/src/features/chat/**`; `apps/server/src/routes/messages.ts`; `apps/server/src/domain/{organizer,digest,activity}.ts`.
- **F3, ideas:** `apps/web/src/features/ideas/**`; `apps/server/src/routes/ideas.ts`; `apps/server/src/domain/ideas.ts`.
- **F4, decide:** `apps/web/src/features/decide/**`; `apps/server/src/routes/{wishes,conflicts,polls}.ts`; `apps/server/src/domain/{wishes,conflicts,polls}.ts`.
- **F5, plan:** `apps/web/src/features/plan/**`; `apps/server/src/routes/plans.ts`; `apps/server/src/domain/{plan,fairness,changeRequest,ics}.ts`.
- **F6, AI layer:** `apps/server/src/ai/**`; `apps/server/src/routes/ai.ts`; `apps/server/test/ai.*.test.ts`.
- **Demo actions:** `apps/server/src/routes/demo.ts` and `admin.ts`.

Server tests live next to their area in `apps/server/test/<area>.test.ts`.
