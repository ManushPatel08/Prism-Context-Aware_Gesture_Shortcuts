# Phase 4 — determinism and compatibility (NFR-10, NFR-08)

**Executed:** 2026-09-19 · **Machine:** Windows 11 (10.0.26200), Node v24.15.0 · **Task:** P4-T6 ·
**Artifacts:** `tools/replay/replay.mjs`, `tools/replay/fixtures/` (200 fixtures + two copied session
exports), this file.

**Amended:** 2026-09-21 · **Task:** Y-T1b · §3 and §4 rescoped to the narrowed NFR-08 (Windows 11
only — 6 cells, 126 checks; SRS NFR-08 amendment note of 2026-09-21 and the VRM NFR-08 row). §1 and
§2 (NFR-10) are untouched. **No cell was executed and no verdict changed to passing by this
amendment**; the 6 macOS cells are recorded **CUT** in §3.3b, not passed and not deleted.

**Amended:** 2026-09-22 · **Task:** Z-T2 (lead, student-approved) · **§3.5's FR-17 checklist item said
"13 values". It is 14.** Field 14, **`guideTrigger`**, was added under X-T6 after this checklist was
written, and SRS FR-17 and the VRM row have required 14 ever since; only §3.5 was left behind. An
operator walking the list as written would have inspected the wrong field list in all 6 cells and
left the VRM row *partial* after all 126 checks. **The item now names 14 values, the paired-null rule
for `guideOnsetAt`/`guideTrigger`, and the two legal values.** This is a **correction to a check that
had not yet been run**: the count is unchanged at **21 checks per cell, 126 in all**, no cell changed
status, and **0 of 6 remain executed**. Worth noting why it matters beyond bookkeeping — **no
`press-hold` value has ever appeared in any export**, scripted or human (`AUDIT-P4.md` Addendum X-T11:
20 `mid-stroke`, 84 `null`), so this is the check that would first surface it.

**Amended:** 2026-09-21 · **Task:** Y-T3 · **Firefox has since been installed on this machine**
(156.0, `C:\Program Files\Mozilla Firefox\firefox.exe`, re-verified in this task — §3.1). The
inventory, the matrix rows for cells 5–6 and §4.1 are corrected accordingly: **all 6 cells are now
runnable and none is blocked on software.** **Installing a browser readies a cell; it does not
verify one.** **No check was executed in this task and no cell changed to passing — the count is
still 0 of 6 executed, 0 of 126 checks.** §1, §2, §3.3b and the Blink/Gecko-only engine consequence
are untouched.

| Row | Verdict | One line |
|---|---|---|
| **NFR-10** | **PASS** | 200 recognitions, 400 replays per run, **0 divergent outcomes** across two full runs; **0 incomplete trial records** in 28 audited records. |
| **NFR-08** | **NOT MET — 0 of 6 combinations executed** | Matrix narrowed to Windows 11 on 2026-09-21: **6 cells, 126 checks**. No browser checklist has been run. **All 6 cells are ready for an operator and none is blocked on software** — Firefox was installed on 2026-09-21 and re-verified in this task (§3.1); that readied 2 cells, it verified nothing. The **6 macOS cells were CUT for want of a Mac and were never executed** (§3.3b) — so **WebKit/Safari is untested** and the surviving coverage is **Blink and Gecko only**. Nothing below is marked passing on evidence that does not exist. |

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

**VRM procedure (current text, as narrowed 2026-09-21):** "Execute the 21-item testbed acceptance
checklist — FR-01…FR-20 **and FR-24**; FR-21…FR-23 are the SRS §3.5 extension demonstrator, verified
in P6 by Demonstration, and are deliberately excluded — once per browser/input combination on
**Windows 11 (Chrome, Edge, Firefox)**, recording the browser build, OS build and input device per
cell."
**Pass criterion (current text):** "All 21 checks pass in each of the 3 Windows 11 browsers, mouse
and trackpad (**6 cells, 126 checks**); a check not executed is recorded 'not run', never 'pass'."

That is **3 browsers × Windows 11 × 2 input devices = 6 executions of a 21-item checklist =
126 checks.**

### 3.0 Two amendments, in order — what this matrix used to be

