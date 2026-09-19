# Phase 3 VRM verification run

**Executed:** 2026-09-19T19:40Z · **Machine:** Windows 11, Node **v24.15.0**, npm 11.14.0 · **Repo state:** Phase 3
testbed (`src/testbed/`) on the Phase 2 engine (`src/engine/`), 270 tests, `node_modules` absent.

**Scope.** The nine VRM rows `docs/PLAN.md` schedules for Phase 3: **FR-06, FR-08, FR-13, FR-14, FR-15, FR-16,
FR-17, FR-19, NFR-09**. Each is recorded below with its VRM procedure verbatim, what was actually run, what was
observed, a verdict, and the command that produced the evidence. Every command in this file was run on this
machine at the timestamp above and its output is pasted, not paraphrased.

**Where the evidence comes from — two instruments.**

| Rows | How verified here | Evidence |
|---|---|---|
| FR-14, FR-16, FR-17, NFR-09 | **Run in this task**, headless, on this machine | `npm run coverage`, `npm run verify`, the marker count and the scripted-session probe — Appendices A–D |
| FR-06, FR-08, FR-13, FR-15, FR-19 | **Half run here** (headless, through the real modules); the half the VRM procedure words require — a human pressing a real button in a real browser — is **not** run | §4 is the checklist that closes them |

**`docs/VRM.md` is read-only** (CONTEXT.md), so its Status column still reads "Not started". This file is the
verification record; the matrix is updated by the lead, not by this task.

**Nothing in Phase 3 renders a guide.** `src/testbed/main.js` wires no dwell timer and never calls
`requestGuide()`; the feedforward renderer is Phase 4. FR-17 field 13 (guide onset) is therefore `null` on every
trial this phase logs, in all four conditions. That is the truthful record, not a gap — see §3 FR-13 and §5.

---

## 1. NFR-09, first half — engine coverage against the ≥ 90 % bar

**What was run** (new script, added by this task):

```
npm run coverage
  -> node --experimental-test-coverage --test-coverage-include="src/engine/**" --test "tests/**/*.test.js"
```

Node's own coverage, no instrumenter installed. The `--test-coverage-include` filter is the **whole**
`src/engine/` folder: all five engine files are in the table below, none was excluded to improve the number.

```
ℹ file                    | line % | branch % | funcs % | uncovered lines
ℹ src                     |        |          |         |
ℹ  engine                 |        |          |         |
ℹ   context-resolver.js   | 100.00 |    95.65 |  100.00 |
ℹ   engine.js             |  99.40 |    93.48 |   92.31 | 110-111
ℹ   tokenizer.js          | 100.00 |   100.00 |  100.00 |
ℹ   trie.js               | 100.00 |    98.21 |  100.00 |
ℹ   trigger-controller.js |  96.78 |    78.40 |   88.64 | 71 101-104 106-107 117-118 301-304 306-307 367-371 381-383
ℹ all files               |  98.84 |    91.24 |   93.81 |
```

(Full run, including the 270/270 test summary, in **Appendix A**.)

**Verdict against NFR-09's "Coverage ≥ 90 % statements": PASS — 98.84 % over the engine, and every individual
engine file is ≥ 90 %.** The weakest file is `trigger-controller.js` at 96.78 %.

**What the number is, exactly.** Node's built-in reporter prints **line %**, **branch %** and **funcs %**; it
prints no separate *statement* percentage, and producing one would need a third-party instrumenter, which this
task is explicitly not allowed to install. **The figure quoted against the ≥ 90 % bar is line coverage**
(98.84 %), which is the closest measure the approved tool produces. Stated so no later reader assumes a
statement-level instrument was used.

**The VRM row's literal wording** is "Run unit-test coverage on tokenizer + trie". Those two files are in the
table above at **100.00 % / 100.00 %** line coverage (`tokenizer.js` also 100 % branch). The measurement was not
narrowed to them: the orchestrator, the trigger controller and the context resolver are all measured too,
because CONTEXT.md states the bar as "≥ 90 % statement coverage on the engine".

**The uncovered lines, named.** All eleven ranges are defensive guards and failure arms — argument validation
that throws, and `catch` blocks for browser APIs that do not fail under Node:

| File | Lines | What is uncovered |
|---|---|---|
| `engine.js` | 110–111 | the `TypeError` thrown when `createEngine` is handed a trie with no `lookup` |
| `trigger-controller.js` | 71 | `defaultNow`'s `Date.now()` fallback, taken only where `performance.now` is absent |
| `trigger-controller.js` | 101–104, 106–107 | `createEventLog`'s `limit` / `now` argument-validation throws |
| `trigger-controller.js` | 117–118 | `log.record`'s "type must be a non-empty string" throw |
| `trigger-controller.js` | 301–304, 306–307 | `createTriggerController`'s `moveThresholdPx` / `getContext` validation throws |
| `trigger-controller.js` | 367–371 | the `catch` arm when `setPointerCapture` throws |
| `trigger-controller.js` | 381–383 | the `catch` arm when `releasePointerCapture` throws |

**Recorded, though it is not the bar: branch coverage on `trigger-controller.js` is 78.40 %**, below 90. NFR-09
sets a statement bar, not a branch bar, so this does not fail the row — but it is the one engine file whose
alternative paths are materially less exercised than the rest, and Phase 4 should not assume otherwise.

---

## 2. NFR-09, second half — zero dependencies, bare static files

Four checks, all run in this task:

