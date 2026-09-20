# Phase 4 VRM verification run

**Executed:** 2026-09-19 · **Machine:** Windows 11 (10.0.26200), Node **v24.15.0**, npm 11.14.0 ·
**Repo state:** Phase 4 testbed (guide, pruner, instrument, questionnaires, ordering) on the Phase 2
engine · **567 tests**, `node_modules` absent · **Task:** P4-T7.

**Scope.** The eleven VRM rows `docs/PLAN.md` schedules for Phase 4: **FR-10, FR-11, FR-12, FR-18,
FR-20, NFR-01, NFR-02, NFR-06, NFR-07, NFR-08, NFR-10**. Each is recorded with its VRM procedure
verbatim, what was actually run, what was observed, a verdict and the evidence. Every command quoted
in this file was run on this machine at the date above and its output is pasted, not paraphrased.

**`docs/VRM.md` is read-only** (CONTEXT.md), so its Status column still reads "Not started". This
file is the verification record; the matrix is updated by the lead, not by this task.

**Two sibling records carry evidence this file cites rather than re-derives:**

| Rows | Record | Task |
|---|---|---|
| NFR-06, NFR-07 | `docs/pipeline/AUDIT-P4.md` | P4-T4 |
| NFR-08, NFR-10 | `docs/pipeline/COMPATIBILITY-P4.md` | P4-T6 |

Where this run's re-execution disagrees with those files, the disagreement is named (§4.1 — the three
contrast findings of `AUDIT-P4.md` §1.1 have since been remediated and the checker now reports 0 FAIL).

---

## 0. Headline — eleven rows

| Req | Priority | Verdict |
|---|---|---|
| **FR-10** | Must | **AWAITING OPERATOR** — dwell logic passes in the harness both ways; no human has ever seen the guide in a browser |
| **FR-11** | Must | **AWAITING OPERATOR** — the link bloom is exactly the 4 link commands in the harness; the rendered page is unwitnessed |
| **FR-12** | Must | **AWAITING OPERATOR** — page after `D` keeps exactly 2 entries in the harness; the rendered prune is unwitnessed |
| **FR-18** | Should | **AWAITING OPERATOR** — 6 unweighted scales stored with participant, condition and run ordinal (1 then 2); "displays" and "submitting" are a browser |
| **FR-20** | Should | **PASS** — four distinct orders forming a 4 × 4 Williams-balanced square, digit-for-digit the protocol §5 table |
| **NFR-01** | Must | **PASS (harness) — real-browser measurement outstanding under NFR-08.** p95 **0.033 ms** over 100 emissions against a 50 ms budget. **Node + DOM-shim, JS cost only; browser layout and paint excluded** (§3) |
| **NFR-02** | Must | **PASS (harness) — real-browser measurement outstanding under NFR-08.** 50/50 executions inside 100 ms (max **0.214 ms**), mean per-event **0.003 ms** against 8 ms. **Same exclusion** (§3) |
| **NFR-06** | Must | **AWAITING OPERATOR** — 0 mechanical AA failures after remediation (302 PASS · 25 WARN · 0 FAIL), but the row's *manual* keyboard pass and every criterion in `AUDIT-P4.md` §3.1 remain unperformed |
| **NFR-07** | Must | **AWAITING OPERATOR** — 0 network attempts, 0 PII fields, 9/9 consent bypasses blocked; the DevTools capture the row's procedure names is still owed |
| **NFR-08** | Must | **NOT MET. 0 of 12 combinations executed, 0 passing.** 6 BLOCKED (no macOS), 2 need Firefox installed, 4 await an operator (§6) |
| **NFR-10** | Must | **PASS on the replay half** (200 recognitions, 0 divergent, twice, byte-identical) · **AWAITING OPERATOR** on "a full **pilot** session's log" — the pilot has not happened |

**0 rows failed. 1 row is not met. 6 await an operator. 2 pass in the harness only. 1 passes outright
(FR-20). 1 passes half its procedure (NFR-10).**

The study-readiness gate is §8, and its answer is **no**.

---

## 1. What ran, and on what

| Instrument | What it is | Used for |
|---|---|---|
| `npm run verify` | `check-syntax` + the whole `node:test` suite | the gate; every row's regression evidence |
| `npm run coverage` | Node's own coverage over `src/engine/**` | NFR-09 carry-in (§8) |
| `node --test tests/instrumentation.test.js` | the always-on latency instrument driving the **real** renderer, pruner, trigger controller, tokenizer and trie | **NFR-01, NFR-02** |
| `node tools/audit/a11y.mjs` | the zero-dependency contrast / focus / label checker | **NFR-06** |
| `node tools/audit/privacy.mjs` | a whole scripted session with nine egress APIs trapped | **NFR-07** |
| `node tools/replay/replay.mjs` | 200 fixtures × 2 passes on a fresh engine | **NFR-10** |
| `node tools/replay/replay.mjs --audit` | `validateTrialRecord` over every record of both session exports | **NFR-10** |
| `node --input-type=module -e …` against `src/testbed/ordering.js` and `commands.js` | the arrays the panel and the guide actually administer | **FR-20, FR-11, FR-12** |

**No browser was opened in this task.** Nothing below is a browser observation. The only browser
evidence anywhere in this project is `ENGINE-CHECK-P2.md` (Chrome 153 / Windows 11, FR-01/02/03) and
the two P-05 operator session exports, which were drawn in conditions **A** and **C** only — so **no
stroke has ever been drawn in this project while a guide was on screen.**

---

## 2. Result — one row per Phase 4 VRM requirement