**Suite amended 2026-09-19 (task P4-T14, student-approved) — 20 checks became 21.** NFR-08 read
"FR-01…FR-20" because FR-20 was the last requirement in existence when it was written; FR-24
(return-to-origin cancel) was added afterwards and would otherwise have shipped untested on every
browser but Chrome/Windows. The checklist in §3.5 gained one row, FR-24, and the count moved from 20
to 21 per cell — at that time 12 cells, **252 checks**. **FR-21…FR-23 stay out on purpose** — they
run inside a Chrome MV3 extension, not the testbed, and Phase 6 verifies them. **No verdict changed:
still 0 executed and 0 passing.** The extra check made the outstanding work larger, not smaller.

**Scope amended 2026-09-21 (task Y-T1, student-approved) — 12 cells became 6.** NFR-08 required
3 browsers × **2 OS** × 2 input devices = **12 cells, 252 checks**. There is no macOS hardware
available to this project — no Mac, no VM, no remote or hosted macOS runner (§3.1) — so 6 of those 12
cells were permanently **BLOCKED** rather than merely outstanding, and a Must-priority requirement
that can never be executed blocks PLAN's study-readiness gate indefinitely. The SRS and VRM were
narrowed to **Windows 11 only: 6 cells, 126 checks**, on the stated condition that the loss is
recorded rather than buried. The 21-item checklist in §3.5 is **unchanged**. **The 6 macOS cells were
never executed; they are carried below as CUT (§3.3b), not as passed and not deleted.**

**The engine consequence, stated plainly — this is the real cost.** **Chrome and Edge are both
Blink.** The three surviving browsers therefore cover **two engines: Blink (Chrome, Edge) and Gecko
(Firefox)** — **not three**. **WebKit/Safari is untested entirely**, and WebKit ships only on
macOS/iOS Safari, so **no choice of Windows browser can recover it**. NFR-08 exists to show that the
technique is not an artifact of one browser's event model; two engines on one OS is a materially
weaker version of that argument than three engines on two. Also untested, and specific to macOS: when
the platform raises the native context menu relative to the press (Windows raises it late; macOS
conventionally raises it on press), which is exactly the assumption FR-02's suppression design rests
on, and the platform's trackpad secondary-click gestures (two-finger tap, ctrl-click). If either
behaves differently on macOS, the **trigger** fails, not the guidance. This is a **declared
limitation, not an oversight**, and the write-up must carry it as one.

**0 of the 6 were executed in this task, and 0 are marked passing.** This task cannot run them: a
checklist of this kind needs a human at a real browser, with a real native context menu.

### 3.1 What this machine is

| | |
|---|---|
**Current inventory — every row re-verified on 2026-09-21 (Y-T3), not copied forward.** All three
browsers of the narrowed matrix are present, so **no cell is blocked on software any more**.

| | State on **2026-09-21** | Checked how |
|---|---|---|
| OS | Windows 11, build **10.0.26200** — **the only OS available** | `[Environment]::OSVersion` |
| Chrome | **153.0.8010.52** — installed (`C:\Program Files\Google\Chrome\Application\chrome.exe`) | file version of `chrome.exe` |
| Edge | **153.0.4234.48** — installed (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`); **the build moved** from the 153.0.4234.32 recorded on 2026-09-19 | file version of `msedge.exe` |
| Firefox | **156.0 — installed** (`C:\Program Files\Mozilla Firefox\firefox.exe`); installed by the operator between the 2026-09-21 Y-T1b check and this one | file version of `firefox.exe`, plus `HKLM:\SOFTWARE\Mozilla\Mozilla Firefox` → `CurrentVersion = 156.0 (x64 en-US)` |
| macOS | **none. There is no Mac, no VM and no remote Mac in this project.** Nothing has changed; this is why the 6 macOS cells were cut (§3.3b). | — |
| Input | a mouse and a laptop trackpad are both present (ENGINE-CHECK-P2 used both) | — |

**Read this table as a readiness inventory, never as a result.** Having a browser installed makes a
cell *runnable*; it does not execute a single one of its 21 checks. **0 of 6 cells executed, 0 of
126 checks** (§3.3) — unchanged by the Firefox install.

**Browser versions drift, and one already has.** Edge moved from 153.0.4234.32 to 153.0.4234.48
between 2026-09-19 and 2026-09-21, and Chrome, Edge and Firefox all auto-update. The operator
**must record the actual build reported by the browser at run time** (`chrome://version`,
`edge://version`, `about:support`) in the cell's record, and must not copy a version out of this
table.

**Inventory history, so the correction is visible:**

