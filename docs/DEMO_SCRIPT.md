# FairVoyage: five-minute demo for the oral exam

One person drives the laptop; another can speak the "Say" lines. You act as **Alex** throughout. The other group members act through the demo toolbar's **Demo actions**, so you never switch windows. Every click below was checked against the current build in Demo AI mode.

## Before the exam (10 minutes earlier)

1. Start the app: `docker compose up` (built the day before with `docker compose up --build`), or `npm run build && npm start`. Open <http://localhost:8080> in Chrome.
2. Make the window wider than about 900 px, so the phone frame and the demo toolbar above it are both visible. Zoom to 110–125 % if the room has a projector.
3. In the toolbar: **Reset demo** → **Reset demo**. Leave "Show the welcome screens again" unticked. You are now Alex on the Trips screen. Docker keeps data between restarts, so always reset.
4. Check the toolbar: the badge says **Demo AI** and the dot says **Live sync**.
5. Close other tabs and turn off notifications.

## Timing

| Time | Part | Steps |
|---|---|---|
| 0:00–0:15 | Opening | 1 |
| 0:15–1:00 | Chat | 2–4 |
| 1:00–1:30 | Ideas | 5–6 |
| 1:30–2:20 | Decide | 7–9 |
| 2:20–3:10 | Plan | 10–13 |
| 3:10–3:50 | Change request | 14–15 |
| 3:50–4:10 | Approval | 16 |
| 4:10–4:45 | Blind vote and tie-breaker | 17–18 |
| 4:45–5:00 | Closing | 19 |

If you fall behind, skip steps 6, 11 and 12 and the optional part of step 18. Nothing later depends on them.

## The script

### Opening

**1. Trips** (Alex)
- Screen: "Welcome, Alex". Japan Trip shows the chip "2 to sort out".
- Say: "FairVoyage helps a group of friends get from their messy group chat to a fair plan that everyone agrees to; I am Alex, one of four friends planning Tokyo and Kyoto."
- Click **Japan Trip**.

### Chat

**2. Catch-up card** (Alex)
- Screen: the chat opens at the newest message. At the top, the card "Since you were here" with 5 messages, 3 new ideas, 1 wish to confirm and 1 new conflict.
- Say: "Instead of scrolling back to find out what happened, Alex gets a catch-up card; this answers the peer feedback that you 'have to scroll up every time'."

**3. Where a wish came from, and who decides** (Alex)
- Scroll up to the line "New since you were here". Just above it, under Alex's "Food walk in Shibuya? And Ichiran ramen is a must", tap the dotted chip **Shibuya food walk · Confirm?**.
- Screen: the quoted message with "Food walk in Shibuya" highlighted, Certainty "Extracted", Status "Suggested from chat", Visible to "The group".
- Say: "Every chip shows the exact words it came from, how sure FairVoyage is and who can see it, and what the AI picks up stays a suggestion until its owner confirms it."
- Tap **Confirm**.

**4. Organizing as the chat goes** (Alex)
- Type `Can we add a sushi lunch at Tsukiji?` in **Message** and tap **Send**.
- Say: "The organizer runs on every new message, so the new idea appears under it within a second; there is no separate 'organize' step that someone has to remember."

### Ideas

**5. One shortlist, by area** (Alex)
- Tap the **Ideas** tab, then **City / area**.
- Say: "The links people shared become one shortlist, grouped by city and area so the group does not zig-zag across town, as one interviewee put it."

**6. Why it is here, and how sure it is** (Alex)
- Tap the card **Gion Ryokan**. Show "Why it's here" and the quoted source, then scroll to **Details**: the price is **Extracted**, the hours are **Not found**.
- Say: "Each card explains its category and where each detail comes from: the $220 is taken from Sarah's booking link, and the opening hours stay 'Not found' instead of being made up."
- Close the sheet. On the way, point at the dashed card "Couldn't read this screenshot".

### Decide

**7. Everyone's wishes** (Alex)
- Tap the **Decide** tab.
- Say: "Everyone's wishes are visible to the group by default (the lock marks a hard limit, the clock a wish remembered from the profile), because our peer reviewers asked why preferences should be hidden; any wish can still be made private."

**8. A conflict, with at most three options** (Alex)
- Tap **Review 2 conflicts**.
- Say: "FairVoyage noticed that Sarah's $220 ryokan breaks Alex's $150 limit; it shows one compromise at a time, at most three, each with whom it fits, why it works and what it costs someone."
- Tap **Accept & update plan**, then **Undo** in the toast, then **Accept & update plan** again.
- Say: "Accepting is one tap, and for six seconds it can be undone."

**9. The second conflict** (Alex)
- Tap **Next conflict**, then **Accept & update plan** on "Nara + Fushimi Inari".
- Say: "Ken's relaxed pace and Mia's Nara day fit together because Fushimi Inari is on the train line back from Nara."

### Plan

**10. A draft with fairness** (Alex)
- Tap **Draft plan v1** in the green bar "All sorted. Draft the plan?".
- Screen: "Balanced Split-Stay", "≈ 91% group fairness", "Lowest: Ken 83%".
- Say: "The plan comes with a fairness score for each person and always names the person who gets least, here Ken, so nobody is left behind."

**11. How it is calculated** (Alex)
- Tap **How is this calculated?**, then close the sheet.
- Say: "The method is written in plain language: a wish is met, partly met or not met, hard limits count twice, and a broken hard limit is never hidden."