| Req | VRM procedure (verbatim) | VRM pass criterion | What was actually run | Observed | Verdict | Evidence |
|---|---|---|---|---|---|---|
| **FR-10** | "Hold still 300 ms mid-capture; separately complete a stroke in < 250 ms" | Guide shows in the first case, never in the second | `node --test tests/guide.test.js` — 26 cases against `guide.js` on a DOM shim with a fake clock, including the threshold in both directions and the 5 px restart rule | 26/26 pass: **249 ms draws nothing, 250 ms draws the guide**, a sub-250 ms stroke never does; 4 px movement leaves the dwell running, 6 px restarts it; a guide-off condition creates **0 elements** for any dwell (FR-13) | **AWAITING OPERATOR** — the dwell logic is proved; "the guide shows" is a rendered claim and **no human has ever seen this guide** | §5.1; `tests/guide.test.js`; Appendix A |
| **FR-11** | "Open guide at stroke start on a link; enumerate rendered entries" | Exactly the 4 link commands with paths D, U, L, R | `tests/guide.test.js` "FR-11 acceptance: a link bloom is exactly the 4 link commands, paths D, U, L, R" and "the guide renders what the trie returns and recomputes nothing"; plus `trie.reachableFrom('link', [])` printed directly | `D open-in-background-tab · U open-in-new-window · L copy-link · R bookmark-link` — **4 entries, nothing from page/image/selection**; the renderer paints exactly what the trie returned | **AWAITING OPERATOR** — "enumerate rendered entries" means a rendered layer | §5.2; Appendix B |
| **FR-12** | "Open guide in page context; emit D; enumerate rendered entries" | Exactly 2 entries remain (Scroll to bottom; Close tab via R) | `node --test tests/guide-prune.test.js` — 25 cases; plus `trie.reachableFrom('page', ['D'])` printed directly | **Exactly 2 entries: `release now → scroll-to-bottom` and `R → close-tab`.** The other four are **removed outright**, not greyed or faded; survivors keep their label and lose the consumed token; the guide does **not** re-anchor | **AWAITING OPERATOR** — same reason as FR-11 | §5.2; Appendix B |
| **FR-18** | "Complete a condition block; fill the 6 scales; repeat the same condition's block and fill them again; inspect both stored records" | 6 values stored per administration, tagged with participant, condition and run ordinal; first run 1, repeat 2 | `node --test tests/questionnaires.test.js` (19) and `tests/logger.test.js` (26), including the repeated-block case | RTLX is **six unweighted scales in NASA order**; a stored record is 6 values + participant + condition; the repeat produces a **second** record with `runOrdinal` **1 then 2**, surviving the FR-19 export; RTLX is **refused until a block has actually completed**; nothing is recorded before consent | **AWAITING OPERATOR** — "fill the 6 scales" is a person at a form | §5.3 |
| **FR-20** | "Enter indices 1–4; record the four block orders" | Four distinct orders forming a 4 × 4 Latin square | `blockOrderFor(1…4)` and `isLatinSquare()` on the **same frozen array the panel administers** (`tests/ordering.test.js`: "there is one square in the testbed, not two"), checked cell by cell against STUDY-PROTOCOL §5 | `1 → A B D C` · `2 → B C A D` · `3 → C D B A` · `4 → D A C B`; `isLatinSquare = true`; Williams-balanced (each ordered pair adjacent exactly once); `O = ((P−1) mod 4) + 1` for all 16 participants; indices outside 1–4 refused | **PASS** — the criterion is a property of the orders, and the orders are module-level | Appendix B; §5.4 |
| **NFR-01** | "Instrument token-emission and render timestamps; run 100 scripted emissions; compute distribution" | 95th percentile ≤ 50 ms | `node --test tests/instrumentation.test.js` — the real pruner + renderer driven 100 times | `n=100 min=0.003 p50=0.007 **p95=0.033** p99=0.062 max=0.341 mean=0.014 budget=50 ms over=0` — **1 515× inside budget**; per-token layout (cache defeated) p95 **0.019 ms** | **PASS (harness) — real-browser measurement outstanding under NFR-08.** **Node + DOM shim: JS cost only. Browser layout, style recalc and paint are excluded.** This shows our code is not the bottleneck; it is **not** end-to-end latency | §3; Appendix A |
| **NFR-02** | "Instrument 50 scripted gestures; compute release-to-execution and per-event means" | All executions ≤ 100 ms; mean per-event ≤ 8 ms | The same file: 50 scripted gestures through the real trigger controller, tokenizer, trie and engine | execution `n=50 min=0.002 mean=0.013 p95=0.029 **max=0.214** budget=100 ms over=0`; per event `n=1300 mean=**0.003** p95=0.007 max=0.374 worst-stroke mean=0.035 budget=8 ms` | **PASS (harness) — real-browser measurement outstanding under NFR-08.** **Same exclusion: JS cost only, no layout, no paint, no compositor** | §3; Appendix A |
| **NFR-06** | "Run axe-core (or equivalent) scan; manual keyboard-operability pass over all experimenter controls" | 0 AA contrast/focus violations; 100 % of controls keyboard-operable | `node tools/audit/a11y.mjs`, **re-run in this task** over 606 elements, 152 CSS rules, 2 viewports, 17 forced state variants, with the real RTLX, SUS and guide layers spliced in | **120 contrast pairs · 86 focusable controls · 302 PASS · 25 WARN · 0 FAIL**, exit 0. All 18 experimenter controls focusable with an authored measured ring; 92 name/label checks pass; 0 `outline: none` anywhere. **The three contrast failures of `AUDIT-P4.md` §1.1 have been remediated** (§4.1) | **AWAITING OPERATOR** — the checker is **not axe-core**, the row's *manual* keyboard pass has not been performed, and `AUDIT-P4.md` §3.1 lists 13 AA criteria nothing here can decide | `AUDIT-P4.md` §1, §3.1; §4; Appendix A |
| **NFR-07** | "Full session with DevTools network capture; schema review of exported JSON; attempt to start without consent" | 0 network requests carry study data; 0 PII fields; start blocked before consent | `node tools/audit/privacy.mjs`, **re-run in this task**: a scripted 104-stroke, 4-block session with `fetch`, `XHR`, `sendBeacon`, `WebSocket` and 5 more replaced by throwing traps | **0 network attempts · 0 PII fields (61 reviewed) · 0 consent bypasses (9 of 9 blocked) · 0 static findings over 20 files**, exit 0 | **AWAITING OPERATOR** — every clause testable without a browser holds, but **the row's procedure says "DevTools network capture"** and only the study machine can produce one | `AUDIT-P4.md` §2, §3.2; §4.2; Appendix A |
| **NFR-08** | *(amended 2026-09-19, task P4-T14)* "Execute the 21-item testbed acceptance checklist — FR-01…FR-20 **and FR-24** — once per browser/OS/input combination" | 100 % pass in all 6 combinations, mouse and trackpad | **Nothing.** No browser was opened in this task and none in P4-T6 | **0 of 12 combinations executed. 0 passing.** 6 BLOCKED — no macOS exists in this project; 2 need Firefox installed; 4 are ready and merely await a human | **NOT MET** | `COMPATIBILITY-P4.md` §3; §6 |
| **NFR-10** | "Replay 200 recorded recognitions; audit a full pilot session's log" | 0 divergent outcomes; 0 incomplete trial records | `node tools/replay/replay.mjs` (×2) and `--audit`, **both re-run in this task** | `200 fixtures - 200 passed - 0 failed - **0 diverged**`, every row `2x same`, two whole runs byte-identical; audit: `2 session(s) - 28 trial records - **0 incomplete**` | **PASS on the replay half · AWAITING OPERATOR on the pilot half** — the audited sessions are **operator** sessions (conditions A and C, 0 questionnaire records, `guideOnsetAt` null on all 28). **The pilot has not happened** | `COMPATIBILITY-P4.md` §1, §2; §7; Appendix A |

