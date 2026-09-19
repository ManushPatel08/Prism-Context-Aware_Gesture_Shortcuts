# Phase 2 VRM verification run

**Executed:** 2026-09-19T17:09Z · **Machine:** Windows 11, Node **v24.15.0**, npm 11.14.0 · **Repo state:** Phase 2
engine (`src/engine/`), replay harness (`tools/replay/`), browser instrument (`tools/engine-check/`).

**Scope.** The seven VRM rows `docs/PLAN.md` schedules for Phase 2: **FR-01, FR-02, FR-03, FR-04, FR-05, FR-07,
FR-09**. Each is executed once and recorded below with its VRM procedure, what was actually run, what was
observed, a pass/fail verdict, and the command or artifact that produced the evidence.

**Where the evidence comes from — two different instruments.**

| Rows | How verified here | Evidence |
|---|---|---|
| FR-04, FR-05, FR-07, FR-09 | **Run in this task**, on this machine | `npm run verify` and `node tools/replay/replay.mjs`, output pasted verbatim (Appendices A and B) |
| FR-01, FR-02, FR-03 | **Not re-run here** — they need a human, a real browser and a real native context menu | Cited from `docs/pipeline/ENGINE-CHECK-P2.md`, the lead's analysis of operator run 1 (2026-09-19T15:57Z) and operator run 2 (2026-09-19T16:31Z, payload v2.0.0), both Chrome 153 / Windows 11, `tools/engine-check/index.html` served over http via `npm run serve` |

Nothing in this document re-derives the browser results. `ENGINE-CHECK-P2.md` is the source for every FR-01,
FR-02 and FR-03 number quoted here.

**`docs/VRM.md` is read-only** (CONTEXT.md), so its Status column still reads "Not started". This file is the
verification record; the matrix is updated by the lead, not by this task.

---

## 1. Result — one row per Phase 2 VRM requirement

| Req | VRM procedure (verbatim) | VRM pass criterion | What was actually run | Observed | Verdict | Evidence |
|---|---|---|---|---|---|---|
| **FR-01** | "Script right-button drags of 5 px and 30 px against the engine; read engine state from the log" | 30 px drag enters capturing state; 5 px drag does not | Operator run 1 cases A and B in the browser; plus 6 `node:test` cases and the `sub-threshold-nudge` fixture | A: armed, 211.3 px, `pending>capturing>idle`; B: not armed, 3.4 px, `pending>idle`. Node: the gate is strict — 10 px does not arm, 11 px does | **PASS** | `ENGINE-CHECK-P2.md` §FR-01 (run 1); `npm run verify` — Appendix A, the "FR-01:" lines |
| **FR-02** | "Manually right-click (≤ 10 px) and right-drag (30 px) on the testbed; observe native menu" | Menu opens for the click; suppressed for the drag | Operator run 2 cases C, D and E in the browser, after the run-1 instrument defect was fixed (P2-T10) | C 6.0 px: menu appeared; D 62.1 px: no menu; E trackpad 0.0 px: menu appeared. 6 scored, 6 pass, 0 fail, 0 invalid | **PASS** | `ENGINE-CHECK-P2.md` "Operator run 2" §FR-02; see §2 for why run 1's 7/4 is not the result |
| **FR-03** | "Replay a scripted stroke; compare logged path-point count to the browser-reported coalesced-event count" | Counts equal | Operator run 1 case F (two strokes) and run 2's fastest stroke; plus the Node count-equality check on all 9 fixtures | 175 = 175 and 230 = 230 (run 1); 216 = 216 (run 2). `getCoalescedEvents` available, so no fallback path was needed | **PASS** | `ENGINE-CHECK-P2.md` §FR-03 and run 2 "Objective evidence"; `npm run verify` — the "FR-03:" and "A-8:" lines |
| **FR-04** | "Replay scripted strokes: 100 px down + 100 px right; wavering 200 px down" | Sequences are exactly D,R and D respectively | `node tools/replay/replay.mjs` (fixtures `down-then-right` and `wavering-down`, plus 7 more) and `npm run verify` | `down-then-right` → `D,R` → `close-tab`; `wavering-down` → `D` → `scroll-to-bottom`; both `2x same` | **PASS** | Appendix B (replay table); Appendix A (12 "FR-04:" lines) |
| **FR-05** | "Draw R,L in page context and release; inspect log and page state" | No command executed; engine returns to idle | Fixture `unmatched-right-left` (status `none`) plus 5 `node:test` FR-05 cases (prefix, unarmed, pointercancel, button loss) | `R,L` under `page` resolved to no command, nothing executed, the engine ended in `idle` | **PASS** | Appendix B (`unmatched-right-left … none`); Appendix A (the "FR-05:" lines) |
| **FR-07** | "Execute D starting on body text, then D starting on a link, same session" | Scroll-to-bottom fires, then open-in-background-tab fires | Fixtures `context-page-down` and `context-link-down` — **identical sample lists**, context supplied to the engine as a value, in one run | `page` + `D` → `scroll-to-bottom`; `link` + `D` → `open-in-background-tab` | **PASS at engine level** — see §3, the DOM-derived half is Phase 3 | Appendix B (two adjacent rows); Appendix A (the "FR-07:" lines) |
| **FR-09** | "Draw D on a link, hold; then release; observe effect timing in log" | No execution while held; execution on release | `node:test` FR-09 cases against the engine, plus the harness's blanket check that **no** fixture executes before `pointerup` | Nothing executed while held; the command ran once, on release; a mid-stroke context change did not affect the stroke in flight | **PASS** | Appendix A (the "FR-09:" lines); Appendix B (all 9 fixtures carry the held-execution check) |

