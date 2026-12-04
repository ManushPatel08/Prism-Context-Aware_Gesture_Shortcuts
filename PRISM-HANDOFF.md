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
rehearsal and VRM close-out all depend on it. Only the extension task is independent. FR-21/22/23 were **Could** at the time (raised to **Should** on 2026-09-22)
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

---

# 2026-09-22 — the M-4/M-5 human pass, and NFR-07 closed

**Phase:** still Phase 4 close-out. **Phase 5 remains gated on the pilot, which has not run.**
This session executed the accessibility and privacy work that had been sitting unrun since Phase 4,
and closed one Must-priority requirement.

## Requirements met

- **NFR-07 — PASSED.** The DevTools network capture the VRM procedure names, unrun since Phase 4, was
  taken. A **complete session** — load, practice block, logged block, questionnaire, export;
  participant P-16, ordering index 4, block order [D] → A → C → B — ran in a throwaway Chrome
  (`--disable-extensions`, fresh `--user-data-dir`) and produced **20 entries, every origin
  `http://localhost:8080`, every status 200, zero non-localhost.** Artefact:
  `docs/pipeline/nfr07-capture-2026-09-22.har`, **parsed and validated by the lead**, not accepted on
  a screenshot. VRM counts moved `passed` 10 → 11, `partial` 15 → 14; total unchanged at 34.

- **NFR-06 — advanced, still PARTLY MET.** **24 of 31 rows pass, 0 fail**
  (`docs/pipeline/M4-M5-RESULT-SHEET.md`). Nine of the eleven criteria `AUDIT-P4.md` §3.1 listed as
  undecidable-by-checker now have verdicts: 400 % reflow, text spacing, focus order, focus appearance
  and obscuring, rendered target size, forced-colour widgets, guide over images, and motion in **both**
  branches of `prefers-reduced-motion`.

## The two findings that change how the study must be run

1. **A third-party extension was executing inside the testbed page.** The console recorded
   `[jobright] helper runtime activation matched` on `/src/testbed/index.html`, with four extensions
   active in the everyday profile. An injected content script shares the event stream that **FR-01,
   FR-02 and FR-24** are measured on, so a contending extension can produce what looks like a PRISM
   defect. **No study data is affected — no study session has run.** Mitigated in the protocol (Z-T1):
   §10.1 now carries a mandatory clean-profile rule, recorded per session on the data-quality log.

2. **The condition radios cannot meet WCAG 2.5.8's 24 × 24 minimum and never will.** The composite
   target (input ∪ label) is **22.4 px tall** — the label line-height governs, 1.6 px short. They pass
   **solely** via the spacing exception. Rendered centre-to-centre is **28.39 px**, not the 24 px
   `AUDIT-P4.md` §1.7 inferred from declared geometry, so the exception holds with margin rather than
   at the boundary. **Standing constraint: any CSS change tightening that row gap below 24 px
   centre-to-centre fails 2.5.8 outright.** Conversely `#consent-affirm` was never a 20 px target —
   its bound label is hit-testable across **482 × 49.6 px**, so that WARN is resolved.

## Amendments applied (student-authorised in-session, recorded in `DECISIONS.md`)

- **`docs/VRM.md`** — NFR-07 row and status counts, as above.
- **`COMPATIBILITY-P4.md` §3.5** — the FR-17 checklist item said **13 values**; SRS FR-17 and the VRM
  have required **14** since `guideTrigger` was added under X-T6. An operator walking the list as
  written would have inspected the wrong field list **in all six cells** and left FR-17 *partial*
  after all 126 checks. **21 checks per cell and 126 total are unchanged; 0 of 6 cells remain
  executed.** This matters beyond bookkeeping: **no `press-hold` value has ever appeared in any
  export**, and FR-17's 14th field is where that would first surface.

## Requirements still open

- **NFR-06** — four rows unrun: the RTLX sliders in forced colours (they render only after a completed
  block, and none was run in high contrast), and three screen-reader rows (consent-gate text, RTLX
  scales, trial-prompt announcements). **The refusal message *is* spoken** — the highest-consequence
  assistive-technology failure the testbed could have had, on the one screen every participant must
  clear, and it does not have it. **NVDA is not installed on this machine; Narrator was substituted,
  and that substitution is recorded rather than glossed.**
- **NFR-08** — unchanged at **not met, 0 of 6 cells, 0 of 126 checks.** Now correct to execute.
- **FR-21/22/23** — unchanged, awaiting the 22-step operator run.
- **NFR-03/04/05, and the pilot-dependent rows** — unchanged, awaiting the study.

## Known limitations that could affect the user study

- **Two environmental facts can defeat NFR-07 in practice and are unanswered:** whether the study
  machine is offline during sessions, and **whether the Downloads folder — where exports land — is
  cloud-synced.** OneDrive is present on this machine. No test in this repository can detect either;
  both are recorded in the VRM row itself rather than buried.
- The `favicon.ico` 404 puts a red console error in every session. Harmless, but it should not be
  mistaken for a fault mid-session.

## Incidents

None. `npm run verify` exit 0 · **665 tests** · replay 200 fixtures, 0 diverged · a11y 302 PASS /
25 WARN / **0 FAIL** · privacy 0 violations.

## Recommended next step

**Unchanged, and now down to two minutes of work.** Fill the two contacts in `CONSENT.md` line 48 —
`PILOT-GUIDE.md:76` refuses to seat anyone without the consent text, pilot included — **then run the
pilot.** Every remaining item is serial behind it. Everything the lead can do without participants
has now been done.

---

# 2026-09-22 (second entry) — the extension demonstrator verified; *awaiting operator* is now empty

**Phase:** still Phase 4 close-out. **Phase 5 remains gated on the pilot.**

## Requirements met

**FR-21, FR-22, FR-23 — all PASSED.** `VERIFICATION-EXT.md` §4's 22-step operator script was executed
end to end in **Chrome 153.0.8010.53 / Windows 11 25H2 (26200.9168)**. §4.4 no longer reads "(not
run)" on every field. **No browser had ever been opened on this extension before today** — the prior
evidence was 28 harness cases against a DOM shim with a fake `chrome`, and §2.1 forbids closing a
**Demonstration** row on unit tests.

- **FR-21** — background-tab open with the article keeping focus; guide bloomed with **exactly four**
  reachable link commands; prune without re-anchor; FR-24 cancel ran nothing; **FR-02 survived both a
  ≤ 10 px right-click and a dwell-bloom released without movement**; A-10 observed on `chrome://`.