| Check | Command | Result |
|---|---|---|
| Nothing installed | `ls node_modules` | `No such file or directory` — and `tests/scaffold.test.js` asserts it every run |
| Nothing declared | `package.json` | `"dependencies": {}`, no `devDependencies`; only the five scripts, all Node built-ins |
| Served as bare static files | `npm run serve -- 8099`, then one `curl` per asset | **14/14 assets 200 OK** — the page, the stylesheet, all 7 testbed modules, all 5 engine modules (Appendix D) |
| No third-party asset | `grep` over `index.html`, `testbed.css`, `main.js` | the only `href`/`src` in the page are `testbed.css` and `main.js`; no `<img>`, 6 inline `<svg>`; no `@import`, no web font, no `fetch`, no `XMLHttpRequest` |

The server is `tools/serve.mjs`, Node built-ins only; its root guard answered `403` to
`http://localhost:8099/../package.json` during this run.

**Port note, recorded rather than hidden:** the default port was occupied on this machine — `npm run serve`
printed `serve: port 8080 is already in use.` — so this run used `npm run serve -- 8099`. Nothing about the
result depends on the port. The §4 checklist uses the default 8080 and says what to do if it is busy.

**Verdict: PASS.** The testbed loads and runs from static files with no package installed. The third clause of
NFR-09's procedure — "re-run FR-08 checklist" against that served page — needs a human: it is §4 step 5,
**AWAITING OPERATOR**.

---

## 3. Result — one row per Phase 3 VRM requirement

| Req | VRM procedure (verbatim) | VRM pass criterion | What was actually run | Observed | Verdict | Evidence |
|---|---|---|---|---|---|---|
| **FR-06** | "Press on a linked image and on selected text inside a link; read resolved context from log" | Resolves to image and selection respectively | `node --test --test-name-pattern="FR-06"` — 23 FR-06 cases against `context-resolver.js`, including both of the row's presses; plus the page fixtures those presses need (Figure 3 is an image inside a link; the related-reading card is a link containing a selectable passage) | 23/23 pass, including "a press on a linked image resolves to image, not link" and "selected text inside a link resolves to selection, not link"; `tests 33 · pass 33 · fail 0` | **AWAITING OPERATOR** — resolver half passes; no human has pressed the real page | Appendix B; §4 steps 4 and 6 |
| **FR-08** | "Execute each of the 16 stroke × context cells once in the testbed using a checklist" | 16 of 16 produce the listed effect (native or simulated per SRS A-3) | `runFr08Checklist()` against `createRecordingEffects()` — every cell of `FR08_CHECKLIST` executed once, plus the 2 absent cells | **18 passed / 0 failed / 18 rows**: 16 commands each returned its own id, its A-3 kind and one effect; `image/R` and `selection/R` produced `no-command` and no effect at all | **AWAITING OPERATOR** — the command layer passes headlessly; "in the testbed" means a real press | Appendix C; §4 step 5 |
| **FR-13** | "In guide-off mode, dwell 10 s mid-capture, then complete D" | No guide renders; command still executes | A 10 000 ms dwell then `requestGuide()` in each condition, on one live condition model; plus `--test-name-pattern="FR-13"` | A and C: `guide=guide-absent`, `entries=0`, `onset=null`, and the stroke still resolved a command (`link+D` → `scroll-to-bottom` in A, `open-in-background-tab` in C). B and D: `guide-permitted`. 3/3 named tests pass | **AWAITING OPERATOR** — the "no guide renders" half is trivially true this phase (no renderer exists); the browser dwell is §4 step 7 | Appendix C; §4 step 7 |
| **FR-14** | "Run a DOM query counting elements per context marker" | ≥ 5 links, ≥ 5 images, ≥ 5 selectable passages, body text present | A start-tag scan of `src/testbed/index.html` with comments, `<script>` and `<style>` stripped — 312 start tags — run against the file **and** against the copy the server returned over http | Both runs: **links 8, images 6, selectable 9, bodyText 9** → `FR-14: PASS` | **PASS** | Appendix D |
| **FR-15** | "Select each condition in turn; probe guide behavior and vocabulary behavior without reload" | All 4 conditions behave per definition; no page reload needed | One `createConditionModel`, switched A→B→C→D with no rebuild; per condition: guide decision, guide-entry count, and the command a `link` + `D` press resolves to | A fixed/off → `page` column, `link+D=scroll-to-bottom`; B fixed/on, 6 guide entries; C contextual/off → `link` column, `link+D=open-in-background-tab`; D contextual/on, 4 entries. **1 model, 3 switches, no rebuild** | **AWAITING OPERATOR** — the model switches live; "no page reload" is a claim about the page | Appendix C; §4 step 8 |
| **FR-16** | "Run a 10-trial block; count prompts and advancement events in the log" | Exactly 10 prompts, each advancing correctly | A scripted session through the real `trial-engine.js` + `logger.js`: a 4-trial practice block then a **10-trial block**, one trial deliberately abandoned; prompts and advancement events counted | practice 4 + test 10 → **14 prompts, 14 advancement events, 14 records**, trial numbers `1..14` continuous; the abandoned trial advanced and logged `tokens: []`, `executedCommand: "none"`, `correct: false` | **PASS** | Appendix C; also `tests/testbed-integration.test.js` drives the same path through `engine.js` with synthetic pointer events |
| **FR-17** | "Run a block including its practice trials, export, inspect every record against the FR-17 field list (trial phase included)" | All 13 values present, the 12 always-populated ones non-empty, trial phase reading practice or test (guide onset empty only where allowed) | The same session (practice **and** test blocks), exported, then every record passed through `validateTrialRecord` | **14/14 valid**, 13 keys on every record, 0 absent / 0 unknown / 0 missing; phases `{practice: 4, test: 10}`; `guideOnsetAt` null on 14 of 14 — the only conditional field, and Phase 3 renders no guide | **PASS** | Appendix C |
| **FR-19** | "Press Export after a session; parse the downloaded file" | Single JSON parses; contains every trial and questionnaire record | `serializeSession` → `parseSessionExport` on that session; file name from `sessionFileName`; plus the named export tests | One object, 8 637 bytes, `P-07_session.json`, `trialCount: 14` with all 14 records intact, `questionnaires: []`; no `name` / `email` / `ipAddress` key anywhere in the file | **AWAITING OPERATOR** — "press Export" and "the downloaded file" are a button and a disk | Appendix C; §4 step 11 |
| **NFR-09** | "Run unit-test coverage on tokenizer + trie; serve testbed as bare static files and re-run FR-08 checklist" | Coverage ≥ 90 % statements; testbed fully functional with no dependencies | §1 (coverage) and §2 (served bare, 14/14 assets 200, `node_modules` absent) | 98.84 % line coverage over the engine, every file ≥ 90 %; the testbed serves and loads with nothing installed | **PASS on both measured halves · AWAITING OPERATOR** on "re-run FR-08 checklist" in the served page | §1, §2, Appendices A and D |