**12. What each person gives up** (Alex)
- Tap the row **Ken**.
- Say: "Each person sees what they get and what they give up; Ken gives up 'easy transit' because Friday is a long day."

**13. Share it** (Alex)
- Tap **Share v1 with the group**. Screen: "Ready to approve?".
- Say: "Sharing posts the plan into the chat, so members who never open this tab can still review it."

### Change request

**14. Ken asks in the chat** (Alex; Ken acts through the toolbar)
- Toolbar: **Demo actions** → **Ken asks to ease the Nara day**. Then tap the **Chat** tab.
- Screen: Ken's "Friday with Nara and Fushimi Inari feels rushed for me." with the chip "Change request · Fri", and FairVoyage's reply "Ken asked to ease Friday. I drafted v2: Nara stays, Fushimi Inari moves to Saturday."
- Say: "Ken does not have to open the planner: he writes in the chat, and FairVoyage turns it into a new plan version instead of leaving Alex to broker it."

**15. What changed** (Alex)
- Tap **Review v2**.
- Screen: Friday "Eased", Saturday "Moved", "Kiyomizu-dera is dropped to free up Saturday", group fairness 91% → 95%, "Ken +17 · Sarah −2 · Alex, Mia same".
- Say: "The comparison shows exactly what changed and who gains or loses, so anyone can contest it; v1 is kept and can be restored."
- Tap **Send v2 for a vote**.

### Approval

**16. Everyone agrees** (Alex; the others act through the toolbar)
- Toolbar: **Demo actions** → **Others approve the plan**. Screen: "3 of 4 approved".
- Tap **Approve v2**. Screen: "Your schedule", "v2 · 95% fair", "Confirmed by all 4 · 2 conflicts solved".
- Say: "Nothing is final until everyone approves or says they can live with it; the final plan records who books each stay and exports to a calendar."

### Blind vote and tie-breaker

**17. A blind vote** (Alex)
- Tap **‹** (Back to trips, top left), then **Summer in Iberia**, then **Vote** on FairVoyage's message at the bottom of the chat.
- Screen: "Spain or Portugal?", "3 of 4 voted · results hidden until everyone votes".
- Say: "One of our interviewees wished for a blind vote, so nobody sees a choice until everyone has voted and nobody is swayed by early answers."

**18. The tie-breaker** (Alex)
- Tap **Spain**. Screen: "It's a tie, 2–2." and three compromises; scroll to the first one.
- Say: "On a tie, FairVoyage suggests three middle grounds, each with a fit for every person, an estimated cost and its trade-off; the group picks, and the AI never casts the deciding vote."
- Optional: toolbar **Demo actions** → **Everyone picks a compromise**, then **Pick this** on "Start in Seville, end in Lisbon". Screen: "The group picked this (3 of 4)" and "The trip is now Seville and Lisbon."

### Closing

**19. What the AI does and does not do** (Alex)
- Click the **Demo AI** badge in the toolbar.
- Say: "In this demo the AI is a set of fixed rules on our own server; a live model goes through the same quote check, each person can switch AI processing off, and the AI never decides, books or makes up a price."

## If the examiners ask for more

| Topic | Clicks | One sentence |
|---|---|---|
| Where a confirmed limit came from | Japan → **Chat** → scroll up to Alex's "Love it, but my max is $150 a night." → chip **$150/night max** | A confirmed hard limit, marked Verified, with its source sentence and who can see it. |
| Private limits | As Alex: **Decide** → **Edit** (your row) → **$150/night max** → **Private** → **Save**. Toolbar: **Viewing as** → **Mia** → **Decide** | Mia sees "1 private limit" next to Alex and only whether options fit; the server removes the value from the wish, its chip and the conflict before Mia's data leaves it (Alex's own chat message is, of course, still in the chat). |
| Live sync between members | Toolbar: **Viewing as** → the arrow next to **Ken** opens a tab as Ken; put the two windows side by side and send a message in one | Each tab is a different member, and changes appear in the other tab at once over the WebSocket. |
| WhatsApp import | Trips → **+** → **Import WhatsApp chat (.txt)** → **Use sample export** → **Import & organize** → **See ideas** | We import WhatsApp's own chat export instead of running a bot inside WhatsApp, whose Business API terms have barred general-purpose AI chatbots since 15 January 2026. |
| AI processing off | **Profile** → **Data permissions** → switch off **AI processing** → open a trip chat | FairVoyage stops reading that person's messages, and the chat says "AI is off for you". |
| Older versions | Japan → **Plan** → **v1 · Older version** → **Restore v1** | Restoring creates a new draft copied from v1, so no version is ever lost. |
| A finished trip | Trips → **Lisbon in May** → **Plan** | An agreed plan: v2 at 88% fairness, approved by Alex and Mia, and Sarah can live with it. |

## If something goes wrong

- **Anything looks off:** toolbar **Reset demo** → **Reset demo**, then start again from step 1. A reset takes a second and puts every open tab back to the seeded data, viewing as Alex.
- **A demo action is greyed out:** the reason is written under it (for example "Share a plan with the group first."). Do that step first.
- **No toolbar:** the window is narrower than 500 px; make it wider.
- **A conflict is already sorted or a vote already cast:** the demo has been used; reset it.
