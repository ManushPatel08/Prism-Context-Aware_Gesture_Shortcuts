# PRISM — Pipeline Context

## Phase
**Phase 1 — Requirements & User Research** (Wed Sep 17 – Tue Sep 30, 2026). Today: Sep 19, 2026.
**Goal:** retire the two open research risks, settle the gesture trigger empirically, and baseline the requirements set — *before any recognition code is written*.
**Exit criteria:** no prior system undercuts the novelty claim; trigger chosen with written rationale; SRS/VRM/PLAN baselined (already v1.0); study protocol draft complete.

## Stack (fixed by SRS §2.4)
- Vanilla JavaScript **ES modules**. No framework, no bundler, **no build step**, **zero runtime dependencies**.
- Static files served over HTTPS or opened locally. No backend, no DB, no analytics, no third-party scripts.
- Tests: Node's built-in `node:test` + `node:assert` (Node v24.15.0 present). No test framework installed.
- Browsers: current Chrome/Edge/Firefox on Windows 11 + macOS. Study runs on Chrome. Desktop only.

## Folder layout
```
package.json / README.md   npm scripts only; "dependencies" MUST stay empty
docs/                      PLAN.md SRS.md VRM.md  (READ-ONLY — never edit)
docs/pipeline/             CONTEXT.md TASKS.md    (lead-owned)
docs/memos/                Phase 1 research + decision memos
docs/protocol/             study protocol, consent text, recruiting plan
tools/                     dev-only utilities (syntax check, trigger-pilot harness)
tests/                     node:test files, *.test.js
src/engine/ src/testbed/   Phase 2+ / Phase 3+ — DO NOT create yet
```

## Conventions
- ES modules everywhere (`.js` with `import`/`export`; `"type": "module"` in package.json).
- 2-space indent, semicolons, `const` by default, camelCase; kebab-case filenames.
- No `npm install` of anything. Any dependency needs lead approval first — report instead of installing.
- Markdown docs only (no PDFs). Every memo starts with a title, date, and a one-line verdict.
- **Build only what the assigned task lists.** Do not create engine, testbed, or guide code in Phase 1.

## Verification commands
- `npm run check` — syntax-checks every .js/.mjs in the repo (`node --check`); prints the file count.
- `npm test` — runs `node --test "tests/**/*.test.js"` (glob, not a bare dir: Node 24 rejects `node --test tests/`).
- `npm run verify` — runs check then test. **All three are live as of T1 (verified passing).**

## Phase 1 requirement IDs
VRM rows verified in Phase 1: **none** (PLAN §Phase 1). Phase 1 baselines requirements; verification starts in Phase 2.
Governing items this phase must satisfy:
- **A-1** — trigger pilot must confirm a workable trigger; 10 px / 34 px / 250 ms are tunable starting values.
- **A-5** — campus recruiting, informed consent, no IRB assumed; extend consent flow if IRB is required.
- **A-6** — NASA-TLX in unweighted RTLX form per block; SUS once at session end.
- **A-9** — OctoPocus citation re-verified and contextual-switching prior-art search completed this phase.
- **SRS §2.4 constraint 2** — trigger must work on a trackpad; piloted before recognition code.
- **FR-20** (design only) — Latin-square block ordering by participant index; the protocol must specify it.
- **NFR-07** (design only) — local-only data, no PII, consent gate before a session can start.

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `PrismProposal.pdf`