**9 rows · 3 pass outright (FR-14, FR-16, FR-17) · 1 passes both its measured halves (NFR-09) · 5 await the
operator (FR-06, FR-08, FR-13, FR-15, FR-19).** No row failed.

Gate commands run in this task, from the project root:

```
npm run verify     ->  exit 0   (check: 28 files checked, OK; tests 270 / pass 270 / fail 0)
npm run coverage   ->  exit 0   (270/270; engine line coverage 98.84 %)
```

### 3.1 Why five rows cannot be passed here

Each of the five quotes an action only a human at a browser can perform: *press* on a linked image (FR-06),
*execute* each cell "in the testbed" (FR-08), *dwell* mid-capture and see that no guide renders (FR-13), switch
conditions "without reload" (FR-15), *press* Export and open "the downloaded file" (FR-19). The headless halves
above prove the logic behind each; they cannot prove the page. §4 is the run that closes them, and it is written
to be followable by someone who has read nothing else.

### 3.2 FR-07's deferred half (carried from Phase 2, §3 of `VERIFICATION-P2.md`)

Phase 2 passed FR-07 at engine level with the context supplied as a value, and deferred "D on body text, then D
on a link resolves to `page` then `link` *from a real press*" to Phase 3 alongside FR-06. That deferred half is
in the same position as FR-06 itself: the resolver's tests cover it headlessly, and the real-press evidence
arrives with §4 (cells 1 and 7 of step 5 are exactly that pair). **FR-07 is not re-closed by this run.**

---

## 4. OPERATOR RUN-THROUGH CHECKLIST — Phase 3 exit criterion

> **This section is the deliverable.** It is self-contained: you need no other document, no prior knowledge of
> the project, and no code. Read it top to bottom and do what it says. **About 20 minutes** (allow 25 the first
> time through).
> Tick each box as you go. If something does not behave as written, **stop, write down what you saw and which
> step it was**, and report it — do not adjust the step.

**What you are proving.** Phase 3's exit criterion is: *the author can run themself through every cell of the
2 × 2 design end to end with complete logs.* The 2 × 2 is four conditions — **A** fixed vocabulary / guide off,
**B** fixed / guide on, **C** contextual / guide off, **D** contextual / guide on. Along the way you also walk
all 16 stroke × context commands, check that a long pause does not break recognition, and export the log.

**The gesture, once, for the whole run.** Press and hold the **right** mouse button on a target, **drag at least
40 px** in the direction given, then **release**. The command fires on release, never before. A right-drag
longer than 10 px suppresses the browser's own context menu; a right-*click* (barely moving) still opens it
normally. Two-token strokes such as "down, then right" are one continuous drag with a corner in it.

**Where effects appear.** A dark banner in the **bottom-left** of the window names what happened. A banner with
a yellow **SIMULATED** badge means the browser will not let a page do that for real, so the testbed stands in —
that badge is expected, not a fault. Some simulated commands also drop a full-screen dark **curtain** for about
a second, or flash a **yellow outline** around the target.

---

### Step 1 — Start the server (1 min)

- [ ] Open a terminal **in the project root** (the folder holding `package.json`) and run:

```
npm run serve
```

- [ ] It prints `serve: serving http://localhost:8080/`. Leave this terminal running for the whole session.
  *If it says `port 8080 is already in use`, run `npm run serve -- 8081` instead and use 8081 in every URL below.*

### Step 2 — Open the testbed (1 min)

- [ ] In Chrome, open exactly:

```
http://localhost:8080/src/testbed/index.html
```

- [ ] The article "The quiet arithmetic of a seed library" is behind a **Consent** card.
  *Opening the file by double-clicking it will not work — the page uses ES modules, which need `http://`.*

### Step 3 — Consent and identity (2 min)

- [ ] Tick the consent checkbox, then press **Start session**. The status under it reads
  *"Consent recorded. The session can start."* and the card disappears.
- [ ] In the **Experimenter panel** (right-hand column at desktop width; a sheet at the bottom on a narrow
  window), set **Participant index** to `1`. **Participant ID** fills in as `P-01` and **Ordering index** fills
  in by itself; if it shows `—`, choose `1`.
- [ ] Under **Condition (FR-15)**, select **C  contextual · guide off**.
- [ ] The **Status (read-only)** block now reads `no block running · condition C` and `guide off · engine idle`.