- **FR-22** — the binding **survived a real browser restart**, replacing Appendix C's simulated
  process boundary. Execution proved through the merged trie.
- **FR-23** — warning counts **1 / 2 / 0**, including **both collision kinds at once** on `D`/page/Back,
  and **both cancellations wrote nothing**.

**VRM:** `passed` 11 → **14**, **`awaiting operator` 3 → 0**, total unchanged at 34. **Every
Demonstration row now rests on a human at a real browser.** Recorded in `DECISIONS.md` (Z-T4).

## Where Phase 4 actually stands now

**The remaining gap is the pilot, and almost nothing else.** Of the 14 *partial* rows, **nine**
(FR-08, FR-10, FR-11, FR-12, FR-13, FR-15, FR-17, FR-18, FR-19) plus NFR-10's log half convert the
moment real participants use the instrument. Outside the pilot only **NFR-08** (0 of 126 checks) and
four unrun NFR-06 rows remain.

**Consent contacts are filled (Z-T3). Nothing blocks the pilot.**

## Known limitations

- The run used the **everyday profile** (six other extensions). Fine for these rows, and arguably the
  more realistic condition; **not** acceptable for study sessions — `STUDY-PROTOCOL.md` §10.1.
- **Pointing device is the one blank left** in §4.4.
- **Chrome drifted `.52` → `.53`** against the compatibility inventory — the second drift on this
  machine. Read builds per cell when NFR-08 runs.

## Web Store readiness — the account is purchased and most of the work is done

**Superseded later the same day.** Everything this section originally listed as blocking has been
done, under the **tenth student-approved amendment** (`DECISIONS.md`, tasks W-T10 / W-T12 / W-T14):

- **Icons** — 16/32/48/128 px, generated with Node + `zlib`, **zero dependencies** (NFR-09 intact),
  verified by re-parsing every IHDR and CRC and by hashing across runs.
- **Manifest** — `description` rewritten, `version` 1.0.0, `icons` added. **Exactly three keys changed**;
  `permissions`, `content_scripts`, `web_accessible_resources`, `background`, `options_ui` and
  `minimum_chrome_version` are byte-identical. **The shipped build differs from the verified build in
  metadata only**, so the 2026-09-22 browser run describes what ships.
- **Privacy policy and listing copy** — `docs/extension/PRIVACY.md`, `docs/extension/STORE-LISTING.md`.
- **The docs now know about it** — PLAN Phase 6 carries a Web Store submission work item scheduled
  **first in the phase**; SRS §3.5 describes the extension as demonstrator *and* distributed build;
  **FR-21/22/23 `Could` → `Should`**; **VRM untouched at 34 rows.**

**Still owed by the student:** host `PRIVACY.md` at a public URL, capture screenshots, pack `src/` as
a ZIP, and submit. **Submit early** — broad host access draws an in-depth review measured in weeks.

**Two things found while doing this, both recorded in `M4-M5-RESULT-SHEET.md`:**

1. **The extension sends user-selected text to third parties.** `content.js:201` builds
   `createDomEffects({ openRealPages: true })`, so selection `D` opens `en.wiktionary.org` and
   selection `U` opens `duckduckgo.com` with the selection URI-encoded. User-initiated and disclosed
   in the privacy policy. **NFR-07 is unaffected** — `testbed/main.js:518` sets
   **`openRealPages: false`** under the A-2 guard, so the study instrument announces the URL instead.
2. **`tools/audit/privacy.mjs` has never scanned `src/extension/`.** Its scan list is 20 files, all
   testbed and engine. Every privacy assurance this project holds is about the study instrument; the
   part now going public has been outside the audit its whole life.

**Schedule consequence, stated because it is easy to miss.** PLAN's scope-cut list had "drop
FR-21/22/23" as cuts 1 and 2. They are now built, verified and being published, so those rungs are
gone: the list can recover roughly **9 hours instead of 14**, and **the cheap, study-neutral cuts are
the ones that were spent.** The next slip lands directly on study instrumentation.

## Incidents

None. Three findings logged, no defects.

## Recommended next step

**Run the pilot.** It is no longer blocked by anything, and it is the only action that moves the board.

---

# 2026-09-23 — the extension made fully real, packaged and ready to submit

**Phase:** still Phase 4 close-out. **Phase 5 remains gated on the pilot, which has not run.**

## Done

- **Every one of the 16 extension commands is real** (W-T19, W-T20). Back/Forward use browser history. Save image
  is a real download (`downloads` permission). Copy image puts PNG bytes on the clipboard (`host_permissions`
  http/https; one cookie-less re-fetch, disclosed). **The study testbed keeps every simulation** (SRS A-3);
  `src/testbed/` and `src/engine/` are untouched throughout.
- **Stale content script after update/reload** is handled (W-T19): a reload prompt appears, listeners are
  released, and native right-click returns.
- **Guide near viewport edges** (W-T21, W-T22): plates stay on screen. Arms shorten along their own direction,
  with a 34 px minimum; the origin never moves.
- **Truthful status messages** (W-T23): Back/Forward check the Navigation API, and Copy/Copy link confirm the
  clipboard write before saying "Copied".
- **Privacy audit now covers `src/extension/`** (W-T17), with narrow allowlist entries and a negative control.
- **`npm run pack`** builds a deterministic `dist/prism-extension-1.0.0.zip` (W-T18).
- The student confirmed everything working on Wikipedia and stackoverflow.com.

**Tests: 723 passing.** Two permissions were added; see `DECISIONS.md` (2026-09-23).

## Lesson recorded

The card's reload arrow re-reads the folder the extension was loaded from. **Develop with Load unpacked on
`src/`**; load an unzipped copy of the current `dist/` ZIP only as the final pre-submission check.

## Still open

Web Store submission (host PRIVACY.md, screenshots, upload). P1 accessibility rows (11, 21, 23, 24). Consent
freeze. Whether the study machine is offline. **The pilot.** Citations. After the pilot: NFR-08 (0 of 126) and
the slot timetable. The testbed guide could clip at viewport edges the same way the extension did; check for it
in the pilot and fix before the study if seen.

---

# 2026-09-23 (later) — submitted to the Chrome Web Store

