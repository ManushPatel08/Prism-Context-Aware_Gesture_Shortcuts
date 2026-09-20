# PRISM — Pipeline Context

## Phase
**Extension Demonstrator — an out-of-order slice of PLAN Phase 6**, started 2026-09-19 at the student's request.

**This is not Phase 6.** Phase 6's entry criterion is "Phase 5 exit met (all study data in hand)", and its other
four tasks — the repeated-measures ANOVA, the write-up, the demo rehearsal, the VRM close-out — all depend on
study data that does not exist. Only the extension task is independent, so only it is being built.

**Read this before doing anything else:** PLAN lists the extension demonstrator as the **first candidate for
cut**, scheduled *after* the report tasks. FR-21/22/23 are **Could** priority. The handoff states the research
must never depend on the extension shipping. **Nothing here may change, break or block `src/testbed/` or
`src/engine/`** — the study instrument outranks the demo absolutely. If a change would help the extension but
touch the testbed, stop and report instead.

**Goal:** a Chrome MV3 extension that carries the technique onto live pages, plus user-defined gestures and
collision warning.
**Exit criteria:** FR-21, FR-22, FR-23 demonstrated on a live page; `npm run verify` still green; the testbed
untouched and still passing.

## Already built — import it, do not reimplement
`src/engine/`: `tokenizer.js`, `trie.js`, `trigger-controller.js`, `engine.js`, `context-resolver.js` —
597 tests (598 minus the retired phase guard), 98.87% coverage. The engine takes its DOM surface by **injection** and context is **passed in**,
which is exactly what makes it reusable in a content script. `src/testbed/commands.js` holds the 16-cell
vocabulary; `guide.js` and `guide-prune.js` render and prune the feedforward guide.

## The constraint that will bite — read first
**MV3 content scripts are classic scripts, not ES modules.** `import` at the top of a content script fails.
Reuse the engine by declaring the modules in `web_accessible_resources` and `await import(chrome.runtime.getURL(...))`
from the content script. Do **not** copy engine code into the extension, and do **not** add a bundler — NFR-09's
zero-dependency, no-build-step rule still holds.

## Decided already — do not relitigate
- Trigger **right-drag**; thresholds **10 px / 34 px / 250 ms**.
- The guide anchors **once at the stroke origin** (`DECISIONS.md` OQ-1); dwell runs from the press (FR-10 amended).
- **FR-02 survives everywhere:** a ≤ 10 px release still opens the native context menu, even if the guide bloomed.
- Context precedence **selection > image > link > page** (A-7).
- **FR-25**, not FR-24, is the extension trigger picker — and it is **still unapproved**, so do not build it.
  FR-24 is the return-to-origin cancel, already built.

## Stack
Vanilla JS ES modules, **zero dependencies, no build step**. Tests `node:test`. `npm run serve` for the testbed.
Chrome MV3, desktop only. The extension is loaded **unpacked** by the operator — no store submission.

## Folder layout
```
src/engine/       reused as-is — DO NOT EDIT
src/testbed/      the study instrument — DO NOT EDIT
src/extension/    THIS PHASE: manifest.json, content script, service worker, options page
tests/            node:test files, *.test.js
docs/pipeline/    CONTEXT.md TASKS.md DECISIONS.md + *-phase1..4 archives
```
Note: `tests/scaffold.test.js` guards that the extension directory does not exist. **It must be retired first**
— it has already blocked two phases; see the task board.

## Conventions
2-space indent, semicolons, `const`, camelCase, kebab-case filenames. No `npm install` — report instead.
**Build only what the assigned task lists.**

## Verification commands
`npm run check` · `npm test` · `npm run verify` (gate) · `npm run coverage` · `npm run serve`

## Requirement IDs (all **Could** priority, VRM Phase 6)
- **FR-21** — MV3 extension applies the contextual vocabulary and guide on live pages. Verified by **Demonstration**: on a live article, gesture D on a link opens it in a background tab; dwell renders the reachable commands.
- **FR-22** — record a custom direction sequence, bind it to a command from a fixed list, persist locally **across browser restarts**.
- **FR-23** — at creation time, warn when a new sequence **equals, prefixes, or extends** an existing one in the same context, and require explicit confirmation to save.
- **A-10** — the extension cannot act on `chrome://` URLs, the Web Store, or the new tab page. A stated limitation, not a defect; declare it.

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `docs/pipeline/DECISIONS.md`