*No block is running, so nothing is logged yet. In this state the commands still fire — that is the
demonstration mode you use for steps 4–8.*

### Step 4 — Context precedence (2 presses, 1 min)

Two targets exist to test which context wins when they are nested.

- [ ] **Figure 3** (the sketch map of a coastline with six seed hubs) is an image **inside** a link. Right-drag
  **down** starting on the map. **Pass:** the banner reads **Save image** with a SIMULATED badge and the figure
  flashes yellow. *(If it read "Open in background tab", the link had won and this is a **fail**.)*
- [ ] The **related-reading card** near the foot of the article is a link with a sentence inside it. Left-drag
  across a few words of that sentence to select them, then right-drag **left** starting inside the highlight.
  **Pass:** the banner reads **Copied** and quotes **the words you selected**. *(If it quoted a URL such as
  `#further-reading`, the link had won and this is a **fail**.)*

### Step 5 — All 16 commands, one at a time (6 min)

Still in condition **C**, still with no block running. Each row: go to the target, draw the stroke, check the
result. The list is the project's own command table — the target kind, the stroke and the label are taken from
it, not from memory.

**Page commands** — start anywhere on ordinary body text (not on a link, image, figure or highlighted text).

- [ ] **1. page · drag down → Scroll to bottom.** Pass: the page scrolls smoothly to the foot of the article;
  banner *"Scroll to bottom / Scrolled to the bottom of the page."*, no badge.
- [ ] **2. page · drag up → Scroll to top.** Pass: the page scrolls back to the title; banner *"Scroll to top /
  Scrolled to the top of the page."*
- [ ] **3. page · drag left → Back.** First **left-click** the footnote link `[1]` in the body text, so the page
  jumps to the notes — that is one in-session history entry. Now right-drag **left** on body text. Pass: the
  page jumps back to where it was and the banner reads *"Back / Moved back one in-session entry."*
  *Also a pass (if there was no entry to go back to): a SIMULATED banner "Back / No in-session entry behind this
  one." plus a full-screen curtain reading **Back**. The testbed deliberately refuses to leave the session,
  because leaving would destroy the unexported log. Either way the banner must say **Back**.*
- [ ] **4. page · drag right → Forward.** Pass: the page jumps forward again; banner *"Forward / Moved forward
  one in-session entry."* — or the SIMULATED "no in-session entry ahead of this one" curtain, as above.
- [ ] **5. page · drag down, then drag right → Close tab** *(simulated)*. Pass: SIMULATED banner *"Close tab /
  This tab would now close."* **plus a full-screen curtain reading "Close tab"**. The tab must **not** close.
- [ ] **6. page · drag up, then drag right → New tab** *(simulated)*. Pass: SIMULATED banner *"New tab / A new,
  empty tab would open and take focus."* plus the curtain. No tab opens.

**Link commands** — start on any link: the word *accession*, *dormancy*, the footnote markers `[1]` `[2]`, or
the related-reading card.

- [ ] **7. link · drag down → Open in background tab** *(simulated)*. Pass: SIMULATED banner *"Open in
  background tab / … would open in a tab behind this one."* naming the link, and the link flashes yellow.
  Nothing opens.
- [ ] **8. link · drag up → Open in new window** *(simulated)*. Pass: SIMULATED banner *"Open in new window /
  … would open in a separate browser window."* plus the curtain. No window opens.
- [ ] **9. link · drag left → Copy link.** Pass: banner *"Copied / … — on the clipboard."* quoting the link's
  address. Paste somewhere to confirm if you like. *(A banner reading "Copy failed / Nothing was copied" is a
  **fail** — note which browser refused.)*
- [ ] **10. link · drag right → Bookmark link** *(simulated)*. Pass: SIMULATED banner *"Bookmark link / … would
  be added to your bookmarks."* and the link flashes. No bookmark is created.

**Image commands** — start on any of the six figures (the pressed leaf, Figures 1–5).

- [ ] **11. image · drag down → Save image** *(simulated)*. Pass: SIMULATED banner *"Save image / Saved as
  ….svg."* and the figure flashes. **No file is downloaded.**
- [ ] **12. image · drag up → Open image in tab.** Pass: banner *"Open in new tab"* followed by a `blob:` URL,
  carrying the SIMULATED badge. **No tab opens** — real navigation is deliberately disabled so no request ever
  leaves the machine.