**Submitted for review on 2026-09-23.** Item ID `dffefhigobgkdlfhgcogefngbkffkphn`, title "PRISM — contextual
gesture shortcuts", version 1.0.0. The dashboard warned "Publishing will be delayed — Broad Host Permissions",
as expected. `activeTab` cannot replace the content script, because a right-drag is not an activeTab trigger,
and the all-sites content script alone triggers the in-depth review. Expect days to weeks.

- **Privacy policy (public):** `https://manushpatel08.github.io/Prism-privacy_policy/`. It is a copy of
  `docs/extension/PRIVACY.md` in the public repo `Prism-privacy_policy`. **Update both copies together.**
- **Store assets:** `store-assets/` holds the promo tile (440×280, 24-bit RGB) and three 1280×800 JPEG
  screenshots of the page, link and image guides. Field texts are in `docs/pipeline/paste-sheet.html`.
- **Changes made while submitting:** "(demonstrator)" was dropped from the manifest `name`; the store
  description no longer claims the source is open (the repo is private); and the promo tile was re-encoded
  without alpha, as the Store requires.
- **Updates from now on:** bump `version` in `src/manifest.json` → `npm run pack` → dashboard Package →
  Upload new package → Submit. Listing, privacy and assets carry over.

**Next when the review returns:** record the listing URL here. If it is rejected, fix what the email cites and
resubmit with a bumped version.

---

# 2026-09-27 — the extension is published on the Chrome Web Store

**Live listing:** `https://chromewebstore.google.com/detail/dffefhigobgkdlfhgcogefngbkffkphn`. Checked on
2026-09-27: HTTP 200, title "PRISM — contextual gesture shortcuts - Chrome Web Store", 1 user. It was approved
within about 4 days of the 2026-09-23 submission, despite the broad-host in-depth review warning.

- **Updates:** bump `version` in `src/manifest.json` → `npm run pack` → dashboard Package → Upload new package
  → Submit. Every update is reviewed again; installed copies update automatically.
- **If the pilot changes 10 px / 34 px / 250 ms:** update the store description (§3 of
  `docs/extension/STORE-LISTING.md`) together with the new package.
- **Third-party directories** (e.g. an unsolicited "claim your listing" email from ExtensionLaunch): not needed
  for the project, and they are the student's decision. No listing has been made on the lead's side.

---

# 2026-09-27 — extension 1.0.1: no "SIMULATED" in the public build; pseudo-links become page

Found by the student on Gmail. A right-drag on "Unsubscribe" (a `role="link"` element with no `href`) showed the
testbed's **"SIMULATED"** toast. The inbox rows (also link-like with no `href`) offered four link commands that
could not work.

- **W-T28:** at press time the extension re-resolves a link with no usable web address to the next context down,
  normally **page**, so the guide shows commands that work. Real `a[href]` ancestors are still found and used.
  Every path to the testbed's simulated effects is closed, and an honest notice replaces them. A test sweeps all 16
  commands across 23 targets and finds no "SIMULATED" badge and no "would" wording. `mailto:`/`tel:` can be copied
  or bookmarked; the "open" commands say they are not web pages. `src/testbed` and `src/engine` are untouched.
- **W-T29:** version **1.0.1**, packed as `dist/prism-extension-1.0.1.zip` (22 files). 737 tests pass.
- **Confirmed in a real browser 2026-09-27 (Gmail inbox, unpacked `src/` build):** pressing on an email row blooms the six page commands. The Unsubscribe notice and real links inside emails were not screenshotted.
- **Student to do:** Dashboard → Package → Upload new package (`dist/prism-extension-1.0.1.zip`) → Submit for review.
- **Open:** a `role=img` with no image source still takes image context. It shows the honest notice but is not
  re-resolved the way links are.

---

# 2026-09-27 — extension 1.0.2: scroll the list you are in; labels stop wrapping per word

Two bugs the student found in Gmail.

- **W-T30, Gmail "Scroll to bottom" moved nothing.** Gmail (like Slack, Docs and Notion) does not scroll the
  window: the list scrolls inside a nested `overflow-y: auto` container. The extension used the testbed's
  scroll, which moves only the window and always says it scrolled. The extension now has its own `scrollTo`
  (`src/extension/commands-bridge.js`, `scrollContainerFor`). It walks up from the pressed element to the nearest
  scrollable container, and otherwise scrolls the page. The status is truthful: "Scrolled to the bottom of
  the page / this list / this panel", "Already at the bottom of …", or "Nothing to scroll here". A page locked
  with `overflow: hidden` is not scrolled. `src/testbed` and `src/engine` scroll is untouched. 6 new tests.
- **W-T31, guide labels wrapped one word per line** ("Scroll / to / top", "Search / this"), in the testbed
  and the extension alike. Cause: the guide layer is 0×0, so an absolutely positioned plate with `width: auto`
  shrank to min-content. LOFI-LAYOUT §2.2 specifies a plate up to 200 px wide, wrapping to 2 lines. Fix:
  `width: max-content` on `.prism-guide__plate` in `src/testbed/guide.css` (the `max-width` cap stays). **This
  corrects the study apparatus to its baselined design before the pilot.** Nothing else in the guide changed.
  New `tests/guide-css.test.js`. The existing store screenshots show the old wrapping and should be retaken.
- **W-T32:** version **1.0.2**, packed to `dist/prism-extension-1.0.2.zip`. It supersedes 1.0.1, so upload 1.0.2
  whether or not 1.0.1 was submitted.
- **Student to do:** retest in Gmail and Wikipedia with the unpacked `src/` build. Then Dashboard → Package → Upload
  new package (`dist/prism-extension-1.0.2.zip`) → Submit. Optionally replace the store screenshots.
- **Presentation example (selection context):** Wikipedia "Fitts's law". Select "ergonomics", hold on it, and
  the guide shows Define / Search this / Copy; flick D and Wiktionary opens. Do not use the Gmail screenshot
  (bank statement, account number).

**2026-09-29:** 1.0.2 is live on the Chrome Web Store (the listing shows Version 1.0.2, updated 27 September
2026). The Gmail scroll and label fixes are now public. The store screenshots still show the old per-word label
wrapping, which is cosmetic and optional to retake.

---

# 2026-10-10 — NFR-06 passed

The student ran the last human checks: rows 21, 23 and 24 with Narrator, row 11 in the *Night sky* contrast theme
after a logged block, row 4 (no keyboard trap) and the browser-2 repeat in Microsoft Edge. **All 29 NFR-06 rows pass,
0 fail.** With the student's approval, VRM NFR-06 moved **partial → passed**, carrying its caveats (the checker
is not axe-core; Narrator, not NVDA). The VRM now reads **15 passed · 2 harness-only · 13 partial · 3 awaiting study
data · 1 not met** (34 rows).