| Date | Chrome | Edge | Firefox | Cells blocked on software |
|---|---|---|---|---|
| 2026-09-19 (P4-T6) | 153.0.8010.52 | 153.0.4234.32 | not installed | 2 (cells 5–6) |
| 2026-09-21 (Y-T1b re-check) | 153.0.8010.52 | 153.0.4234.48 | still not installed | 2 (cells 5–6) |
| **2026-09-21 (Y-T3, current)** | **153.0.8010.52** | **153.0.4234.48** | **156.0 — installed** | **0 — all 6 runnable** |

### 3.2 A structural point the requirement hid — and what the narrowing did to it

**Before the narrowing:** a literal 3 × 2 grid needed three browsers that exist on **both** operating
systems: that is **Chrome, Firefox and Edge**. **Safari could not be in the grid** — it does not
exist on Windows — even though Safari is the browser most macOS participants would actually use. So
even the full 12-cell matrix would never have touched WebKit.

**After the narrowing this is no longer a choice, it is a fact of the record:** the matrix is Windows
only, so it is **Chrome, Edge and Firefox = Blink, Blink, Gecko**. **WebKit/Safari is untested**, and
it is unreachable from this machine by any browser selection. Restoring it needs both a Mac *and* a
further amendment adding Safari to the browser set (see §4). The matrix below does not pretend Safari
was considered, and no claim about Safari, WebKit or macOS may be drawn from it.

### 3.3 The matrix — the 6 cells that remain

Cell numbers 1–6 are unchanged from the original 12-cell matrix, so a reader comparing the two
versions can line them up. 21 checks per cell × 6 cells = **126 checks**.

| # | Browser | OS | Input | Engine | Status | Why |
|---|---|---|---|---|---|---|
| 1 | Chrome 153 | Windows 11 | mouse | Blink | **NOT RUN — awaiting operator** | Browser installed here; needs a human to walk the 21 checks |
| 2 | Chrome 153 | Windows 11 | trackpad | Blink | **NOT RUN — awaiting operator** | Same, on the trackpad |
| 3 | Edge 153 | Windows 11 | mouse | Blink | **NOT RUN — awaiting operator** | Browser installed here |
| 4 | Edge 153 | Windows 11 | trackpad | Blink | **NOT RUN — awaiting operator** | Same, on the trackpad |
| 5 | Firefox 156 | Windows 11 | mouse | Gecko | **NOT RUN — awaiting operator** | **Firefox installed 2026-09-21 and verified in Y-T3** (§3.1); the cell is now runnable and needs a human to walk the 21 checks. The install readied it; it executed nothing |
| 6 | Firefox 156 | Windows 11 | trackpad | Gecko | **NOT RUN — awaiting operator** | Same, on the trackpad |

**Executed: 0 of 6 · Passing: 0 · Checks executed: 0 of 126 · Ready now, awaiting only an operator:
6 (all cells — Chrome, Edge and Firefox are all installed, §3.1) · Blocked on software: 0 · Cut: 6
(§3.3b).**

**The Firefox install moved 2 cells from "blocked on software" to "awaiting operator". It moved
nothing into "passing".** Readiness and verification are different states: the executed count was
0 of 6 before the install and is **0 of 6 after it**, and the check count was 0 of 126 before and is
**0 of 126 after**. Recording a readied cell as anything but "not run" would be a false pass.

**No cell above is marked passing, and none may be** until a named operator has walked all 21 checks
of §3.5 on that exact browser build, OS build and input device. A check that was not performed is
written "not run", never "pass".

### 3.3b The 6 cells that were CUT — recorded, not deleted

These cells existed in the requirement from Phase 1 until **2026-09-21**. They were **removed by a
dated amendment for want of macOS hardware** (SRS NFR-08 note of 2026-09-21; VRM NFR-08 note),
**not** because they passed and **not** because they were found unnecessary. **None of them was ever
executed: 0 of 126 checks were run in these 6 cells, and no result of any kind exists for them.**
They are kept here so that no reader mistakes the narrowed matrix for the project's original
coverage.

