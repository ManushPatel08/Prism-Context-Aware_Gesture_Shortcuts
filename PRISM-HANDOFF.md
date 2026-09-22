# Prism — Project Handoff

Paste this whole file into a new chat to bring it fully up to speed.

---

## 1. Identity

| | |
|---|---|
| **Title** | Prism: Context-Aware Gesture Shortcuts |
| **Course** | CSE 518, Foundations of Human-Computer Interaction, Stony Brook University |
| **Instructor** | Prof. Xiaojun Bi |
| **Student** | Manush Patel |
| **Duration** | ~10 weeks, solo |
| **Constraints** | Web only. Laptop browser primary. Free-tier infrastructure. No hardware. |

---

## 2. What Prism is

A browser gesture system where **a single stroke means different things depending on what is under the cursor when the stroke begins.**

The same downward stroke:
- on **body text** → scroll to bottom
- on a **link** → open in background tab
- on an **image** → save image
- on **selected text** → define

Four strokes cover sixteen commands without asking anyone to learn sixteen shapes.

This is unusable from memory — nobody holds four vocabularies that swap silently under the pointer. So Prism pairs it with **feedforward guidance**: when a stroke begins, the interface renders every command still reachable from the current position and prunes those paths live as the stroke advances.

### The vocabularies (as prototyped)

| Stroke | Page | Link | Image | Selection |
|---|---|---|---|---|
| ↓ down | Scroll to bottom | Open in background tab | Save image | Define |
| ↑ up | Scroll to top | Open in new window | Open image in tab | Search this |
| ← left | Back | Copy link | Copy image | Copy |
| → right | Forward | Bookmark link | — | — |
| ↓ then → | Close tab | — | — | — |
| ↑ then → | New tab | — | — | — |

---

## 3. THE FRAMING — do not let this slip

**Weak framing (reject):** "Feedforward guidance helps people learn gestures."
Circular and obvious. You invent the gestures, then solve forgetting them.

**Strong framing (use this):** "**Feedforward guidance is what makes context-dependent vocabularies possible at all.**"
The vocabulary changes under the cursor whether the user likes it or not. Without a guide they cannot know it changed. The guide is not a training wheel — it is the enabling mechanism.

Predicted result is an **interaction effect, not a main effect.**

---

## 4. Study design

2 × 2 within-subjects, **N = 16**, single session, ~35 minutes.

| | No guide | Guide |
|---|---|---|
| **Fixed** vocabulary | works | marginal gain |
| **Contextual** vocabulary | **fails** ← the finding | works |

**Measures:** command accuracy, selection time, error rate, NASA-TLX workload.

Single session by design — no retention arc, therefore **no dropout risk**. This was a deliberate choice over an earlier 3-session retention design.

---

## 5. Technical architecture

### Direction trie — NOT the $1 recognizer

Gestures are encoded as **direction sequences over a 4-symbol alphabet** (U, D, L, R), stored per-context in a **trie**.

- Prefix matching = walking the trie
- Feedforward = rendering the current node's remaining branches
- Branching display is **exact, not approximate**

### Why not $1

$1 resamples the whole stroke, rotates by the indicative angle (centroid → first point), scales to a reference square, and translates to origin. **Every one of those requires the complete stroke.** You cannot run $1 on a half-drawn gesture, so it cannot drive live guidance. Mention this in the writeup as the road not taken — it is a genuine algorithmic point, and the source documentation does not address partial strokes.

### Implementation notes

- `PointerEvent.getCoalescedEvents()` for full-rate path capture — pointer events are throttled to display refresh and fast strokes skip targets without it
- Context resolved at `pointerdown` by walking up from `event.target` looking for a context marker
- `contextmenu` must be suppressed for right-drag — **but users still need real right-clicks**, so let the menu through if movement is under ~10px before release
- Direction segmentation: emit a token when displacement from the last anchor exceeds ~34px, snap to nearest of 4 directions, don't emit duplicates of the previous token
- Guide trigger: dwell-based (~250ms of holding still). Alternatives are immediate-then-fade, or confidence-triggered — pick one and justify it

---

## 6. Verified facts — safe to rely on

**$1 Unistroke Recognizer** — VERIFIED at https://depts.washington.edu/acelab/proj/dollar/index.html
Jacob O. Wobbrock, Andrew D. Wilson, Yang Li. *"Gestures without libraries, toolkits or training: A $1 recognizer for user interface prototypes."* UIST '07, pp. 159–168. Described as "an instance-based nearest-neighbor classifier with a 2-D Euclidean distance function, i.e., a geometric template matcher."
Family: **$N** (multistroke), **$P** (point-cloud), **$Q** (142× faster, for low-powered mobiles/wearables), **$P+** (low vision).

**Gesturefy and crxMouse do NOT show mid-stroke completions** — verified by direct search. Both use a "blind" execution model: a visual trail plus the *currently matched* command name. Gesturefy displays directional letters (L, DR) and names the action at that phase of the stroke. Neither previews branching alternatives.

**But StrokeIt and StrokesPlus can** — native desktop tools, not browser extensions, can be configured to show real-time candidate matches. So the correct novelty claim is **"no browser extension does this,"** not "nobody has done this."

**Marking menus** — Kurtenbach & Buxton, *"The limits of expert performance using hierarchic marking menus,"* INTERCHI '93, 482–487. The 8-breadth × 2-depth sub-10%-error figure is a **breadth-depth frontier, not a ceiling** (4×4 is equally inside it), and Zhao & Balakrishnan (UIST 2004) already exceeded it with simple marks — 93% vs 80%. Frame any use of this as re-measurement, never as discovery.

**Platform reality** — Chrome on Android has **no extension support at all**. On iOS only Safari supports Web Extensions (iOS 15+), requiring Xcode and App Store distribution. Firefox Android supports extensions via custom collections. **Desktop is the real target.**

