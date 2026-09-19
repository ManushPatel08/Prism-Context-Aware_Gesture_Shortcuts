# PRISM — Phase 2 Task Board

Phase 2 — Lo-Fi Prototype & Design. Read `docs/pipeline/CONTEXT.md` first.
VRM rows due: **FR-01, FR-02, FR-03, FR-04, FR-05, FR-07, FR-09**.

---

## P2-T1 — Direction tokenizer

- **ID:** P2-T1
- **Goal:** Convert a raw pointer path into a canonical direction-token sequence. Pure, deterministic, no DOM.
- **Files:** `src/engine/tokenizer.js`, `tests/tokenizer.test.js`
- **Refs:** `docs/SRS.md` §3.1 FR-04; `docs/VRM.md` FR-04 row; A-1 (34 px is tunable)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Exports a tokenizer that accepts `{x, y}` samples one at a time and returns any token emitted, plus a way to read the accumulated sequence and reset.
  2. Emits a token only when displacement from the **last anchor** exceeds **34 px**; the anchor then moves to that point.
  3. Snaps to the nearest of `U`, `D`, `L`, `R`. Exact 45° diagonals resolve by a documented, deterministic rule — state the rule in a comment.
  4. Never emits a token equal to the immediately preceding token.
  5. Threshold is a constructor/factory parameter defaulting to 34 (A-1), not a hard-coded literal at the comparison site.
  6. Unit tests prove: 100 px down then 100 px right ⇒ exactly `D,R`; a wavering 200 px down stroke ⇒ exactly `D`; a 20 px stroke ⇒ `[]`; a diagonal case; and that feeding the same samples twice yields identical output (determinism, NFR-10).
  7. No DOM, no browser globals, no imports outside `node:`/relative. `npm run verify` exits 0.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; 25/25 own tests. 45° tie-break: vertical axis wins, documented. Anchor advances even when a duplicate token is suppressed.)

## P2-T2 — Per-context trie

- **ID:** P2-T2
- **Goal:** Store gesture→command mappings per context and support prefix walking and reachable-command enumeration. Pure, deterministic, no DOM.
- **Files:** `src/engine/trie.js`, `tests/trie.test.js`
- **Refs:** `docs/SRS.md` §3.2 FR-05, FR-07; `docs/VRM.md` FR-05, FR-07 rows; `PRISM-HANDOFF.md` §5 (trie over $1)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Exports insert (context, token sequence, command), and a lookup that, given a context and a token sequence, reports one of: exact match with its command, a prefix with remaining branches, or no match.
  2. `reachableFrom(context, prefix)` enumerates every command still reachable and the remaining token path to each — this is what the Phase 4 guide renders, so it must be **exact, not approximate**.
  3. Separate tries per context; a sequence is matched **only** against the active context's trie (FR-07). Build the Phase 2 test fixtures with contexts `page` and `link` and the D / D,R / U,R entries only — **do not** wire the full 16-command vocabulary (that is FR-08, Phase 3).
  4. An unmatched sequence returns "no match" cleanly; a sequence that is a strict prefix is never reported as a match (FR-05 depends on this).
  5. Unit tests prove: `D` in `page` and `D` in `link` resolve to different commands; `D,R` resolves while `D` alone remains a valid prefix with `R` still reachable; `R,L` returns no match; `reachableFrom('page', [])` lists every page command with correct paths; `reachableFrom('page', ['D'])` prunes correctly.
  6. No DOM, no browser globals. `npm run verify` exits 0.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; 24/24 own tests. lookup returns exact match PLUS remaining branches, so page D is both a command and a live prefix of D,R — the FR-05/FR-09 distinction.)

## P2-T3 — Trigger controller and engine orchestrator

