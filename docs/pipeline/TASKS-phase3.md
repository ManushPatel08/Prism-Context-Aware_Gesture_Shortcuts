# PRISM — Phase 3 Task Board

Phase 3 — Core Implementation (Testbed). Read `docs/pipeline/CONTEXT.md` first.
VRM rows due: **FR-06, FR-08, FR-13, FR-14, FR-15, FR-16, FR-17, FR-19, NFR-09**.

---

## P3-T1 — Testbed content page

- **ID:** P3-T1
- **Goal:** The page participants actually work on: realistic mixed content with enough targets of every context type, each carrying a machine-readable context marker. Content and markup only — no engine wiring.
- **Files:** `src/testbed/index.html`, `src/testbed/testbed.css`
- **Refs:** `docs/SRS.md` FR-14, §2.3 (viewport ≥ 1280 × 720), §5.1; `docs/VRM.md` FR-14 row; `docs/design/LOFI-LAYOUT.md` §1.1 (layout), §3 (banner), NFR-06
- **Approved deps:** none
- **Acceptance criteria:**
  1. At least **5 link targets**, **5 image targets**, **5 selectable-text passages**, and body-text regions, each carrying a machine-readable context marker (a `data-` attribute) readable by a DOM query.
  2. **Images must be inline SVG or data URIs.** No network requests of any kind — no CDN, no external fonts, no remote images. The page must work with the network disconnected.
  3. Content reads as a realistic article, not a test grid: prose the participant can plausibly read, with links and images embedded in it. Targets are spread through the page, not clustered.
  4. Includes at least one **linked image** and one **selectable passage inside a link**, so FR-06's precedence rules have real targets to resolve against.
  5. Reserves the regions the banner and experimenter panel occupy per `LOFI-LAYOUT.md` §1.1, but implements no behaviour.
  6. Layout holds at 1280 × 720 and above; no horizontal page scroll.
  7. A DOM query counting each marker type returns ≥ 5, ≥ 5, ≥ 5 and body text present — state the exact query in a comment so FR-14's verification can run it.
  8. `npm run verify` exits 0. No JavaScript behaviour in this task.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; 8 links / 6 images / 9 selectable / 9 page markers, all inline SVG, no network. Marker contract data-prism-context matches the resolver independently.)

## P3-T2 — Context resolution

- **ID:** P3-T2
- **Goal:** Resolve the active context at button press by walking up the DOM, with strict precedence. This is FR-06, the half of FR-07 that Phase 2 deferred.
- **Files:** `src/engine/context-resolver.js`, `tests/context-resolver.test.js`
- **Refs:** `docs/SRS.md` FR-06, A-7 (precedence), FR-07; `docs/VRM.md` FR-06 row; `docs/pipeline/CONTEXT-phase2.md` (the Phase 2/3 split ruling)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Given an event target and the current selection state, returns exactly one of `selection`, `image`, `link`, `page`.
  2. Precedence is **selection > image > link > page** (A-7), applied in that order regardless of DOM nesting depth.
  3. Walks **up** from the event target to the nearest context marker; an unmarked element resolves to the context of its nearest marked ancestor, falling back to `page`.
  4. Pressing on a **linked image** resolves to `image`; pressing on **selected text inside a link** resolves to `selection`. Both are explicit tests.
  5. Selection counts only when the press actually falls **within** the selected range — pressing elsewhere while a selection exists elsewhere on the page resolves normally, not to `selection`.
  6. Takes its DOM and selection by injection so it is testable under Node with a lightweight shim; no reliance on browser globals at import time.
  7. Unit tests cover all four contexts, both precedence cases, the unmarked-descendant walk, and the selection-elsewhere case.
  8. `npm run verify` exits 0.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; 41 tests, 100% statements. Precedence applies across the whole ancestor chain, so a nearer link marker still loses to an outer image — the FR-06 linked-image case.)

## P3-T3 — The 16 commands

