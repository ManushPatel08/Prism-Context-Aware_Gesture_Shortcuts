# PRISM — Pipeline Context

## Current state — read this first
**Nothing is dispatchable. Every buildable, verifiable and decidable item is done.** The project is blocked on
one thing only: **the 3–4 person pilot, which needs human participants.**

Do **not** start a new build phase. Do **not** begin Phase 5. If you are resuming and looking for work, the
answer is that there is none until the student returns with pilot data — read "What the student owes" below
and say so plainly rather than inventing a task.

**Full history is in `PRISM-HANDOFF.md`** — five dated sections covering Phases 1–4, the extension demonstrator,
and the 2026-09-21 scope cut and close-out. Read it before assuming anything about what exists.

## Where the project is

| | |
|---|---|
| Phases 1–3 | **Complete**, pushed |
| Phase 4 — guide, audits, pilot | **Code-complete, NOT exited** — the pilot has not run |
| Extension demonstrator | **Built and VERIFIED in a browser 2026-09-22** — FR-21/22/23 all passed; priority raised `Could` → `Should`; now a publicly distributed build (tenth amendment) |
| Write-up groundwork | Framing, method, limitations drafted in `docs/report/` |
| **Phase 5 — the study** | ⛔ **GATED. May not begin.** |

## The gate — why Phase 5 cannot start
PLAN requires every Must-priority FR/NFR from Phases 2–4 to pass first.
- **The pilot has not run.** It settles the 10–34 px dead band, the study input device, whether naive users
  discover the guide, and — most importantly — **session timing against the ~35-minute budget**. A naive
  participant may take far longer; finding that on participant 3 of 16 wastes the first two.
- **NFR-08 is at 0 of 6 cells.** Runnable now (Firefox installed), but unexecuted.

**Do the pilot before NFR-08.** A-1 places threshold tuning in the pilot's hands; if it moves the 10 px or
34 px values, all 126 compatibility checks must be re-run.

## Verification — the gate every task must pass
`npm run verify` (check + test) · `npm run coverage` · `npm run serve` · `node tools/replay/replay.mjs` ·
`node tools/audit/a11y.mjs` · `node tools/audit/privacy.mjs`

Current: **exit 0 · 665 tests · replay 200 fixtures 0 diverged · a11y 0 FAIL · privacy 0 violations ·
engine coverage 98.87% · zero dependencies.**

**Never run the suite while a builder is active** — `npm test` loads every file regardless of who owns which,
and a mid-write file produces a false failure. This has already happened once.

## Stack and layout
Vanilla JS ES modules, **zero dependencies, no build step**. Tests `node:test`. ES modules will not load over
`file://` — use `npm run serve`.
```
src/engine/     tokenizer, trie, trigger-controller, engine, context-resolver
src/testbed/    the study instrument — guide, conditions, trial engine, logger, export, panel
src/manifest.json + src/extension/   MV3 demonstrator; load UNPACKED from src/, not src/extension/
tools/          replay/, audit/, engine-check/, trigger-pilot/, serve.mjs
docs/report/    write-up drafts
docs/pipeline/  boards, decisions, verification records, *-phase1..4 and *-extension archives
```

## Standing rules — do not relitigate
- `docs/SRS.md` / `docs/VRM.md` / `docs/PLAN.md` are **read-only** except under an explicit per-task amendment
  authorisation. Seven amendments have been applied that way; all are recorded in `DECISIONS.md`.
- **The study instrument outranks the demo.** Nothing may break `src/testbed/` or `src/engine/`.
- Trigger **right-drag**; thresholds **10 px / 34 px / 250 ms** — only the pilot may tune them (A-1).
- The guide anchors **once at the stroke origin**; a stroke keeps the condition it was latched with.
- **FR-02 is absolute:** a ≤ 10 px release always opens the native context menu.
- Correctness is **never** displayed to a participant (F-1).

## What the student owes — none of it dispatchable
1. Consent contact + recruiting room placeholders (~10 min) — blocks all scheduling.
2. **The pilot, 3–4 people.**
3. NFR-08: 6 cells, 126 checks.
4. Operator runs (~25 min): press-and-hold bloom, 10 s dwell in A or C, **condition B** (never selected), and
   the extension's 22-step script — these close many of the 15 VRM partials.
5. Six `[CITATION NEEDED]` markers in `docs/report/`.
6. **"Four strokes cover sixteen commands" is false** — it is six shapes. Fix it wherever restated, including
   `PrismProposal.pdf`.

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `docs/protocol/` · `docs/design/` ·
`docs/memos/` · `docs/report/` · `docs/pipeline/DECISIONS.md`
