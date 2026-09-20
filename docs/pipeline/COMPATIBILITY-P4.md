# Phase 4 — determinism and compatibility (NFR-10, NFR-08)

**Executed:** 2026-09-19 · **Machine:** Windows 11 (10.0.26200), Node v24.15.0 · **Task:** P4-T6 ·
**Artifacts:** `tools/replay/replay.mjs`, `tools/replay/fixtures/` (200 fixtures + two copied session
exports), this file.

| Row | Verdict | One line |
|---|---|---|
| **NFR-10** | **PASS** | 200 recognitions, 400 replays per run, **0 divergent outcomes** across two full runs; **0 incomplete trial records** in 28 audited records. |
| **NFR-08** | **NOT MET — 0 of 12 combinations executed** | No browser checklist was run in this task. 6 combinations are **BLOCKED — no macOS available**, 2 need a browser installed, 4 are ready for an operator. Nothing below is marked passing on evidence that does not exist. |

`docs/VRM.md` is read-only (CONTEXT.md); this file is the verification record, and the matrix is
updated by the lead.

---

## 1. NFR-10, first half — 200 replayed recognitions, 0 divergent outcomes

**VRM procedure:** "Replay 200 recorded recognitions; audit a full pilot session's log."
**Pass criterion:** "0 divergent outcomes; 0 incomplete trial records."

### 1.1 The corpus, and the split between real and synthetic

The corpus is **200 fixtures**, each replayed **twice per run** on a fresh engine — 400 recognitions
per run. `tools/replay/fixtures/README.md` describes it in full.

| Provenance | Fixtures | Share | What it is |
|---|---:|---:|---|
| `real` | **28** | 14% | Operator strokes, **verbatim**: every trial of both P-05 session exports, 4 969 recorded path points, replayed in the context it was drawn in. |
| `real-recontextualised` | **84** | 42% | The same 28 human sample lists under the other three contexts (FR-07). `samplesFrom` makes the sample list identical to the source fixture *by construction*. |
| `synthetic` | **88** | 44% | Scripted coordinates — the 9 Phase 2 fixtures plus 79 written for this task to reach the cells, thresholds and shapes that 28 human strokes do not visit. |

**112 of 200 recognitions (56%) are recorded human strokes; 88 (44%) are synthetic.** The two real
sessions contain 28 strokes in total, so 28 is the whole of the available human data, not a sample of
it; the recontextualised 84 re-use those same samples rather than inventing new ones.

The corpus reaches page 72 / link 44 / image 42 / selection 42, executes **all 16 commands** of the
SRS §3.2 table, asserts both absent `R` cells as absences, and covers 142 `exact`, 40 `none`,
11 `prefix` and 7 `unarmed` outcomes.

### 1.2 Determinism result

```
node tools/replay/replay.mjs > a.txt     exit 0
node tools/replay/replay.mjs > b.txt     exit 0
cmp a.txt b.txt                          byte-identical (md5 d6f053154e6691bc047c7c058e30e3f5)
```

```
PRISM stroke replay - 200 fixtures - token threshold 34 px - arm gate 10 px - 2 passes each
replay: provenance - 28 real - 84 real-recontextualised - 88 synthetic
replay: 200 fixtures - 200 passed - 0 failed - 0 diverged
replay: OK
```

Every one of the 200 rows reads `2x same` in the REPLAY column — the canonical JSON of pass 2 equals
that of pass 1 byte for byte — and the two whole runs are byte-identical to each other. **0 divergent
outcomes over 200 recognitions, twice.** The same corpus runs inside `npm test`
(`tests/replay.test.js` generates one test per fixture), so a divergence fails the gate, not just the
CLI.

### 1.3 Cross-instrument agreement — the part that makes the 28 worth having

For 26 of the 28 verbatim fixtures the expectation is **the operator's browser log line** — the
tokens and command Chrome recorded at capture time — not a replay result written back. All 26 agree
with the Node replay. Two need naming:

- **`real-s2-t10-page-none`** — logged as abandoned with no command; the replay also emits no token
  (the path never leaves a 12.8 px neighbourhood, so it arms but cannot reach 34 px). Agrees.
