# Project Plan

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Author** | Manush Patel |
| **Course** | CSE 518 — Foundations of Human-Computer Interaction, Stony Brook University |
| **Instructor** | Prof. Xiaojun Bi |
| **Date** | September 17, 2026 |
| **Version** | 1.0 |

**Horizon:** Wednesday, September 17, 2026 (today) → Friday, December 4, 2026 (final deliverable due). Solo project; planned effort ≈ 12–14 hours/week, ≈ 155 hours total. Phases are contiguous and phase-based rather than week-by-week; VRM row IDs refer to the Verification Requirements Matrix v1.0.

---

## Phase 1 — Requirements & User Research

**Dates:** Wed Sep 17 – Tue Sep 30, 2026 (2.0 weeks)

**Goal:** Retire the two open research risks, settle the gesture trigger empirically, and baseline the requirements set — before any recognition code is written.

**Deliverables:** Baselined SRS v1.0, VRM v1.0, and this plan · prior-art memo (contextual-switching search + OctoPocus verification) · trigger-pilot memo with the chosen trigger · study protocol draft and consent screen text · participant recruiting plan.

**Tasks (≈ 24 h):**

| Task | Effort |
|---|---|
| Search for any existing extension that swaps gesture vocabularies by cursor context (the one check that could still undercut the project) | 4 h |
| Verify the OctoPocus citation in the ACM DL and read its results section for prior answers to the guidance-vs-dependence question | 3 h |
| Pilot the trigger on own hardware: right-drag vs. Alt+drag vs. long-press-then-drag, on trackpad and mouse; pick one and record rationale | 6 h |
| Finalize and baseline SRS, VRM, and plan; fold in pilot-chosen trigger if not right-drag | 5 h |
| Draft study protocol (trial counts, block structure, familiarization script) and consent screen | 4 h |
| Recruiting plan for N = 16 (channels, scheduling grid, backup pool) | 2 h |

**Entry criteria:** Project approved (proposal exists); handoff assets available.
**Exit criteria:** No prior system found that undercuts the novelty claim (or framing adjusted and re-baselined); trigger chosen with written rationale; SRS/VRM baselined; protocol draft complete.

**VRM rows verified in this phase:** none — requirements are baselined here; verification begins in Phase 2.

**Top risks:**
1. *Contextual vocabulary switching already exists somewhere* (High). Mitigation: this search is the phase's first task; if found, reframe the contribution around the feedforward interaction effect and re-baseline within this phase.
2. *No trigger works acceptably on a trackpad* (High). Mitigation: three candidates piloted in week one on own hardware before any recognition code; thresholds are tunable by design (SRS A-1).

---

## Phase 2 — Lo-Fi Prototype & Design

**Dates:** Wed Oct 1 – Tue Oct 14, 2026 (2.0 weeks)

**Goal:** A working gesture engine — trigger handling, coalesced capture, direction tokenization, per-context trie matching, commit-on-release — verified by scripted tests, plus the lo-fi design of the guide and testbed.

**Deliverables:** Engine modules (tokenizer, trie, trigger controller) with unit tests · scripted stroke-replay harness · lo-fi guide and testbed layout sketches walked through on paper.

**Tasks (≈ 26 h):**

| Task | Effort |
|---|---|
| Direction tokenizer (34 px anchors, 4-way snap, duplicate suppression) | 6 h |
| Per-context trie: insert, prefix walk, reachable-command enumeration | 5 h |
| Trigger controller: 10 px threshold, context-menu passthrough, pointer capture, coalesced-event logging | 5 h |
| Unit tests + stroke-replay harness for all of the above | 5 h |
| Lo-fi design: guide layout, prompt banner, experimenter panel; paper walkthrough of one full trial | 3 h |
| Verification runs for the Phase 2 VRM rows | 2 h |