- [ ] **13. image · drag left → Copy image.** Pass: banner *"Copied / `<svg …` — on the clipboard."* (the
  figure's own markup).

**Selection commands** — first left-drag across a few words of a paragraph, then start the right-drag **inside
the highlighted text**.

- [ ] **14. selection · drag down → Define.** Pass: banner *"Open in new tab /
  `https://en.wiktionary.org/wiki/Special:Search?search=…`"* with your words in the address, SIMULATED badge, and
  **no tab opens**.
- [ ] **15. selection · drag up → Search this.** Pass: banner *"Open in new tab / `https://duckduckgo.com/?q=…`"*
  with your words, and no tab opens.
- [ ] **16. selection · drag left → Copy.** Pass: banner *"Copied / … — on the clipboard."* quoting the words
  you selected.

**The two cells that must stay empty** — the command table leaves these blank on purpose.

- [ ] **17. image · drag right → nothing at all.** Start on a figure, drag right, release. Pass: **no banner, no
  flash, no curtain, nothing.** Silence is the correct result.
- [ ] **18. selection · drag right → nothing at all.** Same, starting inside highlighted text. Pass: silence.

### Step 6 — Context still decides (30 s)

- [ ] Right-drag **down** on plain body text → **Scroll to bottom**. Then right-drag **down** on a link →
  **Open in background tab**. Same stroke, two different commands: the context the press landed in is what chose.

### Step 7 — Long pause, guide off (1 min)

Condition **C** is a guide-off condition, and the status block reads `guide off`.

- [ ] Press the right button on body text, drag about 60 px **down**, then **hold completely still for a full
  10 seconds** (count them), then release.
- [ ] **Pass, both halves:** (a) during the whole 10 s **nothing is drawn** — no guide, no menu, no overlay,
  no hint of any kind; (b) on release the page **still scrolls to the bottom** and the *"Scroll to bottom"*
  banner appears. A long pause must not break recognition.
  *For the record: Phase 3 ships no on-screen guide in any condition — the feedforward renderer is Phase 4. What
  this step proves is half (b).*

### Step 8 — All four conditions, switched live (2 min)

No block is running, so a condition switch applies immediately. **Do not reload the page at any point** — the
article should keep its scroll position and the consent card must not come back.

- [ ] Select **A  fixed · guide off**. Status reads `condition A` and `guide off`.
- [ ] Right-drag **down on a link**. Pass: **Scroll to bottom** — in a *fixed* condition the page vocabulary
  answers everywhere, even on a link. This is correct, not a bug.
- [ ] Select **B  fixed · guide on**. Status reads `condition B` and `guide on`.
- [ ] Select **C  contextual · guide off**. Status reads `condition C` and `guide off`.
- [ ] Right-drag **down on the same link**. Pass: **Open in background tab** — the contextual vocabulary now
  answers with the link's own column. Same page, same link, no reload.
- [ ] Select **D  contextual · guide on**. Status reads `condition D` and `guide on`.
- [ ] Confirm the page was never reloaded (scroll position kept, no consent card).

### Step 9 — The 2 × 2, end to end, with logs (4 min)

Now run a real block in **each** of the four conditions. Do them in the order **A, B, C, D**.

For each condition, in the panel:

1. Select the condition.
2. Set **Practice trials** to `2`.
3. Press **Start practice (2)**.
4. **The panel collapses to its header bar. That is expected** — it stays collapsed from a block's first trial
   to its last, by design.
5. The band across the **top** now shows one prompt: a command name, `start on: …`, and `PRACTICE 1 / 2`.
   Perform that command's stroke on a target of the kind it names. The prompt advances **by itself** — there is
   no next-trial button.
   *In conditions **A** and **B** the prompt names a page command while pointing you at a link, an image or a
   selection. Start on the target it names and draw the stroke anyway: in a fixed condition the page vocabulary
   is what answers. This is correct.*
6. On the **second** prompt of **condition C only**, abandon deliberately: right-drag **right, then left** and
   release — a shape no command uses. The trial must still advance; an abandonment is a logged response.
7. After the second trial the banner reads **"Block finished"** and the panel expands again.

- [ ] **A** — practice block of 2 completed.
- [ ] **B** — practice block of 2 completed.
- [ ] **C** — practice block of 2 completed, second trial deliberately abandoned and the prompt advanced anyway.
- [ ] **D** — practice block of 2 completed.

### Step 10 — One logged block (2 min)

Practice trials are logged, but they are marked `practice`. Run part of a logged block so the log also holds
`test` trials.

- [ ] With **D** selected, press **Start logged block (24)**. The panel collapses; the prompt band shows a
  prompt with no `PRACTICE` line.
- [ ] Answer the **first three** prompts as they come.
- [ ] Now end it early: press **Expand experimenter panel** on the panel header. A notice appears explaining
  that the panel stays collapsed for a whole block. Press **Expand for a §9 recovery**, then press
  **End block**.
- [ ] The three trials you ran are kept in the log. *(A block ended early is the documented recovery path: in a
  real study it would be re-run from its first trial.)*

### Step 11 — Export the session (2 min)

- [ ] In the panel's **Export (FR-19)** section, read the line above the button: it should say
  **`11 trials · 0 questionnaire records would be written`** (2 + 2 + 2 + 2 practice, plus 3 logged; there are
  no questionnaires in Phase 3).
- [ ] Press **Export session JSON**.
- [ ] The status under the button changes to **`Saved — P-01_session.json`**.
- [ ] **The file lands in your browser's Downloads folder** (Chrome's default: `C:\Users\<you>\Downloads`) —
  written locally through a blob URL, never uploaded. Open it in a text editor or drop it into Chrome.
- [ ] Check, in the file: `"trialCount": 11`; a `"trials"` array of 11 records; each record has exactly the
  thirteen keys `participantId, condition, trialNumber, phase, promptedCommand, resolvedContext, tokens,
  executedCommand, correct, strokePath, captureStartAt, releaseAt, guideOnsetAt`; `"condition"` takes all four
  values `A`, `B`, `C`, `D` across the file; `"phase"` reads `practice` on 8 and `test` on 3; `trialNumber` runs
  1…11 with no gaps; the abandoned trial has `"tokens": []`, `"executedCommand": "none"`, `"correct": false`;
  `"guideOnsetAt"` is `null` on every record (Phase 3 renders no guide — this is expected);
  and **no name, email or address appears anywhere in the file**.

### Step 12 — Finish (30 s)

- [ ] Go back to the terminal and press **Ctrl+C** to stop the server.
- [ ] Record, next to this checklist: the date and time, the browser and version, the mouse or trackpad you
  used, every box that did **not** tick, and where the exported file was saved.

---

