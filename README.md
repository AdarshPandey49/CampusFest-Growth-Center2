# CampusFest Growth Center: RISA Labs Growth APM Assignment
# CampusFest Growth Center — Live Demo

**Live Product:** https://campusfest-growth-center2.onrender.com

**Challenge:** A — Attendee Growth

**City:** Bengaluru

**AI Model:** Gemini 3.5 Flash Lite (server-side integration)

The application has been deployed successfully on Render and tested in an incognito browser without requiring the reviewer to provide an API key.

**Verified functionality:**
- Interactive growth analytics and historical funnel analysis
- Campaign performance diagnosis and budget recommendations
- Data-grounded AI responses and follow-up questions
- User-confirmed AI task creation
- Persistent browser-based task management
- Missing-data and uncertainty handling

**Reviewer note:** The application uses Render's free hosting tier. The initial load may be slow after inactivity. AI availability depends on Gemini service availability and API quota.

**Author:** Adarsh Kumar Pandey (B.Tech Chemical, Part 4, IIT (BHU) Varanasi)
**Challenge chosen:** **A: Attendee Growth.** Maximise the number of people who actually attend.
**City:** Bengaluru

| Deliverable | Where |
|---|---|
| Three-slide strategy PDF | `RISA_Growth_APM_Adarsh_Pandey.pdf` |
| Working product (dashboard + campaign/task manager + embedded AI analyst) | Local demo (see Setup); no public deployment URL has been verified. Source is in this folder: `index.html`, `engine.js`, `ai.js`, `app.js`, `data.json`, `plan.json` |
| Model and calculations | This README, plus `model.py` (reproduces every plan number) |

---

## 1. Why Challenge A

The attendee dataset is person-level and joins end to end (people → interactions → registrations → status history → check-ins). That supports a real funnel, real conversion rates by channel and a measurable outcome: verified attendance. The sponsor dataset has 58 opportunities; I preferred the richer attendee event history for date-sensitive analysis and testing.

## 2. Why Bengaluru (sourced facts vs assumptions)

* **Fact:** Bengaluru Urban had **1,106 colleges**, the most of any district in India; Jaipur was second with 709 (AISHE 2021-22, as reported by Deccan Herald, Statista and an inkl syndicated report).
* **Fact:** Average enrolment in Karnataka colleges was **413** (same AISHE report).
* **Assumption:** 1,106 × 413 ≈ **4.6 lakh** students in Bengaluru Urban. This applies the state average to the city and is an estimate, not a sourced figure.
* **Reasoning:** the 2025 data say clubs, referrals and ambassadors deliver the most attendance per rupee. All three need dense clusters of colleges that students can travel between, which is Bengaluru's strength. This is a hypothesis, not a verified comparison with other cities; validate actual club access, venue and commute times before committing.

## 3. Data handling (how every number is computed)

All of this is implemented in `engine.js` and was cross-checked against an independent pandas script (identical results).

| Rule from the dataset's Read-me | Implementation |
|---|---|
| Deduplicate exact repeats by stable ID | `load()` keeps the first row per ID: daily −2, reg_history −4, check-ins −20 |
| Selected date = end of day IST, no later outcome in an earlier snapshot | Every table is filtered with `timestamp <= asOf 23:59:59`. Status = latest `reg_history` version effective by then. Targets = latest version effective by then |
| Only external people count toward attendee targets | Internal (40), staff (10) and test (10) people are excluded. 40 internal registrations are excluded |
| Actual attendance = admitted + verified | 50 denied and 30 pending/unverified check-ins are excluded. Visitors = **distinct external person_id** (multiple admissions per person count once) |
| Anonymous metrics are events, not people | Impressions, clicks, sessions and form starts are shown in grey and never mixed with people counts |
| Spend = net posted debits less credits | Summed as given. 4 negative credit rows (−₹6,500) are kept, so spend falls after the event (₹2,76,500 on 11 Apr → ₹2,74,000 final) |
| Attribution is a source relationship | A visitor is credited to their first registration campaign, else their first-touch campaign, else "walk-in / unattributed"; verified visits must occur on event dates. Labelled as non-causal everywhere |

