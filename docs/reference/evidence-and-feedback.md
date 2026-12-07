# Evidence and feedback the prototype must answer

This file collects the user-research findings and feedback that FairVoyage responds to. Every design choice in `docs/DESIGN_RATIONALE.md` traces back to something here.

## 1. Pre-trip task analysis (submitted 23 Oct 2026)

We interviewed five non-student travellers (Participants 1–5) about their most recent group trip and consolidated the pre-trip planning process into one sequence model.

| Interviewee | Planning role | Trip discussed |
|---|---|---|
| Participant 1 | Main planner ("locations and timing") | 5-day city trip abroad with two friends |
| Participant 2 | Goes along; the partner plans | 10-day overseas trip (8-hour flight) |
| Participant 3 | Main planner; shares a shortlist | Recent trips, including one hit by a train strike |
| Participant 4 | Main planner; coordinates stays and timing | Easter trip with partner and friends |
| Participant 5 | Helper; researches sights and activities | Yearly trip with four friends (six at first), three stops in Southern Europe |

**Consolidated sequence before the trip.** Trigger: friends agree to travel together. Intent: "A trip everyone enjoys and can afford, without one person doing all the work."

| Activity | What people do | Where it breaks |
|---|---|---|
| 1 Set the frame | Compare schedules and budgets (Participants 3, 4, 5) | Six schedules and budgets at once (Participant 5); a member abroad drops out (Participant 5) |
| 2 Gather ideas | Members post links and reels; the planner researches (Participants 1, 3, 5) | The chat buries links, with no price or hours (Participant 1); too many tabs, conflicting info (Participant 3) |
| 3 Consolidate | The planner copies everything by hand (Participants 1, 3, 4, 5) | Invisible manual work by one person (Participant 1); half the group won't open the board (Participant 1) |
| 4 Align and decide | Discuss in chat or in person; one planner ends up mediating alone (Participants 1, 3, 4) | Priorities unspoken until mid-trip (Participant 1); preferred places became too costly (Participant 5) |

**Focused scope ("do one thing well").**

- **Idea organization (activities 2–3).** Turn the links, reels and screenshots members post in chat into one shared shortlist with price, location and opening times, without adding a separate board that non-planners refuse to open.
- **Group alignment and decision-making (activity 4).** Make each member's dates, budget and priorities visible early, and help the group reach an explicit agreement everyone accepts instead of leaving one planner to mediate every trade-off alone.

**Out of scope:** booking execution ("who books what", confirmation tracking), calendar export, during-trip re-planning, and post-trip expense splitting.

**Implications for the AI component, from the report:**

- Participants treat AI output as a draft. Participant 1 would follow "about twenty percent" of an AI itinerary, and Participant 3 always checks transport and opening times.
- They trust a suggestion only if it explains why it fits them and shows its source context (Participants 1, 3).
- Three options is ideal for Participant 3.
- The AI proposes while the group stays in control.
- The tool must treat members fairly, so that different budgets and quieter members carry weight without false numeric precision.
- Personal data needs care: Participant 3 would share preferences and budget, but location only during the trip.

**Participants' own words (checked against the interview notes):**

- **Participant 1:**
  - "I wished there was a tool where we could all blind-vote on our priorities for each day beforehand. So I don't have to play travel therapist in the middle of a vacation."
  - "everyone finds stuff on different apps and sends it with no context. Like, where is it, how much is it, when is it open."
  - On the shared board: "half my group won't even open it".
  - "I like seeing it as clusters, because I really don't want to zig-zag across the city."
  - "unless it tells me the why"; "transparency, context, and recency"; recommendations that are "just recycling sponsored or SEO stuff".
  - Describes the start of group planning as "really messy" and centred on working through trade-offs together.
- **Participant 3:**
  - "Everywhere honestly and that's part of the problem."
  - "Three is ideal, more than five and I start to feel overwhelmed. I'd like a short summary for each option, with photos, time and cost, and a clear reason why it suits me."
  - "If recommendations are influenced by advertising, I'd want to know."
  - An AI tool once recommended a restaurant that had closed.
