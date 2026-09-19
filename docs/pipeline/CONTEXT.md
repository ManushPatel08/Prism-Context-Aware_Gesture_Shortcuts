# PRISM — Pipeline Context

## Phase
**Phase 2 — Lo-Fi Prototype & Design** (PLAN dates Wed Oct 1 – Tue Oct 14, 2026; started early, Sep 19).
**Goal:** a working gesture engine — trigger handling, coalesced capture, direction tokenization, per-context
trie matching, commit-on-release — verified by scripted tests, plus the lo-fi design of the guide and testbed.
**Exit criteria:** a stroke reliably fires commands at speed on right-drag, on a trackpad; all Phase 2 VRM rows
pass; lo-fi walkthrough completed without protocol contradictions.

## Decided in Phase 1 — do not relitigate
- **Trigger is right-drag.** Piloted 20/20 armed across mouse and trackpad, 0 false arms, 0 accidental menus.
- **Thresholds:** context-menu gate **10 px**, token displacement **34 px**, guide dwell **250 ms**. Unchanged.
- `docs/SRS.md`, `VRM.md`, `PLAN.md` are **read-only**. Four amendments are pending in `DECISIONS.md`; none
  affects Phase 2. Never edit those three files.

## Stack (fixed by SRS §2.4)
- Vanilla JavaScript **ES modules**. No framework, no bundler, **no build step**, **zero dependencies**.
- Tests: Node's built-in `node:test` + `node:assert` (Node v24.15.0). Nothing installed, ever.
- Engine code must run **both** in Node (for the replay harness) and in a browser. Therefore: no DOM access
  inside `tokenizer.js` or `trie.js` — they take plain data. DOM lives only in the trigger controller.

## Folder layout
```
src/engine/       tokenizer.js, trie.js, trigger-controller.js, engine.js   ← Phase 2 builds these
src/testbed/      Phase 3 — DO NOT create yet
tools/replay/     scripted stroke-replay harness + fixtures
tools/trigger-pilot/  Phase 1 instrument — finished, do not modify
tests/            node:test files, *.test.js
docs/design/      lo-fi layout specs and the paper walkthrough
docs/pipeline/    CONTEXT.md TASKS.md DECISIONS.md (lead-owned) + *-phase1.md archives
```

## Conventions
- ES modules, named exports. 2-space indent, semicolons, `const` by default, camelCase, kebab-case filenames.
- Pure functions where possible; the tokenizer and trie must be deterministic and side-effect free (NFR-10).
- No `npm install`. Report instead of installing.
- **Build only what the assigned task lists.** No guide renderer, no testbed page, no 16-command vocabulary
  wiring — those are Phase 3/4.

## Verification commands
- `npm run check` — `node --check` on every .js/.mjs.
- `npm test` — `node --test "tests/**/*.test.js"`.
- `npm run verify` — check then test. **This is the gate every task must pass.**

## Phase 2 requirement IDs (VRM rows due this phase)
- **FR-01** — right-drag > 10 px starts capture; a 5 px drag does not. *(browser)*
- **FR-02** — native context menu survives a ≤ 10 px right-click, suppressed on a 30 px right-drag. *(browser, manual)*
- **FR-03** — every `getCoalescedEvents()` sample is logged; logged count equals browser-reported count. *(browser)*
- **FR-04** — token on > 34 px displacement, 4-way snap, no duplicate of the previous token. *(Node)*
- **FR-05** — release on an unmatched sequence executes nothing and returns to idle. *(Node)*
- **FR-07** — per-context tries; match only against the active context's trie. *(Node, context supplied explicitly)*
- **FR-09** — command executes on release, not while held. *(Node)*

**Known tension (lead ruling):** FR-07's VRM procedure ("D on body text, then D on a link") needs DOM context
resolution, which is **FR-06 — Phase 3**. In Phase 2, FR-07 is verified at engine level with the context passed
in explicitly. The DOM-derived half is re-verified in Phase 3 with FR-06. Do not build FR-06 now.

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `docs/pipeline/DECISIONS.md`