---

## 7. UNVERIFIED — must be checked before relying on

1. **The OctoPocus citation.** Believed to be Bau & Mackay, *"OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets,"* UIST 2008. **Never confirmed** — search budget ran out. Verify authors, venue, year in the ACM DL, **then read the results section** and check whether the learning-vs-dependence question is already answered there. This citation appears in the proposal PDF.

2. **Whether anything already does contextual vocabulary switching.** The verified search covered mid-stroke completions only. Nobody has checked whether an existing extension swaps gesture vocabularies by cursor context. **This is the single check that could still undercut the project.**

> **Filter to apply to any new claim:** read the source paper's results section first and confirm your "open question" isn't already in it. That test refuted 9 of 25 candidates in a prior research pass — every time, the supposed gap was the paper's own reported result.

---

## 8. Risks

| Risk | Severity | Mitigation |
|---|---|---|
| **Trackpad trigger** — right-drag is a mouse idiom, and this is a trackpad project | **High** | Pilot right-drag vs Alt+drag vs long-press-then-drag in week 1, before writing recognition code |
| Contextual switching already exists somewhere | High | Search it now (see §7.2) |
| Context menu suppression annoys users | Medium | Movement threshold (~10px) before suppressing |
| Gesture collision when users define their own | Medium | Detect similarity at creation time and warn. Also a research angle in itself |
| Vocabulary ceiling — how many gestures actually stick | Medium | Measure rather than assume |
| Dead pages (`chrome://`, Web Store, new tab page) | Low | Known limitation, state it in the writeup before a reviewer does |
| Extension review delays | Low | Study runs in the testbed, not the extension — see §9 |

---

## 9. Schedule

| Week | Work | Done when |
|---|---|---|
| 1 | Direction-trie engine + trigger handling | A stroke reliably fires commands at speed; trigger works on a trackpad |
| 2 | Testbed page (links, images, text). All 4 conditions. Full logging | You can run yourself through every cell |
| 3 | Feedforward renderer + contextual vocabulary switching | Guide blooms and prunes correctly per context |
| 4 | Pilot with 3–4 people; fix thresholds | Protocol timing confirmed, logs clean |
| 5–7 | Run the study, 16 participants | All cells complete |
| 8 | Analysis | Repeated-measures ANOVA; interaction effect tested |
| 9 | Chrome extension wrapper + user-defined gestures | The demo, not the research |
| 10 | Write-up and present | |

**Critical split:** the **study runs in a plain web-app testbed**; the **extension is the demo**. The research must never depend on the extension shipping.

**Cut order if behind:** user-defined gestures → the extension → contextual image/text vocabularies (keep links).

---

## 10. Decisions already made — do not relitigate

- **Direction trie over $1 + prefix matching.** Trie is ~1 week vs ~3, and gives exact branching. $1's invariance is incompatible with partial matching.
- **Single-session contextual 2×2** over a 3-session retention study. Kills dropout risk.
- **Fixed vocabulary in the study; user-defined gestures in the extension only.** The study needs controlled vocabularies to be interpretable.
- **Desktop only.** Mobile is not viable — no Chrome Android extensions, and touch has no right-drag.
- **No OS-level integration.** A web page is sandboxed to its own viewport. System-wide gestures would require a native app with elevated permissions. Out of scope, permanently.
- **Prism was chosen over a steering-law project** ("Corridor") after direct comparison.

---

## 11. Honest weaknesses — know them before a reviewer names them

- The question is directionally obvious unless framed as the **interaction effect** (§3)
- The gap is narrow: no *browser* extension does this, but native tools approximate it
- Theory is lineage rather than mechanism — marking menus and OctoPocus position the work, they don't generate the hypothesis
- Mouse-gesture extensions have existed since roughly 2001 (Opera shipped them built in) and never went mainstream. Guidance may not be why
- The contextual vocabulary is somewhat self-created — you introduce the design, then show it needs guidance

---

## 12. Assets that already exist

**Working demo — contextual vocabularies, the core mechanic:**
https://claude.ai/code/artifact/1af89893-6d13-4fc5-a641-f87b39fbc6a2

**Working demo — OctoPocus-style guidance, three guidance levels:**
https://claude.ai/code/artifact/21d97f6a-c19b-46c9-88ca-78276113d0e3

**One-page proposal PDF** — title, abstract, intended contributions, keywords, grounding work. Byline reads "Manush Patel · Department of Computer Science, Stony Brook University." Source HTML available for re-rendering via headless Chrome.

**Draft email to Prof. Bi** requesting the project change, with the one-pager as attachment.

---

## 13. Immediate next steps

1. **Search whether any extension does contextual vocabulary switching** (§7.2). Highest-value check remaining.
2. **Verify the OctoPocus citation** in the ACM DL and read its results section (§7.1).
3. **Pilot the trackpad trigger** — three candidates, your own machine, before any recognition code.
4. **Build the direction-trie engine and trigger handling.** If prefix matching and trigger detection work reliably by the end of week 1, the rest is downhill.

---

## 14. Notes for whoever picks this up

The student wants a project that demos well and reads as real HCI — where the interaction technique is the contribution, not an app with a usability test bolted on. Prior rounds rejected: medical topics, data visualization, accessibility aimed at narrow populations, games, pure lab studies with no artifact to feel, and anything resembling a to-do app, note app, chat clone, e-commerce clone, weather app, portfolio site, expense tracker, habit tracker, quiz app, recipe finder, URL shortener, arcade clone, AI chatbot wrapper, social media clone, or fitness tracker.

Verify prior art before proposing anything. Three separate ideas died in this project's history to unchecked prior-art assumptions — a phone-pointer idea, semantic Ctrl+F, and full-text history search were all already built.

---

# Phase 1 complete — 2026-09-19