**Entry criteria:** Phase 1 exit met; trigger decided.
**Exit criteria:** A stroke reliably fires commands at speed on the chosen trigger, on a trackpad; all Phase 2 VRM rows pass; lo-fi walkthrough completed without protocol contradictions.

**VRM rows verified in this phase:** FR-01, FR-02, FR-03, FR-04, FR-05, FR-07, FR-09.

**Top risks:**
1. *Fast strokes drop path segments despite coalesced events* (Medium). Mitigation: FR-03's count-equality test in the replay harness catches loss early; fall back to anchor interpolation if a browser under-reports.
2. *Tokenizer thresholds misclassify diagonal-ish strokes* (Medium). Mitigation: replay harness includes wavering and diagonal fixtures; thresholds tunable per SRS A-1 and re-checked in the Phase 4 pilot.

---

## Phase 3 — Core Implementation (Testbed)

**Dates:** Wed Oct 15 – Tue Oct 28, 2026 (2.0 weeks)

**Goal:** The full study testbed: realistic content with all four context types, the complete 16-command vocabulary, all four conditions switchable live, trial prompting, complete logging, and one-file export.

**Deliverables:** Testbed page with context markers and content · all 16 commands (native or simulated per SRS A-3) · condition selector · trial engine with 11-field logging and JSON export · coverage report.

**Tasks (≈ 28 h):**

| Task | Effort |
|---|---|
| Testbed content: ≥ 5 links, ≥ 5 images, ≥ 5 selectable passages, body text, with context markers | 5 h |
| Context resolution (DOM ancestor walk, selection > image > link > page precedence) | 4 h |
| Implement all 16 commands incl. in-page simulations of browser-privileged effects | 6 h |
| Condition model: fixed/contextual vocabulary switch + guide-off mode, live-switchable | 3 h |
| Trial engine: prompting, advancement, 11-field logging, consent gate, JSON export | 7 h |
| Verification pass for Phase 3 VRM rows + coverage measurement | 3 h |

**Entry criteria:** Phase 2 exit met (engine verified).
**Exit criteria:** The author can run themself through every cell of the 2 × 2 design end-to-end with complete logs; all Phase 3 VRM rows pass.

**VRM rows verified in this phase:** FR-06, FR-08, FR-13, FR-14, FR-15, FR-16, FR-17, FR-19, NFR-09.

**Top risks:**
1. *Simulated browser-privileged commands feel unconvincing and distort participant behavior* (Medium). Mitigation: simulations produce prominent, immediate in-page effects; the measured variable is command selection, not effect fidelity (SRS A-3); pilot feedback in Phase 4 checks believability.
2. *Logging gaps discovered late corrupt study data* (Medium). Mitigation: FR-17 field-completeness inspection here plus NFR-10's full-session log audit in Phase 4, before any participant is run.

---

## Phase 4 — Hi-Fi Build, Integration & Pilot

**Dates:** Wed Oct 29 – Tue Nov 10, 2026 (1.9 weeks)

**Goal:** The feedforward guide rendered and pruning live per context; questionnaires and counterbalancing in place; performance, accessibility, privacy, compatibility, and reliability verified; a 3–4 person pilot confirming protocol timing and clean logs.

**Deliverables:** Guide renderer with dwell trigger and live pruning · NASA-TLX forms and Latin-square ordering · instrumentation report (latency distributions) · accessibility and privacy audit results · cross-browser test matrix · pilot report with tuned thresholds.

**Tasks (≈ 28 h):**

| Task | Effort |
|---|---|
| Guide renderer: dwell trigger, reachable-command layout, active-path highlight, per-context content | 8 h |
| Live pruning on token emission + latency instrumentation | 4 h |
| NASA-TLX block forms, SUS form, Latin-square ordering by participant index | 4 h |
| Accessibility pass (axe-core scan + keyboard operability fixes) | 3 h |
| Cross-browser/OS/input compatibility matrix run | 3 h |
| Pilot with 3–4 people; tune thresholds; fix protocol timing; audit logs | 4 h |
| Verification runs for remaining Phase 4 VRM rows | 2 h |