| # | Browser | OS | Input | Engine | Status | Record |
|---|---|---|---|---|---|---|
| 7 | Chrome | macOS | mouse | Blink | **CUT 2026-09-21 — never executed** | Was BLOCKED (no Mac in this project) for its whole life; 0 of 21 checks run |
| 8 | Chrome | macOS | trackpad | Blink | **CUT 2026-09-21 — never executed** | " |
| 9 | Firefox | macOS | mouse | Gecko | **CUT 2026-09-21 — never executed** | " |
| 10 | Firefox | macOS | trackpad | Gecko | **CUT 2026-09-21 — never executed** | " |
| 11 | Edge | macOS | mouse | Blink | **CUT 2026-09-21 — never executed** | " |
| 12 | Edge | macOS | trackpad | Blink | **CUT 2026-09-21 — never executed** | " |

**Cut: 6 cells, 126 checks, 0 ever executed, 0 passing.** Original scope 12 cells / 252 checks;
current scope 6 cells / 126 checks; **executed to date 0**. Note that these 6 cells would still not
have covered **WebKit** — Safari was never in the grid (§3.2) — so cutting them cost macOS coverage
on Blink and Gecko, while WebKit was missing before and after.

### 3.4 The browser evidence that does exist, and why it is not a pass

`ENGINE-CHECK-P2.md` records two operator runs in **Chrome 153 / Windows 11** (5 cases on a mouse, 1
on a trackpad) that closed **FR-01, FR-02 and FR-03**. That is real human browser evidence and it is
not discounted here — but against NFR-08 it is **3 of 21 checks, in 1 of the 6 surviving combinations
(2 of 12 before the narrowing), on `tools/engine-check/index.html` rather than the testbed**. It does
not make combination 1 or 2 pass,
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
| FR-17 | Export and open the JSON | Every record has **14** values, 12 non-empty; `guideOnsetAt` **and `guideTrigger`** null only where no guide was shown, and **null together, never one without the other**; where a guide did appear, `guideTrigger` reads **`press-hold`** or **`mid-stroke`** and nothing else |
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

## 4. What a reader must still do

### 4.1 To close NFR-08 as it now stands — 6 cells, 126 checks, 0 done

**Nothing needs installing first.** Chrome 153, Edge 153 and Firefox 156 are all present on this
machine (§3.1, re-verified 2026-09-21), so **all 6 cells are waiting for a person and nothing else**.
Do not go looking for a Firefox download; it is already there.

1. **Run cells 1–4 on this machine** — Chrome and Edge, mouse and trackpad, 4 executions of §3.5,
   ~30–40 min each. Re-record the browser build at run time — Edge moved between 2026-09-19 and
   2026-09-21.
2. **Run cells 5 and 6** — Firefox, mouse and trackpad, 2 more executions of §3.5. Firefox was
   installed on 2026-09-21 and verified in Y-T3; **that install made these cells runnable, it did
   not verify them** — they stand at "not run" exactly like cells 1–4 until an operator walks the
   21 checks.
3. **Record the build the browser itself reports, per cell** — `chrome://version`, `edge://version`,
   `about:support` — rather than the versions in §3.1. All three browsers auto-update and Edge has
   already moved once since this file was written, so the inventory is a readiness snapshot, not the
   build you ran on.
4. **Fill in §3.3 with the actual verdicts**, one cell at a time, recording `combination · browser
   build · OS build · input device · date · operator · 21 verdicts · notes`, and keep the "not run"
   wording for whatever remains.
5. **Re-run the audit on the pilot export** (§2) once the pilot has produced one, and record the
   questionnaire and guided-condition coverage the two operator sessions lack. (This is NFR-10 work,
   not NFR-08, but it is the other thing this file leaves open.)

### 4.2 To complete the **original 12** — what it would take, and what it still would not prove

The 6 macOS cells of §3.3b are cut from the requirement, not solved. A future reader who wants the
coverage back needs:

1. **The machine:** a **macOS machine** — a borrowed laptop, a university lab machine or a hosted
   macOS runner. **There is no substitute**: a Chromium build on Windows answers no macOS question,
   and no emulation of macOS is available or licensed to this project. Getting a Mac is the whole of
   the blocker; everything else follows from it.
2. **The browsers:** **Chrome, Firefox and Edge on macOS**, each on **mouse and trackpad** — cells
   7–12, in the numbering of §3.3b.
3. **The checks:** the **same 21-item checklist in §3.5**, unchanged — FR-01…FR-20 and FR-24 —
   6 more executions, **126 further checks**, bringing the original total back to 252. Watch FR-01,
   FR-02 and FR-24 in particular: the platform raises the native context menu at a different moment,
   and trackpad secondary-click is a different gesture (two-finger tap, ctrl-click), so the trigger
   path is where a macOS difference would surface.