**Phase:** 1 — Requirements & User Research (PLAN dates Sep 17 – Sep 30, 2026; closed early).
Run through the `/lead` pipeline: 7 tasks, 6 dispatched to builders, 2 incidents, both resolved.

## Requirements met

| Item | Evidence |
|---|---|
| **A-9** — prior-art search + OctoPocus re-verification | `docs/memos/prior-art.md`, sourced from `docs/pipeline/FINDINGS.md` |
| **A-1** / **§2.4 constraint 2** — trigger piloted and chosen | `docs/memos/trigger-pilot.md`, data in `docs/pipeline/PILOT-RESULTS.md` |
| **A-3, A-4, A-6, A-7** — study design operationalised | `docs/protocol/STUDY-PROTOCOL.md` |
| **A-5** — consent, no IRB assumed, contingency stated | `docs/protocol/CONSENT.md`, `docs/protocol/RECRUITING.md` |
| **FR-20** (design side) — Latin square keyed to participant index | `STUDY-PROTOCOL.md` §5.1 |
| **NFR-07** (design side) — consent gate, index-only IDs, local-only | `CONSENT.md` |
| **NFR-09** — zero-dependency scaffold | `package.json` (empty `dependencies`), `npm run verify` green |

VRM rows verified this phase: **none by design** — PLAN assigns no VRM rows to Phase 1.
Verification commands now exist: `npm run check`, `npm test`, `npm run verify` (all passing, zero packages installed).

## The two open research risks — resolved, but the novelty claim narrowed

**§7.2 materialised.** crxMouse's "Super Drag" already maps the same direction to different commands by content
type — verified on its own Chrome Web Store listing (link `→` = open in new tab; text `→` = search in new tab).
easyGestures N and Circle Mouse Gestures also vary command sets by link/image/selection and show every option
before commit. **The claim "no browser extension varies commands by cursor context" is dead. Do not use it.**

What survives: no browser extension pairs *multi-token stroke* vocabularies that swap by context with *live
branching feedforward that prunes as the stroke advances*. crxMouse has context with zero guidance — an
existence proof for exactly the unguided-contextual cell the study predicts fails. §3's interaction-effect
framing holds and now has a real-world referent.

**§7.1 discharged.** Bau & Mackay, *OctoPocus*, UIST '08, **pp. 37–46** — confirmed, page range added to the
pending SRS fix. Exp 1 N=16, Exp 2 N=12. **Its results already answer the dependence question**: gestures
trained with OctoPocus produced significantly fewer errors in *unaided* trials (4% vs 8%) and lower final
error (27% vs 43%). "Does feedforward create dependence?" is closed and must never be posed as this project's
question. It assumes one fixed command set throughout; its own future work is hierarchy, not context. Its
250 ms novice-display delay matches FR-10.

## Trigger decided

**Right-drag.** Piloted on this machine (Windows 11 / Chrome), 2 of 6 cells: right-drag × mouse and
right-drag × trackpad. Both 10/10 armed, 0 false arms, **0 accidental context menus**, median press-to-arm
256 ms (mouse) and 274 ms (trackpad). Thresholds unchanged: 10 px / 34 px / 250 ms. FR-01 and FR-02 need no
amendment. **Handoff §8's joint-highest risk — "right-drag is a mouse idiom, and this is a trackpad project" —
is retired**, under an explicit n=1, single-operator, Windows/Chrome scope.

## Requirements still open

- **Three SRS amendments + one new FR, drafted and awaiting approval** in `docs/pipeline/DECISIONS.md`;
  `docs/SRS.md` is untouched. (1) §1.4 ref 3 page range; (2) FR-17 gains a `phase` field so practice trials are
  logged; (3) FR-18 gains a run ordinal so repeated blocks are distinguishable; (4) **new FR-24** — the
  extension demonstrator shall let the user pick their trigger from the three candidates and persist it.
  FR-24 is scoped to the extension only: a per-participant trigger in the study testbed would confound trigger
  with condition and make NFR-03/NFR-04 uninterpretable.
- The handoff's own §3/§6 framing text and the SRS have **not** been re-baselined against the prior-art finding.
  PLAN §Phase 1 exit criterion 1 allows "framing adjusted and re-baselined"; the adjustment is written and
  argued in the memo, but editing those documents needs the student's approval.
- `CONSENT.md` contact placeholder and `RECRUITING.md` room placeholder are unfilled; both documents are
  marked not-frozen.

## Incidents

1. **T5** — consent copy promised deletion on withdrawal while `STUDY-PROTOCOL.md` §9.4 said "delete nothing".
   Ruled that they govern different things; fix task **T7** scoped retention to within-session trial data and
   made deletion-on-withdrawal explicit, defaulting to deletion when a participant's intent is unclear.
2. **T4** — surfaced 10 protocol/SRS tensions rather than deciding them (correct behaviour). Seven resolved in
   `docs/pipeline/DECISIONS.md`; three became the amendment batch above.

Two accepted deviations: `npm test` uses a glob (Node 24 rejects a bare directory); `tools/trigger-pilot/pilot.js`
is a classic script because `type="module"` is blocked over `file://`.

## Known limitations that could affect the user study

- **The pilot is n=1, one operator, one machine, two of six cells.** Alt+drag and long-press-then-drag were
  never piloted; they are set aside on stated non-measurement grounds, not because they lost a comparison.
  Blocks 1 and 2 are not independent — block 2 followed block 1 on the same hands, so the trackpad's flat
  ~270 ms profile reflects warm-up already spent, not a device advantage.
- **FR-02 has an unmeasured failure direction.** The harness counted menus that appeared when they should have
  been suppressed. It never counted a *deliberate* right-click whose menu was wrongly suppressed by pointer
  drift past 10 px. Trackpad trial 6 armed in 7 ms — the pointer had already crossed the threshold at press
  time — so drift-at-press is real on this hardware. **Phase 2's FR-02 verification must include deliberate
  trackpad right-clicks, not only mouse ones.**