**Entry criteria:** Phase 3 exit met (all four conditions runnable with complete logs).
**Exit criteria:** Guide blooms and prunes correctly in every context; pilot completed with protocol inside ~35 minutes and zero incomplete log records; all Phase 4 VRM rows pass. **Study readiness gate: every Must-priority FR/NFR scheduled in Phases 2–4 has passed before Phase 5 begins.**

**VRM rows verified in this phase:** FR-10, FR-11, FR-12, FR-18, FR-20, NFR-01, NFR-02, NFR-06, NFR-07, NFR-08, NFR-10.

**Top risks:**
1. *Guide rendering misses the 50 ms budget on dense trie nodes* (Medium). Mitigation: instrumentation lands with the renderer, not after; pre-layout guide geometry per context at condition start rather than per token.
2. *Pilot reveals protocol overruns (> 35 min) or confusing prompts* (Medium). Mitigation: pilot scheduled a full week before the study window with time reserved for trial-count and wording fixes.

---

## Phase 5 — User Study & Verification

**Dates:** Wed Nov 11 – Wed Nov 25, 2026 (2.1 weeks)

**Goal:** Run all 16 participants through the 2 × 2 within-subjects protocol and verify the usability NFRs from the resulting data.

**Deliverables:** 16 complete, exported session datasets · data-quality log · verified usability NFR results (accuracy, selection time, SUS, RTLX) · preliminary condition means.

**Tasks (≈ 26 h):**

| Task | Effort |
|---|---|
| Schedule and run 16 sessions (~35 min each + setup/turnaround) | 16 h |
| Per-session data-quality check (complete records, condition coverage) immediately after each session | 3 h |
| Analysis scripts: load exports, compute accuracy/selection-time/RTLX/SUS per condition | 4 h |
| Verify NFR-03, NFR-04, NFR-05 against their numeric targets | 3 h |

**Entry criteria:** Phase 4 exit met, including the study readiness gate; ≥ 16 participants scheduled with backups.
**Exit criteria:** All cells complete for 16 participants; zero sessions lost to instrument failure; usability NFR verification computed and recorded in the VRM.

**VRM rows verified in this phase:** NFR-03, NFR-04, NFR-05.

**Top risks:**
1. *Recruiting shortfall or no-shows stall the window* (High). Mitigation: recruiting begins in Phase 1 with a backup pool; single-session design means any free 35-minute slot can absorb a replacement; the window includes ~4 spare days.
2. *A mid-study instrument bug invalidates sessions* (Medium). Mitigation: study readiness gate + per-session data-quality checks; the testbed is frozen during the study window except for stop-the-line fixes, and any affected session is re-run from the backup pool.

---

## Phase 6 — Analysis, Fixes & Final Delivery

**Dates:** Thu Nov 26 – Fri Dec 4, 2026 (1.3 weeks; includes the Thanksgiving break — plan assumes ~2 low-effort days)

**Goal:** Full statistical analysis of the interaction effect, the final write-up and demo, and — only if on schedule — the extension demonstrator.

**Deliverables:** Repeated-measures ANOVA with the vocabulary × guidance interaction tested · final report · final demo (testbed; extension if built) · **Chrome Web Store submission of the extension (see note below)** · completed VRM with all statuses updated.

**Tasks (≈ 25 h):**

| Task | Effort |
|---|---|
| **Chrome Web Store submission — scheduled first in this phase, not last.** Package `src/` as a ZIP, complete the listing, permission justifications and privacy-practices answers, upload, submit (see note below for the artefact checklist and why the ordering matters) | 2 h |
| Repeated-measures ANOVA (accuracy, selection time, error rate, RTLX); interaction effect tested; per-command accuracy breakdown to *measure* the vocabulary ceiling rather than assume it; figures | 5 h |
| Final write-up: framing (feedforward as enabling mechanism, not training wheel), method, results, honest limitations | 8 h |
| Final demo preparation and rehearsal | 3 h |
| Extension demonstrator (MV3 wrapper, user-defined gestures, collision warning) — first candidate for cut | 5 h |
| Close out VRM statuses; package deliverables | 2 h |