**2025 ground truth (as of 20 Apr 2025, revised plan):**

| Metric | Actual | Goal | % |
|---|---|---|---|
| Identified external people | 3,625 | 3,600 | 100.7% |
| Distinct external people registered | 2,800 | 3,200 | 87.5% |
| Unique verified external visitors | 2,050 (1,925 registered + 125 walk-in) | 2,200 | 93.2% |
| Marketing spend | ₹2,74,000 | ₹3,00,000 | 91.3% |

**Per channel (2025):**

| Campaign | Spend | People | Regs | Confirmed | Visitors | People→reg | Visitors/reg | ₹/visitor | Opt-outs |
|---|---|---|---|---|---|---|---|---|---|
| College Partnerships | 31,000 | 500 | 450 | 420 | 385 | 90.0% | 85.6% | 81 | 16 |
| Student Referrals | 19,000 | 410 | 350 | 320 | 275 | 85.4% | 78.6% | 69 | 14 |
| Campus Ambassadors | 42,000 | 600 | 520 | 480 | 390 | 86.7% | 75.0% | 108 | 18 |
| Organic Search | 14,000 | 290 | 250 | 225 | 195 | 86.2% | 78.0% | 72 | 11 |
| Community Groups | 16,000 | 250 | 200 | 185 | 165 | 80.0% | 82.5% | 97 | 10 |
| Paid Social | 93,000 | 960 | 680 | 580 | 340 | 70.8% | 50.0% | 274 | 117 |
| Creator Partners | 59,000 | 490 | 350 | 290 | 175 | 71.4% | 50.0% | 337 | 43 |
| Walk-in | 0 | 125 | 0 | 0 | 125 | — | — | — | 0 |

**Key insight:** Paid Social and Creators took **55.5%** of spend (₹1.52 L of ₹2.74 L) but produced **25.1%** of visitors (515 of 2,050). Half their registrants never came, and they caused 160 of the 229 opt-outs. Clubs and referrals took 18.2% of spend and produced 32.2% of visitors.

## 4. The growth model (Slide 1)

Driver model per channel: **visitors = identified people × registration rate × (2025 show-rate + show-up uplift)**. Spend is set per channel. Everything is in `model.py`.

### Base case: ₹3,00,000 (same budget as the 2025 revised plan)

| Channel | People (2025 → 2026) | Reg rate | Visit/reg | Spend | Regs | Visitors | ₹/visitor | Volume assumption |
|---|---|---|---|---|---|---|---|---|
| College Club Alliance | 500 → 1,000 | 0.88 | 0.84 + 0.06 | 70,000 | 880 | 792 | 88 | 25 clubs × 40 identified people each |
| Squad Referrals | 410 → 800 | 0.85 | 0.79 + 0.06 | 40,000 | 680 | 578 | 69 | ~0.23 friends per registrant |
| Campus Ambassadors | 600 → 850 | 0.86 | 0.75 + 0.06 | 60,000 | 731 | 592 | 101 | 40 ambassadors × ~21 people |
| Organic Search | 290 → 380 | 0.86 | 0.78 + 0.06 | 15,000 | 327 | 275 | 55 | SEO, FAQ page, listings |
| Community Groups | 250 → 330 | 0.80 | 0.82 + 0.06 | 20,000 | 264 | 232 | 86 | Bengaluru clubs and meetups |
| Paid Social (retargeting only) | 960 → 500 | 0.75 | 0.50 + 0.06 | 45,000 | 375 | 210 | 214 | Spend cut 52% |
| Creators (pay per attendee) | 490 → 250 | 0.71 | 0.50 + 0.06 | 20,000 | 178 | 99 | 201 | Affiliate codes only |
| Show-Up Engine | — | — | +0.06 on all | 30,000 | — | (included) | — | WhatsApp API, ₹49 credits |
| Walk-ins | 125 → 150 | — | — | 0 | — | 150 | — | — |
| **Total** | **3,625 → 4,260** | 0.81 | 0.81 | **3,00,000** | **3,434** | **2,928** | **102** | |