- **Correction:** the RTLX form appears only after a *logged* block, not after practice.
- **F-13 (for the pilot checklist):** in a non-maximised window, the experimenter panel covers the sliders' right
  end and high anchor ("Failure" on Performance). Maximise Chrome and collapse the panel before ratings.
- **Known extension limitation:** links drawn on a canvas (Google Sheets, Docs) are not seen as links. PRISM
  treats them as page context.
- **Next:** P4 (machine offline? consent freeze; room), then the pilot.

---

# 2026-11-05 — extension 1.1.0, session launcher, live-site harness, talk deck draft

**Phase:** still Phase 4 to 5. The pilot is the gate and hasn't run. This section covers extension work, study
tooling and talk preparation. **Talk: 2026-12-01 on Zoom, 3 min, ≤ 3 slides.**

**Done (all verified; 982 tests; replay 0 diverged; privacy and a11y clean; src/engine unchanged):**
- **More sites (W-T33/34/39/40):**
  - capture-phase listeners from `document_start`; a closed shadow-root guide with its CSS inlined;
  - shadow-DOM links and images, images under overlays, text-box selections (never password fields);
  - sub-frames ≥ 200×150; re-injection into already-open tabs (`scripting`);
  - Back/Forward from frames go to the tab; early pointer capture plus a frame shield, so strokes over
    iframes survive.
- **1.1.0 commands (W-T36):** page D,L Reopen closed tab (`sessions`), page U,L New incognito window, link U,L
  Open in incognito window. 19 commands in the extension; the study keeps its 16.
- **Settings (W-T38):** trackpad mode (Alt + left-drag), sensitivity (10/34 or 20/60 px), and turning PRISM off
  on listed sites.
- **Guide labels (W-T41, also in the study testbed):** plates now sit at the end of their own path (LOFI §2.3).
  See DECISIONS 2026-11-05. **W-T31** (plate width) is in the same pre-pilot conformance category.
- **Live harness (W-T37):** `npm run e2e:sites` loads `src/` into a throwaway Chrome and gestures on 12 public
  sites. Every check passes except YouTube's scroll (n/a), Medium's sign-up wall and Reddit's bot check, which
  it never touches.
- **Session launcher (W-T35):** `npm run session:pilot|study|smoke`. Exports go straight to the git-ignored
  `data/`, are renamed by content, checked and logged anonymously. See `docs/pipeline/SESSION-QUICKSTART.md`.
- **Talk:** `presentation/PRISM-talk.pptx`, 3 slides with timed notes. Every result is a magenta placeholder.
  Also `docs/pipeline/KLM-ESTIMATE.md` (right-click menu ≈ 2.85 s predicted; PRISM = 1.55 s + F, with F from
  the pilot) and `docs/pipeline/DEMO-SHOTLIST.md`.
- **Store:** `dist/prism-extension-1.1.0.zip` packed. New 1280×800 screenshots in `store-assets/new/`.
  `PRIVACY.md` and `STORE-LISTING.md` updated, including justifications for `sessions` and `scripting`.

**Student to do:**
- **Upload 1.1.0** and paste the two new permission justifications.
- **Replace the screenshots.**
- **Approve publishing the updated policy** to the public `Prism-privacy_policy` repo at upload time.
- **Retest on Windows:** the trackpad-mode Alt release must not focus Chrome's menu.
- **Recruit for the pilot.**

**Known limitations:**
- MDN showed rare one-off misses in the harness ("button-lost"); the cause wasn't found and they don't
  reproduce.
- macOS/Linux right-drag is untested (Alt-drag is the workaround).
- Canvas apps (Docs, Sheets) and Chrome's own pages are unreachable.
- The deck's build tools (`presentation/build/node_modules`) were installed locally by the deck builder and are
  git-ignored. They aren't part of the product (NFR-09 still holds for `src/`).

---

# 2026-11-17 — 1.1.0 release check; public policy updated

## Done
- **Release check (W-T42):** `npm run e2e:sites -- --release-check` tests the four things 1.1.0 added, on
  Wikipedia only, in the throwaway Chrome: page **D,L** reopen closed tab, page **U,L** new incognito window,
  link **U,L** open in incognito window, trackpad mode (Alt + left-drag, and a short Alt+click runs nothing),
  sensitivity "larger" (30 and 45 px strokes run nothing, 80 px runs), and a disabled site (applied live, no
  reload). **6/6 PASS**, run twice (builder, then lead). Settings are restored to the defaults and read back.
  Only `tools/e2e/live-sites.mjs` changed; `src/` untouched.
- **Package:** `dist/prism-extension-1.1.0.zip` is byte-identical to `src/` (26 files, hash-compared).
  `npm run verify` 982/982; privacy and a11y audits clean; `--only=wiki` live check 5/5.
