# PRISM — Pipeline Context

## Phase
**Write-up groundwork — the results-independent half of PLAN Phase 6**, started 2026-09-20 because the pilot
cannot run yet and this work is immune to whatever it finds.

**Not the whole of Phase 6.** The ANOVA, Results and Discussion all need study data that does not exist. Only
framing, related work, method and limitations are fully determined now.

**Goal:** a draft the student rewrites in their own voice, with the structure, numbers and citations already
correct and sourced.
**Exit:** sections drafted, every factual claim traceable to a document in this repo, nothing fabricated.

## THE RULE THAT MATTERS MOST — read before writing a word
**Invent nothing.** This is academic writing for a graded course; a fabricated citation or an overstated result
is worse than a missing section.

- **Cite only what is already verified** in `docs/memos/prior-art.md` and `docs/SRS.md` §1.4. Do **not** add a
  reference from memory, however confident you are. If a claim needs a source that is not in those two files,
  write `[CITATION NEEDED — not verified in this project]` and move on.
- **There are no results.** No study has run. Three operator sessions exist (one person, the author, learning
  confounded with condition) and they are **not evidence**. Never present them as findings.
- Where a number is quoted, it must come from a verification record in `docs/pipeline/` and be traceable.
- **The project's own history contains two corrections the lead had to make** after overstating findings. Do not
  add a third.

## Source documents — the factual basis
- `docs/SRS.md` — requirements, assumptions A-1…A-10, §1.4 references
- `docs/protocol/STUDY-PROTOCOL.md` — the method, verbatim: conditions, Williams square, trial counts, RTLX/SUS
- `docs/memos/prior-art.md` — the verified prior-art position and the OctoPocus citation
- `docs/pipeline/PILOT-RESULTS.md`, `ENGINE-CHECK-P2.md`, `VERIFICATION-P2/P3/P4.md`, `AUDIT-P4.md`,
  `COMPATIBILITY-P4.md` — every measured number
- `PRISM-HANDOFF.md` — the framing (§3), the honest weaknesses (§11), the phase records

## The framing — do not weaken it
`PRISM-HANDOFF.md` §3 is explicit. **Weak (rejected):** "feedforward guidance helps people learn gestures" —
circular. **Strong (use):** *feedforward guidance is what makes context-dependent vocabularies possible at all.*
The predicted result is an **interaction effect, not a main effect**.

The prior-art position narrowed in Phase 1 and the write-up must say so: crxMouse's Super Drag already maps the
same direction to different commands by content type, so **"no browser extension varies commands by cursor
context" is false**. What survives: none pairs *multi-token stroke* vocabularies that swap by context with
*live branching feedforward that prunes as the stroke advances*.

## Folder layout
`docs/report/` — THIS PHASE. Markdown only; no PDF (the student's stated preference).

## Conventions
Markdown. UK or US spelling consistently, student's choice — pick one and hold it. Cite as the SRS §1.4 entries
do. Mark every gap `[TODO: needs study data]` so the student can see at a glance what is waiting on results.

## Verification commands
`npm run verify` must still pass — this phase writes prose, not code, and must not disturb the tree.

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `docs/protocol/STUDY-PROTOCOL.md` ·
`docs/memos/prior-art.md` · `docs/pipeline/*`