- **Press-to-arm and guide dwell are the same order of magnitude** (256/274 ms vs FR-10's 250 ms). The guide
  may bloom while a user is still arming. Flagged for Phase 4 tuning; no change made on this evidence.
- A within-block learning effect was visible across ten trials (press-to-arm 313 → 96 ms). The medians above
  are not steady-state figures, and the protocol's practice-trial count should account for it.
- **OctoPocus Exp 2 already covers a 16-command, two-level mark set**, so the project can claim nothing from
  vocabulary size or two-token strokes. Context is the only novel axis.

## Recommended next step

Approve or amend the four SRS items in `docs/pipeline/DECISIONS.md`, and decide whether to re-baseline the §3
framing text against the prior-art finding. Then begin **Phase 2 — Lo-Fi Prototype & Design** (PLAN dates
Oct 1 – Oct 14): direction tokenizer, per-context trie, trigger controller, unit tests and the stroke-replay
harness, verifying FR-01…FR-05, FR-07, FR-09. Phase 2 is the first phase with VRM rows to pass.

---

# Phase 2 complete — 2026-09-19

**Phase:** 2 — Lo-Fi Prototype & Design (PLAN dates Oct 1 – Oct 14, 2026; closed early).
19 tasks, 6 incidents, all resolved. Zero packages installed — the project still has no dependencies.

## Requirements met — all 7 Phase 2 VRM rows pass

| Row | How verified |
|---|---|
| **FR-01** right-drag > 10 px arms | Browser, operator run: 211 px armed, 3.4 px did not |
| **FR-02** ≤ 10 px right-click keeps its menu | Browser, operator runs 1–2: 6.0 px kept the menu, 62 px suppressed it |
| **FR-03** coalesced samples fully captured | Browser: **216 logged = 216 browser-reported**, `getCoalescedEvents` available (A-8) |
| **FR-04** 34 px tokenization, 4-way snap, no duplicates | `npm test` — tokenizer suite |
| **FR-05** unmatched release executes nothing | `npm test` + replay fixture `unmatched-right-left` |
| **FR-07** per-context tries, matched against active context only | `npm test` + fixtures `context-page-down` / `context-link-down` |
| **FR-09** command executes on release, not while held | `npm test` — engine suite |

**Verification:** `npm run verify` exit 0 · **118 tests, 0 failures** · replay harness **9 fixtures, 0 diverged**,
two runs byte-identical (NFR-10).

## What exists now

`src/engine/` — `tokenizer.js`, `trie.js`, `trigger-controller.js`, `engine.js`. The tokenizer and trie are
pure and DOM-free so the replay harness drives them under Node; the controller takes its DOM surface by
injection. `tools/replay/` (9 fixtures), `tools/engine-check/` (browser verification page), `tools/serve.mjs`
(zero-dependency static server), `docs/design/` (lo-fi layout + walkthrough).

## Requirements still open

- **The four SRS amendments remain unapplied** — the student asked to see each before approving; the wording was
  supplied and no decision has been given. `docs/SRS.md` is untouched. FR-17's `phase` field is the urgent one:
  **Phase 3 builds the trial logger.**
- **Study device undecided.** Protocol §11 Q1's device half is deliberately still open.
- **FR-06 / the DOM half of FR-07** — Phase 3, as planned.
- Consent contact and recruiting room placeholders still unfilled.

## Phase 2 exit criteria

1. **All Phase 2 VRM rows pass — MET.**
2. **A stroke reliably fires commands at speed, on a trackpad — PARTIALLY MET.** The operator reports medium
   strokes reliable and was not able to judge the extremes; no case isolated speed. Objective data is
   reassuring within the range exercised (220 px in 629 ms with zero sample loss), but the deliberate
   fast-stroke extreme was never run. **Do not record this as fully met.**
3. **Lo-fi walkthrough completed without protocol contradictions — MET IN SUBSTANCE, NOT IN FORM.** Nobody
   physically walked steps 0–12. A documentary cross-check of all 18 checklist items was done instead, by an
   agent that wrote neither document, plus two behavioural questions answered by the student. All 18 rows now
   read YES. A physical walk is still worth doing before Phase 4's pilot, when the testbed exists and can be
   walked for real.

## Incidents

1. **Stale Phase-1 guard.** `tests/scaffold.test.js` asserted `src/` must not exist, failing every Phase 2
   task. Moved forward to guard `src/testbed/` (Phase 3) rather than deleted, preserving the intent.
2. **ES modules will not load over `file://`.** The browser check could not import the real engine. Ruled:
   serve over localhost using Node built-ins only. NFR-09 intact; `npm run serve` added. **Phase 3's testbed
   will need the same — this is now the standard way to open anything under `tools/` or `src/testbed/`.**
3. **A builder left an orphaned test server running** — a `node -e` one-liner with no path-containment check,
   bound to `0.0.0.0` rather than loopback, serving the project directory to the local network. Killed. It
   also made the real `serve.mjs` briefly appear to have an arbitrary-file-read flaw; re-testing cleared it
   (21/21 traversal forms return 403). A stray-process check is now part of round-end verification.
4. **The browser check mis-attributed its own evidence.** Run 1 reported 7 pass / 4 fail; on inspection the
   engine had passed everything it was actually asked. Contextmenu counters leaked between cases, and the
   drift case was run on a mouse with 67–122 px "drift" — a gesture, not a drift. Fixed with per-press
   evidence scoping, a disagreement override, drift classification, and a trackpad requirement. Run 2: 6/6.
5. **Six design/protocol contradictions**, found by a documentary cross-check. The worst: `LOFI-LAYOUT.md`
   printed the block order "C A D B" for ordering index 3 — **not a row of the Williams square at all**, where
   the protocol gives C → D → B → A. It would have been copied into the Phase 3 testbed and silently broken
   the counterbalancing. Also: a "Void current trial" control no protocol path permits; the experimenter panel
   showing trial counts, condition and the remaining block order on the participant's own screen; and the
   lo-fi spec still re-anchoring the guide per token against an existing ruling.
6. **Two of those fixes did not land and were reported as done.** The panel-collapse fix contradicted itself
   ("collapsed for the whole of every block", then "the operator expands it between trials"), and the
   counterbalancing fix corrected the panel but left the walked trial on the old participant. Caught because
   the re-check was assigned to an agent that had not written the fixes. Both were redone and re-verified.

## Known limitations that could affect the user study

- **The 10–34 px dead band.** The menu is suppressed at 10 px but a token needs 34 px, so a press in between
  eats the user's context menu and can never produce a command. Across two operator sessions **9 of 32 presses
  (28%) landed there**, none of which could have produced a token. Those were deliberate test gestures, not
  natural clicking, so 28% is **not** an incidence rate — but the band is easy to land in and fails silently.
  Options recorded for Phase 4 (raise the gate; require a token before suppressing; restore the menu on a
  release that produced no token). **Not changed here:** A-1 puts threshold tuning in the pilot, not in a
  lead's judgement mid-phase.
- **Fast-stroke reliability is unmeasured**, as above.
- **The pilot behind the trigger decision is still n=1, one machine, two of six cells.** Unchanged from Phase 1.
- **The operator finds the mouse more comfortable than the trackpad.** Weak evidence — n=1, and the developer
  rather than a participant — but it sits awkwardly with §8 framing this as "a trackpad project", and the study
  device is still undecided. Worth settling with the Phase 4 pilot participants rather than alone.

## Recommended next step

Decide the four SRS amendments — **FR-17's `phase` field gates Phase 3's logger** — then begin **Phase 3 —
Core Implementation (Testbed)**: FR-06 context resolution, FR-08's 16 commands, the testbed page, condition
switching, trial logging and JSON export, verifying FR-06, FR-08, FR-13, FR-14, FR-15, FR-16, FR-17, FR-19
and NFR-09.

---

# Phase 3 complete — 2026-09-19

**Phase:** 3 — Core Implementation (Testbed) (PLAN dates Oct 15 – Oct 28, 2026; closed early).
12 tasks, 2 incidents. Zero packages installed — the project still has no dependencies.

## What exists now

A working study testbed, served by `npm run serve` at `/src/testbed/index.html`:
`index.html` + `testbed.css` (article with 8 link / 6 image / 9 selectable / 9 page markers, all inline SVG,
no network), `context-resolver.js`, `commands.js` (all 16 cells), `conditions.js` (the 2 × 2),
`trial-engine.js`, `logger.js`, `export.js`, `main.js`, `panel.js`.

**Verification:** `npm run verify` exit 0 · **273 tests, 0 failures** · engine coverage **98.84% line**
(branch 91.24%), every engine file ≥ 90% — **NFR-09 met**, measured with Node's built-in coverage, nothing installed.

## Requirements met

| Row | Evidence |
|---|---|
| **FR-06** | All four contexts resolved from real presses, selection included. Precedence applies across the whole ancestor chain, so an outer `image` beats a nearer `link`. |
| **FR-08** | All 16 cells implemented and unit-tested; **14 of 16 executed by a human** in the browser. |
| **FR-13** | No guide rendered, `guideOnsetAt` null on all 28 operator trials, commands still executed. |
| **FR-14** | DOM marker count run against the page: 8 / 6 / 9 / 9 against a ≥ 5 bar. |
| **FR-15** | Conditions A and C exercised live, no reload. **B and D never selected.** |
| **FR-16** | 24 prompts → 24 records; advanced on completion and on abandonment alike. |
| **FR-17** | All 13 values on every record, 12 always populated, `phase` correct. |
| **FR-19** | Two session exports parsed cleanly; no network request at any point. |
| **NFR-09** | 98.84% engine line coverage; testbed runs as bare static files, `node_modules` absent. |

**SRS amendment applied, student-approved:** FR-17 gained a **trial phase (practice / test)** field — the record
is now 13 atomic values, 12 always populated. `docs/VRM.md`'s FR-17 row and `STUDY-PROTOCOL.md` §8 were brought
into line (the renumbering cascaded through §2, §9.3, §10.2 and §11). **This was the amendment with a deadline,
and it was decided before the logger existed rather than after.** Its value showed immediately: the operator's
practice block logged 4 trials in full while reporting `analysed: 0`.

## Requirements still open

- **FR-08** — `close-tab` (page ↓→) and `copy` (selection ←) were never executed by a human.
- **FR-15** — conditions **B** and **D** were never selected, so "all four" is not evidenced.
- **FR-13** — satisfied in substance; the formal 10-second dwell was not performed.
- **Three SRS amendments still unapplied**: the §1.4 citation page range, FR-18's run ordinal, and new FR-24
  (extension trigger picker). None blocks Phase 4. `docs/SRS.md` is otherwise untouched.
- Consent contact and recruiting room placeholders remain unfilled.

## Phase 3 exit criterion

*"The author can run themself through every cell of the 2 × 2 end to end with complete logs."*
**MET IN SUBSTANCE, NOT IN FULL.** Two complete sessions ran end to end — consent, practice, a 24-trial logged
block, export — with complete 13-value records throughout. But only **two of four conditions** and **14 of 16
cells** were exercised. The student judged the remainder not worth grinding through unguided, and that judgement
is sound: see below.

## The operator run, and what it actually showed

Session 2 (condition C, 24 trials): **accuracy 0.75, 18 correct, 6 incorrect, 2 abandoned, mean selection time
422 ms.** All four contexts exercised, selection included.

The two abandoned trials were the two-token strokes (`close-tab`, `new-tab`). The lead's first reading was that
this showed a **motor** difficulty with the 34 px second segment. **The operator corrected it: they did not know
which stroke the prompt wanted.** Recall, not motor — and the same explains the `copy` / `copy-link` /
`copy-image` mix-ups.

The distinction matters because the two point at opposite responses: a motor problem is a Phase 4 threshold
question, while a recall problem is **not a defect at all** — it is the condition under test. The operator was
in **condition C: contextual vocabulary, guide absent**, the exact cell the study predicts will fail, and it
failed in the predicted way. The operator's own summary: *"after the guide user will know what to do and which
direction to choose."*

**Stated carefully:** the operator designed the vocabulary, was not trying to memorise it, had a reference table
to hand, and n = 1. This is **consistent with** the hypothesis, not evidence for it. It is worth nothing in the
write-up beyond a design anecdote — but it is a reasonable prior that participants will do the same.

**Separable finding that survives regardless:** **4 of the 6 errors were targeting errors** — the right stroke
begun on the wrong element type — not mis-drawn strokes. Different cause, different remedy; worth splitting in
the Phase 5 analysis.

## Incidents

1. **The phase-boundary guard blocked the phase for the second time running.** `tests/scaffold.test.js` asserted
   `src/testbed/` must not exist; Phase 3 creates it. Moved to the **final** boundary (the Phase 6 extension
   directory) so it covers Phases 3–5 without further edits. **Lead error:** I knew the guard pointed at
   `src/testbed/` when I wrote the Phase 3 context and should have moved it pre-emptively.
2. **Panel refusals were invisible.** "Start practice" appeared dead: `canStart()` was setting an explanatory
   message, but `#panel-message` sat ~110 lines of markup above the button, off-screen in the scrolled panel.
   Moved directly beneath the block controls with a high-contrast field and scroll-into-view. **This would have
   hit the experimenter mid-session with a participant sitting there.** The diagnosis also corrected the lead's
   guess that a block was already running — the Start buttons live inside the panel body that F-5 hides during a
   block, so a running block makes them unpressable.

## Known limitations that could affect the user study

- **`copy` / `copy-link` / `copy-image` share a word across three contexts.** Near-identical names make recall
  harder, loading the very measure the study attributes to guidance. Worth reviewing before the Phase 4 pilot.
- **The banner is never reset after a block ends** — it keeps painting the last prompt, so the page can show a
  live-looking trial when nothing is running. It misled both operator and lead during this phase; it would
  mislead an experimenter about study state. **Known, unfixed, carried to Phase 4.**
- **Two-token strokes remain unexecuted by a human.** Whether they are easy to produce once known is untested.
- The 10–34 px dead band from Phase 2 is unchanged and still carried to Phase 4 tuning.
- The trigger pilot remains n = 1, two of six cells, and the study device is still undecided.

## Recommended next step

**Phase 4 — Hi-Fi Build, Integration & Pilot** (PLAN Oct 29 – Nov 10): the feedforward guide renderer
(FR-10, FR-11, FR-12), NASA-TLX (FR-18), Latin-square ordering (FR-20), performance instrumentation (NFR-01,
NFR-02), accessibility (NFR-06), privacy (NFR-07), cross-browser (NFR-08), determinism (NFR-10), and the 3–4
person pilot. The pilot is where the 10–34 px dead band, the study device, and the command-naming risk are all
settled together with real participants rather than by lead judgement.

---

# Phase 4 + Extension demonstrator — 2026-09-19/20

**Two phases in one entry.** Phase 4 is **code-complete but NOT closed**; the extension demonstrator was then
built out of PLAN order at the student's request. Neither has passed its exit criteria, because both need a
human in a browser. Read the "What is actually outstanding" section before planning anything.

**Verification at time of writing:** `npm run verify` exit 0 · **648 tests** · replay 200 fixtures 0 diverged ·
a11y 302 PASS 0 FAIL · privacy clean · engine coverage 98.87% · zero dependencies, still.

## Phase 4 — Hi-Fi Build, Integration & Pilot (14 tasks)

Built: the feedforward guide (`guide.js`), live pruning (`guide-prune.js`), always-on latency instrumentation,
NASA-RTLX + SUS (`questionnaires.js`), Williams-square ordering (`ordering.js`), zero-dependency accessibility
and privacy audit tools, and a 200-fixture replay corpus of which **112 are the operator's real recorded strokes**.

**Four SRS amendments, all student-approved and applied:**

1. **FR-17** gains a trial **phase** field (practice/test) — 13 atomic values, 12 always populated.
2. **FR-18** gains a **run ordinal** that actually increments on a repeated block.
3. **FR-10 amended** — the dwell runs **from the press**, not from active capture. Reason: press-and-wait is the
   natural instinct, and a participant in a guided condition who never discovers the guide is **functionally
   unguided while counted as guided**, which attenuates the very interaction effect the study exists to measure.
4. **FR-24 added** — return-to-origin cancel: within 10 px of the press origin the prefix resets to the trie
   root and the guide re-blooms. VRM coverage **33 → 34 rows**. NFR-08's suite was then extended to cover it
   (21 checks × 12 cells = 252).

**FR-02 was deliberately NOT amended.** A ≤ 10 px release still opens the native context menu **even if the
guide bloomed during the hold**. Suppressing it would have widened the measured 10–34 px dead band into "any
press held a quarter-second also loses its menu". A guide flashing before a menu is cosmetic; eating
right-clicks is a defect.

## Operator sessions — three 24-trial blocks, same person

| Session | Condition | Accuracy | Mean selection time | Abandoned |
|---|---|---|---|---|
| 1 | C — contextual, no guide | 0.750 | 422 ms | 2 |
| 2 | D — contextual, guide | 0.875 | 2652 ms | 2 |
| 3 | D — contextual, guide | **0.958** | **1606 ms** | **0** |

**All 16 cells are now executed by a human.** `close-tab` (`D,R`) and `copy` (selection `L`) were abandoned in
the unguided session and completed once the guide existed.

**This is not evidence.** One participant, repeated exposure, learning fully confounded with condition and
order. It shows the mechanism works, not that it helps. Directional only.

**A lead finding was corrected by the operator.** The two abandoned two-token trials were first read as a
*motor* difficulty with the 34 px second segment. The operator said plainly they simply did not know the
stroke. Recall, not motor — which points at the opposite response: not a threshold to tune, but the condition
under test. They were in condition C, guide absent, and it failed in the predicted way.

**A second lead finding was walked back.** `copy` / `copy-link` / `copy-image` confusion was recorded three
times and flagged as a naming defect. Session 3 produced **zero** such errors. It is a recall artifact that
dissolves with familiarity. The pilot should **measure** it, not assume it.

## Extension demonstrator — out of PLAN order (8 tasks)

**Phase 6 proper cannot start:** its entry criterion is study data in hand, and the ANOVA, write-up, demo
rehearsal and VRM close-out all depend on it. Only the extension task is independent. FR-21/22/23 are **Could**
priority and **first on PLAN's cut list**; the research does not depend on the extension shipping.

MV3 extension at `src/` (**not** `src/extension/` — Chrome resolves resources only beneath the manifest folder
and normalises `..` away, so the engine was otherwise unreachable). A copy step **was** available — SRS §2.4 c5
scopes the no-build rule to the testbed — and was **rejected**: a copied engine can drift from the one the
study validated. The demonstrator loads the live engine files.

Permissions are exactly **`["bookmarks", "storage"]`**, each justified in `background.js` with a named spender.
`chrome.windows.get` is called without `populate` so `"tabs"` stays unnecessary.

**Operator-confirmed in Chrome on a live Wikipedia page:** the real engine loads from `src/engine`, and `D`
resolves to *open-in-background-tab* on a link versus *scroll-to-bottom* on the page — the contextual switch
itself, running in an extension. `link U` opens a real new window; the five browser-privileged commands are
performed natively rather than simulated.

**The standing constraint held: `src/engine/` and `src/testbed/` were untouched across every task of both
phases.** The study instrument is exactly as it was when it went green.

## What is actually outstanding — all of it needs a human

1. **THE PILOT — 3–4 people.** `docs/protocol/PILOT-GUIDE.md` is self-contained. It exists to settle four
   things no amount of building can: the **10–34 px dead band** (9 of 32 presses landed in it), the **study
   input device** (still undecided — the operator finds the mouse more comfortable, which sits awkwardly with
   §8 calling this a trackpad project), whether the **simulated commands feel convincing**, and whether
   **naive** users confuse the copy commands. **Timing is the one that can invalidate the study**: a naive
   participant may take 50 minutes against a ~35-minute budget, and that must be found before 16 people run.
2. **NFR-08 — 0 of 12 combinations.** 6 BLOCKED, no macOS on this machine; 2 need Firefox installed; 4 are
   ready and merely await an operator. **Must priority, inside PLAN's study-readiness gate.** Either borrow a
   Mac, or amend NFR-08 to Windows-only and declare the limitation in the write-up.
3. **FR-10, FR-11, FR-12, FR-18, NFR-06, NFR-07** — AWAITING OPERATOR in a browser. The **press-and-hold
   bloom** has never been tried by hand.
4. **FR-21, FR-22, FR-23** — AWAITING OPERATOR. 22-step script in `docs/pipeline/VERIFICATION-EXT.md` §4,
   including the Chrome restart FR-22 actually requires.
5. **Two amendments still unapproved:** the §1.4 OctoPocus page range, and **FR-25** (extension trigger picker
   — renumbered because FR-24 went to the cancel).
6. **Undecided:** whether guide onset should record *which kind* of bloom produced it. One field now;
   unanswerable once 16 sessions have run. It bears on the "enabling, not remedial" claim.

## The gate

**Phase 5 may not begin.** PLAN requires every Must-priority FR/NFR from Phases 2–4 to pass first, and NFR-08
is at zero. This is not a formality: running 16 participants on a browser/OS combination the suite has never
passed on is how a study loses its data.

## Known limitations that could affect the user study

- **The 10–34 px dead band.** The menu is suppressed at 10 px but a token needs 34 px, so a press in between
  eats the context menu and can produce no command. 9 of 32 operator presses landed there — deliberate test
  gestures, so not an incidence rate, but the band is easy to hit and fails silently. **Pilot decides** (A-1).
- **Guide discoverability.** The guide arms only after the FR-01 arm gate, so press-and-wait showed nothing —
  the operator hit this and thought the feature was missing. FR-10 was amended to bloom from the press, but
  **whether naive users discover it is untested**.
- **NFR-01/NFR-02 pass in the harness only** — Node + DOM shim, JS cost, browser paint excluded. What is
  verified is that our code is not the bottleneck, not end-to-end latency.
- **The trigger pilot remains n=1**, one machine, two of six cells.
- **The extension cannot act on `chrome://` pages, the Web Store or the new tab page** (A-10 — a Chrome
  restriction on all extensions), does not run in iframes, and loses to sites that handle right-drag themselves.

## Recommended next step

**Recruit and run the pilot.** Everything else is either operator verification that takes minutes or a decision
that takes seconds. The pilot is the only outstanding item with real lead time, and it gates Phase 5 — which
gates the analysis, which gates the write-up, which is due **Dec 4**. The project is currently ~6 weeks ahead
of PLAN, so this can be done well rather than hurriedly — but that slack only helps if it is spent.

---

# Scope cut, VRM close-out and write-up groundwork — 2026-09-21

Work done while the pilot could not run. **No phase completed here.** Phase 4 remains code-complete and
un-exited; Phase 5 has not begun and is still gated.

## CORRECTION — a factual error in this document

**§2 of this handoff says "Four strokes cover sixteen commands." That is false, and it has been false since
the project began.** SRS §3.2 reaches 16 commands through **six distinct stroke shapes** — `D`, `U`, `L`, `R`,
plus the two-token `D,R` and `U,R`. Counting the table: page 6 + link 4 + image 3 + selection 3 = 16.

The charitable reading is "four *directions*", with the two-token strokes as compounds of them — defensible if
said that way. Stated as "four strokes", it is wrong, and it is the kind of line a reviewer checks against the
vocabulary table on the same page.

Found by a builder drafting the related-work section, which went to SRS §3.2 and counted rather than repeating
the brief it was given. **The claim must be corrected wherever it is restated, including `PrismProposal.pdf`.**

## NFR-08 narrowed to Windows 11 — a deliberate scope cut

NFR-08 required the acceptance suite to pass on **3 browsers × 2 OS**. No macOS machine exists on this project,
so 6 of its 12 cells were permanently BLOCKED and the requirement could never pass — blocking PLAN's
study-readiness gate indefinitely.

**Narrowed to Windows 11 only: 6 cells, 126 checks.** The 21-item checklist (FR-01…FR-20 and FR-24) is unchanged.

**What the cut costs, stated in the requirement itself rather than buried:** Chrome and Edge are both **Blink**,
so surviving engine coverage is **Blink and Gecko only — WebKit/Safari is untested**, and WebKit is macOS-only.
SRS §2.3 already scopes the controlled study to Chrome, so this limits **generalisability claims**, not study
validity — but that is a precise distinction, not a clean bill of health, and both the SRS and VRM notes say so.

The 6 macOS cells are recorded **CUT and never executed**, not deleted, so the original intent stays visible.
**This limitation belongs in the write-up.**

## VRM closed out — all 34 rows

Every row previously read `Not started`, including requirements verified phases earlier. Each row now carries a
status **and a pointer to the record that proves it**; zero rows lack one.

| Status | Rows |
|---|---|
| passed | 10 |
| **partial** | **15** |
| awaiting operator | 3 |
| awaiting study data | 3 |
| passed (harness only) | 2 |
| not met | 1 |

Statuses follow the records, **including against the lead's own brief twice**: FR-08's last two cells *were*
completed in the operator's condition D session (all 16 executed — still partial, because no single 16-cell
checklist run exists), and condition **D** was run twice, so only **B** is unselected for FR-15.