- **Public privacy policy** (`Prism-privacy_policy`, `index.md`) now carries the 1.1.0 text (commit a3ad1cd,
  pushed with the student's approval); the live page shows version 1.1.0 with `sessions` and `scripting`.

## Finding
- **Claude in Chrome cannot drive the Developer Dashboard:** Chrome refuses any extension on Web Store pages
  ("The extensions gallery cannot be scripted"). Store submission stays a manual step. A copy-button helper
  page for the 1.1.0 fields is generated from `STORE-LISTING.md` by a scratchpad script (not kept in the repo).

## Still open
- **Student:** fill the dashboard (package, description, screenshots, `sessions`/`scripting`/`storage`/host
  justifications), then **Submit for review**.
- **Student:** the one check CDP can't make — after an Alt-drag in trackpad mode, releasing Alt must not
  highlight Chrome's ⋮ menu. The page does see that keyup as `defaultPrevented`.

## Later the same day — review link (W-T43)
- Options page: a **Feedback** panel with one plain link, "Rate or review PRISM on the Chrome Web Store"
  (`…/dffefhigobgkdlfhgcogefngbkffkphn/reviews`, new tab, `rel="noopener noreferrer"`). No prompts, no
  counting, no storage, no request. The privacy audit allows exactly that link, once, in options.html; five
  negative injections still fail. 983 tests; release check 6/6; options page checked in a throwaway Chrome
  (0 console errors, focus ring, contrast 8.00:1). `PRIVACY.md` §6 gains one sentence (dated 2026-11-17).
  Rebuilt `dist/prism-extension-1.1.0.zip` matches `src/` (26 files). Still 1.1.0: the draft wasn't submitted.
- **Policy note:** the developer must not rate their own item, and reviews from affiliated people (classmates,
  participants) can count as manipulation under the Store's spam policy. Never solicit them.
- **Edge:** `--chrome=<msedge.exe>` runs the harness in Microsoft Edge 157: `--only=wiki` 5/5 and
  `--release-check` 6/6 (incognito opens InPrivate).
- **Submitted:** 1.1.0 is in the Store's review queue (dashboard status "Pending review", 2026-11-17 13:13).
  1.0.2 stays live until approval.
- **What was actually submitted:** the 1.1.0 zip packed on 2026-11-05 (commit 06a70ae), **without** the
  W-T43 review link — the student submitted before re-uploading. `src/` and `dist/prism-extension-1.1.0.zip`
  now contain the link, so they are *ahead* of the Store's 1.1.0. **Next release:** once 1.1.0 is approved,
  bump `src/manifest.json` to **1.1.1**, `npm run pack`, run `npm run e2e:sites -- --release-check`, set
  PRIVACY.md "Applies to" to 1.1.1 (the policy already describes the link) and publish both copies, then upload.
- **Still unchecked:** the Alt-release ⋮ menu check (student hasn't run it yet).
- **1.1.1 prepared (same day):** manifest 1.1.1 (= 1.1.0 + the review link), version test updated, 983/983,
  privacy audit clean, `dist/prism-extension-1.1.1.zip` identical to `src/` (26 files), release check 6/6.
  PRIVACY.md "Applies to" → 1.1.1 (public copy waits for the student's go). Note: `dist/…-1.1.0.zip` was
  rebuilt at 13:10 with the link, so it is no longer the package the Store has under review.
- **Resubmitted as 1.1.1** (student cancelled the 1.1.0 review and uploaded `dist/prism-extension-1.1.1.zip`,
  2026-11-17). Public policy now says "Applies to … 1.1.1". 1.0.2 stays live until approval.

---

# 2026-11-23 — P5 the pilot: started (prep)

- Student said "let's start the pilot". Lead prep: `docs/pipeline/PILOT-DAY.md` (the day's run order;
  it supersedes only the *mechanics* of PILOT-GUIDE — launcher, `data\pilot\`, content-based naming,
  983 tests — and defers to the guide on everything said, watched and recorded) and
  `docs/pipeline/pilot-packet.html` (printable per-piloter packet: consent §2 to keep, run order,
  scripts 5.1–5.4, rules 5.5, sheets 6.1–6.3, probes 7.2–7.5, debrief §9 — all extracted verbatim from
  PILOT-GUIDE.md and CONSENT.md by a script, so nothing was retyped).
- Gate on 2026-11-23: `npm run verify` 983/983 · replay 200/0 diverged · privacy clean · launcher
  tests 45/45.
- Division of labour: the student runs the bench check and the sessions; after each, "piloter n done"
  → lead runs §8.1 (`replay --audit`) and §8.2 (dead band / guide onset / copy confusion) on
  `data\pilot\P-0n_final.json` and records them; lead writes §10. Threshold rulings are the student's.

## Later the same day — the pilot console (replaces the paper packet)

- Student asked for "the website … it automatically selects everything and record the results and ask
  questions. Like a full workflow". Built `tools/pilot/` (Node built-ins only, no dependency):
  `console.mjs` (orchestrator + 127.0.0.1 page server with a per-run token), `observer.js` (isolated-world
  page observer, listens only), `content.mjs` (scripts/questions extracted verbatim from PILOT-GUIDE.md and
  CONSENT.md; refuses to start if one is missing), `analysis.mjs` (§8.1/§8.2, press tally with the engine's
  own 10/34 px thresholds, probe scoring), `forms.mjs` (the human-only questions), `record.mjs` (per-piloter
  Markdown + `PILOT-SUMMARY.md` under §10's eight headings, no recommendations), `ui/` (the console page,
  achromatic-ledger style, system fonts, no off-machine request), `selftest.mjs`.
- Scripts: `npm run pilot` (next free slot 1–4) · `npm run pilot:bench` · `npm run pilot:selftest`.
- `tools/session/launch.mjs`: post-exit filing split out as `finalizeSession()` (+ `isSessionFile` filter)
  and `listFiles`/`ensureServer` exported; behaviour unchanged, 45/45. `src/` untouched.
- Verified 2026-11-23: `npm run verify` 999/999 (16 new in `tests/pilot-console.test.js`), privacy audit
  clean, `pilot:selftest` PASS (112 records, 5 questionnaires, INCOMPLETE 0, 26 guide onsets, 4 dead-band
  presses seen, trackpad 8/8, two-token scored, record + HAR + summary written, 0 stop rules) and
  `pilot:selftest --bench` PASS. Found and fixed on the way: the Copy… family all announce "Copied" (read
  by start context), a "no command" trial is the string `none`, the testbed's own tab was briefly flagged
  as a new tab.
- `docs/pipeline/PILOT-DAY.md` rewritten around the console; `pilot-packet.html` kept as the fallback with
  `npm run session:pilot`. After each piloter: "piloter n done" → lead reads `P-0n.pilot-record.json`.

## 2026-11-24 — pilot console: no script or demo; guide-off blocks skippable

- Student's rulings (logged in `docs/pipeline/DECISIONS.md`): the pilot runs with **no setup screen,
  no §5.1 script and no demonstration**. Block 1 follows consent. **A and C stay**, and the operator
  may skip either one: up front on the consent screen, or on its block screen (before practice, after
  practice, or after an early end). B and D always run. Raised first and recorded: the script is the
  only place a stroke is explained, so the pilot no longer tests familiarisation (NFR-03). The study's
  2×2 and protocol are unchanged.
- A skip means **no SUS** (the testbed asks it only after four completed blocks). The console takes
  the last block's export as final and holds §8.1 to the blocks that ran (`expectedSession`). If
  trials ran after that export (practice before a skip), it exports once more. Duplicate names
  now follow the launcher's rule: the newest gets the plain name, older ones step down to `_dupN`.
  Record schema v2 adds `protocol`, `skipped[]` and per-block `status`; the script timing is gone.
- Verified: `npm run verify` 1002/1002; `pilot:selftest` PASS (112 · 5); `pilot:selftest -- --skip`
  PASS (60 records = B + D + C's practice, 2 questionnaires, no `_final`); `--bench` PASS; privacy
  audit clean; replay 200/0. `src/` untouched. Self-test now fails fast (12 strokes with no advance)
  instead of hanging; one earlier run hung in block 4 and did not reproduce.

## 2026-11-24 evening — piloter 1 done; practice lock; more than four piloters

- **P-01 (order A B D C; A and C skipped up front, so B then D; mouse):** record complete per §8.1
  (56 records, 2 RTLX, INCOMPLETE 0, no SUS), 0 stop rules, 0 off-machine requests, 0 console errors.
  Guide onset on 51 of 56 trials. Dead band 1 press (17.3 px) of 58. Copy… confusion 0. Trackpad 8/8
  first time. Two-token with the guide: Close tab on the second try, New tab first, from memory (C)
  first; no pause after the first direction; "release now" not noticed. Whole visit about 11.5 min.
- **Protocol slip the console missed:** block B ran its practice twice (8 trials, 17 s apart), and
  block D started its logged trials with no practice. The totals still matched, so §8.1 said OK. Fixed:
  `blockShape()` checks each block's own 4 + 24 on every export and in the record. *Start practice*
  works only before practice, and *Start logged* only after it. The console warns on a repeat practice
  or a logged start with no practice. Between blocks it keeps the testbed's selected condition on the
  next block to run, since the testbed's own pick is wrong after a skip.
- Resolved by the student the same evening: P-01 prefers the **mouse**; on the trackpad a right-click
  opens the gesture menu fine (added to the record as a clarification; the words of the day stay).
  Still open: most Review observation fields were left blank.
- Pilot slots raised from 4 to 15 (the student may get more piloters). 5–8 repeat orders 1–4.

## 2026-11-25 evening — piloter 2 done; the record's date was UTC

- **P-02 (order B C A D, all four blocks, no skips, mouse):** §8.1 OK on `P-02_final.json` (112
  records, 16 practice + 96 logged, 4 RTLX + SUS, INCOMPLETE 0). Every block ran its own 4 + 24, with
  practice once (the new lock held). 0 stop rules, 21 requests all to `localhost:8080`, 0 console
  errors. Guide onset on 21 of 24 logged trials in B and 20 of 24 in D, none in A or C. Dead band 0 of
  116 presses; 3 normal menus; 8 strokes past 34 px named no command. No command: C 3, A 1; one Copy
  link on the wrong kind (C). Trackpad 7 first, 1 retry (Close tab). Two-token: six plates; Close tab
  and New tab first time (a pause after the first direction on New tab); from memory (C) first.
- With B first, the guide-off blocks ran without a script; P-01's order (A first) is the one that
  needed skips.
- **Thin on words:** consent ticked 1.6 s after the testbed came to the front; the debrief took 2 s
  with nothing typed; Review blank. Blocks 1.9–2.7 min, whole visit 12.7 min. So for P-02 the four
  research questions have counts but no piloter words. The student was asked whether the debrief
  was asked aloud; recalled answers go in as `clarifications`.
- **Bug fixed (9f0f8e9):** the console dated records with the UTC day, so P-02 (20:58 EST on the
  25th) read 2026-11-26. It now writes the local date. P-02 corrected, noted under *Added after the
  session*. P-01 started at 18:57 and was dated right.
- P-03 was under way when this was written (order C D B A, C and A skipped up front). That console
  loaded the old code, so its record will say 2026-11-26 and needs the same correction. The full
  suite and `pilot:selftest` wait until its Chrome closes (only `pilot-console.test.js`, 22/22, was
  run beside a live session).

## 2026-11-25 evening — piloter 3 done

- **P-03 (order C D B A; C and A skipped up front, so D then B; mouse):** §8.1 OK on
  `P-03_after-block-2.json` (56 records, 8 practice + 48 logged, 2 RTLX, INCOMPLETE 0, no SUS). Clean
  4 + 24 in both blocks. 0 stop rules, 21 requests all to `localhost:8080`, 0 console errors. Guide
  onset on 12 of 24 logged trials in D and 7 of 24 in B. Dead band 0 of 57 presses. No command: B 1.
  Copy… confusion 0. Trackpad 8/8 first time. Two-token: six plates; Close tab and New tab first time,
  but with no pause, so the guide never came up and the "with the guide" check was not tested; from
  memory (C) first.
- Date corrected to 2026-11-25 with a note (it was launched on the old code).
- **For the student to confirm:** P-03 was launched 19 s after P-02's console closed. Consent took
  1.4 s, the debrief 2 s with nothing typed, and the whole visit 5.5 min. It paused on far fewer
  trials than P-02 (12 and 7 of 24 against 21 and 20) and ran the two-token strokes without
  stopping. That looks like someone who already knew the strokes. The guide requires piloters who
  have never seen PRISM, so who P-02 and P-03 were matters to §10. Asked; not yet answered.
- Record and summary now say "no guide shown" when a two-token stroke ran without a pause. 1,005 tests
  pass (983 + the console's 22).

## 2026-11-25 evening — piloter 4 done; all four block orders run

- **P-04 (order D A C B; A and C skipped up front, so D then B; mouse):** §8.1 OK on
  `P-04_after-block-2.json` (56 records, 8 practice + 48 logged, 2 RTLX, INCOMPLETE 0, no SUS). Clean
  4 + 24 in both blocks. 0 stop rules, 21 requests all to `localhost:8080`, 0 console errors. Dated
  2026-11-25 by the console itself (the local-date fix works live). Guide onset on 17 of 24 logged
  trials in D and 5 of 24 in B. Dead band 0 of 56 presses, 0 menus, 2 strokes past 34 px named no
  command. No command: B 1. Copy… confusion 0. Trackpad 8/8 first time (the guide came up on 2 of
  the 8). Two-token: six plates; Close tab and New tab first time with no pause, so no guide shown;
  from memory (C) first.
- Same shape as P-03: consent 1.4 s, debrief 1.6 s with nothing typed, Review blank, the whole visit
  4.7 min (launched 21:30, 13 min after P-03 closed). Every piloter's debrief and Review fields are
  empty except P-01's. The question of whether P-02 to P-04 were new people is still unanswered.
- Orders 1–4 have now all run. Only P-02 ran the guide-off blocks (A, C); P-01, P-03 and P-04 skipped
  both.
- Earlier the same evening the student asked to "generalize these results for 6 piloteers". Declined
  inventing records; offered real piloters, a 3-person summary with its limits, or a labelled study
  estimate. No answer yet.

## 2026-11-25 evening — piloter 5 done; a stop rule the operator explained

- **P-05 (slot 5 = order 1, A B D C; A and C skipped up front, so B then D; mouse):** §8.1 OK on
  `P-05_after-block-2.json` (56 records, 2 RTLX, INCOMPLETE 0, no SUS). 4 + 24 in both blocks. 21
  requests, all to `localhost:8080`; 0 console errors. Guide onset on 4 of 24 logged trials in B and
  21 of 24 in D. Dead band 0 of 61 presses. No command: D 1. Trackpad 7 first, 1 retry (Copy; Back
  ran instead). Two-token: six plates; Close tab and New tab first with no pause (no guide shown);
  from memory first. Visit 4.9 min, consent 2.2 s, debrief 1.9 s with nothing typed.
- **Stop rule:** a `view-source:` tab of the testbed opened at 21:40, 0.7 s after block 3's practice
  was started. The student says they opened it by accident. Recorded as `clarifications.stop`, tied
  to the alert's id; the alert stays and the record and summary show the explanation beside it
  (`record.mjs`: `explanation()`). A web page cannot open a view-source tab, so it was the browser's
  UI, not PRISM.
- **Practice that wasn't practice:** block 3's (D) four practice trials took 1.0 s in all, a median
  of 166 ms per stroke, and none ran the prompted command. The same 1-second practice happened in
  P-05's B (1.3 s) and P-02's B (1.1 s); everywhere else practice took 7–12 s. `blockShape` counts
  4 + 24 but not pace, so the console let it pass. A pace warning was offered, not built.
- Pilot slots used: 1–5; all four orders run; only P-02 ran guide-off blocks.

## 2026-11-25 night: the talk slides, redone to the format and trimmed

- **Format (Prof. Bi, 2026-11-02):** 3 minutes, at most 3 slides: research problem (45 s), research
  approach (75 s), contribution and evaluation (60 s). Each slide's top-left corner now names its part.
- The student found the white deck too wordy and asked for "icons visuals... aesthetic and minimalistic".
  Rebuilt in commit `07521c7` (Lucide line icons, a chart, a drawing, the guide screenshots, the 2x2).
- The student then asked to keep only "the report, script and ppt". `presentation/` now holds just
  `SCRIPT.md` and `PRISM-slides.pptx` (the slides as pictures, the script in the speaker notes). Removed:
  the old dark `PRISM-talk.pptx`, the PDF, the HTML deck, its build scripts, previews and
  `assets/poster.png` (nothing referenced it). To change a slide, restore them from `07521c7`
  (SCRIPT.md, "Changing a slide"). The report files in `docs/report/` were not touched.
- **Later the same night:** slide 2's screenshots were retaken on Laws of UX's "Fitts's Law" page (less
  cluttered than Wikipedia) and every slide got a paper background with a faint dot grid. The deck source
  is in commit `3f2d451` (`presentation/build/capture-guide.mjs` retakes the screenshots). The student asked
  for the script "in pdf not md", so `presentation/` now holds `SCRIPT.pdf` and `PRISM-slides.pptx`.

## 2026-11-26 — the project report, complete except for study results

- **`docs/report/PRISM-report.pdf`** (14 pages, Letter), built from `docs/report/report.html` with figures in
  `docs/report/figures/`. It follows Prof. Bi's guideline order: title, abstract, introduction (Figure 1 is the
  screen dump on page 2), related work, the technique and system, validation, discussion and future work,
  conclusion, acknowledgements, AI Usage Statement, references (19, each checked against its publisher record
  or listing; DOIs added). To re-print: serve `docs/report/`, open `report.html` in Chrome, print to PDF.
- **No study result anywhere.** §4.5 says plainly that the controlled study has not run. Validation reports what
  exists: the KLM prediction, system checks re-run on 2026-11-25 (1,005/1,005 tests; engine 99.2% lines;
  replay 200/0; privacy and a11y audits clean; **live sites: 12 sites, Chrome 158 headless, 51 pass, 0 fail,
  1 n/a, Reddit and Medium bot checks untouched**), the study design with its advance criteria, and the pilot
  as a procedure check only (PILOT-GUIDE §0).
- **The AI Usage Statement is drafted for the student** and must be checked by them: it is their statement.
- `docs/report/01-…`, `02-…`, `03-…` are the September drafts the report superseded. Kept; not deleted.
- The new slides (Laws of UX screenshots, paper background) are still waiting to replace
  `presentation/PRISM-slides.pptx`: PowerPoint has it open. Built copy: the deck source in `3f2d451`.
- **2026-11-26:** at the student's request the report PDF moved to `presentation/PRISM-report.pdf`, beside the slides and the script. Its source stays in `docs/report/report.html` (+ `figures/`); re-print into `presentation/`.

## 2026-11-26 — the five sessions are the study (student ruling)

- The student ruled that P-01 to P-05 are the project's user study and no more sessions are planned (`DECISIONS.md`, 2026-11-26). The report (§4.3 design as run, §4.4 results with Table 5, §4.5 threats to validity), slide 3 ("Study results") and the script now present them that way: D 99.2% accuracy, 0.97 s final-block time, RTLX 16.8, guide on 77% of PRISM trials vs 50% fixed; one participant's no-guide accuracy 66.7% (context) / 87.5% (fixed). Descriptive only; the interaction is stated as suggested by one participant.
- The talk is on **2026-12-04**. `presentation/` holds `PRISM-report.pdf` (15 pp.), `PRISM-slides.pptx` and `SCRIPT.pdf`.

## 2026-12-01 — report brought up to the exemplar (last year's full-marks report)

- The student shared last year's full-marks report (ACM acmsmall) and asked for what PRISM's report lacked. `docs/report/report.html` now has: ACM-style front matter (author line, three-paragraph abstract, CCS concepts, "Additional Key Words and Phrases", author's-address line at the foot of page 1, running heads, Libertinus fonts, "Fig. n." captions); §1 in subsections with design goals G1–G4 and a roadmap; Fig. 3 state machine; Eqs. (1)–(6) (token rule, snap, dwell, KLM, accuracy, selection time); Listing 1 (one real trial record, P-02 trial 93, times relative to the press); §3.6 parameters table and reproduction commands; Table 7 per participant, Fig. 7 per-participant chart, Table 8 RTLX by scale; P-01's debrief answers; press-hold vs mid-stroke counts (D 91/92, B 53/60); a three-paragraph conclusion. Figures and tables renumbered (Tables 1–8, Figs. 1–7).
- Every new number was recomputed from `data/pilot/` exports (scratchpad scripts, not committed). The PDF is 18 pages.
- Not done: TAs in the acknowledgments (unknown) and in-browser end-to-end latency (would need a new measurement).
- Later on 2026-12-01: the student made the repository public and gave their Stony Brook email, now in the page-1 author's-address line. The §3.6 repository link is live.

## 2026-12-02 — submission check (due 2026-12-09)

- The course asks for four things: a 3-minute video, the GitHub link with a README that explains the code, the revised slides, and the report. `presentation/` holds them.
- **README.md rewritten.** It still described Phase 1 ("no engine, testbed or extension code exists yet"). It now explains every folder and module, how the extension shares the engine and guide, and how to run each part.
- **Re-run today:** `npm run verify` 1,005/1,005 pass; `npm run coverage` engine 99.23% lines, 94.31% branches (the report's 99.2% / 94.3%).
- **Report fact-check** against `data/pilot/`, the code and `docs/pipeline/`. Every study number recomputed exactly. Corrected:
  - six simulated testbed commands, not four;
  - line counts by part (testbed 11,600, extension 9,600, with CSS and HTML);
  - the latency rows dated 2026-09-19;
  - "every criterion" narrowed to the criteria five sessions can judge (SUS rests on P-02's one questionnaire);
  - the debrief wording;
  - the flick time F, which the study does not measure;
  - "three kinds of evidence";
  - smaller wording fixes.
  The PDF is still 18 pages.
- **Slide 3:** the time now reads 1.07 s, PRISM's (condition D) own mean, because the block is headed "With PRISM". 0.97 s is the final-block mean, and two of those final blocks were B. The slide's alt text described the planned 16-person study and was replaced.
- **Version 1.1.1** has been public on the Chrome Web Store since 2026-11-18, per the listing's "Updated" date; the 2026-11-17 entry above predates the approval.
- **Demo video: the student records it.** A captioned, silent screencast I made was added in 8af1d6b and removed the same day at the student's request. The student will narrate and demonstrate PRISM live in Chrome themself.
  - `presentation/VIDEO-SCRIPT.pdf` (6 pp.) holds the setup, a timed script of about 2:50, a strokes table, the recording steps (Snipping Tool with the microphone, MP4) and how to reset after a rehearsal.
  - The student chose to show functionality only. There is no testbed and no study results; those are in the report and the slides.
  - The script covers, all on Wikipedia's "Google" article and the options page:
    - the guide, pruning and an expert flick;
    - Back;
    - Save image;
    - Define;
    - close tab and reopen closed tab;
    - a link opened in a background tab;
    - cancel, and the plain right-click menu;
    - trackpad mode used live;
    - a custom gesture (selection R → Search this);
    - the collision warning.
  - Every step was checked in Chromium with 1.1.1: Back after a link click; the image saved to Downloads; trackpad mode reaching an open tab with right-drag still working; Define; close; reopen.
  - The Alt-release ⋮ check is still not done by hand, so the script says to press Esc if the menu button lights up.
- **Finding while writing the script:** a custom gesture saved on the options page does not reach a tab that is already open until that tab is reloaded. Built-in strokes and the settings are not affected. Checked in Chromium with 1.1.1: selection R → Search this did nothing before F5 and opened DuckDuckGo after it. The script includes the F5. It has not been fixed.
- **Report length:** the guidelines (Prof. Bi's slides) give approximate section lengths and no hard limit, roughly 7–11 pages plus references; last year's full-marks report is 14 pages. PRISM's report is 18 pages. The extra length is almost all in §4 Validation: about 5.5 pages, against "~1–2 pages" in the guidelines and 2 in the exemplar.
- **Report shortened to 17 pages** (the student left it to my judgement). In §4:
  - Fig. 7 was removed: it plotted the same numbers as Table 7, which stays.
  - Table 8 (RTLX by scale) was removed; its key values (effort 14 vs 24, mental demand 15 vs 24, performance 28 vs 25) stay in the text.
  - The §4.2 lead-in, the §4.3 procedure, the debrief and the procedure checks were tightened.
  - No result or number was changed. Validation is now about 4.5 pages.
  - Further cuts would remove the listing, the parameters table, the KLM figure or the testbed screenshot, so they were not made.
- **Slide 3 talk wording smoothed** (the student asked for it to flow as a talk). The words now follow the slide in order:
  - the grid's two questions and the three existing boxes (Opera, OctoPocus, crxMouse), then PRISM in the empty box and the prediction;
  - the three targets met, guide use (three trials in four, against half with fixed gestures) and the no-guide drop to 67%;
  - the takeaway (with a guide, changing commands costs almost nothing), then the demo.
  - The demo closes with "Same stroke, different target, different command." Demo actions are unchanged.
  - Updated in `presentation/SCRIPT.pdf` and the deck's speaker notes; the slide images are unchanged. The talk is now 416 spoken words, up from 378, so about 15 s longer.
  - At the student's request, the demo's expert flick now says "once you've learned a stroke, you don't need the guide at all", then "I just flick, and I'm back at the top". The talk is now 428 words, about 20 s longer than the 378-word version.
- **Video script re-timed (2026-12-04)** after the student asked whether it fits "a 3-minute video showing how the system works".
  - Direction: yes. It walks the whole system live: the guide and pruning, the expert flick, all four contexts, a two-part stroke, cancel, settings, and a custom gesture.
  - Problem: the opening and guide sections held more words than their time slots. At about 150 words a minute, plus page loads and clicks, the old version ran about 3:10–3:15.
  - Fix:
    - two lines tightened, and the expert line now matches the talk ("once you've learned a stroke, you don't need the guide");
    - "reopen closed tab" dropped;
    - the clash warning moved to an optional extra, for takes that end before 2:45;
    - the time markers moved to realistic values.
  - Now 340 spoken words, about 2:50 in all.
  - Section 4 also gives the OBS settings (base 2560x1600, output 1920x1200, Fit to screen), because the student records with OBS and the 16:9 canvas was cutting off Chrome's tabs.
