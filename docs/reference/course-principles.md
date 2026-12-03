# Design principles from the HCAI course (HS26)

Use these when designing features and when justifying them in `docs/DESIGN_RATIONALE.md`.

- The brief allows naming course principles, such as "Shneiderman's direct manipulation", without a citation.
- Name the principle precisely and use it for what it actually means. Do not use lay readings of the terms. For example, Shneiderman's "translational distance" is not Norman's gulf of execution.
- A more detailed extract, with slide and page numbers, is kept in the team's course folder (not in this repository).

## Shneiderman, Eight Golden Rules (Designing the User Interface, Ch. 3)

1. Strive for consistency.
2. Seek universal usability.
3. Offer informative feedback.
4. Design dialogs to yield closure.
5. Prevent errors.
6. Permit easy reversal of actions.
7. Keep users in control.
8. Reduce short-term memory load.

Also from Ch. 3:

- Interfaces should emphasize "recognition rather than recall".
- Knowledgeable intermittent users benefit from "context-dependent help".
- "Ensuring human control while increasing automation"; for example, the aviation standard to "train users when to question automation".

**Direct manipulation (Ch. 7):** continuous representation of the objects of interest, with "rapid, incremental, reversible actions whose effects on the objects of interest are visible immediately". Translational distance means the strength of the direct-manipulation metaphor (mouse vs. touch vs. VR).

**Shneiderman & Maes (1997):** direct manipulation vs. interface agents. Users must "comprehend the display", "feel in control", find the system "predictable" and be "willing to take responsibility".

## Norman (seven stages, design principles) and Norman & Tognazzini (2015)

- Discoverability, feedback, signifiers, constraints, mapping, conceptual model and system image.
- Gulf of execution and gulf of evaluation.
- **Feedforward:** "the information that helps answer questions of execution (doing)". Feedback aids "understanding what has happened".
- **Mental models:** "Mental models are usually incomplete. They may be inaccurate. They are updated as little as possible."
- **Norman & Tognazzini:** discoverability, feedback, recovery and consistency. They find Apple's stated guidelines (Deference, Clarity, Depth) correct, but criticize hidden gestures and missing visible controls.

## Amershi et al. (2019), Guidelines for Human-AI Interaction

| Guideline | Principle |
|---|---|
| G1 | Make clear what the system can do. |
| G2 | Make clear how well the system can do what it can do. |
| G3 | Time services based on context. |
| G4 | Show contextually relevant information. |
| G5 | Match relevant social norms. |
| G6 | Mitigate social biases. |
| G7 | Support efficient invocation. |
| G8 | Support efficient dismissal. |
| G9 | Support efficient correction. |
| G10 | Scope services when in doubt. |
| G11 | Make clear why the system did what it did. |
| G12 | Remember recent interactions. |
| G13 | Learn from user behavior. |
| G14 | Update and adapt cautiously. |
| G15 | Encourage granular feedback. |
| G16 | Convey the consequences of user actions: how they affect the AI's future behaviour. |
| G17 | Provide global controls. |
| G18 | Notify users about changes. |

## Horvitz (1999), principles of mixed-initiative user interfaces

1. Developing significant value-added automation.
2. Considering uncertainty about a user's goals.
3. Considering the status of a user's attention in the timing of services.
4. Inferring the ideal action in light of costs, benefits and uncertainties.
5. Employing dialog to resolve key uncertainties.
6. Allowing efficient direct invocation and termination.
7. Minimizing the cost of poor guesses about action and timing.
8. Scoping precision of service to match uncertainty and variation in goals. Example: Lookout falls back from an exact time to a day or week.
9. Providing mechanisms for efficient agent–user collaboration to refine results.
10. Employing socially appropriate behaviors for agent–user interaction.
11. Maintaining working memory of recent interactions.
12. Continuing to learn by observing.

## Clark & Kindred (2026), Sentient Design

**Tools and postures:**