- **ID:** P3-T3
- **Goal:** Implement every cell of the study vocabulary, simulating the ones a web page cannot perform on itself.
- **Files:** `src/testbed/commands.js`, `tests/commands.test.js`
- **Refs:** `docs/SRS.md` §3.2 vocabulary table, FR-08, A-2 (define/search open real pages), A-3 (simulation rule); `docs/VRM.md` FR-08 row
- **Approved deps:** none
- **Acceptance criteria:**
  1. All 16 stroke × context cells from the SRS §3.2 table are implemented and addressable by `(context, tokenSequence)`. The table is the authority — copy it exactly, including the two empty image/selection cells for `R`.
  2. Browser-privileged effects (close tab, new tab, bookmark, save image, open in background tab, open in new window) are **simulated** with a prominent, immediate, observable in-page effect (A-3). State in a comment which are native and which are simulated.
  3. `define` and `search this` open a real page in a new tab per A-2 — no third-party API, no key. **Guard them behind a flag that is off during automated tests** so the suite never opens tabs.
  4. Every command returns a structured result — command id, whether it was native or simulated, and what observable effect it produced — so the trial log can record it and the FR-08 checklist can be run.
  5. Commands are pure functions of `(context, tokens, targetElement)` plus an injected effects object; no direct DOM writes from the module's top level.
  6. Tests assert all 16 cells resolve to the correct command id, and that the two absent cells (`R` on image, `R` on selection) resolve to nothing rather than to a neighbouring command.
  7. `npm run verify` exits 0.
- **Dependencies:** P3-T2
- **Status:** TODO

## P3-T4 — Condition model

- **ID:** P3-T4
- **Goal:** The 2 × 2 itself: fixed vs contextual vocabulary, guide present vs absent, switchable live without a reload.
- **Files:** `src/testbed/conditions.js`, `tests/conditions.test.js`
- **Refs:** `docs/SRS.md` FR-15, FR-13, A-4 (fixed = page vocabulary everywhere); `docs/VRM.md` FR-13, FR-15 rows; `docs/design/LOFI-LAYOUT.md` §2 (condition definitions), §4
- **Approved deps:** none
- **Acceptance criteria:**
  1. Four conditions — A fixed/no-guide, B fixed/guide, C contextual/no-guide, D contextual/guide — each with an unambiguous operational definition matching `LOFI-LAYOUT.md` §2.
  2. In the **fixed** conditions the **page vocabulary applies everywhere**, regardless of what is under the pointer (A-4) — but the resolved context is still **recorded** (`DECISIONS.md` F-3 ruling). Recording and matching are separate; do not conflate them.
  3. In guide-absent conditions the guide **never renders**, no matter how long the dwell, and recognition is completely unaffected (FR-13).
  4. Switching condition applies to all subsequent trials with **no page reload** (FR-15), and cannot change mid-trial.
  5. Exposes which trie the engine should match against for a given condition and resolved context, so the engine needs no condition logic of its own.
  6. Tests prove: the same stroke on a link yields the page command in A/B and the link command in C/D; a 10 s dwell in A/C produces no guide signal; switching condition changes behaviour without reconstructing the engine.
  7. `npm run verify` exits 0. **No guide rendering** — that is Phase 4.
- **Dependencies:** P3-T2, P3-T3
- **Status:** TODO

## P3-T5 — Trial engine, logging and export

- **ID:** P3-T5
- **Goal:** Prompting, advancement, the full trial record, the consent gate, and one-file JSON export.
- **Files:** `src/testbed/trial-engine.js`, `src/testbed/logger.js`, `src/testbed/export.js`, `tests/trial-engine.test.js`, `tests/logger.test.js`
- **Refs:** `docs/SRS.md` FR-16, FR-17, FR-19, NFR-07; `docs/VRM.md` FR-16, FR-17, FR-19 rows; `docs/protocol/STUDY-PROTOCOL.md` §3, §8 (the field list), §9.3; `docs/pipeline/DECISIONS.md` Q2 (12 atomic values, 11 always populated), Q3 (empty token array is a defined value), Q4 (abandonment scoring)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Presents one prompted command at a time (command name **and** target context) and advances when the participant either completes any gesture or abandons the stroke (FR-16). A 10-trial block presents exactly 10 prompts.
  2. Logs every trial with FR-17's fields: participant ID, condition, trial number, prompted command, resolved context, emitted token sequence, executed command (or none), correctness, raw stroke path, and timestamps for capture start, guide onset (nullable) and button release.
  3. An abandoned trial logs an explicit **empty token array** — a defined value, not a missing field (Q3) — and is scored **incorrect** (Q4).
  4. Trial numbering is **continuous across the whole session** and never resets at a block boundary.
  5. A consent gate blocks the session from starting until consent is recorded; no trial can run before it (NFR-07). **No PII is collected** — participant identity is an index only.
  6. Export produces a **single JSON file** containing every trial and questionnaire record, downloaded locally, parsing without error (FR-19). No network request occurs at any point.
  7. Tests cover: 10 prompts in a 10-trial block, every field populated, the abandonment path, continuous numbering across two blocks, the consent gate refusing to start, and a round-trip parse of the export.
  8. **The `phase` (practice/test) field is included only if the SRS amendment has been approved** — check `docs/pipeline/DECISIONS.md` for approval before adding it, and report which way you went. Do not edit `docs/SRS.md`.
  9. `npm run verify` exits 0.