- **ID:** P2-T3
- **Goal:** Own the browser-facing half: right-drag arming, context-menu gating, coalesced sample capture, and commit-on-release — wired to the tokenizer and trie.
- **Files:** `src/engine/trigger-controller.js`, `src/engine/engine.js`, `tests/engine.test.js`
- **Refs:** `docs/SRS.md` §3.1 FR-01, FR-02, FR-03, §3.2 FR-09; `docs/VRM.md` FR-01, FR-02, FR-03, FR-09 rows; `docs/pipeline/PILOT-RESULTS.md` (10 px gate held; drift-at-press is real on trackpads)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Arms capture on secondary-button press **plus** > 10 px movement before release (FR-01); a 5 px drag never arms.
  2. Suppresses `contextmenu` only once movement has exceeded 10 px during the press; a ≤ 10 px right-click lets the native menu through (FR-02).
  3. On each pointer event, reads `PointerEvent.getCoalescedEvents()` and feeds **every** sample to the tokenizer, falling back to the raw event where the method is absent, logging that fallback (FR-03, A-8).
  4. Executes the matched command **on release only** — never while the button is held (FR-09). An unmatched sequence on release executes nothing and returns the engine to idle (FR-05).
  5. Exposes an inspectable state (`idle` / `pending` / `capturing`) and a structured event log, so the replay harness and the browser page can both assert on it.
  6. Takes its DOM surface by injection (a target/document-like object) rather than reaching for globals, so it is constructible under Node. Context is **passed in**, not resolved from the DOM — FR-06 is Phase 3.
  7. Unit tests with a synthetic pointer-event source prove arming at 30 px, non-arming at 5 px, menu-gate both ways, hold-then-release timing for FR-09, and the FR-05 idle return.
  8. `npm run verify` exits 0.
- **Dependencies:** P2-T1, P2-T2
- **Status:** DONE (2026-09-19; 38 tests. Latches the contextmenu gate across pointerup for Windows/macOS event-order differences; measures displacement from the press point so drift-at-press cannot arm, while logging pressToArmMs so the 7 ms trackpad case stays visible.)

## P2-T4 — Stroke-replay harness

- **ID:** P2-T4
- **Goal:** Replay scripted and recorded strokes through the engine headlessly, so recognition is regression-tested and deterministic.
- **Files:** `tools/replay/replay.mjs`, `tools/replay/fixtures/*.json`, `tools/replay/README.md`, `tests/replay.test.js`
- **Refs:** `docs/PLAN.md` §Phase 2 (replay-harness task); `docs/VRM.md` FR-04, FR-05, FR-07, FR-09, NFR-10
- **Approved deps:** none
- **Acceptance criteria:**
  1. A fixture format that stores a named stroke as a sample list plus its context and expected token sequence and expected command; documented in the README.
  2. At least these fixtures: straight down; down-then-right; wavering down; sub-threshold nudge; unmatched `R,L`; the same `D` under `page` and under `link`; one fast stroke with sparse samples.
  3. `node tools/replay/replay.mjs` runs every fixture and prints a pass/fail table, exiting non-zero on any mismatch.
  4. Replaying the identical fixture set twice produces byte-identical results (determinism, NFR-10).
  5. `tests/replay.test.js` runs the same fixtures under `node:test` so `npm test` covers them.
  6. The harness imports the real engine modules — no reimplementation of tokenizer or trie logic.
  7. `npm run verify` exits 0.
- **Dependencies:** P2-T1, P2-T2, P2-T3
- **Status:** DONE (2026-09-19; 9 fixtures, 24 tests, 118 total. Two runs byte-identical (NFR-10); mismatched fixture correctly exits 1. context-page-down and context-link-down share identical sample lists by construction, so only context can explain the differing command.)

## P2-T5 — Browser verification page (FR-01, FR-02, FR-03)