- **Dedicated tools:** "single-purpose utilities, stand-alone interface with simple controls".
- **Sculptors:** refine iteratively.
- **The intelligent canvas (Ch. 6):** "generative surfaces that manifest the content or interaction the user dreams up".
- Machine learning systems "work with likelihoods, not certainties".

**Defensive design (Ch. 10–11):**

- **Vulnerable surfaces:** wrong context, bad content, broken formats, bad actors.
- **Present information as signals, not facts; productive humility:** "'I don't know' is better than a wrong answer".
- **"Smoke signals" anti-patterns:** raw confidence scores, general disclaimers, the "One True Answer".
- **Provide crucial context:** "If an alternate strand has significant risks, say so."
- **Citation:** use trusted sources only.
- **Consensus meter:** "disagreement is a feature not a failure".
- **"What are your intentions with my user?"** "Transparency is a matter of dignity and consent."
- **Explainability:** "Explain the why", "Reveal meaningful inputs", "Revise, reject, or reinforce".
- **Suggest, don't impose:** "Ignoring a suggestion should always decline the suggestion, not accept it."
- **Feedback loops:** simple rating, inline correction (recommended for summaries), comparative selection, structured flags.
- **When human judgment hurts:** "Design for disagreement."
- **Fit oversight to impact:** "Proportionality: Match oversight to risk."
- **Is it worth the risk?** "Not every experience benefits from AI intervention."

## People + AI Guidebook (Google PAIR), as used in the week 4 lecture

- **Mental models:** "Design to help the users form appropriate mental models of the system's capabilities".
- **Errors and graceful failure:**
  - weigh situational stakes and error risk;
  - can people recognize when the system fails?
  - consider failures beyond immediate users: "An AI failure for immediate users could be low-stake, but the impact could amplify downstream causing high-stake problems".
- **Explain why a result could not be given, and provide alternative paths forward.**

## Week 6: Fairness

- **Allocative vs. representational harms** (Suresh & Guttag).
- **Seven sources of harm:** historical, representation, measurement, aggregation, learning, evaluation and deployment bias.
- **Distributive justice** (equality, equity) vs. **procedural justice** ("Fairness and transparency in the decision-making processes").
- **HCAI requirements from procedural justice:** Accountability, Transparency, Consistency, Corrigibility ("Who/what decides the final outcomes?"), Fairness.
- **AI Fairness Checklist:** expected stakeholders are "people who will use the system, people directly or indirectly affected by the system, society". Also: "Consider who the system will give power to and who it will take power from".
- **UX approach to fairness:** "Who has a stake? Who can be harmed? How might they be harmed? At what point might they be harmed?" Mitigations: transparency, agency, recourse, contestability, user auditing.

## Week 8: Explainability and trust

- **Trust calibration:** over-trust leads to misuse, under-trust to disuse. "One unforgivable error can lead to mistrust".
- **Directability.**
- **Counterfactual explanation:** "describing what would need to change for a different outcome".
- **Levels of automation:** level 3 "narrows the selection down to a few"; level 4 "suggests one alternative". Plus the Control × Automation quadrants, aiming for "Reliable, safe, trustworthy".
- **Leslie (2019):**
  - explain "in plain language that is understandable to non-specialists";
  - be "cognitively equitable";
  - beware automation bias and automation-distrust bias;
  - "start with the needs of the most disadvantaged first";
  - "Reasons from all affected voices must be heard and considered".

## Week 9: Ethics (UNESCO 2022 and lecture 09.1)

- **Privacy and data protection:** "informed consent", "privacy by design", and the ability to "access and erase their personal data".
- **Proportionality and Do No Harm:** the AI method must be appropriate and proportional to a legitimate aim.
- **Human oversight and determination.**
- **Transparency:** "inform users when a product or service is provided directly or with the assistance of AI systems".
- **Fairness and non-discrimination**, with effective remedy.
- **Human-in-command:** "AI provides recommendations, human decides".
- **Ethical AI system design:** "Provide channels to receive feedback from people beyond immediate users".