NFR-01/NFR-02 read **passed (harness only)** — Node + DOM shim, JS cost, **browser paint excluded**. Nothing is
marked passed on unit tests where the VRM specifies Demonstration or Analysis.

## Write-up groundwork drafted — `docs/report/`

The results-independent half of PLAN Phase 6, **1,011 lines** across three files:
`01-framing-and-related-work.md`, `02-method.md`, `03-limitations.md`.

- **18** `[TODO: needs study data]` markers. No study has run and the drafts never imply otherwise.
- **6** `[CITATION NEEDED — not verified in this project]` markers, including **NASA-TLX and SUS** — neither has
  a verified source in SRS §1.4 or `prior-art.md`, so neither was cited from memory. **The student must look
  these up.**
- Method is verbatim-accurate to `STUDY-PROTOCOL.md`. Limitations carry real numbers with sources.
- The narrowed prior-art position is stated honestly: crxMouse already varies commands by content type, so
  "no browser extension varies commands by cursor context" is **false and is not claimed**.

## Machine state

Firefox **156.0** installed, so **all 6 NFR-08 cells are now runnable** — none blocked on software.
Chrome **153.0.8010.52**, Edge **153.0.4234.48**, Windows **10.0.26200**.
**The count is unchanged: 0 of 6 cells executed, 0 of 126 checks.** Installing a browser readies a cell; it
does not verify one. Browser builds drift — Edge moved once already — so the operator records the actual build
at run time.

