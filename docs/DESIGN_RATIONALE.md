# FairVoyage: design rationale

This document explains why FairVoyage works the way it does, aligned strictly with our pre-trip task analysis and final report ("do one thing well": pre-trip idea organization and group decision-making only):

| Report section | Source here |
|---|---|
| User and their activity | [(a) Users and situation](#a-users-and-situation) |
| Design choices and justification | [(d) Key design features](#d-key-design-features), backed by [(b)](#b-traceability-matrix) and [(c)](#c-how-the-feedback-changed-the-design) |
| Reflection on potential impact beyond immediate users | [(e) Stakeholders and impact beyond the immediate users](#e-stakeholders-and-impact-beyond-the-immediate-users) |
| Limitations, next steps | [(f) Limitations and what to test next](#f-limitations-and-what-to-test-next) |

The evidence comes from our pre-trip task analysis (five interviews, Participants 1–5, submitted 23 Oct 2026), the instructor's feedback in the compulsory feedback meeting, and the in-class peer feedback of 25 Nov 2026; all three are summarised in [`reference/evidence-and-feedback.md`](reference/evidence-and-feedback.md). Course principles are named as in [`reference/course-principles.md`](reference/course-principles.md); [the appendix](#appendix-principles-used-and-where-they-come-from) lists where each one comes from.

Screens are referred to by the filename in [`screenshots/`](screenshots/). All were captured at 390 × 844 in Demo AI mode with the seeded demo data.

<details>
<summary>Screenshot index (32 screens)</summary>

| # | File | Shows |
|---|---|---|
| 01 | [`01-welcome.png`](screenshots/01-welcome.png) | Welcome, step 1: "Plan in the chat you already use." |
| 02 | [`02-welcome-keeps-track.png`](screenshots/02-welcome-keeps-track.png) | Welcome, step 2: wishes and ideas are picked up from the chat, you confirm them |
| 03 | [`03-welcome-consent.png`](screenshots/03-welcome-consent.png) | Persona and consent card, with "Review permissions" |
| 04 | [`04-trips.png`](screenshots/04-trips.png) | Trips list with status chips ("2 to sort out", "Vote open", "All agreed") |
| 05 | [`05-chat-catch-up-and-chips.png`](screenshots/05-chat-catch-up-and-chips.png) | Chat: pinned trip banner, stage line, catch-up card, chips, FairVoyage message with an action |
| 06 | [`06-chat-chip-source-sheet.png`](screenshots/06-chat-chip-source-sheet.png) | Source sheet of a confirmed wish: quote, certainty, owner, visibility |
| 07 | [`07-chat-confirm-suggested-wish.png`](screenshots/07-chat-confirm-suggested-wish.png) | A wish "Suggested from chat" with Confirm, Edit and Dismiss |
| 08 | [`08-ideas-unreadable-screenshot.png`](screenshots/08-ideas-unreadable-screenshot.png) | Ideas: sync status, "Couldn't read this screenshot", certainty badges |
| 09 | [`09-ideas-by-category.png`](screenshots/09-ideas-by-category.png) | Ideas grouped by category |
| 10 | [`10-ideas-by-city.png`](screenshots/10-ideas-by-city.png) | Ideas grouped by city and area |
| 11 | [`11-idea-detail-why-and-source.png`](screenshots/11-idea-detail-why-and-source.png) | Idea detail: "Why it's here" and the quoted source message |
| 12 | [`12-idea-detail-with-badges.png`](screenshots/12-idea-detail-with-badges.png) | Idea details, each with its badge and source; "Not found" with Add |
| 13 | [`13-decide-wishes.png`](screenshots/13-decide-wishes.png) | Decide: everyone's wishes per member |
| 14 | [`14-decide-to-sort-out.png`](screenshots/14-decide-to-sort-out.png) | Decide: alignment note, votes, conflicts "To sort out" |
| 15 | [`15-conflict-suggestion.png`](screenshots/15-conflict-suggestion.png) | Conflict "Budget vs. Ryokan", suggestion 1 of 3 |
| 16 | [`16-conflict-pace-vs-nara.png`](screenshots/16-conflict-pace-vs-nara.png) | Conflict "Pace vs. Nara day" |
| 17 | [`17-plan-empty-all-sorted.png`](screenshots/17-plan-empty-all-sorted.png) | Plan before drafting: "All sorted" |
| 18 | [`18-plan-v1-tradeoffs.png`](screenshots/18-plan-v1-tradeoffs.png) | Plan v1: qualitative "What each person gets & gives up" trade-off breakdown |
| 19 | [`19-plan-v1-itinerary.png`](screenshots/19-plan-v1-itinerary.png) | Plan v1 itinerary with lock-a-day |
| 21 | [`21-chat-change-request.png`](screenshots/21-chat-change-request.png) | Ken's change request in the chat and FairVoyage's "I drafted v2" |
| 22 | [`22-plan-diff-v1-to-v2.png`](screenshots/22-plan-diff-v1-to-v2.png) | What changed from v1 to v2, with qualitative per-member trade-off shifts |
| 23 | [`23-plan-approval.png`](screenshots/23-plan-approval.png) | "Ready to approve?" with each member's response |
| 24 | [`24-final-plan.png`](screenshots/24-final-plan.png) | Agreed plan summary ("Your schedule") with Gets / Gives up breakdown |
| 26 | [`26-poll-blind-vote.png`](screenshots/26-poll-blind-vote.png) | Blind vote "Spain or Portugal?" |
| 27 | [`27-poll-revealed-tie.png`](screenshots/27-poll-revealed-tie.png) | Revealed 2–2 tie |
| 28 | [`28-poll-tie-breaker-compromises.png`](screenshots/28-poll-tie-breaker-compromises.png) | AI tie-breaker compromises |
| 29 | [`29-decide-private-limit-as-mia.png`](screenshots/29-decide-private-limit-as-mia.png) | Alex's private limit as Mia sees it: "1 private limit" |
| 30 | [`30-new-trip.png`](screenshots/30-new-trip.png) | New trip: group name, destinations or blind vote, dates, members |
| 35 | [`35-profile.png`](screenshots/35-profile.png) | Profile: travel style |
| 36 | [`36-data-permissions.png`](screenshots/36-data-permissions.png) | Data permissions, Download my data, Delete my data |
| 37 | [`37-about-ai.png`](screenshots/37-about-ai.png) | "How FairVoyage's AI works" |
| 38 | [`38-lisbon-final-plan.png`](screenshots/38-lisbon-final-plan.png) | A finished trip: Lisbon in May |

</details>

## (a) Users and situation

FairVoyage is for groups of friends, usually three to six people, who plan a leisure trip together before they leave and do most of that planning in a group chat. The roles in such a group are unequal. One member becomes the main planner (Participants 1, 3 and 4 in our interviews), others help by researching sights and activities (Participant 5), and some go along while someone else plans (Participant 2). The trigger is that the friends agree to travel together; their shared intent, in our sequence model, is "a trip everyone enjoys and can afford, without one person doing all the work". The work breaks down in the middle of the process. Ideas arrive in the chat as links, reels and screenshots "with no context. Like, where is it, how much is it, when is it open" (Participant 1); the planner copies them into a list by hand, and "half my group won't even open" a shared board (Participant 1). Budgets, dates and priorities stay unspoken until they clash: Participant 5's group shrank from six to four and found its preferred places too costly, and Participant 1 wished for a blind vote "so I don't have to play travel therapist in the middle of a vacation".

FairVoyage focuses strictly on two pre-trip jobs ("do one thing well"):
- **Pre-trip idea organization:** turn the links, reels and screenshots members post into one shared shortlist with price, location and opening times, without adding a separate board that non-planners must open.
- **Group alignment and decision-making:** make each member's dates, budget and priorities visible early, and help the group reach an explicit agreement everyone accepts instead of leaving one planner to mediate every trade-off alone.

Booking execution ("who books what"), calendar export, during-trip re-planning, and post-trip expense splitting are deliberately out of scope.

The seeded personas cover these roles so the demo can be told from each point of view:

| Persona | Role in the demo | Constraint that drives the scenario |
|---|---|---|
| Alex ("you") | Created the Japan trip; acts as the planner | Hard budget of \$150 a night |
| Sarah | Contributor: found the Gion ryokan | Can only travel Jun 14–19 |
| Ken | Goes along (Participant 2's role) and mostly acts from the chat | Relaxed pace, at most two plans a day; later asks to ease Friday |
| Mia | Contributor | Vegetarian; would love a day in Nara |
| Tom | Started the Iberia trip | Beach and tapas, prefers Spain |
| Priya | Member with limited availability (Participant 5's situation) | Can only travel Jul 12–16; Porto fan |
| Jonas | Member with a tight budget who says so openly (peer-feedback example) | €400 for the whole trip; happy to sleep in a hostel |

## (b) Traceability matrix

Each row starts from user-research evidence and ends at a named course principle.

| Interview finding | Feature(s) in FairVoyage | Screens | Course principle(s) |
|---|---|---|---|
| Ideas are sent "with no context. Like, where is it, how much is it, when is it open" (Participant 1). | The organizer turns every link, reel and screenshot into an idea card with price, opening hours and location. Each detail has a certainty badge (`Extracted`, `Estimated`, `Not found`, `Verified`) and shows the sentence it came from. | 08, 11, 12 | Clark & Kindred: present information as signals, not facts. Amershi et al. G2. |
| The planner consolidates by hand, and "half my group won't even open" a shared board (Participant 1). | No separate board to maintain: the organizer runs on every new message, chips appear under the message, and FairVoyage posts what needs the group into the chat with a one-tap action (`Work it out together`, `Vote`, `Review v2`, `Open plan`). | 05, 21 | Design for where the group already talks. Amershi et al. G3 and G18. |
| "I wished there was a tool where we could all blind-vote on our priorities for each day beforehand" (Participant 1). | Blind votes keep choices on the server until everyone has voted. A tie opens an AI tie-breaker with up to three compromises, and a majority of picks decides. A change request written in the chat becomes a new plan version (`v2`). | 26–28, 21, 22 | Clark & Kindred: consensus meter ("disagreement is a feature not a failure"). Procedural justice: consistency and transparency. |
| "I really don't want to zig-zag across the city" (Participant 1). | Ideas can be grouped by **City / area**, and the plan draft clusters each day's items by area. | 10, 19 | Shneiderman: reduce short-term memory load; recognition rather than recall. |
| Ignores recommendations "unless it tells me the why"; trusts "transparency, context, and recency" (Participant 1). | Every AI output shows its reason and source: category reason, quoted message, `"Why"` and `"Trade-off"` on every compromise, and qualitative per-person **Gets / Gives up** trade-offs on plans. | 06, 11, 15, 18 | Amershi et al. G11. Clark & Kindred: "Explain the why", "Reveal meaningful inputs". |
| Distrusts sponsored or SEO recommendations (Participants 1, 3). | Ideas come from the group's own messages. Quiet-day fillers come from a small fixed list and are explicitly labelled `"Suggested by FairVoyage"`. | 24, 37 | UNESCO: transparency. Clark & Kindred: "What are your intentions with my user?" |
| Low-effort members go along while someone else plans, yet still need to stay informed (Participant 2). | The catch-up card (`"Since you were here"`) links to each new item; approving takes one tap, and `"I can live with it"` is a valid response. | 05, 21, 23 | Amershi et al. G18. Horvitz: considering attention in timing of services. |
| "Three is ideal, more than five and I start to feel overwhelmed" (Participant 3). | At most three compromises shown at a time (up to five with `Suggest another`), each with line items, per-member fit, `"Why"`, and trade-off. | 15, 28 | Levels of automation (level 3: narrows selection down to a few). Shneiderman: reduce short-term memory load. |
| An AI tool once recommended a closed restaurant (Participant 3). | Missing values say `Not found` with an `Add` button, unreadable images say `"Couldn't read this screenshot"`, and nothing is invented. | 08, 12 | Clark & Kindred: productive humility ("'I don't know' is better than a wrong answer"). PAIR: graceful failure. |
| Would share preferences and budget, but location only during the trip (Participant 3). | Asks for no location and no gender; any wish can be switched to `Private`; Data permissions include a per-person `AI processing` switch. | 29, 35, 36 | UNESCO: privacy by design; informed consent. |
| Choosing rooms and balancing order, budget, and preferences took the most effort; splitting up for part of the day helps (Participant 4). | Stays are checked against hard budgets (`Budget vs. Ryokan`), compromises such as `"Half-day Nara"` let members split for an afternoon, and plan items can list subset participants. | 15, 16, 19 | Distributive justice: equity rather than equality. Horvitz: efficient agent–user collaboration. |
| Aligning schedules and budgets across the group; preferred places became too costly (Participant 5). | Wishes are captured early and checked deterministically for clashes; hard limits block plan approval until the affected person accepts; contributors are credited on every idea card. | 08, 13–15, 18 | Leslie: "start with the needs of the most disadvantaged first"; "Reasons from all affected voices must be heard and considered". |

## (c) How the feedback changed the design

On 25 Nov we tested two divergent prototypes (**Prototype 1, Idea Organizer** and **Prototype 2, TripTable**) plus a combined version. Key changes incorporated into the final narrowed prototype:

1. **Source-checked guard against hallucination:** every extraction must quote words present in the message or link preview (`apps/server/src/ai/guard.ts`); missing details stay `Not found` and unreadable screenshots ask for human help instead of guessing.
2. **Clear categorization & continuous sync:** every idea card explains `"Why it's here"`, supports **Category** and **City / area** grouping, and updates automatically on every new chat message (plus idempotent **Sync now** and the **Catch-up card**).
3. **Visible by default, private by choice:** reversing TripTable's private-first assumption, wishes are open to the group by default (supporting open constraints like Jonas's `€400 all-in`), while any wish can opt into **Private** (`"1 private limit"`).
4. **Qualitative trade-offs instead of false numeric precision:** rather than displaying a synthetic fairness percentage ring (e.g. "91%"), the Plan tab presents a plain-language **What each person gets & gives up** breakdown per member alongside versioned change comparisons (`v1` → `v2`).
5. **Strict pre-trip scope:** voice dictation, chat-export file importers, booking task checklists, and calendar exports were stripped out so every screen serves pre-trip idea organization and group alignment cleanly.

## (d) Key design features

### 1. Continuous chat organizer with source-checked certainty badges

FairVoyage reads trip chat messages as they arrive, capturing wishes (`"Suggested from chat"`) and turning shared links, reels and screenshots into idea cards in one shortlist (screens 05, 08). Every detail carries one of four badges—**Extracted**, **Estimated**, **Not found**, or **Verified**—backed by `ai/guard.ts`, which verifies that extracted values appear verbatim in the quoted source text (screen 12). Unreadable screenshots become honest `"Couldn't read this screenshot"` cards with manual entry or skip controls (screen 08).

### 2. Transparent by default, private by choice, confirmed by the author

Decide → Wishes displays every member's wishes openly by default, while keeping unconfirmed chat extractions dashed (`"Suggested from chat"`) until the message author taps **Confirm**, **Edit**, or **Dismiss** (screens 07, 13). Any wish can be toggled to **Private**, masking its value on the server (`"1 private limit"`) for all other personas while still checking compromises and plans against the real constraint (screen 29).

### 3. Conflict resolution and blind votes with up to 3 explained compromises

Open clashes (`Budget vs. Ryokan`, `Pace vs. Nara day`) and tied blind votes (`Spain or Portugal?`) present at most three compromise options at a time, each detailing per-member fit, `"Why"`, and `"Trade-off"` (screens 15, 16, 26–28). Choices remain human-in-command, with 6-second **Undo** toasts and reversible votes.

### 4. Qualitative Gets / Gives up trade-offs, versioned changes, and group closure

Drafting a plan produces a lightweight day-by-day summary paired with a qualitative **What each person gets & gives up** card per member rather than a numeric score (screens 18, 19). Any broken hard limit blocks approval until the affected person explicitly accepts it. Requesting a change from Plan or directly in chat (`"Friday with Nara and Fushimi Inari feels rushed for me"`) drafts `v2` and highlights `Eased`, `Moved`, `Added`, and `Dropped` days plus qualitative trade-off shifts per person (screens 21, 22). Explicit approval by all members (`Approve` or `I can live with it`) yields closure while keeping **Undo**, **Restore v1**, and **Reopen** one tap away (screens 23, 24).

## (e) Stakeholders and impact beyond the immediate users

- **Balance of voice within the group:** blind votes prevent anchoring by the loudest member, hard-limit checks protect tighter budgets, and chat-native action cards let low-engagement members participate without maintaining a separate planning board. Automation bias (anchoring on the first of three AI compromises) remains an empirical question to test.
- **Consent and non-users:** the onboarding consent card and per-person **Data permissions** (`Group chat` and `AI processing` switches, plus **Download my data** and **Delete my data from this trip**) let members opt out of AI reading at any time (screens 03, 36).
- **Destination businesses, creators, and AI providers:** cards link back to original posts/pages, never invent opening hours or prices, avoid paid ranking, and mask private limits before any optional live-model prompt leaves the server.

## (f) Limitations and what to test next

- **Rule-based offline Demo AI:** Demo AI mode uses deterministic patterns and a curated gazetteer so live demos work offline and reproducibly; real-world multilingual chat phrasing needs evaluation with consented groups.
- **No live web scraping or recency timestamps:** FairVoyage does not fetch external pages behind shared links, so missing details stay `Not found` until a member adds and verifies them.
- **Private limit inference:** showing whether a compromise fits a member with a private budget can still narrow down their threshold across multiple options.
- **Prototype session model:** personas are switched via the demo toolbar (`x-member-id` header) without production authentication, and group drop-out workflows remain future work.

## Appendix: principles used and where they come from

| Principle | Source | Used for |
|---|---|---|
| Eight Golden Rules: closure, error prevention, easy reversal, reduced short-term memory load, recognition rather than recall | Shneiderman, *Designing the User Interface*, Ch. 3 | Group approvals; conflict detection; Undo and plan versions; grouping by area |
| Conceptual model and system image | Norman | Trip stage line; `"To sort out"` |
| G2, G3, G9, G11, G13, G14, G18 | Amershi et al. (2019), Guidelines for Human-AI Interaction | Certainty badges; chat capture; author confirmation/edit; `"Why"`; profile-remembered wishes; catch-up card |
| Value-added automation; attention-aware timing; agent–user collaboration | Horvitz (1999) | Continuous organizer; catch-up card; compromise options |
| Signals not facts; productive humility; consensus meter; `"Explain the why"`; `"Suggest, don't impose"`; anticipate bad actors | Clark & Kindred (2026) | Certainty badges; `"Not found"`; blind votes & tie-breaker; `"Suggested from chat"`; extraction guard |
| Graceful failure | People + AI Guidebook (Google PAIR) | Unreadable screenshot fallback; `"Basic mode used"` fallback |
| Distributive & procedural justice; contestability and recourse | HCAI Week 6 (Suresh & Guttag; procedural justice) | Open wishes with opt-in privacy; qualitative trade-offs; `v1` → `v2` change requests |
| Trust calibration; counterfactual explanation; level-3 automation; plain language; needs of most disadvantaged first | HCAI Week 8 (Leslie, 2019) | Certainty badges; Gets / Gives up & `v1` → `v2` diff; up to 3 options; hard-limit protection |
| Privacy by design; informed consent; human-in-command | UNESCO (2022); HCAI Week 9 | Private wishes; Data permissions; human tie-breaker & plan approval |
