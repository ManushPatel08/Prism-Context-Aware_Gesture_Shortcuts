# PRISM — Phase 1 Task Board

Phase 1 — Requirements & User Research (Sep 17 – Sep 30, 2026). Read `docs/pipeline/CONTEXT.md` first.
VRM rows verified in this phase: **none**. Phase 1 baselines requirements; verification begins in Phase 2.

---

## T1 — Project scaffold and verification commands

- **ID:** T1
- **Goal:** Create the minimal zero-dependency project skeleton and the npm scripts everything later is verified with. No engine, testbed, or gesture code.
- **Files:** `package.json`, `README.md`, `.gitignore`, `tools/check-syntax.mjs`, `tests/scaffold.test.js`, `docs/memos/.gitkeep`, `docs/protocol/.gitkeep`
- **Refs:** `docs/SRS.md` §2.3, §2.4 (constraints 5, 7), §5.4; NFR-09 (zero runtime dependencies); `docs/pipeline/CONTEXT.md` (Stack, Folder layout)
- **Approved deps:** none — `npm install` is forbidden; `package.json` must declare `"dependencies": {}` and no devDependencies
- **Acceptance criteria:**
  1. `npm run check` exits 0 and prints the number of files checked (`tools/check-syntax.mjs` walks the repo, skips `node_modules`, runs `node --check` on every `.js`/`.mjs`).
  2. `npm test` exits 0 and runs `node --test tests/`.
  3. `npm run verify` runs check then test and exits 0.
  4. `tests/scaffold.test.js` contains a test asserting `package.json` parses and has zero entries in `dependencies` and `devDependencies`.
  5. `package.json` has `"type": "module"` and `"private": true`; `node_modules/` does not exist.
  6. No file is created under `src/`.
- **Dependencies:** none
- **Status:** DONE (2026-09-19; check/test/verify all exit 0. Deviation: `npm test` uses a glob, `node --test "tests/**/*.test.js"`, because Node 24 rejects a bare directory arg. Accepted.)

## T2 — Trigger pilot harness

- **ID:** T2
- **Goal:** A standalone static page that lets one person try the three candidate triggers (right-drag, Alt+drag, long-press-then-drag) on trackpad and mouse and exports measured results. Throwaway pilot instrument — it must not become the engine.
- **Files:** `tools/trigger-pilot/index.html`, `tools/trigger-pilot/pilot.js`, `tools/trigger-pilot/pilot.css`, `tools/trigger-pilot/README.md`
- **Refs:** `docs/PLAN.md` §Phase 1 (trigger pilot task, 6 h); `docs/SRS.md` §2.4 constraint 2, §2.5 A-1; `docs/VRM.md` FR-01/FR-02 thresholds (10 px)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Opening `tools/trigger-pilot/index.html` directly from the filesystem works with no server and no network requests.
  2. Three selectable trigger modes: right-drag, Alt+drag (left button + Alt), long-press-then-drag (≥ 400 ms hold before movement). Only the selected mode arms.
  3. Each mode runs a 10-trial block: the page prompts a direction (up/down/left/right), the participant performs the trigger + stroke, and the page records per trial — trial index, mode, input device label chosen by the participant (mouse/trackpad), armed (bool), time from press to arm (ms), accidental native context menu (bool), stroke completed (bool), total gesture duration (ms).
  4. A 10 px movement threshold gates context-menu suppression in right-drag mode; a right-click that moves < 10 px still opens the native menu.
  5. After each block the page shows a summary (arm rate, false-arm count, accidental-menu count, median press-to-arm ms) and an **Export JSON** button that downloads all recorded trials plus a free-text comfort note per mode.
  6. `npm run check` still exits 0.
  7. No file is created under `src/`; nothing in this task is imported by anything outside `tools/trigger-pilot/`.