## Verification

`npm run verify` exit 0 · **665 tests** · replay 200 fixtures 0 diverged · a11y 302 PASS 0 FAIL ·
privacy 0 violations · engine coverage 98.87% · zero dependencies.

The privacy checker gained **enumerated-field verification** after the new `guideTrigger` field tripped its
free-text heuristic. It now checks values against constants imported from source, and its negative control
injects a person's name into the real export and confirms the checker fails on it.

## The gate — Phase 5 still may not begin

| Blocker | State |
|---|---|
| **Pilot, 3–4 people** | **Not run.** The gate. |
| **NFR-08** | 0 of 6 cells — runnable now, but unexecuted |
| Consent contact, recruiting room | Unfilled — blocks scheduling |

**Do the pilot before NFR-08.** A-1 places threshold tuning in the pilot's hands; if it moves the 10 px or
34 px values, all 126 compatibility checks need re-running.

## Outstanding for the student

1. Fill the consent contact and recruiting room (~10 min) — nothing can be scheduled without them.
2. Run the pilot (3–4 people).
3. NFR-08: 6 cells, 126 checks (~1–2 h).
4. Operator runs (~25 min): press-and-hold bloom, a 10 s dwell in A or C, **condition B specifically**, and the
   extension's 22-step script. These close many of the 15 VRM partials.
5. The six `[CITATION NEEDED]` markers.
6. Correct "four strokes cover sixteen commands" wherever it appears, including the proposal.

## Recommended next step

The pilot. Every remaining item is serial behind it, and it is the only one with real lead time. The project is
roughly six weeks ahead of PLAN, which makes this comfortable rather than tight — but only if the pilot happens.