- **ID:** P2-T5
- **Goal:** A static page that exercises the real engine against real pointer events, so the three requirements Node cannot test are evidenced by a human in a browser.
- **Files:** `tools/engine-check/index.html`, `tools/engine-check/check.js`, `tools/engine-check/check.css`, `tools/engine-check/README.md`
- **Refs:** `docs/VRM.md` FR-01, FR-02, FR-03 rows; `docs/pipeline/PILOT-RESULTS.md` (FR-02 measurement gap); `docs/SRS.md` A-8
- **Approved deps:** none
- **Acceptance criteria:**
  1. Runs from `file://` with no server and no network requests, importing the real `src/engine/` modules.
  2. **FR-01 panel:** shows live engine state and reports pass/fail for a 30 px right-drag (must arm) and a 5 px right-drag (must not).
  3. **FR-02 panel:** guides the operator through a ≤ 10 px right-click (native menu must appear) and a 30 px right-drag (must not), recording each verdict. **Also covers the inverse case flagged in `PILOT-RESULTS.md`: a deliberate right-click on a trackpad where the finger drifts — record whether a wanted menu was wrongly suppressed.**
  4. **FR-03 panel:** compares logged path-point count against the browser-reported coalesced-event count for a stroke, showing equality or the exact discrepancy, and states whether `getCoalescedEvents` was available (A-8).
  5. A results summary with an **Export JSON** button; every verdict carries the browser, OS and input device the operator selected.
  6. Purely a verification instrument — it must not become the testbed, and nothing outside `tools/engine-check/` imports it.
  7. `npm run verify` exits 0.
- **Dependencies:** P2-T3
- **Status:** TODO

## P2-T6 — Lo-fi design and paper walkthrough

- **ID:** P2-T6
- **Goal:** Specify the guide, prompt banner and experimenter panel at lo-fi level, and write the one-trial walkthrough the operator performs on paper.
- **Files:** `docs/design/LOFI-LAYOUT.md`, `docs/design/WALKTHROUGH.md`
- **Refs:** `docs/PLAN.md` §Phase 2 (lo-fi task, exit criteria); `docs/SRS.md` §3.3 FR-10…FR-13, §3.4 FR-14…FR-16, §5.1; `docs/protocol/STUDY-PROTOCOL.md` §3, §6; `docs/VRM.md` NFR-06
- **Approved deps:** none
- **Acceptance criteria:**
  1. `LOFI-LAYOUT.md` specifies, in ASCII sketches plus prose: the feedforward guide (how reachable commands and their paths are shown, and how pruning reads), the trial prompt banner, and the experimenter panel (condition selector, participant/ordering index, export).
  2. States where each element sits relative to the cursor and how the guide avoids occluding the stroke target.
  3. Notes the accessibility constraints it must satisfy later (NFR-06: AA contrast, every experimenter control keyboard-operable) without implementing them.
  4. `WALKTHROUGH.md` walks **one full trial end to end** — prompt shown, press, dwell, guide blooms, token emitted, guide prunes, release, command fires, trial logged — naming the FR at each step.
  5. The walkthrough ends with a checklist of contradictions to look for against `docs/protocol/STUDY-PROTOCOL.md`, and a place to record the outcome when a human performs it.
  6. Design only — **no CSS, no HTML, no renderer code**. Guidance rendering is Phase 4.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; LOFI-LAYOUT.md + WALKTHROUGH.md, 13-step trial, 18-item contradiction checklist. OQ-1 ruled by lead: guide anchors at the stroke ORIGIN, not the tokenizer anchor. Outcome section left blank — needs a human walk.)

## P2-T7 — Phase 2 VRM verification run

