# PRISM

**Context-Aware Gesture Shortcuts** — an HCI research prototype where a single stroke means
different things depending on what is under the cursor when the stroke begins.

CSE 518, Foundations of Human-Computer Interaction, Stony Brook University.

A gesture is a short direction stroke (e.g. right-drag). The command vocabulary is resolved from
the element under the pointer, and guidance is drawn *during* the stroke, so a novice can discover
a command and an expert can execute the same stroke without waiting for it.

Status: **Phase 1 complete (2026-09-19).** No recognition engine, testbed, or extension code exists
yet — this repository holds the requirements baseline, research memos, the trigger-pilot result, the
study protocol, and the scaffold below. Phase 2 (tokenizer, per-context trie, trigger controller)
is next; see `PRISM-HANDOFF.md` for the phase record and `docs/PLAN.md` for the schedule.

## Requirements

- [Node.js](https://nodejs.org/) **v20 or newer** (developed on v24.15.0) — used only for the
  scripts below.
- A current desktop Chrome, Edge, or Firefox on Windows 11 or macOS for anything served later.

There is **nothing to install**: PRISM has zero runtime dependencies and zero devDependencies
(SRS §2.4 constraint 5, §5.4, NFR-09). `npm install` is not part of the workflow, and
`node_modules/` should never appear. Everything is vanilla JavaScript ES modules with no build
step, so future static files can be served as-is over HTTPS or opened locally.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run check` | Runs `node --check` on every `.js` / `.mjs` file in the repo (skipping `node_modules`) and prints how many files were checked. |
| `npm test` | Runs the `node:test` suite in `tests/`. |
| `npm run verify` | Runs `check`, then `test`. This is the gate every task must pass. |

```sh
npm run verify
```

> **Note on `npm test`:** the script is `node --test "tests/**/*.test.js"` rather than
> `node --test tests/`. On Node v24 a bare directory argument is loaded as a module and fails
> (`Cannot find module ...\tests`); the quoted glob is expanded by Node itself, so it behaves
> identically in PowerShell, cmd, and bash and still runs exactly the suites under `tests/`.

## Layout

```
package.json  README.md   npm scripts only; "dependencies" stays empty
docs/                     PLAN.md, SRS.md, VRM.md — baselined, read-only
docs/pipeline/            CONTEXT, TASKS, FINDINGS, PILOT-RESULTS, DECISIONS — lead-owned
docs/memos/               Phase 1 research and decision memos
docs/protocol/            study protocol, consent text, recruiting plan
tools/                    dev-only utilities (check-syntax.mjs, trigger-pilot/)
tests/                    node:test files, *.test.js
src/engine/ src/testbed/  Phase 2+ / Phase 3+ — not created yet
```

## Conventions

- ES modules everywhere; 2-space indent, semicolons, `const` by default, camelCase identifiers,
  kebab-case filenames.
- Tests use Node's built-in `node:test` and `node:assert`; no test framework is installed.
- No backend, no database, no analytics, no third-party scripts, no participant PII in the repo.
- Any new dependency needs lead approval before it is added.

## License

MIT — see [LICENSE](LICENSE).

No participant data is ever committed to this repository (SRS NFR-07); `.gitignore` blocks `data/`
and `*.local.json`.
