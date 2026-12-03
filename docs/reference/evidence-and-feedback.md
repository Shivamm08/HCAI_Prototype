# Evidence and feedback the prototype must answer

This file collects everything the final prototype has to respond to. Every design choice in `docs/DESIGN_RATIONALE.md` should trace back to something here.

## 1. Task analysis (submitted 23 Oct 2026)

We interviewed five travellers who are not students (P1–P5) about their last trip and consolidated the group-planning task into one sequence model.

| ID | Planning role | Trip discussed |
|---|---|---|
| P1 | Main planner ("locations and timing") | 5-day city trip abroad with two friends |
| P2 | Goes along; the partner plans | 10-day overseas trip (8-hour flight) |
| P3 | Main planner; shares a shortlist | Recent trips, including one hit by a train strike |
| P4 | Main planner; books and coordinates | Easter trip with partner and friends |
| P5 | Helper; researches sights and activities | Yearly trip with four friends (six at first), three stops in Southern Europe |

**Consolidated sequence before the trip.** Trigger: friends agree to travel together. Intent: "A trip everyone enjoys and can afford, without one person doing all the work."

| Activity | What people do | Where it breaks |
|---|---|---|
| 1 Set the frame | Compare schedules and budgets (P3, P4, P5) | Six schedules and budgets at once (P5); a member abroad drops out (P5) |
| 2 Gather ideas | Members post links and reels; the planner researches (P1, P3, P5) | The chat buries links, with no price or hours (P1); too many tabs, conflicting info (P3) |
| 3 Consolidate | The planner copies everything by hand (P1, P3, P4, P5) | Invisible manual work by one person (P1); half the group won't open the board (P1) |
| 4 Negotiate and decide | Discuss in chat or in person; the planner brokers (P1, P3, P4) | Priorities unspoken until mid-trip (P1); preferred places became too costly (P5) |
| 5 Book and divide | One member books flights, another the stays (P5) | Wrong flight booked, paid more (P5); confirmations not linked to the plan (P1) |

**Design targets.**

- **T1, gather and consolidate (activities 2–3).** Turn the links, reels and screenshots members post into one shared shortlist with price, location and opening times, without adding a tool that non-planners must open.
- **T2, negotiate and decide (activity 4).** Make each member's dates, budget and priorities visible early, and help the group reach an agreement everyone accepts instead of relying on one planner to broker it.

**Out of scope:** re-planning during the trip and settling expenses afterwards.

**Implications for the AI component, from the report:**

- Participants treat AI output as a draft. P1 would follow "about twenty percent" of an AI itinerary, and P3 always checks transport and opening times.
- They trust a suggestion only if it explains why it fits them and shows how recent its sources are (P1, P3).
- Three options is ideal for P3.
- The AI proposes while the group stays in control.
- The tool must treat members fairly, so that different budgets and quieter members carry weight.
- Personal data needs care: P3 would share preferences and budget, but location only during the trip.

**Participants' own words (checked against the interview notes):**

- **P1:**
  - "I wished there was a tool where we could all blind-vote on our priorities for each day beforehand. So I don't have to play travel therapist in the middle of a vacation."
  - "everyone finds stuff on different apps and sends it with no context. Like, where is it, how much is it, when is it open."
  - On the shared board: "half my group won't even open it".
  - "I like seeing it as clusters, because I really don't want to zig-zag across the city."
  - "unless it tells me the why"; "transparency, context, and recency"; recommendations that are "just recycling sponsored or SEO stuff".
  - Calls the group's planning "structured compromising" and says the start "is really messy".
- **P3:**
  - "Everywhere honestly and that's part of the problem."
  - "Three is ideal, more than five and I start to feel overwhelmed. I'd like a short summary for each option, with photos, time and cost, and a clear reason why it suits me."
  - "If recommendations are influenced by advertising, I'd want to know."
  - An AI tool once recommended a restaurant that had closed.