- **Dependencies:** P3-T4
- **Status:** TODO

## P3-T6 — Wire the testbed together

- **ID:** P3-T6
- **Goal:** Join page, resolver, engine, commands, conditions and trial engine into a working testbed, with the experimenter panel per the lo-fi spec.
- **Files:** `src/testbed/main.js`, `src/testbed/panel.js`, `tests/testbed-integration.test.js`
- **Refs:** `docs/design/LOFI-LAYOUT.md` §1.1, §3, §4 (binding — including the panel-collapse rule); `docs/SRS.md` FR-15, FR-20, §5.1; `docs/pipeline/DECISIONS.md` F-1, F-2, F-5, F-6
- **Approved deps:** none
- **Acceptance criteria:**
  1. Opening `http://localhost:8080/src/testbed/index.html` (via `npm run serve`) gives a working testbed: press, stroke, release, command fires, trial advances, trial logged.
  2. The engine receives its context from `context-resolver.js` at press — the Phase 2 placeholder is gone.
  3. Experimenter panel per `LOFI-LAYOUT.md` §4: condition selector, participant ID and ordering index, block controls, export. **Collapsed from a block's first trial to its last**, expandable only between blocks or in a §9 recovery (F-5).
  4. **Correctness is never displayed** on any surface, at any time (F-1). There is **no "void current trial" control** (F-2). Practice count is a panel value defaulting to 4 (F-6).
  5. Any block order shown must be one of the four Williams-square rows in `STUDY-PROTOCOL.md` §5 — check it, do not invent one.
  6. No network requests. Verify with DevTools or by disconnecting; report what you observed.
  7. An integration test drives a scripted session headlessly through a DOM shim: consent, 3 trials, condition switch, export parse.
  8. `npm run verify` exits 0.
- **Dependencies:** P3-T1, P3-T5
- **Status:** TODO

## P3-T7 — Coverage and Phase 3 VRM verification

- **ID:** P3-T7
- **Goal:** Measure engine coverage, run every Phase 3 VRM row, and record the evidence.
- **Files:** `docs/pipeline/VERIFICATION-P3.md`, `package.json`
- **Refs:** `docs/VRM.md` rows FR-06, FR-08, FR-13, FR-14, FR-15, FR-16, FR-17, FR-19, NFR-09; `docs/pipeline/VERIFICATION-P2.md` (format to follow)
- **Approved deps:** **none** — use Node's built-in `--experimental-test-coverage`. Do **not** install a coverage tool; if you believe one is needed, stop and report.
- **Acceptance criteria:**
  1. `package.json` gains a `coverage` script using Node's built-in coverage. Do not alter `dependencies`, `devDependencies`, `type`, `private`, or the existing scripts.
  2. Reports **statement coverage for `src/engine/`** against NFR-09's ≥ 90% bar, with the real numbers pasted in. If it falls short, say so and name the uncovered lines — do not adjust the target.
  3. Confirms the zero-dependency half of NFR-09: the testbed runs as bare static files with `node_modules` absent.
  4. One row per Phase 3 VRM requirement: procedure, what was run, observed result, pass/fail, evidence. **Run the commands; paste real output.**
  5. Rows that need a human in a browser (FR-08's 16-cell checklist, FR-13's 10 s dwell, FR-15's live switch) are marked **AWAITING OPERATOR** with an exact, numbered procedure the operator can follow — do not mark them passed.
  6. Closes with Phase 3 exit-criteria assessment: can the author run every cell of the 2 × 2 end to end with complete logs?
  7. Do not modify `docs/SRS.md`, `docs/VRM.md`, `docs/PLAN.md`.
- **Dependencies:** P3-T6
- **Status:** TODO

---

## Incident log

_(one line per incident: task, cause, action)_

- P3-T1 and P3-T2 — the phase-boundary guard in `tests/scaffold.test.js` blocked both, for the **second phase running** (Phase 2 hit it as `src/`, now as `src/testbed/`) → fix task **P3-T0** moved it to the **final** boundary, the Phase 6 extension directory, so it covers Phases 3-5 without further edits, with a comment recording it has been moved twice. Lead error: I knew the guard pointed at `src/testbed/` when I wrote the Phase 3 context and should have moved it pre-emptively.