### 2.1 Why six rows cannot be passed here

Each quotes an act only a human at a real browser can perform, or names an instrument this project
does not have:

- **FR-10** "the guide shows", **FR-11 / FR-12** "enumerate **rendered** entries" — the guide has
  never been painted by a browser. It has been laid out by `guide.js` against a counting DOM shim,
  which proves the geometry and the entry set and proves nothing about pixels.
- **FR-18** "fill the 6 scales" — a participant at a form.
- **NFR-06** "axe-core (or equivalent)" plus a **manual** keyboard pass — the checker is explicitly
  not axe-core (`AUDIT-P4.md` §0) and no manual pass has been run.
- **NFR-07** "DevTools network capture" — a browser artefact.
- **NFR-10** "a full **pilot** session's log" — there is no pilot session.

`docs/protocol/PILOT-GUIDE.md` is the run that closes all six, and is the deliverable this record is
paired with.

---

## 3. NFR-01 and NFR-02 — what the numbers are, and what they are not

**Read this before quoting either number.** It is stated here and in the rows themselves because a
p95 of 0.033 ms against a 50 ms budget is the kind of number that gets repeated without its caveat.

**What was measured.** `tests/instrumentation.test.js` drives the **real** modules — `guide.js`,
`guide-prune.js`, `trigger-controller.js`, `tokenizer.js`, `trie.js`, `engine.js` — under **Node**,
against a **DOM shim**: plain objects that record `createElement`, children and inline styles.
Nothing simulates a latency and nothing is stubbed out to look fast. The clock is
`performance.now()`.

**What was therefore excluded — all of it on the browser's side of the boundary:**

| Excluded | Why it matters |
|---|---|
| Style recalculation | 6 plates, 6 stems, a trail and a chip enter the document at once on bloom |
| Layout / reflow | the shim has no box model; a real plate's `max-width: 200px` wrap costs real time |
| Paint and compositing | `box-shadow` on 6 plates over arbitrary page content is a raster cost |
| Frame scheduling | the browser may not paint until the next frame — up to ~16.7 ms at 60 Hz, more under load |
| Real pointer-event delivery, coalescing and input latency | the harness calls the handler directly |
| The display's own latency | not software at all |

**What the numbers therefore mean.** NFR-01's real budget is 50 ms and our JS spends **0.033 ms** of
it at the 95th percentile; NFR-02's is 100 ms and our worst execution spends **0.214 ms**. The honest
claim is: **our code is not the bottleneck, and there is roughly three orders of magnitude of
headroom for everything the browser adds.** The claim that is *not* supported is "the guide updates
within 50 ms of a token in Chrome" — nothing here measured Chrome.

**Where the real measurement lives.** In **NFR-08**, whose checklist runs in real browsers on real
input devices, and in the pilot, where the instrument is always-on and writes to the same structured
log the session exports (`instrumentation.js` has no `enabled` flag by design). The pilot's exported
sessions are the first end-to-end latency data this project will have. Until then both rows read
**PASS (harness)**, never **PASS**.

One further caveat, recorded rather than buried: the VRM procedure for NFR-01 says "100 scripted
emissions" and for NFR-02 "50 scripted gestures". Those counts were honoured exactly
(`GUIDE_UPDATE_SAMPLE_TARGET = 100`, `GESTURE_SAMPLE_TARGET = 50`). They are **scripted** strokes
written for the harness, not participant strokes.

