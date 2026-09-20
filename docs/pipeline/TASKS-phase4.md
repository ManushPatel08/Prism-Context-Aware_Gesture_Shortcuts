# PRISM — Phase 4 Task Board

Phase 4 — Hi-Fi Build, Integration & Pilot. Read `docs/pipeline/CONTEXT.md` first.
VRM rows due: **FR-10, FR-11, FR-12, FR-18, FR-20, NFR-01, NFR-02, NFR-06, NFR-07, NFR-08, NFR-10**.

---

## P4-T1 — Guide renderer: dwell trigger and reachable-command layout

- **ID:** P4-T1
- **Goal:** The feedforward guide itself — the mechanism the whole project rests on. Appears on dwell, shows every reachable command with its remaining path.
- **Files:** `src/testbed/guide.js`, `src/testbed/guide.css`, `tests/guide.test.js`
- **Refs:** `docs/SRS.md` FR-10, FR-11, FR-13, §5.1; `docs/VRM.md` FR-10, FR-11 rows; `docs/design/LOFI-LAYOUT.md` §2 (binding geometry); `docs/pipeline/DECISIONS.md` OQ-1 (anchoring)
- **Approved deps:** none
- **Use, do not reimplement:** `src/engine/trie.js` `reachableFrom(context, prefix)` already returns every reachable command with its remaining path. Render what it returns; do not recompute reachability.
- **Acceptance criteria:**
  1. **FR-10:** the guide appears only when the pointer has moved **< 5 px for 250 ms** during active capture, and never before. A stroke completed in under 250 ms never shows it.
  2. **FR-11:** while visible, it renders **every** command reachable from the current trie node in the active context — each with its remaining direction path and its command label, and nothing from any other context.
  3. **Anchored once at the stroke origin** (the `pointerdown` point), not the tokenizer's advancing anchor. Remaining paths continue along the origin-anchored polyline.
  4. The partially-matched path is visually distinguished from the alternatives (SRS §5.1).
  5. **FR-13:** in conditions A and C the guide layer is never created, no matter how long the dwell, and recognition is entirely unaffected.
  6. Disappears on release or abandonment.
  7. Renderer takes its DOM by injection and is testable under Node with a shim: tests cover the 250 ms threshold both ways, a link-context bloom showing exactly the 4 link commands, guide-off conditions, and teardown on release.
  8. `npm run verify` exits 0. **No pruning logic** — that is P4-T2.
- **Dependencies:** none
- **Status:** DONE (26 tests. Dwell watcher + origin-anchored renderer; layer never created in A/C, proven by createElement counts.)

## P4-T2 — Live pruning and latency instrumentation

- **ID:** P4-T2
- **Goal:** Make the guide a mid-stroke preview rather than a static cheat sheet, and prove it is fast enough.
- **Files:** `src/testbed/guide-prune.js`, `src/testbed/instrumentation.js`, `tests/guide-prune.test.js`, `tests/instrumentation.test.js`
- **Refs:** `docs/SRS.md` FR-12, NFR-01, NFR-02; `docs/VRM.md` FR-12, NFR-01, NFR-02 rows; `docs/PLAN.md` §Phase 4 risk 1
- **Approved deps:** none
- **Acceptance criteria:**
  1. **FR-12:** on every emitted token, commands no longer reachable are **removed** and the remaining paths of those still reachable are **shortened**. In page context after `D`, exactly two entries remain — "scroll to bottom" complete and "close tab" via `R` — and the other four are gone.
  2. **NFR-01:** token-emission and render timestamps are instrumented; a 100-emission run reports the distribution and its **95th percentile ≤ 50 ms**. Paste real numbers; if it misses, say so and name what is slow.
  3. **NFR-02:** 50 scripted gestures report release-to-execution **≤ 100 ms** for all, and mean per-event cost **≤ 8 ms**.
  4. Per PLAN's risk-1 mitigation, guide geometry is **pre-laid-out per context at condition start**, not recomputed per token.
  5. Instrumentation is always-on and cheap, writing to the existing structured log — not a debug flag someone forgets to enable.
  6. `npm run verify` exits 0.
- **Dependencies:** P4-T1
- **Status:** DONE (37 tests. FR-12 prunes via trie.reachableFrom. NFR-01 p95 ~0.02 ms, NFR-02 mean 0.008 ms — HARNESS ONLY, JS cost, paint excluded.)

## P4-T3 — Questionnaires and Latin-square ordering

