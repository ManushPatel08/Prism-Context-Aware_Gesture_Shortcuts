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
- **Status:** TODO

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
- **Status:** TODO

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
- **Status:** TODO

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
- **Status:** TODO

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
- **Status:** TODO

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
- **Status:** TODO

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
- **Status:** TODO

---

## Incident log

_(one line per incident: task, cause, action)_