- **`real-s2-t11-page-d`** — **not comparable, and not counted as agreement.** The record was written
  by `main.js` `reconcile()`: the stroke never reached a release, and an abandoned record logs
  `tokens: []` by rule (DECISIONS Q3) whatever was emitted. The harness releases every path it
  replays, so the fixture asserts what the same samples do *on release* — D, derived by hand from the
  geometry (46.2 px down crosses the threshold once; the return leg reaches ~15 px from the new
  anchor, so no second token).

**Finding, for the log schema:** a session export records the path but **not how the press ended**.
Release, `pointercancel`, lost button and lost focus are indistinguishable afterwards, so an
abandoned trial can never be replayed faithfully from an export. If replay fidelity on abandoned
trials matters later, the record needs an end-reason value; adding one changes FR-17's approved 13/12
field count and is therefore a lead decision, not a build change. Recorded, not acted on.

### 1.4 A second finding — the exact-45° tie rule is a property of exact coordinates

Three synthetic diagonals failed on first run. The cause was not the engine: a "45-degree diagonal"
generated at 2.86 px per sample is not an exact tie once the anchor advances — `|dx|` and `|dy|`
differ in the last bits of the double, and whichever is larger decides the snap, giving `D,R,D`
instead of `D`. The strokes were rebuilt in whole pixels (which *are* an exact tie → `D`), and the
fractional case was **kept deliberately** as `synth-neartie-link-down`, expecting the `D,R,D` it
really produces. No expectation was edited to match a result.