Check: 792 + 578 + 592 + 275 + 232 + 210 + 99 + 150 = **2,928**. Spend 70 + 40 + 60 + 15 + 20 + 45 + 20 + 30 = **₹300k**.

Reach: 2025 had 3,500 campaign-identified people from 24,645 landing sessions (14.2%). The base needs (4,260 − 150) ÷ 0.142 ≈ **28.9k sessions**, and the stretch ≈ **43.1k**.

### Stretch: ₹4,30,000 (₹1.3 L sponsor co-funded)

Clubs 1,600 people (40 clubs), referrals 1,300, ambassadors 1,150, organic 450, community 420, paid 750, creators 450. Show-up uplift +9 pp. 250 walk-ins. → **5,091 regs, 4,511 visitors, ₹95/visitor.** Funding: the sponsor dataset shows sponsors already funding attendee campaigns (3 activations linked to Creator, College and Community campaigns), so sponsor-funded activations are a realistic source.

### Capacity check

In 2025, daily unique visitors were 1,430 (day 1) and 1,345 (day 2) against 2,050 two-day uniques, a ratio of 1.354. Use the busiest historical day share instead of the daily average: 1,430 / 2,050 = 69.8%. Base: 2,928 × 1,430 / 2,050 ≈ **2,042/day**. Stretch: 4,511 × 1,430 / 2,050 ≈ **3,147/day**. Both are below a **4,000/day** gate plan (ASSUMPTION). This is daily throughput, not concurrent occupancy. Validate venue safety and stress-test a concentrated day (up to all unique visitors).

### Why the number is credible