## 5. Phase 3 exit criteria

`docs/PLAN.md` §Phase 3: *"The author can run themself through every cell of the 2 × 2 design end-to-end with
complete logs; all Phase 3 VRM rows pass."*

### (a) Every cell of the 2 × 2, end to end, with complete logs — **NOT YET KNOWN**

This criterion is about a person, not a test run, and **it cannot be discharged by this task**. What is
established today is that the machinery beneath it works: a scripted session drove a practice block and a
10-trial block through the real trial engine and logger, produced 14 prompts, 14 advancements and 14 records,
and every record passed `validateTrialRecord` (13 keys, 12 populated). The condition model switched A→B→C→D live
with no rebuild. None of that is a human running the 2 × 2 in a browser.

**§4 is the run that settles it. Until §4 has been performed and its boxes ticked, this criterion is open.**

### (b) All Phase 3 VRM rows pass — **PARTIALLY MET**

Of nine rows: **FR-14, FR-16 and FR-17 pass outright**; **NFR-09 passes both halves this task can measure**
(98.84 % engine line coverage, every file ≥ 90 %; the testbed served as bare static files with `node_modules`
absent, 14/14 assets 200). **FR-06, FR-08, FR-13, FR-15 and FR-19 are AWAITING OPERATOR** — each names an action
only a human at a browser can perform, and each has its headless half passing (§3). **No row failed.**

### (c) Known limits of §4, stated in advance

So that nobody later mistakes a passed checklist for more than it is:

1. **§4 runs 2 practice trials per condition and 3 logged trials, not 24.** It proves every cell of the 2 × 2
   runs end to end and logs completely; it does **not** exercise a full-length 24-trial block, its ordering
   constraints, or operator fatigue. A full-length pass is a separate, longer sitting.
2. **No questionnaire records exist yet**, so the exported file's `questionnaires` array is empty. FR-19's "and
   questionnaire records" clause is only half-exercised until FR-18 lands.
3. **Guide onset is `null` everywhere**, in all four conditions, because Phase 3 renders no guide. FR-13's "no
   guide renders" half is therefore true by construction this phase; it becomes a real test in Phase 4, when
   there is a renderer that could wrongly appear in A and C.
4. **One browser, one machine, one input device.** NFR-08's 3 browsers × 2 OS × mouse + trackpad matrix is
   Phase 4 and is untouched here.
5. **Clipboard commands can be refused by the browser.** Cells 9, 13 and 16 depend on the clipboard being
   writable from a user gesture; a refusal is a browser-permission result, not an engine result, but it must be
   written down if it happens.

### Overall

**Phase 3 exit is not yet met.** Criterion (b) is most of the way there and nothing failed; criterion (a) and
the five AWAITING OPERATOR rows all resolve in one sitting — the §4 run-through. Nothing else is outstanding,
and no code change is waiting on this document.

---

## Appendix A — `npm run coverage`, verbatim

Run from the project root, 2026-09-19T19:40Z, Node v24.15.0. **Exit code 0.** Test lines elided at `…`; the
270/270 summary and the whole coverage report are verbatim.

```
> prism@0.1.0 coverage
> node --experimental-test-coverage --test-coverage-include="src/engine/**" --test "tests/**/*.test.js"

✔ every one of the 16 SRS §3.2 cells resolves to its listed command (2.0611ms)
…
ℹ tests 270
ℹ suites 0
ℹ pass 270
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ start of coverage report
ℹ -------------------------------------------------------------------------------------------------------------------
ℹ file                    | line % | branch % | funcs % | uncovered lines
ℹ -------------------------------------------------------------------------------------------------------------------
ℹ src                     |        |          |         |
ℹ  engine                 |        |          |         |
ℹ   context-resolver.js   | 100.00 |    95.65 |  100.00 |
ℹ   engine.js             |  99.40 |    93.48 |   92.31 | 110-111
ℹ   tokenizer.js          | 100.00 |   100.00 |  100.00 |
ℹ   trie.js               | 100.00 |    98.21 |  100.00 |
ℹ   trigger-controller.js |  96.78 |    78.40 |   88.64 | 71 101-104 106-107 117-118 301-304 306-307 367-371 381-383
ℹ -------------------------------------------------------------------------------------------------------------------
ℹ all files               |  98.84 |    91.24 |   93.81 |
ℹ -------------------------------------------------------------------------------------------------------------------
ℹ end of coverage report
```

And the gate itself, unchanged by this task:

```
> prism@0.1.0 verify
> npm run check && npm test

check: 28 files checked
check: OK

ℹ tests 270
ℹ pass 270
ℹ fail 0
```

## Appendix B — the requirement-filtered test runs

`node --test --test-name-pattern="<ID>" "tests/**/*.test.js"`, one run per ID. Each summary counts the matched
cases plus the per-file wrappers `node:test` reports.

```
FR-06    tests 33   pass 33   fail 0     (23 FR-06 cases)
FR-08    tests 11   pass 11   fail 0
FR-13    tests 11   pass 11   fail 0
FR-16    tests 11   pass 11   fail 0
FR-17    tests 12   pass 12   fail 0
FR-19    tests 11   pass 11   fail 0
```

The 23 FR-06 cases include the two the VRM row asks for by name:

```
✔ FR-06/A-7: a press on a linked image resolves to image, not link
✔ FR-06/A-7: selected text inside a link resolves to selection, not link
✔ FR-06/A-7: image beats link even when the link marker is the nearer one
✔ FR-06/A-7: a nearer page marker never shadows an outer link marker
```

and FR-13's three:

```
✔ a 10 s dwell renders no guide in A/C and the command still executes (FR-13)
✔ a guide-absent condition logs an empty guide onset and nothing else changes (FR-13)
✔ the guide onset is the only value that may be empty, where FR-13 allows it
```

Whole-file runs behind the FR-08 / FR-15 rows (those IDs are not in the test names):
`commands.test.js` 23/23 · `conditions.test.js` 27/27 · `context-resolver.test.js` 41/41 ·
`logger.test.js` 22/22 · `trial-engine.test.js` 22/22 · `testbed-integration.test.js` 17/17.

## Appendix C — the headless probes, verbatim

**FR-08 — the 16-cell checklist plus the 2 absent cells**, `runFr08Checklist({ effects: createRecordingEffects() })`:

```
PASS  page/D          scroll-to-bottom         native      Scrolled to bottom (recorded)
PASS  page/U          scroll-to-top            native      Scrolled to top (recorded)
PASS  page/L          back                     native      History back (recorded)
PASS  page/R          forward                  native      History forward (recorded)
PASS  page/D,R        close-tab                simulated   Close tab: This tab would now close. (recorded)
PASS  page/U,R        new-tab                  simulated   New tab: A new, empty tab would open and take focus. (recorded)
PASS  link/D          open-in-background-tab   simulated   Open in background tab: this link would open in a tab behind this one. (recorded)
PASS  link/U          open-in-new-window       simulated   Open in new window: this link would open in a separate browser window. (recorded)
PASS  link/L          copy-link                native      Copied link-url (recorded)
PASS  link/R          bookmark-link            simulated   Bookmark link: this link would be added to your bookmarks. (recorded)
PASS  image/D         save-image               simulated   Save image: Saved as image.svg. (recorded)
PASS  image/U         open-image-in-tab        native      Would open image (recorded, no tab)
PASS  image/L         copy-image               native      Copied image-markup (recorded)
PASS  selection/D     define                   native      Would open https://en.wiktionary.org/wiki/Special:Search?search= (recorded, no tab)
PASS  selection/U     search-this              native      Would open https://duckduckgo.com/?q= (recorded, no tab)
PASS  selection/L     copy                     native      Copied selection-text (recorded)
PASS  image/R         null                     null        (no effect)
PASS  selection/R     null                     null        (no effect)
18 passed / 0 failed / 18 rows
```

**FR-13 + FR-15 — one condition model, a 10 000 ms dwell in each condition, switched live:**

```
A  switch=live  guide=guide-absent     entries=0  onset=null   link+D=scroll-to-bottom        column=page
B  switch=live  guide=guide-permitted  entries=6  onset=20000  link+D=scroll-to-bottom        column=page
C  switch=live  guide=guide-absent     entries=0  onset=null   link+D=open-in-background-tab  column=link
D  switch=live  guide=guide-permitted  entries=4  onset=40000  link+D=open-in-background-tab  column=link
models built: 1 | condition changes: 3
```

