# PRISM — Pipeline Context

## Phase
**Phase 4 — Hi-Fi Build, Integration & Pilot** (PLAN dates Oct 29 – Nov 10, 2026; started early, Sep 19).
**Goal:** the feedforward guide rendered and pruning live per context; questionnaires and counterbalancing;
performance, accessibility, privacy, compatibility and reliability verified; a 3–4 person pilot.
**Exit criteria:** guide blooms and prunes correctly in every context; pilot inside ~35 min with zero incomplete
log records; all Phase 4 VRM rows pass. **Study-readiness gate: every Must-priority FR/NFR from Phases 2–4
passes before Phase 5.** This is the last phase before real participants.

## Already built — import it, do not reimplement
`src/engine/` (tokenizer, trie, trigger-controller, engine, context-resolver) and `src/testbed/` (commands,
conditions, trial-engine, logger, export, main, panel, guide, guide-prune, instrumentation, questionnaires, ordering). 567 tests, engine coverage 98.84%. The trie already
exposes **`reachableFrom(context, prefix)`** returning every reachable command with its remaining path — that is
exactly what FR-11 and FR-12 render. **Do not recompute reachability; render what the trie returns.**

## Decided already — do not relitigate
- **The guide anchors ONCE at the stroke origin** (`pointerdown`), *not* the tokenizer's anchor, which advances
  34 px at a time. Remaining paths continue along the origin-anchored polyline (`DECISIONS.md` OQ-1). SRS §5.1 is binding.
- Trigger **right-drag**; thresholds **10 px / 34 px / 250 ms** — A-1 allows the **pilot** to tune them, nobody else.
- Conditions A/C never render a guide, however long the dwell (FR-13).
- The experimenter panel stays collapsed for a whole block (`DECISIONS.md` F-5); correctness is never shown (F-1).
- Abandonment scores **incorrect** for NFR-03, excluded from NFR-04 means (Q4).

## Stack
Vanilla JS **ES modules**, no framework, no bundler, **no build step, zero dependencies**. Tests `node:test`.
Static files only, no network. `npm run serve` to open anything in a browser (ES modules will not load over `file://`).

## Folder layout
```
src/engine/       finished — do not edit unless your task says so
src/testbed/      guide renderer, questionnaires and ordering land here THIS PHASE
tools/            replay/, engine-check/, trigger-pilot/, serve.mjs
tests/            node:test files, *.test.js
docs/design/      LOFI-LAYOUT.md — binding for guide geometry and the panel
docs/pipeline/    CONTEXT.md TASKS.md DECISIONS.md + *-phase1/2/3 archives
```

## Conventions
2-space indent, semicolons, `const`, camelCase, kebab-case filenames. Keep logic DOM-free where possible.
No `npm install` — report instead. **Build only what the assigned task lists.**

## Verification commands
`npm run check` · `npm test` · `npm run verify` (gate) · `npm run coverage` · `npm run serve`

## Phase 4 requirement IDs (VRM rows due — 12, the largest phase)
- **FR-10** (amended) — guide appears on **< 5 px movement for 250 ms from the press onward**, whether or not capture has armed, and not before. A ≤ 10 px release still opens the native menu (FR-02 preserved).
- **FR-11** — while visible, renders **every** command reachable from the current trie node in the active context, each with remaining path and label.
- **FR-12** — on every emitted token, removes unreachable commands and shortens the remaining paths of the rest.
- **FR-18** — NASA-TLX (unweighted RTLX, 6 scales) after each block, stored with participant and condition.
- **FR-20** — Latin-square ordering by index 1–4; four distinct orders forming a 4 × 4 square.
- **NFR-01** — guide update **95th percentile ≤ 50 ms** per token, over 100 scripted emissions.
- **NFR-02** — release-to-execution **≤ 100 ms**; mean per-event cost **≤ 8 ms**, over 50 scripted gestures.
- **NFR-06** — WCAG 2.2 AA: 0 AA contrast/focus violations; 100% of experimenter controls keyboard-operable.
- **NFR-07** — local-only data, 0 network requests carrying study data, 0 PII fields, start blocked before consent.
- **NFR-08** (amended) — the 21-item testbed checklist, **FR-01…FR-20 and FR-24**, on **3 browsers × 2 OS**, mouse **and** trackpad. FR-21…FR-23 are the Phase 6 extension and stay excluded.
- **FR-24** — return-to-origin cancel: within 10 px of the press origin, the prefix resets to root and the guide re-blooms the full set.
- **NFR-10** — 0 divergent outcomes over 200 replayed recognitions; 0 incomplete trial records in a pilot session.

## Carried in from earlier phases — address, do not rediscover
- **The banner is never reset after a block ends**, so the page can show a live-looking prompt when nothing runs. It misled both operator and lead in Phase 3.
- **`copy` / `copy-link` / `copy-image`** share a word across three contexts; near-identical names load recall, which is the measure the study attributes to guidance.
- **The 10–34 px dead band**: the menu is suppressed at 10 px but a token needs 34 px, so a press in between eats the context menu and can produce no command. **The pilot is the place to settle this** (A-1).
- **CLEARED 2026-09-19:** the operator ran a full 24-trial condition **D** block — all 16 cells are now executed by a human, including `close-tab` (D,R) and `copy` (selection L), both of which had been abandoned without a guide. D accuracy 0.875 vs C 0.75; mean selection time 2652 ms vs 422 ms.
- The study **input device** is still undecided (protocol §11 Q1).

## Document paths
`PRISM-HANDOFF.md` · `docs/PLAN.md` · `docs/SRS.md` · `docs/VRM.md` · `docs/design/LOFI-LAYOUT.md` ·
`docs/protocol/STUDY-PROTOCOL.md` · `docs/pipeline/DECISIONS.md`
