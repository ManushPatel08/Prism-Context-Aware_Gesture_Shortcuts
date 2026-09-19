# PRISM — Pipeline Context

## Phase
**Phase 3 — Core Implementation (Testbed)** (PLAN dates Oct 15 – Oct 28, 2026; started early, Sep 19).
**Goal:** the full study testbed — realistic content with all four context types, the complete 16-command
vocabulary, all four conditions switchable live, trial prompting, complete logging, one-file export.
**Exit criteria:** the author can run themself through **every cell of the 2 × 2** end to end with complete
logs; all Phase 3 VRM rows pass.

## Already built — import it, do not reimplement
`src/engine/` is finished and verified (118 tests): `tokenizer.js` (34 px, 4-way snap), `trie.js` (per-context,
`lookup`/`reachableFrom`), `trigger-controller.js` (10 px gate, contextmenu gating, coalesced capture),
`engine.js` (orchestrator, commit-on-release). The controller takes its **DOM surface by injection** and
**context is passed in** — Phase 3 supplies the real resolver. Do not edit engine files unless your task says so.

## Decided already — do not relitigate
- Trigger is **right-drag**. Thresholds **10 px / 34 px / 250 ms**, unchanged (A-1 tunes them in Phase 4).
- The guide anchors **once at the stroke origin**, not the tokenizer anchor (`DECISIONS.md` OQ-1).
- ES modules **cannot** load over `file://` — use `npm run serve`, then `http://localhost:8080/...`.
- The experimenter panel is **collapsed from a block's first trial to its last** (`DECISIONS.md` F-5).
- Abandonment counts as **incorrect** for NFR-03, excluded from NFR-04 means (`DECISIONS.md` Q4).

## Stack
Vanilla JS **ES modules**, no framework, no bundler, **no build step, zero dependencies**. Tests: `node:test`
(Node v24.15.0). Static files only — no backend, no network requests, **no third-party assets**: images must be
inline SVG or data URIs, never fetched.

## Folder layout
```
src/engine/       finished — tokenizer, trie, trigger-controller, engine (+ context-resolver, this phase)
src/testbed/      THIS PHASE — page, commands, conditions, trial engine, logging, export
tools/            replay/, engine-check/, trigger-pilot/, serve.mjs — do not modify
tests/            node:test files, *.test.js
docs/design/      LOFI-LAYOUT.md is the binding design spec for the testbed UI
docs/pipeline/    CONTEXT.md TASKS.md DECISIONS.md (lead-owned) + *-phase1/2 archives
```

## Conventions
- ES modules, named exports. 2-space indent, semicolons, `const`, camelCase, kebab-case filenames.
- Keep logic DOM-free where it can be, so it stays testable under Node; isolate DOM at the edges.
- No `npm install`. Report instead of installing.
- **Build only what the assigned task lists.** No guide *renderer* — feedforward rendering is Phase 4.

## Verification commands
`npm run check` · `npm test` · `npm run verify` (gate) · `npm run serve` (open the testbed in a browser).

## Phase 3 requirement IDs (VRM rows due)
- **FR-06** — context resolved at press by DOM ancestor walk; precedence **selection > image > link > page** (A-7).
- **FR-08** — all 16 stroke × context commands implemented; browser-privileged ones **simulated** (A-3).
- **FR-13** — guidance-off mode leaves recognition intact (a 10 s dwell renders no guide; the command still fires).
- **FR-14** — ≥ 5 links, ≥ 5 images, ≥ 5 selectable passages, body text, all with machine-readable context markers.
- **FR-15** — all four conditions selectable live, no page reload.
- **FR-16** — one prompt per trial; advance on completion **or** abandonment.
- **FR-17** — full trial logging (**13 atomic values, 12 always populated** since the approved trial-phase amendment; guide onset is the only conditional one — `DECISIONS.md` Q2 + Q5).
- **FR-19** — one-file JSON session export, downloaded locally.
- **NFR-09** — ≥ 90% statement coverage on the engine; testbed works as bare static files with zero dependencies.

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `docs/design/LOFI-LAYOUT.md` ·
`docs/protocol/STUDY-PROTOCOL.md` · `docs/pipeline/DECISIONS.md`