**7 rows executed · 7 pass · 0 fail.**

Commands run in this task, both from the project root:

```
npm run verify                  ->  exit 0   (check: 14 files checked, OK; tests 118 / pass 118 / fail 0)
node tools/replay/replay.mjs    ->  exit 0   (9 fixtures - 9 passed - 0 failed - 0 diverged)
```

---

## 2. FR-01, FR-02, FR-03 — reading the two operator runs

These three rows were verified by a human in Chrome, not by this task. The detail matters because **run 1's
headline score was wrong about FR-02**, and a reader who sees only that number would draw the wrong conclusion.

### 2.1 Run 1 (2026-09-19T15:57Z) scored 7 pass / 4 fail. That split is not the result.

`ENGINE-CHECK-P2.md` analysed run 1 against the raw `engineLog` and found that **the engine passed every case it
was actually asked**; all four failures were instrument or procedure artifacts:

1. **Case C, first attempt (8.7 px), scored FAIL.** The engine logged `suppressed=false` and the browser
   confirmed `defaultPrevented=false` — the engine did not interfere. The operator nonetheless reported no menu;
   the re-run at 8.1 px produced the menu and passed. Most likely an observation slip.
2. **Case C's retry evidence was mis-attributed — the instrument defect.** That passing record carried
   `enginePreventedDefault: true, gateDistancePx: 6, contextMenuEvents: 3`, while the engine log showed the
   6.04 px decision as `suppressed=false`; and one case cannot legitimately own three contextmenu events. The
   page was not scoping its contextmenu counters per case, so evidence from earlier cases leaked into later
   records. **Any FR-02 evidence that build exported was untrustworthy.**
3. **Case E, three FAILs — the case was not executed as designed.** The recorded "drifts" were 67.3, 122.3 and
   83.3 px. Suppressing the menu at those distances is *correct*; the case scored them FAIL only because it
   expects a menu to survive.
4. **Case E ran on a mouse.** `inputDevice` was `mouse` for all six cases, so the trackpad drift-at-press
   question that case E exists to answer was never asked.

What run 1 *did* close: **FR-01** (cases A and B) and **FR-03** (case F: 175 = 175 and 230 = 230, with
`getCoalescedEvents` available). Neither needed re-running. Run 1 also produced the decisive engine-level FR-02
evidence: **21 of 21 contextmenu decisions obeyed the 10 px gate**, cleanly separated — every decision from
0.00 to 8.67 px kept the menu, every decision from 11.33 to 512.71 px suppressed it. There is no threshold bug.