- **ID:** P2-T7
- **Goal:** Execute every Phase 2 VRM row once and record the evidence, marking clearly which rows are closed and which await the human browser pass.
- **Files:** `docs/pipeline/VERIFICATION-P2.md`
- **Refs:** `docs/VRM.md` rows FR-01, FR-02, FR-03, FR-04, FR-05, FR-07, FR-09; `docs/pipeline/CONTEXT.md` (the FR-07 ruling)
- **Approved deps:** none
- **Acceptance criteria:**
  1. One row per Phase 2 VRM requirement: procedure run, observed result, pass/fail, and the command or artifact that produced the evidence.
  2. Node-verifiable rows (FR-04, FR-05, FR-07, FR-09) are run and reported from actual command output — paste the real output, invent nothing.
  3. Browser rows (FR-01, FR-02, FR-03) are marked **AWAITING OPERATOR** unless a `tools/engine-check` export exists; if one exists, report from it.
  4. Restates the FR-07 Phase 2 / Phase 3 split so a reader knows the DOM half is still outstanding.
  5. Ends with an explicit statement of which Phase 2 exit criteria are met and which are not.
- **Dependencies:** P2-T4, P2-T5, P2-T6
- **Status:** TODO

---

## P2-T0 — Retire the Phase-1 "no src/" guard (root-cause fix task)

- **ID:** P2-T0
- **Goal:** `tests/scaffold.test.js` asserts `src/` must not exist — a correct Phase-1 guard that now fails every Phase 2 task. Move the guard forward a phase boundary rather than deleting the intent.
- **Files:** `tests/scaffold.test.js`
- **Refs:** `docs/pipeline/CONTEXT.md` (folder layout); `docs/PLAN.md` §Phase 2, §Phase 3; NFR-09
- **Approved deps:** none
- **Acceptance criteria:** guard replaced by `src/testbed/` must-not-exist (Phase 3 boundary); all other assertions intact; stale `.gitkeep` expectations fixed; no file but `tests/scaffold.test.js` touched; `npm run verify` exits 0.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; guard moved to src/testbed/, all other assertions intact, full suite 56/56 exit 0. Criterion 4 needed no change — the test already referenced directories, not the deleted .gitkeep files.)

## P2-T8 — Fill the trigger placeholder in the study protocol (fix task)

- **ID:** P2-T8
- **Goal:** Replace the deliberate Phase-1 trigger placeholder now that the pilot has reported right-drag.
- **Files:** `docs/protocol/STUDY-PROTOCOL.md`
- **Refs:** `docs/memos/trigger-pilot.md`; `docs/pipeline/DECISIONS.md` Phase 1 Q1, Phase 2 C-12
- **Approved deps:** none
- **Acceptance criteria:** §6.1 script names right-drag verbatim and speakable; every generic trigger reference made consistent; script warns a short right-click still opens the browser menu (FR-02); §11 Q1 marked RESOLVED; device half left open; nothing else changed.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; §2, §6.1, §10.1, §11, §12 updated; device question correctly left open. Flagged that protocol §11 Q2/Q4 were never back-annotated as resolved — lead spec error, folded into P2-T7.)

---

## Incident log

_(one line per incident: task, cause, action)_

- P2-T9 — builder left an **orphaned ad-hoc test server** running after finishing: a `node -e` one-liner with no path-containment check, bound to **0.0.0.0** (LAN-reachable, not loopback), serving the project cwd. It squatted port 8080 alongside the real `serve.mjs` and intercepted requests, initially making `serve.mjs` look like it had an arbitrary-file-read flaw. Lead killed PID 47108 and re-tested: **`serve.mjs` is sound** — every traversal form returns 403, only in-root files serve. Action: builders must not leave background processes alive; add a stray-process check to the round-end verification.
- P2-T5 — ES module imports are CORS-blocked over `file://`, so the page could not import the real engine → lead ruled localhost serving (Node built-ins only, NFR-09 intact); fix task P2-T9 added `npm run serve`.
- P2-T1 and P2-T2 — both blocked by the same stale Phase-1 assertion in `tests/scaffold.test.js` ("src/ is created in Phase 2 at the earliest"), which is outside either task's Files list → root-cause fix task **P2-T0** created per the 2-or-more rule; both tasks' own suites pass (25/25 and 24/24) and are held pending the fix, not reassigned.