---

## 4. NFR-06 and NFR-07 — citing `AUDIT-P4.md`, and one change since

`docs/pipeline/AUDIT-P4.md` is the record for both rows and is not re-derived here. Both tools were
**re-run in this task** to confirm the record still holds against the current tree; §4.1 is the one
place the re-run and the record differ.

### 4.1 The three contrast failures of `AUDIT-P4.md` §1.1 are fixed

`AUDIT-P4.md` §1.1 named three AA contrast failures and exited 1: `--rule #8d96a3` at **2.99:1** on
three form controls (A-1), and two 12 px `#8a7a5e` figure labels at **3.97:1** and **4.18:1**
(A-2, A-3). Its own remediation advice was followed by a later task, and the current tree carries:

```
src/testbed/testbed.css:28   --rule: #848d9a;        /*  3.36:1 on --surface, used for figure frames */
src/testbed/index.html:1326  fill="#7a6a4e"
src/testbed/index.html:1352  fill="#7a6a4e"
```

The checker now reports:

```
SUMMARY: 120 contrast pairs, 86 focusable controls, 302 PASS · 25 WARN · 0 FAIL.
a11y: no mechanical AA failure found.                                     exit 0
```

**So the mechanical half of NFR-06 is clean.** That is not the row. The row's other half is a
**manual** keyboard-operability pass, and `AUDIT-P4.md` §3.1 lists 13 further AA criteria — reflow at
400 %, text spacing, focus obscuring, rendered target size, UA-drawn widget contrast, forced colours,
screen-reader output — that **nobody has checked**. Those are uncovered, not passed.

Two WARNs from `AUDIT-P4.md` are still open and still unfixed, recorded here so they are not lost:
the **guide arm is invisible over the Figure 3 hub dots** (`#1a4fd6` on `#1a4fd6`, 1.00:1, §1.2), and
**`#condition-confirm-text`** — an operator confirmation prompt — is **not announced** (§1.6).

**Small correction made by this task, in scope and behaviour-free:** `src/testbed/guide.css` carried
three wrong contrast figures in its comments (7.0:1 for `#1a4fd6` on white, real **6.70**; 15.3:1 for
`#14181f` on white, real **17.79**; 8.0:1 for `#48505c` on white, real **8.15**), across six lines.
The numbers are corrected; **no colour changed**, so no measured ratio changed with them.

### 4.2 NFR-07 stands as `AUDIT-P4.md` §2 records it

Re-run confirms: `0 network attempts · 0 PII fields · 0 consent bypasses · 0 static findings`,
exit 0. The outstanding item is unchanged and is §3.2 of that file: **the DevTools capture the VRM
procedure names**. The traps prove *the application* issues no request; they cannot see a favicon
fetch, a DNS prefetch or an extension. The pilot is a full session on the study machine, so the
capture costs one extra DevTools tab — `PILOT-GUIDE.md` §3 step 6 and §9 schedule it.

---

## 5. The Phase 4 build, checked row by row

### 5.1 FR-10 — the dwell, in both directions

```
node --test tests/guide.test.js        tests 26 · pass 26 · fail 0
```

The load-bearing cases, by name:

- `the guide is not drawn one millisecond before the dwell elapses (FR-10)` — at **249 ms**, 0
  elements created.
- `the guide is drawn the moment 250 ms of stillness completes (FR-10)`.
- `a stroke completed in under 250 ms never shows the guide (FR-10, UC-02)`.
- `the FR-10 thresholds are 250 ms and 5 px — not the 10 px arm or 34 px token gate` — the three
  thresholds are distinct and are not confused with one another.
- `movement under 5 px leaves the dwell window running` / `movement of 5 px or more restarts` it.
- `a guide-off condition creates no layer, for any dwell of any length (FR-13)` — **0
  `createElement` calls**, which "hidden" would pass and must not.
- `the guide is removed from the DOM on release, not merely hidden (SRS §5.1)`.

The element-counting shim is what makes FR-13's "never created" a real assertion rather than a
CSS claim.

### 5.2 FR-11 and FR-12 — what the trie returns is what is painted