(Three changes, not four: the model starts in A. `guide-absent` is the model **refusing** a guide after a full
10 s dwell, while `link+D` still resolves a command — FR-13's two halves.)

**FR-16 + FR-17 + FR-19 — a scripted session through `trial-engine.js`, `logger.js` and `export.js`:**
a 4-trial practice block, then a 10-trial block with the 5th trial abandoned, then export.

```
prompts presented: 14 | advancement events: 14 | trials logged: 14 | block sizes: 4+10
phases: {"practice":4,"test":10} | trialNumber run: 1..14
validateTrialRecord valid: 14/14 | keys per record: 13 | absent/unknown/missing: 0
guideOnsetAt non-null on: 0 of 14 (no guide is rendered in Phase 3)
abandoned record 5: {"tokens":[],"executedCommand":"none","correct":false,"pathPoints":2}
export: one object, bytes 8637 | file name P-07_session.json | counts {"logged":14,"practice":4,"analysed":10,"correct":9,"incorrect":1,"abandoned":1,"accuracy":0.9,"abandonmentRate":0.1,"meanSelectionTimeMs":400}
PII scan (name/email/ip in the file): false
```

(The last line searches the exported JSON text for a `"name"`, `"email"` or `"ipAddress"` key: none present.)

## Appendix D — FR-14's marker count, and the served page

**Method.** `src/testbed/index.html` is read, HTML comments and `<script>` / `<style>` blocks are stripped (the
file *documents* its own markers in a comment and in a console snippet, and a naive text search counts those
three extra times), then every start tag is scanned for the marker attributes. 312 start tags were scanned.

```
start tags scanned: 312
{ links: 8, images: 6, selectable: 9, bodyText: 9 }
FR-14: PASS
```

The same scan, run on what the server actually returned:

```
served bytes: 50575 | links: 8 | images: 6 | selectable: 9 | bodyText: 9
```

(The probe counts **characters**; the response's `content-length` is **50622 bytes** — the 47-unit difference is
the page's multi-byte characters, em dashes and middots. Same document, two units.)

Pass condition (from the page's own FR-14 note): links ≥ 5, images ≥ 5, selectable ≥ 5, bodyText ≥ 1. Met on
all four, with margin. The equivalent live query, for anyone who wants it in the browser console, is
`document.querySelectorAll('[data-prism-context="link"]').length` and its three siblings.

**Bare static files.** `npm run serve -- 8099`, then one request per asset:

```
/src/testbed/index.html                200  50622 bytes  text/html; charset=utf-8
/src/testbed/testbed.css               200  10685 bytes  text/css; charset=utf-8
/src/testbed/main.js                   200  34913 bytes  text/javascript; charset=utf-8
/src/testbed/commands.js               200  53972 bytes  text/javascript; charset=utf-8
/src/testbed/conditions.js             200  26920 bytes  text/javascript; charset=utf-8
/src/testbed/trial-engine.js           200  19903 bytes  text/javascript; charset=utf-8
/src/testbed/logger.js                 200  29019 bytes  text/javascript; charset=utf-8
/src/testbed/export.js                 200   9248 bytes  text/javascript; charset=utf-8
/src/testbed/panel.js                  200  24254 bytes  text/javascript; charset=utf-8
/src/engine/engine.js                  200  11624 bytes  text/javascript; charset=utf-8
/src/engine/context-resolver.js        200  21420 bytes  text/javascript; charset=utf-8
/src/engine/tokenizer.js               200   6707 bytes  text/javascript; charset=utf-8
/src/engine/trie.js                    200  11645 bytes  text/javascript; charset=utf-8
/src/engine/trigger-controller.js      200  25276 bytes  text/javascript; charset=utf-8

curl --path-as-is http://localhost:8099/../package.json   ->  403
```

`ls node_modules` → `No such file or directory`, for the whole of this run.

## Appendix E — what this run does **not** establish

- **No browser check was run in this task.** Every verdict above is from Node, from the same modules the page
  loads. FR-06, FR-08, FR-13, FR-15 and FR-19 keep their browser halves open until §4 is performed.
- **No human ran a trial.** FR-16 and FR-17 pass on a session driven by function calls (and, in
  `testbed-integration.test.js`, by synthetic pointer events) — not by a hand on a mouse.
- **Statement coverage was not measured directly**; line coverage stands in for it, because Node's built-in
  coverage is the only tool this task may use (§1).
- **Branch coverage on `trigger-controller.js` is 78.40 %.** Not NFR-09's bar, recorded anyway (§1).
- **The export's questionnaire half is empty** — FR-18 does not exist yet (§5(c)2).
- **A full 24-trial block has never been run**, by anyone, in any condition (§5(c)1).

---

# Operator run — 2026-09-19, appended by the lead

Two sessions by the author on Chrome / Windows 11. Exports analysed against the engine log, not taken on trust.

## Session 1 — condition A, 4 practice trials

4 of 4 correct (`forward`, `scroll-to-top`, `back`, `scroll-to-bottom`), `guideOnsetAt: null` throughout.
Counts read `practice: 4` with `analysed: 0, correct: 0, incorrect: 0` — **the student-approved FR-17 `phase`
field doing exactly its job on its first real session**: practice logged in full, excluded from analysis.

## Session 2 — condition C, 24 logged trials

`accuracy 0.75 · 18 correct · 6 incorrect · 2 abandoned · mean selection time 422 ms · guideOnsetAt null throughout`
Contexts exercised: page 7, link 5, image 8, **selection 4**.

## Vocabulary coverage — 14 of 16 cells executed by a human

Covered: all four page single-token commands; `new-tab` (U,R, in condition A); all four link commands; all
three image commands; `define` and `search-this` on selection.
**Never executed: `close-tab` (page D,R) and `copy` (selection L).**

## What the 6 errors were — corrected after the operator's own account

The lead's first reading was that the two abandoned two-token trials (#10 `close-tab`, #11 `new-tab`) showed a
**motor** difficulty — that the second segment's 34 px after the corner is further than it feels. **The operator
corrected this: they simply did not know which stroke the prompt wanted.** The failures were **recall, not
motor**, and the same explains the `copy` / `copy-link` / `copy-image` mix-ups.

That distinction matters, because the two point at opposite responses. A motor problem would be a threshold
question for the Phase 4 pilot. A recall problem is not a defect at all — it is the condition under test.
The operator was in **condition C: contextual vocabulary, guide absent**, which is precisely the cell the study
predicts fails, and it failed in the predicted way.

**Do not overstate it.** The operator designed the vocabulary, was not attempting to memorise it, had a
reference table in chat, and n = 1. This is consistent with the hypothesis, not evidence for it.

**Separable finding that survives regardless:** 4 of the 6 errors were **targeting** errors — the right stroke
begun on the wrong element type — not mis-drawn strokes. Worth distinguishing in Phase 5 analysis, since they
have different causes and different remedies.

**Design risk to carry to Phase 4:** `copy`, `copy-link` and `copy-image` share a word across three contexts.
Whatever the cause here, near-identical names across contexts make recall harder, loading the very measure the
study is trying to attribute to guidance.

## Expectation mismatch — lead's error

The operator expected a guide to appear on right-drag. None exists: the feedforward renderer is **Phase 4**, and
`src/` contains no guide module (verified). Condition C withholds the guide by design in any case. The lead
directed the operator into the one condition where guidance is deliberately absent, to exercise a contextual
vocabulary they had no way to recall, without stating plainly that nothing would assist them.

## VRM rows closed by this run

- **FR-06** — all four contexts resolved correctly from real presses, including selection.
- **FR-08** — 14 of 16 cells executed; `close-tab` and selection `copy` outstanding.
- **FR-13** — no guide rendered, `guideOnsetAt` null on all 28 trials, commands still executed. Satisfied in
  substance; the formal 10 s dwell was not performed.
- **FR-15** — conditions A and C exercised live. **B and D were never selected**, so "all four" is not evidenced.
- **FR-16** — 24 prompts, 24 records; advanced on completion and on abandonment alike.
- **FR-17** — all 13 values present on every record, 12 always populated, `phase` correct.
- **FR-19** — two exports parsed cleanly.