- **P4:** booking the rooms took the most effort: "I had to find the best solution in terms of time, where we wanted to visit and in what order, as well as the budget and the type of apartment and rooms everyone likes".
- **P5:**
  - "aligning on schedules and deciding where to go" took the most effort.
  - Six friends became four.
  - The preferred places became too costly.
  - A wrong flight was booked and then rebooked "very last minute" at a higher price.
- **P2:** goes along while the partner plans, so P2 is the low-effort member who still needs to stay informed.

## 2. Instructor feedback (Chat, compulsory feedback meeting)

The full transcript is in `Group_Project/Voice_Recording_Feedback/` of the course folder.

1. **Think about stakeholders beyond the users and what they value.** A system that is best for users still fails if it does not fit the values, constraints and incentives of other stakeholders.
2. **Look at the ecosystem: where does the group already live?** That means their chat apps and their in-person meetings. "People don't look at Notion; people may not look at yours [either]."
3. **Chat versus a structured view is a trade-off.**
   - A chat is where people already are, but old messages get buried, and the chat's structure does not match the planning task.
   - A calendar gives structure but is "another place people have to look at".
   - His open question: how can changes become visible to people who only live in the chat, and let them join the steps they care about?
4. **On the voice-agent idea: what necessitates voice?** Voice is transient, while text and graphical interfaces persist and let people see and arrange a lot of information at once. Don't build features just to justify voice.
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
- An AI chat to summarize the trip preferences (voice to text).
- A tie-breaker for preferences (Spain or Portugal), with compromising.
- An extension for current apps.
- A welcoming page and navigation; quicker navigation with a tab nav bar.
- Turn the 4 pages into a simpler UI flow that does not reuse (repeat) information.
- Generate a plan based on context and preferences.

## 4. The team's final plan (Mini-PRD, "TripTable v2", 2 Dec 2026, verbatim summary)

**Goal:** help friend groups move from messy group-chat travel ideas to a fair, agreed-upon trip plan with minimal manual effort. AI captures preferences from the conversation, organizes scattered links and proposes compromises, while humans stay in control.

**Navigation:**

- **Chats:** WhatsApp-style chats, with a pinned trip header linking to the Planner and Ideas.
- **Planner:** a compressed 4-step flow with persistent Back and no repeated information.
- **Ideas (organizer):** automatically categorizes links, reels and screenshots by Food, Sights and Stays, with a manual refresh/sync button and direct external web links.
- **Profile:** default travel style, dietary needs and typical budget.

**Core AI and HCAI features:**

- **Conversational preference capture.** The AI picks up dates, budget and vibe tags from text or voice-to-text. Pre-filled fields are badged "Suggested from chat" and need a tap to confirm or edit.
- **Transparent group alignment.** Each friend's preferences are shown openly, with no forced anonymity.
- **AI compromise and tie-breaker.** 2–3 concise options with clear trade-offs and external links. If the group is split (Spain vs. Portugal), an AI tie-breaker suggests a middle ground.
- **Recoverability and control.** Back on every step, inline editing, and explicit confirmation before finalizing.

**UI and usability:**

- A friendly welcome and onboarding screen.
- Chips, icons and scannable cards instead of dense paragraphs.
- Tapping the trip banner in Chats jumps straight into the Planner or Ideas.

## 5. The team's visual design ("FairVoyage", 16 static screens, 2 Dec 2026)

See `fairvoyage-v1-screens/`:

- Welcome; Chats list.
- New trip; group chat with AI chips under the messages that contain wishes.
- "2 things to sort out" sheet; Organizer with Wishes, Conflicts and Draft-plan sub-tabs.
- Conflict 1 of 2 (Budget vs. Ryokan, with suggestion "Split the stay"); Conflict 2 of 2 (Pace vs. Nara day).
- Plan v1 fairness ring at 90%, with Gets / Gives up per member; Plan v1 itinerary with lock-a-day.
- A change requested in the chat; v1 → v2 diff with fairness deltas; group approval.
- Final trip plan with booking links and "solved by" chips.
- Profile with remembered travel style; Data permissions.

Members: Alex (you), Sarah, Ken, Mia. Japan Trip: Tokyo and Kyoto, Jun 14–19.