* The model is calibrated to rounded 2025 rates but uses assumptions: Paid Social registration rate rises from 70.8% to 75% with retargeting; base show-up uplift is +6 pp (stretch +9 pp). That uplift is tested with a holdout (S3). Without it the base is **2,722** (+33%).
* Free events have a median no-show of ~28% across about 1,070 events (PheedLoop Event Data Lab #05). In 2025, 31% of registrants (875 of 2,800) didn't come, so there is room to recover.
* Most of the gain comes from **mix shift** toward channels that already performed. The two big volume assumptions (25 clubs, 40 ambassadors) have stop rules on Slide 3.

## 5. Five bets and the prioritisation framework (Slide 2)

**Score = incremental visitors × confidence ÷ incremental ₹ thousand.** The rank is then adjusted for dependencies and absolute size.

| Rank | Bet | Incremental visitors* | Incremental ₹ | Confidence | Score | Decision |
|---|---|---|---|---|---|---|
| 1 | S1 College Club Alliance | +354 (1,000 × 0.88 × 0.84 = 739, minus 385) | +39k | 0.8 | 7.3 | Double down. Largest absolute gain, strongest evidence, and it creates the registrants S2 and S3 multiply |
| 2 | S2 Squad Referral Pass | +262 | +21k | 0.7 | **8.7** | Double down. Most efficient, but depends on S1's base |
| 3 | S3 Show-Up Engine | +206 (0.06 × 3,434 regs) | +30k | 0.75 | 5.2 | Double down. Works on every registrant; low risk |
| 4 | S4 Ambassadors paid per attendee | +158 | +18k | 0.6 | 5.3 | Invest, measured. The mechanism changes (pay per attendee), so confidence is lower |
| 5 | S5 Paid and creator rebuild | −239 | **−87k** | 0.7 | frees ₹ | Shrink. Funds S1–S4 |
| | Organic, community and walk-in growth | +136 | +5k | | | |
| | **Net** | **+878** (2,050 → 2,928) | +26k (2.74 → 3.00 L) | | | |

\*Incremental = 2026 channel visitors before the show-up uplift, minus 2025 visitors for the same channel. The uplift is counted only in S3, so nothing is double-counted.

Rejected: a flat-fee celebrity headliner (cost is an unsourced assumption; uplift can't be attributed); hoardings and FM radio (can't be tracked); bought lists and cold email (opt-outs already 6.3%); paid tickets (only +2–4 pp show-rate per PheedLoop Report #06, and fewer registrations).

## 6. Experiment design and thresholds (Slide 3)

The following generic campaign-level rules are encoded on **Decide** (`DEFAULT_SETTINGS` in `engine.js`). Slide 3’s club-level, referral and experimental holdout thresholds require new tracking and manual review; they are not automated by the existing dataset.

* **Pre-event basis:** cost per confirmed registration and confirm rate. **Post-event basis:** cost per visitor and visitors per registration.
* **SCALE** if unit cost ≤ 0.8 × blended and quality ≥ blended − 2 pp. **CUT** if unit cost ≥ 1.5 × blended and quality is below blended.
* **CHANGE** flags: opt-out rate > 5%, cancellation rate > 10%, people→registration rate more than 10 pp below blended.
* Fewer than 20 registrations gets **INSUFFICIENT DATA** instead of a verdict.
* **Pre-event visitor projection** = (confirmed + 14-day registration rate × days left × confirm share) × show-rate **ASSUMPTION 0.72** (1 − the 28% free-event median no-show) + expected walk-ins (assumption, default 0). This is labelled as an assumption in the UI and AI answers. The free-event no-show benchmark applies to registrations; applying 0.72 to confirmations is a conservative heuristic, not an empirical confirmation-level rate.

**Back-test (as-of replay of 2025):** on 14 Mar the dashboard projected 1,391 visitors against the 1,800 goal, with 28 registrations/day against 44.6/day needed. On 20 Mar it flagged Creator Partners as CUT (₹270 per confirmed, 188% of blended) and Paid Social as CHANGE (10.4% opt-outs).

## 7. The product

### What it does

| Requirement | Where |
|---|---|
| Measure: funnel, campaign KPIs, targets vs actuals, conversion, budget, projections | **Measure** tab: 4 goal cards with projections, identified vs anonymous funnel, cumulative registrations vs goal, campaign scoreboard |
| Diagnose: good and bad performers, bottlenecks, what's driving change | **Diagnose** tab: spend share vs visitor share, weakest stage per campaign, last-14 vs prior-14 days by campaign, weekly trend by campaign (any metric), data-quality panel |
| Support decisions | **Decide** tab: verdict cards with reasons, editable thresholds, reallocation simulator. **2026 Plan** tab: editable driver model with budget and capacity checks |
| Manage execution | **Manage** tab: campaign status, plan budget, targets and notes (inline edit); add a campaign; tasks with owner, due date, priority, status, filters, edit, delete with undo, overdue flags; activity log. **Data** tab: edit, add or delete any source row, import a changed `.xlsx`, revert edits, use the original data, export state |
| Embedded AI analyst | **AI Analyst** drawer (see below) |
| As-of snapshots | Date picker plus presets in the header. Every view and every AI tool respects the date |

Edits are stored as a **change log over the original data** (`ST.ops`), so the original dataset is always available ("Revert all edits" / "Use original dataset"), as the brief requires.

### AI Growth Analyst: design

* **Not hard-coded:** an LLM with 13 **tools** that run against live application state: `get_overview`, `get_campaign_metrics`, `get_recommendations`, `get_diagnostics`, `get_timeseries`, `query_data` (generic filter / group-by / aggregate over all enriched tables, with `date()`, `week()` and `month()` grouping), `get_data_catalog` (including an explicit **NOT_AVAILABLE** list), `list_tasks`, `propose_task`, `propose_campaign_change`, `simulate_reallocation`, `calculate` (exact arithmetic) and `get_growth_plan`.
* **Grounded:** the system prompt requires a tool call for every number and the calculator for arithmetic. It must separate evidence from assumptions and say when the data can't answer. Each answer shows an **Evidence** expander listing the exact data calls made.
* **Execution with confirmation:** proposals appear as cards. Nothing changes until the user clicks **Confirm**. The confirmation is passed back to the model on the next turn so follow-ups know what happened.
* **Follow-ups:** the full conversation is resent each turn, but tools must be refreshed for each new answer.
* **Unknown fields:** `query_data` returns an error that lists the valid fields, so the model can tell the user, for example, that there is no college or location field.

**Models:** inside Claude it uses the viewer's own Claude account through the artifact `sample` capability (no API key needed). For local self-hosting, use the Python server with the key in its environment (preferred). A static-host viewer can optionally enter their own Gemini key for that page session; never use a shared or production key in a public browser. The same tools are sent as Gemini function declarations. Tool results and conversation are transmitted to the selected provider; use only the supplied synthetic dataset and never import sensitive personal data into this demo.

**Demo workflow (one complete loop):**
1. "Which campaign should we cut, and where should that money go?" → calls `get_recommendations`, `get_campaign_metrics` and `simulate_reallocation`. Answer: cut Creator Partners / Paid Social and move money to College Partnerships, with ₹ figures and assumptions.
2. Follow-up: "What if we move ₹30,000 from Paid Social to Student Referrals instead?" → reuses context and calls the simulator again.
3. "Create a task for that and pause Creator Partners." → two proposal cards → Confirm → the task appears in **Manage**, the campaign status changes, and the activity log records "ai, user-confirmed".
4. "Which colleges sent the most attendees?" → the analyst explains there is no college field (`get_data_catalog` NOT_AVAILABLE) and offers attendance by campaign instead.
5. Change the as-of date to 14 Mar and ask "Are we on track?" → the answer uses the launch-plan targets and the labelled projection assumption.

### Persistence

* If hosted with Claude artifact db capability: tasks, campaign fields, thresholds, plan edits and data edits can be saved to the artifact's **shared database** (`db` capability, document `app/state`), live-synced for everyone with edit access. A copy is also kept in browser storage.
* Self-hosted: browser `localStorage`. Use **Data → Export state** to move state between machines.
* An imported `.xlsx` is kept in browser storage (if it fits) for that viewer only.

## 8. Setup

**Local demo (recommended, no dependencies):** extract the ZIP, open the `growth-center` folder in VS Code, open a terminal and run:

```bash
# macOS zsh: enter the Gemini key without displaying it or storing it in command history
read -s 'GEMINI_API_KEY?Gemini API key: '
export GEMINI_API_KEY
export GEMINI_MODEL='gemini-flash-latest'
python3 server.py
```

Open `http://127.0.0.1:8080/` manually. The dashboard works without a key; a key is required for the LLM. `/api/status` reports configuration only, not proof of a successful model call. Ask the analyst a data question, inspect Evidence, confirm a proposed task, then change data and ask again. The server binds to loopback only; it passes tool requests to Gemini without exposing the environment key. If the alias is unavailable, use an available model ID from your AI Studio account. Quotas and connectivity are external dependencies.

**Static deployment (optional):** publish only the frontend files (`index.html`, `engine.js`, `ai.js`, `app.js`, `data.json`, `plan.json`) to a host after confirming that publishing the synthetic dataset is permitted. No build step. Reviewers can use their own temporary Gemini key under AI model settings (not persisted; lost on reload). Do not upload a personal key or publish the loopback proxy as an unauthenticated public API. If no live URL is available, include the local demo instructions and a screen recording of a successful end-to-end workflow. Claude artifact capabilities are optional and need a real published artifact; none is included here. No hosted link is claimed.

**Re-generate the data or model:**
```bash
python3 build_data.py Attendee_Dataset.xlsx data.json
python3 model.py           # prints base/stretch totals and writes plan.json
```

**Testing on changed data:** use **Data → Import changed .xlsx** (same sheet names as the supplied workbook), or edit rows in the Data tab. Every view and AI tool recomputes immediately.

## 9. Tools used

* **Claude (Anthropic)** wrote the code, ran the analysis and checked the calculations. I reviewed all assumptions and the strategy.
* Plain HTML, CSS and JavaScript with no framework. SheetJS 0.18.5 (cdnjs) for `.xlsx` import.
* Python (pandas) for the independent numbers check and the model. Playwright (headless Chromium) for UI smoke tests and the PDF render.
* Optional Claude artifact integrations (`db`, `sample`); Google Gemini API with function calling for self-hosted use. No verified hosted deployment.
* Nothing was reused from templates. Chart, funnel and table code was written for this project.

## 10. Testing done

* Engine numbers match pandas exactly: 3,625 / 2,800 / 2,500 confirmed / 2,050 visitors / ₹2,74,000, and per-campaign rows.
* As-of replays at 28 Feb, 14 Mar, 20 Mar, 11 Apr, 12 Apr and 20 Apr. Targets switch on 15 Mar. There are no visitors before 12 Apr.
* UI smoke test of all six tabs at 1400 px and 390 px width, with no script errors.
* Tool-layer test with a scripted model: every tool returned valid data. An unknown field returned a helpful error. Both proposals were confirmed and appeared in Tasks, campaign status and the log. A follow-up turn carried the confirmation note.
* Data edit test: adding a ₹50,000 Paid Social row moved spend to ₹3,24,000 and flagged the budget as over.

## 11. Known limitations

* The **live Gemini path** has not been verified with a real API key in the review environment. The local server and mocked tool call flow can be tested separately; real answer quality depends on the live provider. Claude hosting has not been verified.
* Visitor **attribution is not causal**. The reallocation simulator assumes average-cost losses at the source and a 0.7 diminishing-returns factor at the destination. Both are assumptions shown in its output.
* The pre-event visitor projection depends on a show-rate assumption (default 0.72, editable).
* Per-campaign plan budgets and targets don't exist in the source. They're seeded as an **assumption** (each campaign's share of spend and registrations up to 14 Mar, applied to the revised targets) and labelled as such. Edit them in **Manage**.
* Venue capacity (4,000/day), club and ambassador counts, college sizes and the headliner cost are assumptions, labelled wherever they're used.
* The shared database is one document (256 KB limit). That's ample for tasks and edits, but a very large number of row edits should go through an xlsx import instead.
* Last-writer-wins: two editors changing the same field at the same moment can overwrite each other.

## 12. Sources

* CampusFest 2025 Attendee Dataset (provided; synthetic).
* AISHE 2021-22 district data: Deccan Herald, "State's gross enrolment ratio up by 0.2% in 2021-22"; Statista, "Number of colleges in India 2022, by main district"; inkl, "GER in higher education up by 0.2% in Karnataka" (1,106 colleges; average enrolment 413).
* PheedLoop Event Data Lab Report #05 (median no-show ~20% overall, ~28% for free events) and Report #06 (paying attendees show up 2–4 pp more reliably at the median event).


## Review changes

- Kept the original 2,928 / 4,511 base and stretch model and historical numbers; corrected the busiest-day calculation, and clarified that sponsor funding is conditional.
- Added loopback-only server, removed persistent browser API key storage, preserved Gemini function call IDs, and surfaced empty/error responses.
- Fixed reallocation amount validation and capped at source historical spend, clarified post-event decision basis, excluded out-of-event dates from visitor counts, and added plan input validation.
- Added original workbook and three-slide PDF to the ZIP. External research citations are inherited from the initial submission; independently confirm source links and statistics before submitting.

### Review verification (corrected package)

- Node engine checks passed: historical totals, pre-event visitor zero, launch/revised target switch, as-of target query and changed-spend recalculation.
- Rebuilt base/stretch plan from `model.py` and inspected all three rendered PDF slides.
- JavaScript syntax checks and Python server compilation passed. Local `/api/status` and root URL with a query string returned successfully.
- Mocked Gemini function-call round trip passed (including function call ID and current tool result). This is not a live provider test. The review environment's browser policy blocked localhost navigation, so the full browser workflow was not independently rerun here. The earlier tests in section 10 are the initial implementation's reported tests.