**Benign artifact, recorded so it is not misread later:** every stroke logs exactly two `coalesced-fallback`
entries with reason `empty-list`, both on `pointerdown`. Chrome returns an empty coalesced list on the initial
press and the engine correctly falls back to the raw event. Expected behaviour, not a defect.

### 2.2 The correction, and run 2 (2026-09-19T16:31Z) — the result of record for FR-02

Task **P2-T10** fixed the instrument (evidence is now scoped to a single press, and a record that disagrees with
the engine log is stamped `INVALID` rather than pass or fail) and redesigned case E to refuse any device but the
trackpad. **The engine was not touched**, which is why FR-01 and FR-03 did not need re-verification.

Run 2, payload v2.0.0: **6 scored, 6 pass, 0 fail, 0 hazard, 0 invalid.** Every record reports
`agreement.consistent: true` with an empty `problems` list, `engineLoggedInWindow: 1`, disjoint
`windowStartSeq`/`windowEndSeq` ranges, and `unattributedContextMenuEvents: 0`. The exact run-1 defect is gone:
the 6.0 px click now reads `enginePreventedDefault: false, gateDistancePx: 6`, matching engine log seq 186
(`suppressed=false`). **FR-02 evidence is trustworthy from run 2 onward**, and case E ran on a **trackpad**.

Against the VRM pass criterion — "Menu opens for the click; suppressed for the drag" — both halves are now
evidenced by a human in a real browser (C 6.0 px, menu appeared; D 62.1 px, no menu; E trackpad 0.0 px, menu
appeared). **FR-02 passes.**

**Stated limit of that pass:** case E ran **one** trial, at 0.0 px drift. It satisfies the VRM row; it does not
characterise how often a natural trackpad right-click drifts past the gate. That is the dead-band finding
carried to Phase 4 (§5).

### 2.3 Fidelity note on the FR-02 procedure

FR-02's VRM procedure says "on the testbed". The testbed is **FR-08 / Phase 3 and does not exist yet**, so the
manual check ran on `tools/engine-check/index.html`, which imports the same `src/engine/` modules and injects
its own pad element. The behaviour under test — the engine's `preventDefault` decision and whether a native menu
actually appears — is identical; only the host page differs. Recorded as a substitution, not hidden.

---

## 3. FR-07 — the Phase 2 / Phase 3 split, restated

FR-07's VRM procedure is "Execute D starting on body text, then D starting on a link, same session". The words
*"starting on body text"* and *"on a link"* require **context resolution from the DOM at press time — which is
FR-06, scheduled for Phase 3**.

Per the lead ruling in `docs/pipeline/CONTEXT.md`, FR-07 is split:

- **Verified here (Phase 2) — engine level, context supplied explicitly.** The context is passed to the engine
  as a plain value and never read from the DOM. Fixtures `context-page-down` and `context-link-down` have
  **identical sample lists by construction**, so the only difference between the two runs is the context:
  `page` + `D` → `scroll-to-bottom`, `link` + `D` → `open-in-background-tab`, in one run, both `2x same`. The
  unit tests add that a sequence is matched only against the active context's trie, that the contexts hold
  independent vocabularies, that an unknown context matches nothing, and that inserting into one context does
  not alter another. **This half passes.**
- **Deferred to Phase 3 — the DOM-derived half.** That "D on body text, then D on a link" resolves to `page`
  and `link` *from a real press on a real page* is re-verified in Phase 3 together with FR-06. **FR-06 is not
  built now.**

So FR-07 is **not fully discharged by this run**: the matching logic is proven, the context *source* is not.
Phase 2's exit is not blocked by this — the split is a deliberate ruling, not a gap discovered here — but FR-07
must be re-entered in Phase 3's verification run.

---

## 4. Phase 2 exit criteria

`docs/PLAN.md` §Phase 2: *"A stroke reliably fires commands at speed on the chosen trigger, on a trackpad; all
Phase 2 VRM rows pass; lo-fi walkthrough completed without protocol contradictions."*

### (a) A stroke reliably fires commands at speed, on a trackpad — **PARTIALLY MET**