`tests/guide-prune.test.js` asserts `the guide renders what the trie returns and recomputes nothing`
and `whatever the trie returns is what is painted, even against what was on screen`, so the entry set
below **is** the rendered entry set (CONTEXT.md: "do not recompute reachability; render what the trie
returns"). Printed directly from `src/testbed/commands.js`'s vocabulary trie:

```
FR-11  link, prefix []        4 entries    D open-in-background-tab · U open-in-new-window
                                           L copy-link · R bookmark-link
FR-11  page, prefix []        6 entries    D scroll-to-bottom · D,R close-tab · U scroll-to-top
                                           U,R new-tab · L back · R forward
FR-11  image, prefix []       3 entries    D save-image · U open-image-in-tab · L copy-image
FR-11  selection, prefix []   3 entries    D define · U search-this · L copy
FR-12  page, prefix [D]       2 entries    release now → scroll-to-bottom · R → close-tab
FR-12  page, prefix [D,R]     1 entry      release now → close-tab
FR-12  page, prefix [L]       1 entry      release now → back
```

`page, [D] → 2 entries` is FR-12's acceptance criterion verbatim. `link, [] → D, U, L, R` is
FR-11's.

```
node --test tests/guide-prune.test.js  tests 25 · pass 25 · fail 0
```

Also asserted there, and worth recording because each is a way the row could have been faked:
unreachable commands are **removed outright**, not greyed or faded; a survivor is the same polyline
minus the walked part rather than a redraw; pruning does **not** re-anchor the guide (DECISIONS OQ-1);
an off-trie token empties the guide and leaves it where it is; tokens emitted **before** the bloom are
tracked and the bloom uses them; and every emitted token writes one structured-log entry with its
latency (the NFR-01 link).

### 5.3 FR-18 — six scales, and the run ordinal the VRM asks for

```
node --test tests/questionnaires.test.js   tests 19 · pass 19 · fail 0
node --test tests/logger.test.js           tests 26 · pass 26 · fail 0
```

- RTLX is **six unweighted scales in the NASA order**; SUS is 10 items × 5 labelled radios.
- `RTLX is refused until a block has actually completed (§7)` — and in `main.js` the form is raised
  only when `summary.phase === test && summary.completed`. **A practice block raises no RTLX, and a
  block ended early raises none either** (that is the protocol §9.2 re-run case). This matters
  operationally: **a pilot that shortens blocks will never see FR-18 or the SUS.**
  `PILOT-GUIDE.md` §2 turns that into a rule.
- The VRM criterion's run ordinal is implemented in `logger.js` (DECISIONS Q9, applied under P4-T8),
  not in `questionnaires.js`: `assert.equal(first.runOrdinal, 1, 'the first run reads 1')` and
  `assert.equal(second.runOrdinal, 2, 'the repeat reads 2')`, with both surviving
  `serializeSession → parseSessionExport`. The ordinal is the logger's own; a disagreeing value
  handed in is **refused, not written**.
- SUS waits for the last block's RTLX and is then taken exactly once.

**Note for the lead:** FR-18 carries **Should** priority in SRS §3.4, so it does not sit in the
Phase 5 Must gate — but its run ordinal is still a **pending SRS amendment** (`DECISIONS.md`
"Pending SRS amendments" item 3). The code is ahead of the requirement text, deliberately and with a
recorded approval.

### 5.4 FR-20 — the square, digit for digit

```
ordering index 1 -> A -> B -> D -> C
ordering index 2 -> B -> C -> A -> D
ordering index 3 -> C -> D -> B -> A
ordering index 4 -> D -> A -> C -> B
isLatinSquare(WILLIAMS_SQUARE) = true
P->O: 1:1 2:2 3:3 4:4 5:1 6:2 7:3 8:4 9:1 10:2 11:3 12:4 13:1 14:2 15:3 16:4
```

Identical to `STUDY-PROTOCOL.md` §5 and §5.1. `tests/ordering.test.js` asserts the square is the
protocol table **row by row and cell by cell**, that there is **one** square in the testbed and the
panel administers that array, that it is Williams-balanced, and — pointedly — that
`the F-4 fabrication fails the same check the shipped square passes`. A fabricated ordering row
reached a document once in this project; this row is the check that it cannot happen silently again.

---

## 6. NFR-08 — not met, and not narrowed

`COMPATIBILITY-P4.md` §3 is the record. Restated here because this is the row that decides §8.

**The requirement is 3 browsers × 2 OS × 2 input devices = 12 executions of a 20-item checklist =
240 checks. 0 of the 12 have been executed. 0 are marked passing.**

| Bucket | Cells | Why |
|---|---:|---|
| **BLOCKED — no macOS available** | **6** | Chrome / Firefox / Edge × mouse + trackpad on macOS. **There is no Mac, no VM and no remote Mac in this project.** |
| **Needs a browser installed** | **2** | Firefox on Windows 11, mouse and trackpad — no `firefox.exe` on this machine |
| **Awaiting an operator** | **4** | Chrome 153 and Edge 153 on Windows 11, mouse and trackpad — installed, ready, merely unrun |

Three things a reader must not take from this:

1. **It is not "narrowed to Windows".** The honest VRM entry is **not met**. Narrowing the claim
   would be a change to NFR-08, which is a lead decision, not a verification outcome.
2. **`ENGINE-CHECK-P2.md` is not partial credit.** It is real browser evidence — 3 of 20 checks, in 1
   of 12 combinations, on `tools/engine-check/index.html` rather than the testbed. It does not make
   cell 1 or cell 2 pass and is not entered as a fraction of one.
3. **Safari is not in the grid at all.** A literal 3 × 2 needs three browsers on both operating
   systems, which forces Chrome / Firefox / Edge — and Safari is the browser most macOS participants
   would actually use. Reworking the row to "3 browsers per OS, Safari on macOS" is a requirement
   change and therefore the lead's.

The macOS gap is not evenly distributed risk. It sits on **exactly the mechanism the study depends
on**: Windows raises the context menu late in the press, macOS conventionally on press, and FR-02's
entire suppression design assumes the engine sees enough of the drag first. Untested, not refuted —
but if it fails there, the **trigger** breaks, not the guidance, and the study measures nothing.

---

## 7. NFR-10 — the half that passes and the half that waits

```
node tools/replay/replay.mjs        exit 0
  replay: provenance - 28 real - 84 real-recontextualised - 88 synthetic
  replay: 200 fixtures - 200 passed - 0 failed - 0 diverged
node tools/replay/replay.mjs --audit  exit 0
  audit: 2 session(s) - 28 trial records - 0 incomplete
```

**Replay half: PASS.** 200 recognitions, 400 replays per run, every row `2x same`, two whole runs
byte-identical, and the same corpus runs inside `npm test` so a divergence fails the gate rather than
only the CLI. 56 % of the corpus is recorded human strokes.

**Log half: AWAITING OPERATOR.** The row says "a full **pilot** session's log". The two audited files
are operator sessions and are short of it in ways that matter to this phase:

| What the row wants | What exists |
|---|---|
| a pilot session | two developer sessions, conditions **A** and **C** only |
| questionnaire records | **0** — FR-18's path is unexercised by the audit |
| `guideOnsetAt` in its non-null state | **null on all 28 records**; no guided block has ever been logged |
| a full block, and a re-run block | 4 practice + 24 test, no `runOrdinal` exercise |

`PILOT-GUIDE.md` §8 re-runs `--audit` against each pilot export; that is what closes the row.

Two records carry advisory notes and **are not incomplete**: trials 10 and 11 of
`P-05_session_1.json` were written by `main.js` `reconcile()`, so their
`releaseAt − captureStartAt` (15.4 s, 16.9 s) is the gap to the *next* press, not a selection time.
Both are abandoned and abandonment is excluded from the NFR-04 mean, so no published measure is
touched — but nobody should read those two durations as reaction times.

---

## 8. STUDY-READINESS GATE — may Phase 5 begin?

CONTEXT.md states the gate: **"every Must-priority FR/NFR from Phases 2–4 passes before Phase 5."**
SRS §3 and §4 carry the priorities; `docs/VRM.md` carries the phase each row is verified in. That
gives **24 Must-priority rows** across Phases 2, 3 and 4.

### 8.1 Every Must-priority row, Phases 2–4

| Req | Phase | Status | Where |
|---|---|---|---|
| FR-01 right-drag > 10 px starts capture | P2 | **PASS** | `VERIFICATION-P2.md` §3; browser, Chrome 153 |
| FR-02 menu kept for ≤ 10 px | P2 | **PASS** | `VERIFICATION-P2.md` §3; browser, operator run 2 |
| FR-03 coalesced events fully captured | P2 | **PASS** | browser; 175 = 175 and 230 = 230 |
| FR-04 34 px tokenisation, 4-way snap | P2 | **PASS** | replay harness |
| FR-05 unmatched release executes nothing | P2 | **PASS** | replay + `node:test` |
| FR-07 per-context tries | P2 | **PASS at engine level · real-press half OPEN** | `VERIFICATION-P2.md` §3, `VERIFICATION-P3.md` §3.2 — "FR-07 is not re-closed by this run" |
| FR-09 command executes on release | P2 | **PASS** | `node:test` + every fixture |
| FR-06 context resolved at press | P3 | **AWAITING OPERATOR** | `VERIFICATION-P3.md` §3 |
| FR-08 all 16 commands | P3 | **AWAITING OPERATOR** | `VERIFICATION-P3.md` §3 — 18/18 headless |
| FR-13 guidance-off leaves recognition intact | P3 | **AWAITING OPERATOR** | `VERIFICATION-P3.md` §3 — and in P3 there was **no renderer**, so "no guide renders" was true by construction. **It becomes a real test only in the pilot** |
| FR-14 ≥ 5 targets per context | P3 | **PASS** | links 8, images 6, selectable 9, bodyText 9 |
| FR-15 four conditions selectable live | P3 | **AWAITING OPERATOR** | `VERIFICATION-P3.md` §3 |
| FR-16 one prompt per trial | P3 | **PASS** | 14 prompts / 14 advancements / 14 records |
| FR-17 13-value trial logging | P3 | **PASS** | 14/14 valid; but `guideOnsetAt` has **never been non-null** anywhere |
| FR-19 one-file JSON export | P3 | **AWAITING OPERATOR** | `VERIFICATION-P3.md` §3 — "press Export" is a button and a disk |
| FR-10 guide on 250 ms dwell | P4 | **AWAITING OPERATOR** | §2, §5.1 |
| FR-11 guide shows all reachable commands | P4 | **AWAITING OPERATOR** | §2, §5.2 |
| FR-12 guide prunes live | P4 | **AWAITING OPERATOR** | §2, §5.2 |
| NFR-01 guide update ≤ 50 ms | P4 | **PASS (harness)** — browser measurement outstanding | §3 |
| NFR-02 execution ≤ 100 ms, ≤ 8 ms/event | P4 | **PASS (harness)** — browser measurement outstanding | §3 |
| NFR-06 WCAG 2.2 AA | P4 | **AWAITING OPERATOR** | §4; `AUDIT-P4.md` §3.1 |
| NFR-07 local-only, no PII, consent gate | P4 | **AWAITING OPERATOR** | §4.2; `AUDIT-P4.md` §3.2 |
| **NFR-08 3 browsers × 2 OS, mouse + trackpad** | P4 | **NOT MET — 0 of 12** | §6 |
| NFR-10 deterministic recognition, complete logs | P4 | **PASS (replay) · AWAITING OPERATOR (pilot log)** | §7 |

**Tally: 9 pass outright · 2 pass in the harness only · 1 passes half its procedure · 1 passes at
engine level with its real-press half open · 10 await an operator · 1 is not met. 0 failed.**

Non-Must rows in the same window, for completeness: **FR-18** (Should) AWAITING OPERATOR;
**FR-20** (Should) **PASS**; **NFR-09** (Should) **PASS** — `npm run coverage` re-run in this task
gives **98.84 %** engine line coverage with every engine file ≥ 90 %, and `node_modules` is absent.

### 8.2 The answer

> **No. Phase 5 may not begin.**

Fifteen of the twenty-four Must rows are not closed, and one of them — **NFR-08** — is not merely
unverified but **not met**, with 0 of 12 combinations executed. The gate as CONTEXT.md words it is
unambiguous, and nothing in this file softens it.

That is the formal answer. The substantive one is worse, and it is the reason not to argue the gate
down:

1. **No human has ever seen the feedforward guide.** It is the mechanism the entire project rests on
   — FR-10, FR-11, FR-12 and half of the 2 × 2 design — and every piece of evidence for it is a DOM
   shim under Node. Conditions **B** and **D** have never been selected by anyone, and
   `guideOnsetAt` has never once been written as a number.
2. **Two commands have never been executed by a human at all**: `close-tab` (page `D,R`) and `copy`
   (selection `L`). Both two-token page strokes — `D,R` close tab and `U,R` new tab — were
   **abandoned** when the operator was prompted for them with no guide on screen
   (`P-05_session_1.json` trials 10 and 11, `tokens: []`, `executedCommand: "none"`). That is a
   1-participant, guide-absent observation and it is exactly the effect the study predicts — but it
   means the two-token half of the vocabulary is **unproven in a browser**.
3. **The 10–34 px dead band is unresolved.** A press that arms suppresses the native menu at 10 px
   but cannot emit a token until 34 px; 9 of 32 logged presses in Phase 2 landed in that gap and
   **none could ever have produced a command**. A-1 makes thresholds tunable **by the pilot and
   nobody else**, and the pilot has not run.
4. **The study's input device is still undecided** (protocol §11 Q1). The protocol is explicitly
   "not frozen until the lead rules on this", and §10.1 step 4 holds the mouse only as a provisional
   default.
5. **`copy` / `copy-link` / `copy-image` already produced two wrong commands in 24 operator trials**
   (§9 below) — near-identical names across three contexts loading recall, which is the very measure
   the study attributes to guidance.

### 8.3 What must happen before the gate can be re-asked

In order. Nothing here is optional and nothing here is a code change unless it says so.

1. **Run the pilot** — `docs/protocol/PILOT-GUIDE.md`, 3–4 people. It is the single action that
   converts the largest number of AWAITING OPERATOR rows: FR-06, FR-08, FR-10, FR-11, FR-12, FR-13,
   FR-15, FR-18, FR-19, the NFR-07 DevTools capture and NFR-10's pilot-log half. It also settles the
   dead band, the device, the simulation question and the `copy` naming question.
2. **Rule on the dead band** (A-1, lead + pilot evidence). If a threshold or a menu-restore rule
   changes, that is a **code change**, it invalidates every pilot session run before it, and those
   sessions must be re-run.
3. **Rule on the input device** (protocol §11 Q1) and freeze the protocol.
4. **Do the 30-minute human accessibility pass** — `AUDIT-P4.md` §3.1: tab the page from load to
   export, 400 % zoom, Windows high-contrast, measure the five §1.7 targets in a browser, one block
   with NVDA. Then NFR-06 can be re-asked.
5. **Run NFR-08's 4 ready cells** (Chrome and Edge on Windows, mouse and trackpad), **install
   Firefox** and run 2 more, and **obtain a Mac** for the remaining 6. Until all 12 are recorded,
   NFR-08 is not met. If the lead instead decides to narrow the requirement, that is an SRS/VRM
   amendment with the student's approval, not a verification result, and the write-up must then
   narrow every generalisation to the tested configuration.
6. **Re-run this file's commands** and re-ask §8.2.

**What a reader must not do:** treat §8.2 as a formality, or read "9 pass outright" as "mostly
ready". The rows that pass are the engine rows — the parts of this system that were finished in
Phase 2 and have been under test ever since. The rows that are open are the parts a participant
actually touches.

---

## Appendix A — commands run in this task, with exit codes

```
node -v                                   v24.15.0
npm -v                                    11.14.0

npm run verify                            exit 0
  check: 40 files checked · check: OK
  ℹ tests 567 · ℹ pass 567 · ℹ fail 0 · ℹ skipped 0 · ℹ duration_ms 425.766

npm run coverage                          exit 0
  ℹ tests 567 · pass 567 · fail 0
  ℹ all files              |  98.84 |    91.50 |   95.58 |
  ℹ   engine.js            |  99.40 |    93.48 |   92.31 | 110-111

node --test tests/instrumentation.test.js exit 0   tests 12 · pass 12 · fail 0
  # NFR-01 guide update  n=100  min=0.003  p50=0.007  p95=0.033  p99=0.062  max=0.341  mean=0.014  budget=50 ms  over=0  PASS
  # NFR-01 layout cache   hits=100 misses=0 pre-laid-out=20
  # NFR-01 pre-laid-out   p95=0.014 ms  mean=0.007 ms  max=0.036 ms
  # NFR-01 per-token      p95=0.019 ms  mean=0.010 ms  max=0.041 ms
  # NFR-02 execution     n=50  min=0.002  mean=0.013  p95=0.029  max=0.214  budget=100 ms  over=0  PASS
  # NFR-02 per event     n=1300  mean=0.003  p95=0.007  max=0.374  worst stroke mean=0.035  strokes=50  budget=8 ms  PASS
  # instrumentation cost  20000 records  0.00065 ms each

node --test tests/guide.test.js           exit 0   tests 26 · pass 26 · fail 0
node --test tests/guide-prune.test.js     exit 0   tests 25 · pass 25 · fail 0
node --test tests/questionnaires.test.js  exit 0   tests 19 · pass 19 · fail 0
node --test tests/ordering.test.js        exit 0   tests 12 · pass 12 · fail 0
node --test tests/logger.test.js          exit 0   tests 26 · pass 26 · fail 0

node tools/audit/a11y.mjs                 exit 0
  SUMMARY: 120 contrast pairs, 86 focusable controls, 302 PASS · 25 WARN · 0 FAIL.
  a11y: no mechanical AA failure found.

node tools/audit/privacy.mjs              exit 0
  SUMMARY: 0 network attempts · 0 PII fields · 0 consent bypasses · 0 static findings.
  privacy: NFR-07 holds on every clause tested here.

node tools/replay/replay.mjs              exit 0
  replay: provenance - 28 real - 84 real-recontextualised - 88 synthetic
  replay: 200 fixtures - 200 passed - 0 failed - 0 diverged
  replay: OK

node tools/replay/replay.mjs --audit      exit 0
  audit: 2 session(s) - 28 trial records - 0 incomplete
  audit: OK
```

`node tools/audit/a11y.mjs` exited **1** when `AUDIT-P4.md` was written and exits **0** now; §4.1
explains the difference and names the three source lines that changed.

## Appendix B — the arrays the page administers, printed

```
node --input-type=module -e "
  import { createVocabularyTrie } from './src/testbed/commands.js';
  const t = createVocabularyTrie();
  console.log(t.reachableFrom('link', []));       // FR-11
  console.log(t.reachableFrom('page', ['D']));    // FR-12
"

node --input-type=module -e "
  import { blockOrderFor, isLatinSquare, WILLIAMS_SQUARE } from './src/testbed/ordering.js';
  for (let i = 1; i <= 4; i += 1) console.log(i, blockOrderFor(i).join(' -> '));
  console.log(isLatinSquare(WILLIAMS_SQUARE));    // FR-20
"
```

Output is quoted in §5.2 and §5.4.

## Appendix C — fidelity notes

- **No browser was opened in this task.** Every number here came from Node.
- **NFR-01 and NFR-02 are JS cost only** — Node plus a DOM shim, browser layout and paint excluded
  (§3). They are not end-to-end latency and must never be quoted as such.
- **FR-11 and FR-12's entry sets are the trie's**, printed from `commands.js`; the claim that the
  renderer paints exactly those is a test assertion, not an observation of pixels.
- **NFR-06 and NFR-07 are cited from `AUDIT-P4.md`**, re-run to confirm, with §4.1 the one divergence.
- **NFR-08 and NFR-10 are cited from `COMPATIBILITY-P4.md`**, both tools re-run.
- **The two audited sessions are operator sessions**, conditions A and C, 0 questionnaire records,
  `guideOnsetAt` null on all 28 records.
- **`guide.css` changed in this task: comments only, three wrong contrast figures on six lines. No
  colour, selector, property or value changed.**

---

# Operator sessions — appended by the lead, 2026-09-19

Three full 24-trial logged blocks by the author, same person throughout. Analysed from the exports against the
engine log. **These are not evidence for the hypothesis** — one participant, repeated exposure, learning fully
confounded with condition and with order. They evidence that the mechanism *works*, not that it helps.

| Session | Condition | Accuracy | Mean selection time | Abandoned | Guide used |
|---|---|---|---|---|---|
| 1 | C — contextual, no guide | 0.750 | 422 ms | 2 | n/a |
| 2 | D — contextual, guide | 0.875 | 2652 ms | 2 | 22 / 24 |
| 3 | D — contextual, guide | **0.958** | **1606 ms** | **0** | 22 / 24 |

## What these close

- **All 16 vocabulary cells are executed by a human.** `close-tab` (page `D,R`) and `copy` (selection `L`) —
  both abandoned in the unguided session — were completed once the guide existed, and again in session 3.
- Session 3 covers all four contexts evenly (6/6/6/6) with zero abandonments.
- FR-10, FR-11, FR-12 and FR-18 have now been exercised by an operator in a real browser: the guide blooms,
  prunes, and the RTLX form stores (1 questionnaire record per session).

## Session 2 → 3: faster and more accurate

Selection time fell 2652 → 1606 ms while accuracy rose 0.875 → 0.958. The guidance trade-off OctoPocus
reports — slower but more accurate in novice mode — appears to relax with exposure, in the direction their
"novice to expert" claim predicts. **One person, three blocks. Directional only.**

## Correction to an earlier lead finding — the `copy` naming risk is weaker than reported

Across sessions 1 and 2 the lead recorded three occurrences of `copy` / `copy-link` / `copy-image` confusion
and flagged near-identical names across contexts as a design risk loading the study's own measure.
**Session 3 produced zero such errors**: `copy` on selection was correct twice, `copy-image` on image correct
twice. The pattern is consistent with a **recall artifact that dissolves with familiarity**, not an inherent
naming defect. The earlier framing overstated it.

It is still worth testing — participants get one ~35-minute session and never reach session-3 familiarity —
but the pilot should **measure** whether naive users confuse them, not assume it. `PILOT-GUIDE.md`'s probe
stands; its framing should be neutral rather than expecting the error.

## FR-24 — operator-confirmed 2026-09-19

Whether the operator exercised the **press-and-hold bloom** or the **return-to-origin cancel** cannot be told
from the trial records — the cancel is written to the event log, not to FR-17's fields, and the export does not
distinguish a bloom that came from a held press from one that came from a mid-capture dwell. Ask the operator,
or add the distinction to the guide-onset field before the pilot if it matters for analysis.


**Operator report:** "i used the cancel and its working." Return-to-origin cancel exercised by a human in
Chrome/Windows 11 on the wired testbed. **FR-24 passes its operator half** the same day the requirement was
written. The press-and-hold bloom (amended FR-10) remains unconfirmed by an operator — built, unit-tested, and
exercised end-to-end in the integration harness, but not yet reported as tried by hand.