- **ID:** P4-T3
- **Goal:** NASA-RTLX after each block, SUS at session end, and counterbalancing keyed to participant index.
- **Files:** `src/testbed/questionnaires.js`, `src/testbed/ordering.js`, `tests/questionnaires.test.js`, `tests/ordering.test.js`
- **Refs:** `docs/SRS.md` FR-18, FR-20, A-6, NFR-05; `docs/VRM.md` FR-18, FR-20 rows; `docs/protocol/STUDY-PROTOCOL.md` §5, §5.1, §7
- **Approved deps:** none
- **Acceptance criteria:**
  1. **FR-18:** six unweighted RTLX scales presented after each **completed** condition block; the six values stored tagged with participant and condition (A-6).
  2. **SUS** administered once at session end (NFR-05), stored in the same session record.
  3. **FR-20:** ordering index 1–4 produces four distinct block orders forming a 4 × 4 Latin square. **The four rows in `STUDY-PROTOCOL.md` §5 are the authority — copy them, verify digit by digit, and do not generate your own square.** A fabricated ordering row already reached a document once in this project.
  4. Ordering index derives from participant index as protocol §5.1 specifies; the experimenter may override it.
  5. Questionnaire responses join the one-file JSON export alongside trials (FR-19).
  6. **FR-18's run ordinal is NOT approved** — build without it, and report that you did. Do not edit `docs/SRS.md`.
  7. `npm run verify` exits 0.
- **Dependencies:** none
- **Status:** DONE (31 tests. RTLX + SUS + Williams square. Found logger already wrote a constant runOrdinal:1 — led to the FR-18 amendment.)

## P4-T4 — Accessibility and privacy audit

- **ID:** P4-T4
- **Goal:** Evidence for NFR-06 and NFR-07 — the two rows that protect participants rather than the technique.
- **Files:** `tools/audit/a11y.mjs`, `tools/audit/privacy.mjs`, `tools/audit/README.md`, `docs/pipeline/AUDIT-P4.md`
- **Refs:** `docs/VRM.md` NFR-06, NFR-07 rows; `docs/SRS.md` §5.1, NFR-06, NFR-07; `docs/protocol/CONSENT.md`
- **Approved deps:** **none.** NFR-06's procedure names axe-core, but this project installs nothing. Write a zero-dependency checker for what can be checked mechanically — computed contrast ratios against AA, focus-visible presence, tab-order reachability, missing labels/alt text — and **state plainly in the report which WCAG criteria your checker cannot cover.** Do not claim an axe-equivalent scan. If you believe the gap is unacceptable, say so and stop rather than installing anything.
- **Acceptance criteria:**
  1. Contrast is **computed**, not eyeballed: every foreground/background pair in the testbed and panel reported with its ratio against the 4.5:1 / 3:1 AA thresholds.
  2. Every experimenter control is confirmed keyboard-operable and focus-visible; report any that are not.
  3. **NFR-07:** a scripted full session with `fetch`, `XHR`, `sendBeacon` and `WebSocket` stubbed to throw proves 0 network requests; the exported JSON schema is reviewed field by field for PII; starting without consent is attempted and must fail.
  4. `AUDIT-P4.md` reports results with real numbers, and lists honestly what was **not** checked.
  5. `npm run verify` exits 0.
- **Dependencies:** P4-T3
- **Status:** DONE (a11y + privacy audits, zero-dep. Found 3 real AA contrast failures and a source comment claiming a ratio the code did not meet.)

## P4-T5 — Carried-over fixes

- **ID:** P4-T5
- **Goal:** Clear the defects Phase 3 recorded but did not fix, before a pilot participant meets them.
- **Files:** `src/testbed/main.js`, `src/testbed/panel.js`, `tests/testbed-integration.test.js`
- **Refs:** `PRISM-HANDOFF.md` Phase 3 §Known limitations; `docs/pipeline/VERIFICATION-P3.md`; `docs/SRS.md` FR-16
- **Approved deps:** none
- **Acceptance criteria:**
  1. **The banner is reset when a block ends.** It currently keeps painting the last prompt, so the page shows a live-looking trial when nothing is running — this misled both the operator and the lead in Phase 3, and would mislead an experimenter about study state. Add a regression test asserting the banner reads idle after `endBlock`.
  2. Between blocks the banner states plainly that no block is running.
  3. Verify no other surface carries stale state across a block boundary — check the panel status line and the prompt region, and report what you checked.
  4. Do not change scoring, trial counts, the Latin square, or the collapse rule.
  5. `npm run verify` exits 0.