The operator's subjective report, verbatim from `ENGINE-CHECK-P2.md`: *"medium stroke feels reliable and I am
not sure about others but mouse seems more comfortable to me."*

Medium-speed strokes are reported reliable. **Fast and slow extremes are not confirmed** — the operator did not
feel able to judge them, and no case was designed to isolate speed. Objective evidence does support speed
*within the range actually exercised*: case A covered 145.6 px in 530.7 ms, case F 220.7 px in 628.7 ms, case D
62.1 px in 811.5 ms, all armed, tokenised and returned to idle correctly, with 216 logged = 216 browser-reported
samples on the fastest of them. No sample loss at the speeds tested. What is missing is the deliberate
fast-stroke extreme, not evidence of a problem. Note also that only **case E** ran on a trackpad; the other five
cases ran on a mouse.

**Do not record this criterion as fully satisfied.**

### (b) All Phase 2 VRM rows pass — **MET**

7 of 7 rows pass (§1): FR-01, FR-02 and FR-03 in-browser across the two operator runs; FR-04, FR-05, FR-07 and
FR-09 from `npm run verify` (118/118) and `node tools/replay/replay.mjs` (9/9, 0 diverged), both exit 0, output
in the appendices. FR-07 passes **as split in §3** — engine level now, DOM-derived half in Phase 3.

### (c) Lo-fi walkthrough completed without protocol contradictions — **NOT YET MET**

`docs/design/WALKTHROUGH.md` §5 "Outcome record" is blank and carries the standing note **"Status: NOT YET
PERFORMED. This section is filled in by the human who runs the walkthrough, at the time they run it. Do not
pre-fill it."** Date performed, performer, the steps 0–12 tick, §5.1 Findings and the §5.2 outcome line are all
empty. The walkthrough document is written and ready; the walk itself has not happened.

This criterion is met only when steps 0–12 are all ticked and §4's contradiction checklist contains no
unresolved "no" or "unclear". **A human must walk it.** It cannot be discharged by this task or by any test run.

### Overall

**Phase 2 exit is not yet met.** One criterion met (b), one partially met (a), one outstanding (c). The blocking
item is the human lo-fi walkthrough; criterion (a) needs either a deliberate fast/slow-stroke session or an
explicit decision to carry the residual risk into Phase 4's pilot.

---

## 5. Carried to later phases

1. **The 10–34 px dead band → Phase 4 threshold tuning.** Pooling every press the engine logged across both
   operator sessions, 9 of 32 (28%) landed between 10 px and 34 px: armed and suppressed the user's context
   menu, but below the token threshold, so **none could ever have produced a command** (observed: 10.7, 11.3,
   11.3, 11.6, 15.3, 18.7, 21.1, 22.1, 23.4 px). The user loses the menu and gains nothing, silently. Those 32
   presses were deliberate test gestures, so 28% is **not** an incidence rate for real use — what it establishes
   is that the band is easy to land in and that its failure is silent. **Nothing changes now:** FR-01/FR-02 fix
   the 10 px gate and A-1 makes thresholds tunable **in the pilot**, not by fiat mid-phase. Options for Phase 4
   to weigh, not to pre-judge: raise the arm gate toward the token threshold; require a token before suppressing
   rather than mere distance; or restore the menu on a release that produced no token. (Source:
   `ENGINE-CHECK-P2.md` "The dead band".)
2. **The study-device decision → the student's call, before the Phase 4 pilot.** The operator finds the mouse
   more comfortable than the trackpad. This is n=1 and the operator is the developer, not a participant, so it
   is weak evidence — but `DECISIONS.md` Phase 1 Q1's device half is still open (the study runs on one device,
   undecided) and the project's framing treats the trackpad trigger as a top risk. Device and thresholds are
   settled together in Phase 4. NFR-08 is unaffected either way: the suite must pass on **both** mouse and
   trackpad.
3. **The FR-06 half of FR-07 → Phase 3.** Context resolved from the DOM at press time, re-verified with FR-06 as
   described in §3. Do not build FR-06 now.

---

## Appendix A — `npm run verify`, verbatim

Run from the project root, 2026-09-19T17:09Z, Node v24.15.0. **Exit code 0.**

