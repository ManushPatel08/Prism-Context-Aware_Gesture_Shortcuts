# PRISM — Final Task Board (write-up groundwork + close-out)

**ALL TASKS DONE. NOTHING IS DISPATCHABLE.** Jump to "BOARD STATUS" at the foot of this file before planning
anything. Read `docs/pipeline/CONTEXT.md` first, and `PRISM-HANDOFF.md` for the full history.

Covers the write-up groundwork (W-T*) and the 2026-09-21 scope cut and close-out (Y-T*).

**This is not Phase 6.** The ANOVA, Results and Discussion need study data that does not exist. Only framing,
related work, method and limitations are determined now.

**Board written late.** W-T1 and W-T2 were dispatched from `CONTEXT.md` before this file existed — a lead
process lapse, logged below. Their entries are reconstructed from their reports.

---

## W-T1 — Framing and related work

- **ID:** W-T1
- **Goal:** Introduction, framing and related-work sections. A draft the student rewrites in their own voice, with the argument, citations and prior-art position already correct.
- **Files:** `docs/report/01-framing-and-related-work.md`
- **Refs:** `PRISM-HANDOFF.md` §2, §3, §5, §6, §11; `docs/memos/prior-art.md`; `docs/SRS.md` §1.4, §2.4 constraint 1
- **Approved deps:** none
- **Acceptance criteria:** interaction-effect framing with the weak framing named and rejected; related work from the verified record only; the narrowed prior-art position stated honestly; contribution limitations; **no invented citations**.
- **Dependencies:** none
- **Status:** DONE (378 lines. Caught a factual error in the project's own framing — see incident log. Could not open `PRISM-HANDOFF.md` under its scope rules; §3 reached it via CONTEXT.md's verbatim quote, flagged for lead cross-check rather than claimed as read.)

## W-T2 — Method and limitations

- **ID:** W-T2
- **Goal:** Method and limitations sections. Method is fully determined by the protocol; limitations are unusually well documented and should be stated before a reviewer finds them.
- **Files:** `docs/report/02-method.md`, `docs/report/03-limitations.md`
- **Refs:** `docs/protocol/STUDY-PROTOCOL.md`; `docs/SRS.md` §2.4, §2.5, §3.2; `docs/pipeline/*` verification records; `PRISM-HANDOFF.md` §11
- **Approved deps:** none
- **Acceptance criteria:** design, apparatus, procedure, measures and ethics verbatim-accurate to the protocol; limitations each with a real number and source; every results gap marked; **every number traceable**.
- **Dependencies:** none
- **Status:** DONE (343 + 290 lines. NASA-TLX and SUS marked `[CITATION NEEDED]` rather than cited from memory — neither has a verified source in SRS §1.4 or the prior-art memo.)

## W-T3 — Student's own work, not dispatchable

- **ID:** W-T3
- **Goal:** The two things the drafts cannot supply.
- **Status:** **AWAITING STUDENT**
- **Step-by-step instructions: `docs/pipeline/MANUAL-STEPS.md`** (2026-09-22) — covers these two plus the manual items this entry omits: the NFR-06 accessibility pass, the NFR-07 DevTools capture, NFR-08 and the extension script.
  1. **Six `[CITATION NEEDED]` marker lines, but only four distinct sources** — NASA-TLX, SUS, Opera ~2001, and (conditionally) the marking-menu refs. Two of the six lines are the convention note and a pointer to another marker; see `MANUAL-STEPS.md` §M-2. Look them up properly; do not let a model guess.
  2. **"Four strokes cover sixteen commands"** (`PRISM-HANDOFF.md` line 30) is **false** — see incident log. Correct it wherever it is restated, including the proposal.

---

## Slice status — drafts delivered, NOT the finished report

`npm run verify` exit 0, **665 tests**. Drafts total **1,011 lines** across three files.
**18** `[TODO: needs study data]` markers · **6** `[CITATION NEEDED]` markers.

Results and Discussion cannot be written until the study runs. Nothing here substitutes for the pilot.

---

## Incident log

_(one line per incident: task, cause, action)_

- **W-T1 — the project's own headline claim is false.** `PRISM-HANDOFF.md` line 30 says "Four strokes cover sixteen commands." SRS §3.2 reaches 16 via **six** distinct stroke shapes — `D`, `U`, `L`, `R`, plus the two-token `D,R` and `U,R` (page 6 + link 4 + image 3 + selection 3 = 16). The builder went to the table, counted, and wrote the accurate version rather than repeating the brief. Lead verified. **The claim must be corrected wherever it is restated, including the proposal**; a reviewer checking it against the vocabulary table would find it immediately.
- **LEAD — dispatched W-T1 and W-T2 before writing this board**, so a resume would have found no task file for the slice at all. Second board lapse of the session (Phase 4 statuses were the first). Reconstructed 2026-09-20.

---

## Y-T1 … Y-T3 — scope cut and close-out, added after this board was written

Dispatched 2026-09-21 without being added here first — the **third** board lapse of the session, logged below.
Reconstructed from their reports.

- **Y-T1** — narrow **NFR-08** to Windows 11 (6 cells, 126 checks, down from 12/252) in SRS and VRM, stating
  in the requirement itself that Chrome and Edge are both Blink, so coverage becomes **Blink and Gecko only —
  WebKit/Safari untested**. **DONE.**
- **Y-T1b** — bring `COMPATIBILITY-P4.md` in line: 6 macOS cells recorded **CUT and never executed**, not
  deleted. Re-checked the machine rather than copying it forward, and caught that Edge had updated. **DONE.**
- **Y-T2** — close out **all 34 VRM rows**: every row now carries a status *and* a pointer to the record
  proving it; zero rows without one. 10 passed · 15 partial · 3 awaiting operator · 3 awaiting study data ·
  2 passed (harness only) · 1 not met. **DONE.**
- **Y-T3** — record Firefox **156.0** installed, so all 6 NFR-08 cells are runnable. Count deliberately
  unchanged at **0 of 6 executed** — installing a browser readies a cell, it does not verify one. **DONE.**

---

## BOARD STATUS — nothing dispatchable

**Every buildable, verifiable and decidable item in this project is complete.** The only remaining work needs
human participants or the student's own judgement; see `CONTEXT.md` §"What the student owes".

If you are resuming and looking for a task: **there isn't one.** Say so rather than inventing work. Do not
start Phase 5 — it is gated on a pilot that has not run.

Verification at close: `npm run verify` exit 0 · 665 tests · replay 200 fixtures 0 diverged · a11y 0 FAIL ·
privacy 0 violations · engine coverage 98.87%.