- **Dependencies:** none
- **Status:** DONE (banner reset + regression test; Williams square moved out of panel.js into ordering.js, verified digit by digit.)

## P4-T6 — Determinism and compatibility

- **ID:** P4-T6
- **Goal:** NFR-10's replay audit, and as much of NFR-08's matrix as this machine can honestly produce.
- **Files:** `tools/replay/replay.mjs`, `tools/replay/fixtures/`, `docs/pipeline/COMPATIBILITY-P4.md`
- **Refs:** `docs/VRM.md` NFR-08, NFR-10 rows; `docs/pipeline/VERIFICATION-P2.md` (the existing harness)
- **Approved deps:** none
- **Acceptance criteria:**
  1. **NFR-10:** extend the replay corpus to **200 recognitions** and show 0 divergent outcomes across two runs. Derive fixtures from the real operator session exports where possible rather than inventing strokes.
  2. Audit a full session export for incomplete trial records; report 0 or name them.
  3. **NFR-08 is the honest part.** The requirement is 3 browsers × 2 OS, mouse and trackpad. **This machine is Windows 11 only.** Produce the checklist per combination and record exactly which combinations were run, which are **BLOCKED — no macOS available**, and which await an operator. **Do not mark untested combinations as passing, and do not quietly narrow the requirement.**
  4. `COMPATIBILITY-P4.md` states what a reader must do to complete the matrix.
  5. `npm run verify` exits 0.
- **Dependencies:** P4-T2
- **Status:** DONE (NFR-10 met: 200 recognitions, 0 diverged, byte-identical runs, 112 from real operator strokes. NFR-08 explicitly NOT met, 0 of 12.)

## P4-T7 — Pilot materials and Phase 4 verification

- **ID:** P4-T7
- **Goal:** Everything needed to run the 3–4 person pilot, plus the Phase 4 VRM record.
- **Files:** `docs/pipeline/VERIFICATION-P4.md`, `docs/protocol/PILOT-GUIDE.md`
- **Refs:** `docs/VRM.md` all 11 Phase 4 rows; `docs/protocol/STUDY-PROTOCOL.md`; `docs/pipeline/VERIFICATION-P3.md` (format); `docs/pipeline/CONTEXT.md` (carried-in items)
- **Approved deps:** none
- **Acceptance criteria:**
  1. One row per Phase 4 VRM requirement: procedure, what was run, observed result, pass/fail, evidence. Run the commands; paste real output. Rows needing a human are **AWAITING OPERATOR**, never passed.
  2. `PILOT-GUIDE.md` is a self-contained runsheet for piloting 3–4 people: setup, what to say, what to watch for, what to record, and how long it should take.
  3. It must explicitly collect the three things the pilot exists to settle: **the 10–34 px dead band**, **the study input device** (mouse vs trackpad), and whether the **simulated commands feel convincing** (PLAN risk).
  4. It must also test whether `copy` / `copy-link` / `copy-image` cause confusion, since near-identical names load the measure the study attributes to guidance.
  5. Closes with the **study-readiness gate**: list every Must-priority FR/NFR from Phases 2–4 and its status, and state plainly whether Phase 5 may begin.
  6. Do not modify `docs/SRS.md`, `docs/VRM.md`, `docs/PLAN.md`.
- **Dependencies:** P4-T4, P4-T5, P4-T6
- **Status:** DONE (VERIFICATION-P4.md + PILOT-GUIDE.md. Gate answer: Phase 5 may NOT begin.)

---

## P4-T8 … T14 — added mid-phase (not in the original plan)

- **P4-T8** — apply the student-approved **FR-17 trial-phase** amendment to SRS + VRM. **DONE.**
- **P4-T9** — wire guide, pruning, instrumentation and questionnaires into the testbed. **DONE.**
- **P4-T10** — fix the 3 AA contrast failures; 16 inaccurate ratio comments corrected. **DONE.**
- **P4-T11** — apply the student-approved **FR-10 amendment** and add **FR-24** (cancel). VRM 33 → 34 rows. **DONE.**
- **P4-T12** — build press-and-hold bloom + return-to-origin cancel. **DONE.**
- **P4-T13** — make the cancel a true reset ( on tokenizer + engine); removed the main.js slicing workaround. **DONE.**
- **P4-T14** — extend **NFR-08** to cover FR-24: 21 checks × 12 cells = 252. **DONE.**