The consequence to record: real pointer input on a scaled display arrives at fractional coordinates
(the operator's own samples are values like `725.3333740234375`), so the documented tie-break will
almost never actually decide a token in the field. **This is not a determinism defect** — the same
coordinates always produce the same token, which is exactly what the 200-recognition run proves — but
the rule is close to unobservable in practice, and a future reader should not expect to see it fire.

### 1.5 What §1 does **not** establish

- **Node-side determinism only.** The harness drives the real engine modules under Node. It does not
  re-prove that Chrome, Firefox or Safari feed the engine the same samples; §1.3's 26/28 agreement is
  the only browser-vs-Node evidence here, and it is Chrome/Windows.
- **Two sessions, one operator, conditions A and C.** No condition B or D stroke exists anywhere yet,
  so no fixture exercises a stroke drawn while a guide was on screen.
- **The 28 strokes are deliberate test gestures by the developer**, not participant behaviour.

---

## 2. NFR-10, second half — the log audit

```
node tools/replay/replay.mjs --audit      exit 0
```

```
PRISM session audit - NFR-10: 0 incomplete trial records

SESSION  tools/replay/fixtures/sessions/P-05_session.json
  schema             prism-session-export v1
  participant        P-05
  consent affirmed   true
  trial records      4 (4 practice, 0 test)
  questionnaires     0
  record fields      13 declared, 13 required (12 always populated, guideOnsetAt conditional)
  guideOnsetAt null  4 of 4 (allowed: the one conditional value)
  INCOMPLETE         0

SESSION  tools/replay/fixtures/sessions/P-05_session_1.json
  schema             prism-session-export v1
  participant        P-05
  consent affirmed   true
  trial records      24 (0 practice, 24 test)
  questionnaires     0
  record fields      13 declared, 13 required (12 always populated, guideOnsetAt conditional)
  guideOnsetAt null  24 of 24 (allowed: the one conditional value)
  INCOMPLETE         0
  notes (not completeness failures)
    trial 10: releaseAt - captureStartAt is 15382 ms but the stroke's own samples span 2110 ms - ...
    trial 11: releaseAt - captureStartAt is 16913 ms but the stroke's own samples span 4211 ms - ...

audit: 2 session(s) - 28 trial records - 0 incomplete
audit: OK
```

**Result: 0 incomplete trial records, across all 28 records of both exports.** Completeness is not
re-defined here — the audit calls `validateTrialRecord` from `src/testbed/logger.js`, the same
predicate the testbed writes records with: all 13 FR-17 values present, the 12 always-populated ones
non-empty (`[]` and `false` are values, DECISIONS Q3), `guideOnsetAt` the only conditional one, and no
unexpected key. Both files also declare exactly the 13 `TRIAL_FIELDS` in protocol §8 order.

**No record is named, because none is incomplete.** Two records carry an advisory note instead:

- **Trials 10 and 11 of `P-05_session_1.json`** were written by `main.js` `reconcile()` — the engine
  abandoned the stroke without reporting a result, and the record was written at the *next* press.
  Trial 10's `releaseAt` is 1 ms before trial 11's `captureStartAt`, which is that chain visible in
  the data. **The records are complete**; but for a reconciled trial `releaseAt − captureStartAt` is
  the gap to the next press (15.4 s, 16.9 s), not a selection time. Both are abandoned, and
  abandonment is excluded from the NFR-04 mean (DECISIONS Q4), so no published measure is affected —
  but nobody should read those two durations as reaction times.

**What this audit does not cover.** NFR-10's row says "a full **pilot** session's log". The pilot
(P4-T7) has not happened; these are the two operator sessions that exist. Consequently:

- **0 questionnaire records** in both files — FR-18's RTLX path is unexercised by this audit.
- Only conditions **A** and **C** appear; **B and D have never been run**, so no guided-block record
  has ever been audited, and `guideOnsetAt` has never been audited in its non-null state.
- 4 practice + 24 test trials; a full block structure and a re-run block (`runOrdinal`) are untested.

**The audit must be re-run against the pilot export** (`node tools/replay/replay.mjs --audit
path/to/P-xx_session.json`) before the row is closed on a pilot session. The instrument is ready; the
session is not.

---

## 3. NFR-08 — the compatibility matrix. Read this section carefully.

**VRM procedure:** "Execute the 21-item testbed acceptance checklist — FR-01…FR-20 **and FR-24**;
FR-21…FR-23 are the SRS §3.5 extension demonstrator, verified in P6 by Demonstration, and are deliberately
excluded — once per browser/OS/input combination, recording the browser build, OS build and input device
per cell."
**Pass criterion:** "All 21 checks pass in each of the 6 browser/OS combinations, mouse and trackpad
(12 cells, 252 checks); a check not executed is recorded 'not run', never 'pass'."

That is **3 browsers × 2 OS × 2 input devices = 12 executions of a 21-item checklist = 252 checks.**

**Suite amended 2026-09-19 (task P4-T14, student-approved).** NFR-08 read "FR-01…FR-20" because FR-20 was
the last requirement in existence when it was written; FR-24 (return-to-origin cancel) was added afterwards
and would otherwise have shipped untested on every browser but Chrome/Windows. The checklist in §3.5 gained
one row, FR-24, and the count moved from 20 to 21 per cell. **FR-21…FR-23 stay out on purpose** — they run
inside a Chrome MV3 extension, not the testbed, and Phase 6 verifies them. **No verdict in §3.3 changed:
still 0 of 12 executed and 0 passing.** The extra check makes the outstanding work larger, not smaller.

**0 of the 12 were executed in this task, and 0 are marked passing.** This task cannot run them: a
checklist of this kind needs a human at a real browser, with a real native context menu, on each
operating system.

### 3.1 What this machine is

| | |
|---|---|
| OS | Windows 11, build 10.0.26200 — **the only OS available** |
| Chrome | 153.0.8010.52 — installed |
| Edge | 153.0.4234.32 — installed |
| Firefox | **not installed** (no `firefox.exe` under Program Files, Program Files (x86) or LocalAppData) |
| macOS | **none. There is no Mac, no VM and no remote Mac in this project.** |
| Input | a mouse and a laptop trackpad are both present (ENGINE-CHECK-P2 used both) |

### 3.2 A structural point the requirement hides

A literal 3 × 2 grid needs three browsers that exist on **both** operating systems: that is
**Chrome, Firefox and Edge**. **Safari cannot be in the grid** — it does not exist on Windows — even
though Safari is the browser most macOS participants would actually use. Whoever completes this
matrix must either accept Chrome/Firefox/Edge and lose Safari coverage, or change the requirement to
something like "3 browsers per OS, Safari on macOS", which is a change to NFR-08 and therefore a lead
decision. The grid below uses Chrome / Firefox / Edge and does not pretend Safari was considered.

### 3.3 The matrix

| # | Browser | OS | Input | Status | Why |
|---|---|---|---|---|---|
| 1 | Chrome 153 | Windows 11 | mouse | **NOT RUN — awaiting operator** | Browser installed here; needs a human to walk the 21 checks |
| 2 | Chrome 153 | Windows 11 | trackpad | **NOT RUN — awaiting operator** | Same, on the trackpad |
| 3 | Edge 153 | Windows 11 | mouse | **NOT RUN — awaiting operator** | Browser installed here |
| 4 | Edge 153 | Windows 11 | trackpad | **NOT RUN — awaiting operator** | Same, on the trackpad |
| 5 | Firefox | Windows 11 | mouse | **NOT RUN — browser not installed** | Needs a Firefox install first (an operator action; this task installs nothing) |
| 6 | Firefox | Windows 11 | trackpad | **NOT RUN — browser not installed** | Same |
| 7 | Chrome | macOS | mouse | **BLOCKED — no macOS available** | No Mac in this project |
| 8 | Chrome | macOS | trackpad | **BLOCKED — no macOS available** | " |
| 9 | Firefox | macOS | mouse | **BLOCKED — no macOS available** | " |
| 10 | Firefox | macOS | trackpad | **BLOCKED — no macOS available** | " |
| 11 | Edge | macOS | mouse | **BLOCKED — no macOS available** | " |
| 12 | Edge | macOS | trackpad | **BLOCKED — no macOS available** | " |

**Executed: 0 · Passing: 0 · Awaiting an operator on an installed browser: 4 · Needs a browser
install: 2 · Blocked for want of a Mac: 6.**

### 3.4 The browser evidence that does exist, and why it is not a pass

`ENGINE-CHECK-P2.md` records two operator runs in **Chrome 153 / Windows 11** (5 cases on a mouse, 1
on a trackpad) that closed **FR-01, FR-02 and FR-03**. That is real human browser evidence and it is
not discounted here — but against NFR-08 it is **3 of 21 checks, in 1 of 12 combinations, on
`tools/engine-check/index.html` rather than the testbed**. It does not make combination 1 or 2 pass,
and it is not entered in §3.3 as partial credit.

### 3.5 The checklist to execute, per combination

One run of this list = one cell of §3.3. Serve with `npm run serve` and open
`http://localhost:8080/src/testbed/index.html`; record the browser build, the OS build and the input
device **before** starting, and re-record if the device changes mid-run.

| # | Check | Passes when |
|---|---|---|
| FR-01 | Right-drag 5 px, then 30 px | 5 px does not arm; 30 px arms and captures |
| FR-02 | Right-click (≤ 10 px), then right-drag (≥ 30 px) | Native menu opens for the click, is suppressed for the drag |
| FR-03 | One fast stroke; compare logged path points with the browser's coalesced count | Counts equal; no sample loss |
| FR-04 | 100 px down + 100 px right; a wavering 200 px down | Sequences are exactly `D,R` and `D` |
| FR-05 | `R,L` on body text, release | Nothing executes; engine returns to idle |
| FR-06 | Press on body text, a link, an image, and a selection | Context resolves page / link / image / selection, image-in-link resolves image |
| FR-07 | The same `D` on body text, then on a link | Scroll-to-bottom, then open-in-background-tab |
| FR-08 | All 16 cells of the SRS §3.2 table, plus `R` on an image and `R` on a selection | 16 commands execute with their observable effect; both `R` cells do nothing |
| FR-09 | Draw `D` on a link and hold, then release | Nothing while held; the command runs on release |
| FR-10 | In condition B or D, hold still (< 5 px) for 250 ms during capture | The guide appears at 250 ms and not before |
| FR-11 | With the guide visible, compare it with the vocabulary | Every command reachable from the current node is shown, with remaining path and label |
| FR-12 | Emit one more token with the guide up | Unreachable commands disappear; remaining paths shorten |
| FR-13 | Repeat the FR-10 dwell in conditions A and C | No guide, however long the dwell |
| FR-14 | Paste the target-inventory query from `src/testbed/index.html` into the console | links ≥ 5, images ≥ 5, selectable ≥ 5, bodyText ≥ 1 |
| FR-15 | Switch condition in the panel mid-block | The next stroke runs under the new condition; the stroke in flight does not change |
| FR-16 | Run several trials, one of them abandoned | Exactly one prompt on screen per trial; the trial advances on execution **and** on abandonment |
| FR-17 | Export and open the JSON | Every record has 13 values, 12 non-empty; `guideOnsetAt` null only where no guide was shown |
| FR-18 | Finish a block | RTLX (6 unweighted scales) is administered and stored with participant and condition |
| FR-19 | Export from the panel, then re-open the file | A `P-xx_*.json` file downloads and parses as a `prism-session-export` |
| FR-20 | Enter ordering indices 1–4 | Four distinct orders forming a 4 × 4 Latin square |
| FR-24 | In condition B or D, on body text: press and dwell for the guide, drag **down ≥ 40 px** (past the 34 px token threshold), drag back **within 10 px of the press point** without releasing, then draw a fresh **down ≥ 40 px** and release — full steps below the table | On the return the guide re-blooms to **all 6 page commands** with full remaining paths (prefix back at root, the emitted token discarded); the fresh stroke then executes **Scroll to bottom**, and the exported record's `tokens` is exactly `["D"]` |

**FR-24 step by step** — one pass, one press, no release until step 7:

1. Set condition **B** or **D** in the panel and start a trial. Scroll so there is room to scroll further down.
2. Press the **secondary button on body text** (page context) and **hold still (< 5 px) for 250 ms**. The guide blooms with **all 6 page commands**: Scroll to bottom `D`, Scroll to top `U`, Back `L`, Forward `R`, Close tab `D,R`, New tab `U,R`. The bloom is centred on the press point — that centre is the origin you must return to.
3. Still holding, drag **straight down at least 40 px** (34 px is the token threshold; 40 px clears it). One `D` is emitted and the guide **prunes to 2 entries** — Scroll to bottom (nothing left to draw) and Close tab (`R` remaining). If it does not prune, that is an FR-12 failure, not FR-24; record it against FR-12 and continue.
4. Still holding, drag **back up to the press point**, stopping **inside 10 px of it** — inside the centre of the bloom. Pause there.
5. **Check the re-bloom:** the guide must return to **all 6 page commands** with their full remaining paths (`D,R` and `U,R` shown in full again), not stay pruned to 2 and not empty. This is the prefix walking back to the trie root.
6. **Check the tokens were discarded**, not merely that the picture changed: the guide showing all 6 *is* the visible evidence of a root prefix. Confirm it in the log at step 8.
7. **Fresh stroke, same press:** from the origin drag **straight down at least 40 px** again and **release**. The page must **scroll to the bottom** (`scroll-to-bottom`). If the cancelled leg had survived, the sequence would be `D,U,D` — off-trie — and FR-05 would execute **nothing**; a scroll is therefore the proof that the reset happened.
8. **Export** (FR-19) and open the JSON: that trial's `tokens` must be exactly `["D"]`, with no `U` and no second `D` from the cancelled leg.
9. **Repeat steps 2–7 in condition A or C** (guide-absent). **No guide renders at any point** (FR-13), and the fresh `D` must still scroll to the bottom — the reset is engine behaviour, not a guide effect.

On a **trackpad**, run the same nine steps with the platform's secondary-button gesture and expect the return leg to be the fiddly part: a two-finger drag back to within 10 px of its own start is harder than with a mouse, so note how many attempts the return took and whether an overshoot re-emitted a token.

Record per cell: `combination · browser build · OS build · input device · date · operator · 21
verdicts · notes`. **A check that was not performed is written "not run", never "pass".** Two things
to watch per device, both carried findings: the **10–34 px dead band** (a press that arms but cannot
produce a token, which silently eats the menu) and, on trackpads, how far a natural right-click
drifts.

---

## 4. What a reader must still do to complete NFR-08

1. **Decide the browser set** (§3.2). Chrome / Firefox / Edge fills the literal 3 × 2 grid; Safari
   needs the requirement reworded. Lead decision.
2. **Install Firefox** on the Windows machine and re-run cells 5 and 6. Nothing else is missing here.
3. **Run cells 1–6 on this machine** — 6 executions of §3.5, mouse and trackpad, ~30–40 min each.
   These are the only cells that are merely waiting for a person.
4. **Obtain a Mac** — a borrowed laptop, a university lab machine or a hosted macOS runner — and run
   cells 7–12. **There is no substitute available in this project**; a Chromium build on Windows does
   not answer any macOS question, and no emulation of macOS is available or licensed.
5. **Fill in §3.3 with the actual verdicts**, one cell at a time, and keep the "not run" wording for
   whatever remains.
6. **Re-run the audit on the pilot export** (§2) once the pilot has produced one, and record the
   questionnaire and guided-condition coverage the two operator sessions lack.

## 5. What it costs to ship the study without this matrix

- **The row cannot be recorded as passing.** If NFR-08 carries Must priority, the Phase 5 gate in
  CONTEXT.md — "every Must-priority FR/NFR from Phases 2–4 passes before Phase 5" — is not satisfied,
  and the honest entry in `docs/VRM.md` is *not met*, not *narrowed to Windows*.
- **The macOS risk is concentrated in exactly the mechanism the study depends on.** The trigger is a
  secondary-button drag, and platforms differ in *when* the context menu is raised relative to the
  press (Windows raises it late in the press; macOS conventionally raises it on press). FR-02's whole
  suppression design assumes the engine sees enough of the drag first. On this evidence base that is
  **untested, not refuted** — and if it fails on macOS, the trigger, not the guidance, is what breaks.
  Trackpad right-click gestures differ by platform too (two-finger tap, ctrl-click), which is a second
  untested path into the same mechanism.
- **Any generalisation in the write-up must be narrowed to the tested configuration.** If the study
  runs on Chrome/Windows 11 only, the report may claim the results hold for Chrome on Windows 11 with
  the device actually used — and must say that is all it claims. Stating or implying cross-browser or
  cross-platform validity would be unevidenced.
- **The risk is small only if the study is fixed to one machine.** Running every participant on this
  Windows machine, on one device, removes the practical exposure but not the requirement: NFR-08 is
  about the software's compatibility claim, and it stays open until someone runs the 12 cells.

---

## Appendix A — commands run in this task

```
node tools/replay/replay.mjs             exit 0   200 fixtures - 200 passed - 0 failed - 0 diverged
node tools/replay/replay.mjs (2nd run)   exit 0   byte-identical to the first
node tools/replay/replay.mjs --audit     exit 0   2 sessions - 28 trial records - 0 incomplete
npm run verify                           exit 0   check: 38 files checked, OK; tests 567 / pass 567 / fail 0
```

`npm test` grew from 373 to 567 tests during this task. **191 of those 194 are the new fixtures** —
`tests/replay.test.js` generates one test per fixture and now reports 215 tests on its own, so the
corpus is in the gate and not only in the CLI. The other 3 came from Phase 4 testbed work running in
parallel with this task (`src/testbed/`, `tests/testbed-integration.test.js` and neighbours were
modified by another task while this one ran); they are not this task's and are not claimed here.

## Appendix B — fidelity notes

- **No browser was opened in this task.** §3 contains no observation of any browser; §3.4 cites
  `ENGINE-CHECK-P2.md` and nothing else.
- **The audited sessions are operator sessions, not a pilot** (§2), conditions A and C only, with no
  questionnaire records.
- **`real-s2-t11-page-d` is excluded from the browser-vs-Node agreement count** (§1.3).
- **The corpus is 56% recorded human strokes and 44% synthetic** (§1.1); the synthetic half exists
  because 28 strokes cannot reach 16 vocabulary cells, four contexts, both thresholds and the
  off-trie sequences.
- **Sample provenance is machine-checkable**: `provenance` defaults to `synthetic`, and a fixture
  claiming human samples without a `source` fails to load.