**Note — Chrome Web Store submission (amendment, 2026-09-22, student-approved).** The extension is no longer a demonstration-only build loaded unpacked by the author: it is also publicly distributed, and **submitting it to the Chrome Web Store is a Phase 6 deliverable of this plan** (see `SRS.md` §3.5, reworded the same day). A developer account has been purchased, so nothing on the account side blocks submission. What the submission needs, and where each artefact stands:

- **Icons at 16 / 32 / 48 / 128 px — done.** Present in `src/icons/` and keyed in `src/manifest.json`.
- **Privacy policy at a public URL — drafted, not yet hosted.** The text is `docs/extension/PRIVACY.md`; the developer dashboard requires a public URL, not a repository path, so it must be published as a page before submission.
- **Per-permission justifications — drafted.** `docs/extension/STORE-LISTING.md` §5 covers `bookmarks`, `storage` and the broad `http://*/*` content-script match, alongside the listing copy in §§1–4 and the privacy-practices answers in §6.
- **Screenshots — still owed by the student.** At least one 1280 × 800 or 640 × 400 capture, the obvious one being the guide bloomed over a real page, with no personal browsing content visible.
- **Packaged ZIP of `src/`** — zipped from `src/`, the folder that directly contains `manifest.json`, not from `src/extension/`.

**This work item runs early in Phase 6, not at the end.** The content script matches `http://*/*`, and broad host access puts the item into Chrome's in-depth review queue: review is measured in days and **runs to weeks**, and a rejection or a clarification request on the permission justification restarts the clock, so there must be room for at least two cycles (`STORE-LISTING.md` §7). Scheduling the submission last would put a deliverable behind a queue this project cannot shorten, in the shortest phase of the plan.

**The milestone the schedule depends on is submission, not approval.** Approval is Google's decision on Google's timetable and cannot be evidenced on demand; submission can be, on the day it happens — a submitted item in the developer dashboard with every required field populated and the package uploaded. Phase 6 therefore exits on a completed submission, and no part of the plan is allowed to wait on an approval date. This is the lesson of the NFR-08 narrowing of 2026-09-21: an acceptance criterion whose evidence depends on something outside the project's control cannot be closed by the project. For the same reason **this amendment adds no requirement — no new FR, no new NFR — and `VRM.md` is untouched at 34 rows**; FR-21…FR-23 already passed in a browser on 2026-09-22 (`VERIFICATION-EXT.md` §4.4), and the SRS change is a priority raise (`Could` → `Should`), which the VRM does not record. The published build differs from the verified build in **metadata only** — icons, description, version 1.0.0 — so that verification still describes what ships. The scope-cut list below is left as written but is moot for cuts 1 and 2: FR-21…FR-23 are built and passed, and a passed, published feature is not a live candidate for cutting.

**Entry criteria:** Phase 5 exit met (all study data in hand).
**Exit criteria:** Report and demo delivered by Fri Dec 4; VRM statuses final; Could-priority rows either verified or formally cut with the cut recorded.

**VRM rows verified in this phase:** FR-21, FR-22, FR-23 (cut first if behind schedule — see scope-cut list).

**Top risks:**
1. *Analysis or write-up squeezed by the short, holiday-broken phase* (High). Mitigation: analysis scripts already built and exercised in Phase 5; the extension is explicitly the first cut and is scheduled after the report tasks, not before.
2. *A null or messy interaction result complicates the story* (Medium). Mitigation: the write-up frames either outcome honestly — the study is informative even if guidance's effect on contextual vocabularies is weaker than predicted; limitations section drafted in advance.