---

## P4-T8 … T14 — added mid-phase, not in the original plan

- **P4-T8** — apply the student-approved **FR-17 trial-phase** amendment to SRS + VRM. **DONE.**
- **P4-T9** — wire guide, pruning, instrumentation and questionnaires into the testbed. **DONE.**
- **P4-T10** — fix the 3 AA contrast failures; 16 inaccurate ratio comments corrected. **DONE.**
- **P4-T11** — apply the student-approved **FR-10 amendment** and add **FR-24** (cancel). VRM 33 → 34 rows. **DONE.**
- **P4-T12** — build press-and-hold bloom + return-to-origin cancel. **DONE.**
- **P4-T13** — make the cancel a true reset (`resetSequence` on tokenizer + engine); removed the `main.js` slicing workaround. **DONE.**
- **P4-T14** — extend **NFR-08** to cover FR-24: 21 checks × 12 cells = 252. **DONE.**

---

## Phase 4 status — code-complete, NOT closed

All 14 tasks DONE. `npm run verify` exit 0, **598 tests**, replay **200 fixtures 0 diverged**, a11y **0 FAIL**,
privacy clean, engine coverage **98.87%**.

**The phase does not close, and Phase 5 may not begin**, because:

- **NFR-08 — 0 of 12 combinations executed.** 6 BLOCKED (no macOS on this machine), 2 need Firefox installed,
  4 ready and awaiting an operator. Must-priority, inside PLAN's study-readiness gate.
- **The 3–4 person pilot has not run.** `docs/protocol/PILOT-GUIDE.md` is ready.
- **FR-10, FR-11, FR-12, FR-18, NFR-06, NFR-07** are AWAITING OPERATOR in a browser. FR-11/FR-12/FR-18 were
  exercised across three operator sessions; the press-and-hold bloom has not been tried by hand.
- **NFR-01, NFR-02** pass **in the harness only** — Node + DOM shim, JS cost, browser paint excluded.

**Open decisions for the student:** macOS (borrow, or narrow NFR-08 in the SRS and declare it); whether guide
onset should record *which kind* of bloom produced it (one field now, unanswerable after 16 sessions); and the
two still-unapproved amendments (§1.4 OctoPocus page range, FR-25 extension trigger picker).

---

## Incident log

_(one line per incident: task, cause, action)_

- LEAD — ran the full suite while P4-T5 held `tests/testbed-integration.test.js` mid-write; 12 of 12 runs failed with `SyntaxError: Invalid regular expression flags`, which also explained P4-T8's "unreproducible" 1-in-8 failure. **No defect, no determinism problem.** Round-end verification must run when **no builder is active**, not merely when file lists do not overlap — `npm test` loads the whole suite regardless of who owns which file.
- LEAD — Phase 4 task statuses were tracked in conversation and never written back to this board, so a resume would have read every task as TODO. Reconciled 2026-09-19.
- P4-T12 — the cancel left FR-04's duplicate suppression intact, so a stroke whose first token matched the return direction was swallowed. The builder reported it rather than shipping it → **P4-T13** added `resetSequence()` to the tokenizer and engine, and the replay corpus was re-run (0 diverged) because an engine change invalidates prior NFR-10 evidence.
- LEAD — diagnosed a "Start practice is broken" report as a running block; the builder disproved it (the Start buttons sit inside the panel body F-5 hides during a block, so a running block makes them unpressable). Real cause: the refusal message rendered ~110 lines above the button, off-screen → **P4-T10** moved it beneath the controls.

- LEAD — ran the full suite while P4-T5 held  mid-write; 12/12 runs failed with , which also explained P4-T8's "unreproducible" 1-in-8 failure. **No defect; no determinism problem.** Round-end verification must run when **no builder is active**, not merely when file lists do not overlap — Unknown command: "test"


Did you mean this?
  npm test # Test a package
To see a list of supported npm commands, run:
  npm help loads the whole suite regardless of ownership.
- LEAD — Phase 4 task statuses were tracked in conversation and never written back to this board, so a resume would have read every task as TODO. Reconciled 2026-09-19.
- P4-T12 — cancel left FR-04's duplicate suppression intact, so a stroke whose first token matched the return direction was swallowed. Reported by the builder rather than shipped → **P4-T13** added  to the engine; replay re-run (0 diverged) because engine changes invalidate prior NFR-10 evidence.