- **Participant 4:** choosing rooms took the most effort: "I had to find the best solution in terms of time, where we wanted to visit and in what order, as well as the budget and the type of apartment and rooms everyone likes".
- **Participant 5:**
  - "aligning on schedules and deciding where to go" took the most effort.
  - Six friends became four.
  - The preferred places became too costly.
- **Participant 2:** goes along while the partner plans, representing the low-effort member who still needs to stay informed.

## 2. Instructor feedback (compulsory feedback meeting)

1. **Think about stakeholders beyond the users and what they value.** A system that is best for users still fails if it does not fit the values, constraints and incentives of other stakeholders.
2. **Look at the ecosystem: where does the group already live?** That means their group chat and their in-person conversations. "People don't look at Notion; people may not look at yours [either]."
3. **Chat versus a structured view is a trade-off.**
   - A chat is where people already are, but old messages get buried, and the chat's chronological stream does not match the planning task.
   - A separate board gives structure but is "another place people have to look at".
   - Open question: how can changes become visible to people who mainly stay in the chat, while letting them join the decisions they care about?
4. **Drop transient voice gimmicks.** Voice is transient, while text and graphical interfaces persist and let people inspect and compare options at once. Don't keep voice features that don't serve the core task.
5. **Generate several ideas and challenge each other's assumptions.**

## 3. Peer feedback on 25 Nov 2026 (transcribed from handwritten notes)

**Prototype 1 (Idea Organizer):**

- It addresses logistic clutter: extracting messy chat input. Main risk: hallucination.
- "It's still a mess. The agent just collects and presents in a more structured [way]. It's not clear how it categorizes, not organized."
- "It[']s a one-time-off operation, doesn't [run] on an interval to check in. E.g. you have to scroll up every time."

**Prototype 2 (TripTable, private-first negotiation):**

- "Private first? Why hide others' preferences anonymously. Reveal others' preferences."
- "E.g. one guy is broke and doesn't need to hide it, so he can stay in [a] hostel by himself or simply not participate. ↑ needs to be more transparent."
- "Add link directing to other web."

**Prototype B (the combined prototype):**

- AI not just for summary, maybe more suggestions.
- UI improvement (font, overall layout).
- Recoverability for the other steps; a back option.
- Too complex, because there is too much information to comprehend.
- A quick summary of captured trip preferences from chat.
- A tie-breaker for preferences (Spain or Portugal), with compromise options.
- A welcoming page and navigation; quicker navigation with a tab nav bar.
- Turn the 4 pages into a simpler UI flow that does not repeat information.
- Generate a lightweight agreed plan based on context and preferences.

## 4. Final narrowed prototype scope

**Goal:** help friend groups move from messy group-chat travel ideas to an agreed pre-trip plan with minimal manual effort. AI captures preferences from the conversation, organizes scattered links and proposes explained compromises, while humans stay in control.

**Navigation:**

- **Chat (Home tab):** group chat with a catch-up card, a pinned trip banner, and AI-suggested preference chips (`"Suggested from chat"`) that only the message author can confirm, edit or dismiss.
- **Ideas:** automatically categorizes links, reels and screenshots by Category or City / area, with explicit certainty badges (`Extracted`, `Estimated`, `Not found`, `Verified`), exact source quotes, honest handling of unreadable screenshots, and external source links.
- **Decide:** group wishes visible by default with an optional `Private` limit toggle; conflict cards with at most 3 explained compromise options; and blind votes with an AI tie-breaker proposing up to 3 compromises.
- **Plan (Agreement & closure):** lightweight agreed-plan summary with a qualitative per-person **Gets / Gives up** trade-off breakdown, `v1` vs. `v2` change comparison, explicit group approval, and Undo / Restore / Reopen controls.
- **Profile:** default travel style, dietary needs, typical budget, and data / AI processing permissions.