---

## Milestone Table

| Milestone | Date | Phase | Done when |
|---|---|---|---|
| M0 — Project start (proposal already delivered) | Wed Sep 17, 2026 | P1 | This plan baselined |
| M1 — Research risks retired; requirements baselined; trigger chosen | Tue Sep 30, 2026 | P1 exit | Prior-art memo, trigger memo, SRS/VRM v1.0 final |
| M2 — Lo-fi milestone: verified gesture engine + design walkthrough | Tue Oct 14, 2026 | P2 exit | Phase 2 VRM rows pass; strokes fire commands at speed on trackpad |
| M3 — Core testbed complete (all 4 conditions, full logging) | Tue Oct 28, 2026 | P3 exit | Author self-run through every 2 × 2 cell with complete logs |
| M4 — Hi-fi milestone: guide live; pilot done; study readiness gate | Tue Nov 10, 2026 | P4 exit | Phase 4 VRM rows pass; pilot inside 35 min with clean logs |
| M5 — User study complete | Wed Nov 25, 2026 | P5 exit | 16 participants, all cells, usability NFRs verified |
| M6 — Final delivery: report, demo, closed VRM | Fri Dec 4, 2026 | P6 exit | All deliverables submitted |

## Critical Path

The critical path is **trigger pilot → gesture engine → testbed with logging → guide renderer → pilot → study window → analysis/write-up** (P1 → P2 → P3 → P4 → P5 → P6, each phase gating the next). Two links deserve special attention. First, the **study window (Nov 11–25) is immovable in both directions**: it cannot start before the Phase 4 readiness gate passes, and it cannot end later without crushing the already-short analysis phase — so every upstream slip is absorbed by cutting scope (see below), never by moving the study. Second, **recruiting runs in parallel from Phase 1** precisely because participant availability, not code, is the most likely cause of a study-window slip. The extension demonstrator (FR-21…FR-23) is deliberately *off* the critical path: the research runs entirely in the web testbed and never depends on the extension shipping.

## Scope-Cut List

If behind schedule, cut in this order (lowest-priority FRs first):

| Order | Cut | Requirements dropped | Saves | Consequence |
|---|---|---|---|---|
| 1 — **no longer available (2026-09-22)** | User-defined gestures + collision warning | FR-22, FR-23 | ≈ 3 h | Extension demo loses customization; study untouched. **Kept for the record only: built, verified in a browser on 2026-09-22 and being published, so it is no longer a live candidate for cutting.** |
| 2 — **no longer available (2026-09-22)** | Extension demonstrator entirely | FR-21 (with FR-22, FR-23) | ≈ 5 h total | Demo runs in the testbed instead of live pages; study untouched. **Kept for the record only: built, verified in a browser on 2026-09-22 and being published, so it is no longer a live candidate for cutting.** |
| 3 | Latin-square automation — fall back to a manually administered ordering sheet | FR-20 | ≈ 2 h | Counterbalancing preserved by hand; small added experimenter burden |
| 4 | In-testbed NASA-TLX — fall back to paper/web-form TLX administered between blocks | FR-18 | ≈ 3 h | Workload measure preserved; manual transcription added |
| 5 | Contextual image and selection vocabularies — keep page + link contexts only | narrows FR-08 (16 → 10 commands); FR-06 precedence simplifies | ≈ 4 h | 2 × 2 design survives with two contexts; weakest acceptable version of the contribution |

Must-priority requirements other than the FR-08 narrowing in cut 5 are never cut; the usability NFRs (NFR-03…NFR-05) and the study itself are never cut.

---

*End of Project Plan v1.0 — phases P1–P6 contiguous from Sep 17 to Dec 4, 2026. All 33 VRM rows (FR-01…FR-23, NFR-01…NFR-10) are scheduled: P2 verifies 7, P3 verifies 9, P4 verifies 11, P5 verifies 3, P6 verifies 3.*