4. **Then re-amend the SRS and VRM**, which now say Windows 11 only; restoring the cells is as much a
   documented amendment as cutting them was.
5. **And to answer WebKit at all, add Safari** — which was **never** in the 12 either, because Safari
   does not exist on Windows and so cannot sit in a 3 × 2 grid (§3.2). Completing the original 12
   would give macOS coverage on Blink and Gecko; it would **still leave WebKit untested**. That needs
   a further amendment to the browser set, e.g. "3 browsers per OS, Safari on macOS", which is a lead
   decision.

## 5. What it costs to ship the study without this matrix

- **The row still cannot be recorded as passing.** NFR-08 carries Must priority, so the Phase 5 gate
  — "every Must-priority FR/NFR from Phases 2–4 passes before Phase 5" — is not satisfied. **The
  2026-09-21 narrowing did not change this**: it reduced the outstanding work from 12 cells to 6, and
  **0 of those 6 have been executed**. "Narrowed to Windows 11" is a statement about scope, never a
  substitute for a result; the honest VRM entry remains *not started / not met*.
- **The macOS risk did not go away when the cells did.** Cutting cells 7–12 removed them from the
  requirement, not from reality: macOS remains **untested, not refuted**, and the write-up must
  declare it as a limitation rather than pass over it in silence. The risk is concentrated in exactly
  the mechanism the study depends on. The trigger is a
  secondary-button drag, and platforms differ in *when* the context menu is raised relative to the
  press (Windows raises it late in the press; macOS conventionally raises it on press). FR-02's whole
  suppression design assumes the engine sees enough of the drag first. On this evidence base that is
  **untested, not refuted** — and if it fails on macOS, the trigger, not the guidance, is what breaks.
  Trackpad right-click gestures differ by platform too (two-finger tap, ctrl-click), which is a second
  untested path into the same mechanism.
- **The engine claim must shrink with the matrix.** Even fully executed, the narrowed NFR-08 evidences
  **two engines on one OS — Blink (Chrome, Edge) and Gecko (Firefox)** — not three on two.
  **WebKit/Safari is untested**, so the report may not say "works across browsers" without naming the
  three it means.
- **Any generalisation in the write-up must be narrowed to the tested configuration.** If the study
  runs on Chrome/Windows 11 only, the report may claim the results hold for Chrome on Windows 11 with
  the device actually used — and must say that is all it claims. Stating or implying cross-browser or
  cross-platform validity would be unevidenced.
- **The risk is small only if the study is fixed to one machine.** Running every participant on this
  Windows machine, on one device, removes the practical exposure but not the requirement: NFR-08 is
  about the software's compatibility claim, and it stays open until someone runs the **6** cells that
  now constitute it.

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
- **No browser was opened in the 2026-09-21 amendment either (Y-T1b).** That amendment rescoped §3
  and §4 to the narrowed NFR-08 and re-checked the machine inventory (§3.1) by reading executable
  file versions and the Firefox registry key — **installation probes, not checklist runs**. **It
  executed no check and changed no cell to passing;** the count is still 0 of 6.
- **No browser was opened in the Y-T3 amendment either (2026-09-21).** It re-verified the inventory
  (§3.1) the same way — `chrome.exe`, `msedge.exe` and `firefox.exe` file versions plus
  `HKLM:\SOFTWARE\Mozilla\Mozilla Firefox` — and found **Firefox 156.0 now installed**. Reading a
  file version is an **installation probe, not a checklist run**: the amendment executed **no check**
  and changed **no cell to passing**. It moved cells 5–6 from "blocked on software" to "awaiting
  operator" only; **0 of 6 executed, 0 of 126 checks**, before and after.
- **The audited sessions are operator sessions, not a pilot** (§2), conditions A and C only, with no
  questionnaire records.
- **`real-s2-t11-page-d` is excluded from the browser-vs-Node agreement count** (§1.3).
- **The corpus is 56% recorded human strokes and 44% synthetic** (§1.1); the synthetic half exists
  because 28 strokes cannot reach 16 vocabulary cells, four contexts, both thresholds and the
  off-trie sequences.
- **Sample provenance is machine-checkable**: `provenance` defaults to `synthetic`, and a fixture
  claiming human samples without a `source` fails to load.