```
> prism@0.1.0 verify
> npm run check && npm test


> prism@0.1.0 check
> node tools/check-syntax.mjs

check: 14 files checked
check: OK

> prism@0.1.0 test
> node --test "tests/**/*.test.js"

✔ engine is constructible under Node from an injected DOM surface (1.4943ms)
✔ createEngine requires an injected target rather than reaching for globals (0.2829ms)
✔ createEngine rejects an empty context and a non-function command handler (0.103ms)
✔ engine and controller sources touch no DOM global (0.3695ms)
✔ attach wires the five listeners and detach removes them (0.2226ms)
✔ FR-01: a 30 px right-drag puts the engine in the capturing state (0.9422ms)
✔ FR-01: a 5 px right-drag never arms (0.2548ms)
✔ FR-01: the gate is strict — 10 px does not arm, 11 px does (0.1763ms)
✔ FR-01: only the secondary button arms — a left-button drag is ignored (0.1313ms)
✔ FR-01: the gate is measured from the press point and is configurable (0.239ms)
✔ FR-01: state transitions are logged idle -> pending -> capturing -> idle (0.5706ms)
✔ FR-02: a <= 10 px right-click lets the native menu through (0.1603ms)
✔ FR-02: a 30 px right-drag suppresses the menu that follows the release (0.1211ms)
✔ FR-02: a menu raised while the drag is still held is suppressed too (0.1119ms)
✔ FR-02: suppression does not leak into the next right-click (0.1115ms)
✔ FR-02: a menu with no preceding press at all is never suppressed (0.0416ms)
✔ FR-02: drift during a press that stays inside the gate keeps the menu (0.1015ms)
✔ FR-03: every coalesced sample of every event is captured, in order (0.6061ms)
✔ FR-03: the logged path-point count equals the reported coalesced count (0.1444ms)
✔ FR-03: the coalesced list is used instead of the raw event, never both (0.1031ms)
✔ A-8: a source without getCoalescedEvents falls back to the raw event and logs it (0.0957ms)
✔ A-8: an empty coalesced list falls back without claiming the API is missing (0.0945ms)
✔ A-8: a getCoalescedEvents that throws is survived and logged (0.0925ms)
✔ FR-03: a fast sparse stroke arms on the sample that crosses the gate (0.0806ms)
✔ FR-09: nothing executes while the button is held; the command runs on release (0.1137ms)
✔ FR-09: a two-token stroke executes its command once, on release (0.1339ms)
✔ FR-09/FR-07: the same stroke resolves against the context it started in (0.1444ms)
✔ FR-09: a context change mid-stroke does not affect the stroke in flight (0.0875ms)
✔ FR-09: a throwing command handler is logged and still returns the engine to idle (0.4329ms)
✔ FR-05: releasing on R,L in page context executes nothing and returns to idle (0.1434ms)
✔ FR-05: releasing on a prefix that carries no command executes nothing (0.0969ms)
✔ FR-05: an unarmed release never reaches the trie (0.0538ms)
✔ FR-05: pointercancel abandons the stroke without executing anything (0.1189ms)
✔ FR-05: losing the button mid-stroke abandons it without executing anything (0.0879ms)
✔ detach and reset both return a stroke in flight to idle (0.1759ms)
✔ a second press is ignored while one is already being tracked (0.0694ms)
✔ log entries are frozen, sequenced, and keep reserved fields intact (0.1601ms)
✔ the engine log tells the whole story of one matched stroke (0.1346ms)
✔ every fixture in tools/replay/fixtures loads and validates (0.5723ms)
✔ the required strokes are all covered by a fixture (0.0784ms)
✔ replay armed-below-token-threshold produces its expected tokens and command (1.376ms)
✔ replay context-link-down produces its expected tokens and command (0.5922ms)
✔ replay context-page-down produces its expected tokens and command (0.1813ms)
✔ replay down-then-right produces its expected tokens and command (0.1591ms)
✔ replay fast-sparse-down-right produces its expected tokens and command (0.1463ms)
✔ replay straight-down produces its expected tokens and command (0.1811ms)
✔ replay sub-threshold-nudge produces its expected tokens and command (0.1079ms)
✔ replay unmatched-right-left produces its expected tokens and command (0.1678ms)
✔ replay wavering-down produces its expected tokens and command (0.1344ms)
✔ FR-04: 100 px down then 100 px right tokenizes to exactly D,R (0.2516ms)
✔ FR-04: a wavering 200 px downward stroke tokenizes to exactly D (0.1412ms)
✔ FR-01/FR-04: a sub-threshold nudge never arms and emits no token (0.0695ms)
✔ FR-04: a fast stroke with only four samples still yields D,R (0.0903ms)
✔ FR-05: R,L in the page context executes nothing and returns to idle (0.0977ms)
✔ FR-07: the same D stroke resolves differently under page and link (0.1421ms)
✔ FR-09: no fixture executes a command while the button is held (0.3035ms)
✔ NFR-10: replaying the identical fixture set twice is byte-identical (2.1573ms)
✔ NFR-10: every pass of a fixture serialises identically (0.5744ms)
✔ the run summary reports every fixture as passing (0.5677ms)
✔ a fixture with the wrong expectation is reported as a mismatch (0.3234ms)
✔ parseFixture rejects malformed fixtures (0.3655ms)
✔ the harness replays through the real engine modules (0.2549ms)
✔ package.json parses as JSON (0.8128ms)
✔ package.json declares zero dependencies and zero devDependencies (0.868ms)
✔ package.json is a private ES module project (0.1755ms)
✔ package.json exposes the verification scripts (0.2157ms)
✔ no dependencies are installed (node_modules absent) (0.1162ms)
✔ Phase 1 scaffold files and folders exist (0.2792ms)
✔ Phase 3 testbed does not exist yet (Phase 2 builds src/engine/ only) (0.0913ms)
✔ FR-04: 100 px down then 100 px right yields exactly D,R (dense samples) (1.0841ms)
✔ FR-04: 100 px down then 100 px right yields exactly D,R (coarse samples) (0.0905ms)
✔ FR-04: a wavering 200 px down stroke yields exactly D (0.1554ms)
✔ FR-04: a 20 px stroke emits no token (0.1255ms)
✔ FR-04: displacement must exceed the threshold, not merely reach it (0.0959ms)
✔ displacement is measured from the anchor, not from the stroke origin (0.0658ms)
✔ FR-04: snaps to the nearest of U, D, L, R (0.1148ms)
✔ FR-04: exact 45-degree diagonals resolve to the vertical axis (documented rule) (0.0649ms)
✔ FR-04: a near-diagonal resolves to its dominant axis (0.0699ms)
✔ a long diagonal drag produces a single token, not one per axis (0.1203ms)
✔ FR-04: never emits a token equal to the immediately preceding token (0.1649ms)
✔ a direction may recur once a different token intervenes (0.0918ms)
✔ a four-token box stroke keeps every distinct turn (0.0826ms)
✔ A-1: the threshold defaults to 34 px and is exposed, not hidden in a literal (0.16ms)
✔ A-1: the threshold is tunable through the factory (0.108ms)
✔ A-1: a non-positive or non-finite threshold is rejected (0.3067ms)
✔ getSequence returns a copy; mutating it cannot corrupt tokenizer state (0.0551ms)
✔ reset clears the sequence and the anchor (0.0729ms)
✔ samples are copied, so later mutation of the caller object is ignored (0.0392ms)
✔ malformed samples are rejected (0.0907ms)
✔ NFR-10: feeding the same samples twice yields identical output (0.139ms)
✔ NFR-10: a reused tokenizer replays identically after reset (0.0896ms)
✔ NFR-10: two tokenizers are independent (0.0505ms)
✔ tokenizer.js references no DOM or browser globals (0.2592ms)
✔ tokenizer.js imports nothing outside node: or relative paths (0.1814ms)
✔ FR-07: D resolves to a different command in page than in link (0.6876ms)
✔ FR-07: a sequence is matched only against the active context trie (0.4587ms)
✔ FR-07: the contexts hold independent vocabularies (0.23ms)
✔ FR-07: an unknown context matches nothing and reaches nothing (0.1687ms)
✔ FR-07: inserting into one context does not alter another (0.1612ms)
✔ D,R resolves while D alone stays a valid prefix with R still reachable (0.2004ms)
✔ FR-05: R,L returns no match (0.0931ms)
✔ FR-05: a strict prefix is never reported as a match (0.0883ms)
✔ FR-05: the empty sequence is a prefix, never a match (0.0866ms)
✔ lookup overshooting a complete gesture returns no match (0.1727ms)
✔ lookup echoes the queried context and a copy of the tokens (0.6367ms)
✔ reachableFrom(page, []) lists every page command with correct paths (0.1216ms)
✔ reachableFrom(page, [D]) prunes to the D subtree (0.0813ms)
✔ reachableFrom prunes further at each token and empties at a leaf (0.065ms)
✔ reachableFrom returns fresh arrays that cannot corrupt the trie (0.0505ms)
✔ reachableFrom defaults to the empty prefix (0.0379ms)
✔ insert binds deeper sequences through non-terminal nodes (0.0309ms)
✔ insert is idempotent for an identical mapping and rejects a rebind (0.2612ms)
✔ insert rejects malformed contexts, sequences and commands (0.1405ms)
✔ insert does not alias the caller token array (0.0365ms)
✔ the Phase 2 fixture is exactly page D / D,R / U,R plus link D (0.0805ms)
✔ each createPhase2Trie call is independent (NFR-10) (0.0392ms)
✔ repeated queries are deterministic and side-effect free (NFR-10) (0.0807ms)
✔ trie.js touches no DOM, no browser globals and imports nothing (0.2822ms)
ℹ tests 118
ℹ suites 0
ℹ pass 118
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 80.8923
```