- **Dependencies:** T1
- **Status:** DONE (2026-09-19; check 3 files pass, 7/7 tests, 19-assertion headless smoke test pass. Accepted deviation: `pilot.js` is a classic script, not an ES module — `type="module"` is blocked over `file://`, and AC 1 requires file:// operation. Tool-only; the engine convention is unaffected.)

## T3 — Prior-art and citation memo

- **ID:** T3
- **Goal:** Write the Phase 1 research memo covering (a) whether any existing browser extension or tool swaps gesture vocabularies by cursor context, and (b) verification of the OctoPocus citation including what its results section already answers. The lead supplies the findings in `docs/pipeline/FINDINGS.md`; this task turns them into the baselined memo.
- **Files:** `docs/memos/prior-art.md`
- **Refs:** `docs/pipeline/FINDINGS.md` (source material); `PRISM-HANDOFF.md` §7.1, §7.2, §6; `docs/SRS.md` §1.4 refs 3–5, §2.5 A-9
- **Approved deps:** none
- **Acceptance criteria:**
  1. Memo opens with title, date (2026-09-19), and a one-line verdict on whether the novelty claim survives.
  2. Section "Contextual vocabulary switching" lists every system checked, what it does, and a per-system verdict of *undercuts / adjacent / unrelated*; it states explicitly whether any system was found that switches vocabularies by cursor context.
  3. Section "OctoPocus citation" states the authors, title, venue, year, and page range as verified, and summarises what the results section reports — including whether the guidance-vs-dependence question is already answered there.
  4. Section "Impact on framing" states whether `PRISM-HANDOFF.md` §3 framing and the SRS need amendment, and if so exactly which lines — it must **not** edit any of those documents.
  5. Every claim is marked VERIFIED (with source) or UNVERIFIED. No claim is invented beyond `docs/pipeline/FINDINGS.md`; anything the findings file does not cover is listed under "Still open".
- **Dependencies:** none (blocked until `docs/pipeline/FINDINGS.md` exists — the lead writes it)
- **Status:** DONE (2026-09-19; FINDINGS.md written by lead, memo written, verify passes. A-9 discharged. SRS §1.4 ref 3 page-range fix proposed at SRS lines 58 and 114 — awaiting user approval, not applied.)

## T4 — Study protocol draft

- **ID:** T4
- **Goal:** Draft the runnable study protocol for the 2 × 2 within-subjects experiment: block structure, trial counts, counterbalancing, familiarization script, and experimenter runsheet.
- **Files:** `docs/protocol/STUDY-PROTOCOL.md`
- **Refs:** `docs/PLAN.md` §Phase 1 (protocol task), §Phase 5; `docs/SRS.md` §2.5 A-3, A-4, A-6, A-7, §6 UC-04, UC-05; `docs/VRM.md` FR-16, FR-18, FR-20, NFR-03, NFR-04, NFR-05; `PRISM-HANDOFF.md` §2, §4
- **Approved deps:** none
- **Acceptance criteria:**
  1. Defines all four conditions (fixed/contextual × guide/no-guide) in one table with an unambiguous operational definition of each.
  2. Specifies trials per block and blocks per participant, with arithmetic showing the total session fits ~35 minutes, and states the per-trial time budget assumed.
  3. Specifies a 4 × 4 Latin square over condition order keyed to participant index 1–16, written out as an explicit 4-row table (satisfies the design side of FR-20).
  4. Gives a verbatim familiarization script the experimenter reads aloud, and the practice-trial count before each block.
  5. States when NASA-RTLX is administered (after each condition block, unweighted, 6 scales) and when SUS is administered (once, session end) — consistent with A-6.
  6. Lists the 11 logged trial fields the protocol depends on and cross-references FR-17.
  7. Includes an experimenter runsheet: setup, per-participant steps in order, failure handling (browser crash, mis-clicked condition), and what to do with an abandoned trial.
  8. Contains no requirement text that contradicts `docs/SRS.md`; any tension is listed in a closing "Open questions for the lead" section instead of being resolved unilaterally.
- **Dependencies:** T1
- **Status:** DONE (2026-09-19; 24 trials/block × 4 blocks, 8.0 s/trial ⇒ 33.8 min; Williams square; verify passes. 10 open questions logged in its §11 for lead resolution — see Incident log.)

## T5 — Consent screen text and recruiting plan

- **ID:** T5
- **Goal:** Write the informed-consent screen copy the testbed will render and the N = 16 recruiting plan.
- **Files:** `docs/protocol/CONSENT.md`, `docs/protocol/RECRUITING.md`
- **Refs:** `docs/SRS.md` §2.5 A-5, §2.3; `docs/VRM.md` NFR-07 (local-only data, no PII, consent gate); `docs/PLAN.md` §Phase 1 (consent + recruiting tasks), §Phase 5
- **Approved deps:** none
- **Acceptance criteria:**
  1. `CONSENT.md` contains the full screen copy as it will appear, covering: purpose, ~35-minute duration, voluntary participation and withdrawal at any time, what is recorded (pointer paths, timings, questionnaire responses), that **no personally identifying information is collected** and data stays on the local machine, contact for questions, and an explicit affirmative-action statement gating session start.
  2. `CONSENT.md` states the participant identifier scheme (index only, no names) and that consent must be recorded before any trial can start (NFR-07).
  3. `CONSENT.md` includes a short note on the A-5 contingency: what changes if the course or IRB later requires formal review.
  4. `RECRUITING.md` gives recruiting channels, an eligibility statement (desktop/laptop users, mouse or trackpad; state whether gesture-extension power users are excluded and why), a scheduling grid sized for 16 participants plus a backup pool, and a per-session logistics checklist.
  5. Neither file collects, or asks the participant to supply, an email, name, or student ID.
- **Dependencies:** T1
- **Status:** DONE (2026-09-19; verify passes. Recruiting grid Nov 11–19 sits inside PLAN Phase 5, Nov 11–25 — checked, consistent. Two contact placeholders + room placeholder left unfilled for the user. Withdrawal/deletion conflict it raised → fix task T7.)

## T6 — Trigger decision memo

- **ID:** T6
- **Goal:** Record the chosen trigger and its rationale from the pilot data, and state precisely whether the SRS needs amending. Writing only — does not change the SRS.
- **Files:** `docs/memos/trigger-pilot.md`
- **Refs:** `docs/pipeline/PILOT-RESULTS.md` (the ONLY source of pilot numbers); `docs/SRS.md` §2.4 constraint 2, §2.5 A-1; `docs/VRM.md` FR-01, FR-02; `docs/PLAN.md` §Phase 1 exit criteria; `PRISM-HANDOFF.md` §8 (trackpad risk)
- **Approved deps:** none
- **Acceptance criteria:**
  1. Memo opens with title, date, and the chosen trigger stated in one line.
  2. Reports, per candidate trigger and per input device (mouse, trackpad), arm rate, false-arm count, accidental-context-menu count, and median press-to-arm, taken **only** from `docs/pipeline/PILOT-RESULTS.md`. Invent nothing. Every cell not present there is written "not piloted".
  3. States explicitly that **no comfort notes were collected** and does not substitute impressions for them.
  4. Gives the rationale for the choice. Where a candidate was never piloted, the memo says the rejection is **on grounds other than measurement** (and names them) rather than implying it lost a comparison.
  5. Addresses the trackpad question head-on against `PRISM-HANDOFF.md` §8, and labels the decision **provisional** if any trackpad cell is missing.
  6. Reports the within-block learning effect and states that the median press-to-arm is not a steady-state figure.
  7. States the final values for the three tunable thresholds (context-menu 10 px, token displacement 34 px, dwell 250 ms) and whether the pilot moved any (A-1).
  8. States in one line whether FR-01/FR-02 require amendment under SRS §2.4 constraint 2, and if so quotes the exact current and proposed wording — as a **proposal for the lead**, leaving `docs/SRS.md` untouched.
- **Dependencies:** T2 (done) + human pilot run; lead transcribes results into `docs/pipeline/PILOT-RESULTS.md`
- **Status:** DONE (2026-09-19; right-drag chosen, thresholds unchanged, no FR-01/FR-02 amendment needed. Verify passes. Builder could not open `PRISM-HANDOFF.md` under its own scope rules, so §8 is quoted via PILOT-RESULTS.md and flagged as relayed — lead confirmed the quote is accurate.)

## T7 — Reconcile withdrawal-and-deletion wording (fix task)

- **ID:** T7
- **Goal:** Remove the contradiction between the consent promise of on-the-spot deletion on withdrawal and the protocol's "delete nothing" data-integrity rule, by scoping each to what it actually governs. Wording only — no requirement is weakened and no SRS file is touched.
- **Files:** `docs/protocol/STUDY-PROTOCOL.md`, `docs/protocol/CONSENT.md`
- **Refs:** `docs/pipeline/DECISIONS.md` §"From T5" (the binding ruling); `docs/VRM.md` NFR-07; `docs/SRS.md` §2.5 A-5; `docs/protocol/CONSENT.md` §7 Q4; `docs/protocol/STUDY-PROTOCOL.md` §9.4
- **Approved deps:** none
- **Acceptance criteria:**
  1. `STUDY-PROTOCOL.md` §9.4 is reworded so its "delete nothing" rule is explicitly scoped to **within-session trial data** (abandoned trials, repeated blocks, error trials are retained for the audit trail) and explicitly **does not** override a participant's withdrawal request.
  2. `STUDY-PROTOCOL.md` gains a short "Withdrawal" step in the runsheet: on withdrawal, the experimenter deletes that participant's session record before the participant leaves, logs only the index and the fact of withdrawal in the data-quality log, and recruits a replacement from the standby pool.
  3. `CONSENT.md`'s withdrawal paragraph is unchanged in substance — the deletion promise stands — and now matches the protocol.
  4. `CONSENT.md` gains one neutral line asking participants not to discuss the study with people who have not yet taken part (DECISIONS.md Q10), and `STUDY-PROTOCOL.md`'s debrief gains the matching request.
  5. Both files still ask for no email, name, or student ID; contact/room placeholders are left unfilled.
  6. `npm run verify` exits 0.
  7. Neither file contradicts the other on withdrawal, deletion, or retention after this task.
- **Dependencies:** T4, T5
- **Status:** DONE (2026-09-19; verify passes. §9.4 rewritten as a 6-step withdrawal procedure + retention-scope paragraph; new §10.4 runsheet step; non-disclosure line added to both files. Ambiguous answer or a participant who has already left now defaults to deletion — the participant-safe reading, accepted.)

---

## Incident log

_(one line per incident: task, cause, action)_

- T5 — consent copy promises deletion on withdrawal while STUDY-PROTOCOL.md §9.4 says "delete nothing" → lead ruled the two govern different things (withdrawal vs within-session audit trail); fix task T7 created to scope the wording.
- T4 — 10 protocol/SRS tensions raised rather than decided (correct behaviour, not a defect) → 7 resolved in `docs/pipeline/DECISIONS.md`; 3 batched as SRS amendments awaiting user approval.
- LEAD — appending the Phase 1 section to `PRISM-HANDOFF.md` with a `cat >> file <<HEREDOC` truncated the file to the appended text alone, destroying §1–§14 (reported success; detected by a post-write byte-count check). Restored in full from the byte-identical `PRISMHANDOFF.md` duplicate, which survived only because the user-approved deletion was blocked by the permission layer. Verified 19,596 bytes = 12,531 original + 7,065 appended, original §14 present. Lesson: verify byte counts after every append to a document that cannot be regenerated.