## Appendix B — `node tools/replay/replay.mjs`, verbatim

Run from the project root, 2026-09-19T17:09Z. **Exit code 0.**

```
PRISM stroke replay - 9 fixtures - token threshold 34 px - arm gate 10 px - 2 passes each

RESULT  FIXTURE                      CONTEXT  TOKENS  COMMAND                 STATUS   REPLAY
PASS    armed-below-token-threshold  page     -       -                       prefix   2x same
PASS    context-link-down            link     D       open-in-background-tab  exact    2x same
PASS    context-page-down            page     D       scroll-to-bottom        exact    2x same
PASS    down-then-right              page     D,R     close-tab               exact    2x same
PASS    fast-sparse-down-right       page     D,R     close-tab               exact    2x same
PASS    straight-down                page     D       scroll-to-bottom        exact    2x same
PASS    sub-threshold-nudge          page     -       -                       unarmed  2x same
PASS    unmatched-right-left         page     R,L     -                       none     2x same
PASS    wavering-down                page     D       scroll-to-bottom        exact    2x same

replay: 9 fixtures - 9 passed - 0 failed - 0 diverged
replay: OK
```

Per `tools/replay/README.md`, every fixture additionally carries the checks that no command runs before the
button is released (FR-09), that at most one command runs per release, that the engine ends in `idle` (FR-05),
and that the captured path-point count equals the replayed sample count (FR-03, Node side).

---

## Appendix C — fidelity notes: what this run does **not** establish

- **FR-02 ran on `tools/engine-check/index.html`, not the testbed** (Phase 3), which does not exist yet. Same
  engine modules, different host page — see §2.3.
- **FR-05's "page state" was not inspected**, because under Node there is no page. The Node-equivalent evidence
  is that the injected command handler was never invoked and the engine returned to `idle`. The page-state half
  becomes checkable in Phase 3 with the testbed.
- **FR-07's DOM-derived half is Phase 3** (§3).
- **Speed was not isolated.** No case in either operator run was designed to drive a deliberate fast or slow
  stroke; §4(a) rests on the speeds that happened to be exercised plus one subjective report.
- **Trackpad coverage is one case, one trial** (case E, run 2). NFR-08's full mouse + trackpad matrix is Phase 4.
- **No browser check was re-run in this task.** The FR-01, FR-02 and FR-03 verdicts above are citations of
  `ENGINE-CHECK-P2.md`, not new observations.
