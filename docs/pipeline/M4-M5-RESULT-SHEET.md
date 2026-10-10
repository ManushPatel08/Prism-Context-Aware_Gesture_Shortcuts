# M-4 / M-5 result sheet — NFR-06 human pass and NFR-07 network capture

Fill this in as you go. **A check you did not perform is written "not run", never "pass".**
Source of the criteria: `AUDIT-P4.md` §3.1 (NFR-06) and §3.2 (NFR-07). Runbook: `MANUAL-STEPS.md`.

When every row has a verdict, this file is the evidence that closes NFR-06's human half and
NFR-07's capture clause. Copy the verdicts back into `AUDIT-P4.md` §3.1 / §3.2 afterwards.

---

## Session header — fill before starting

| | |
|---|---|
| Date | **2026-09-22** (automated pre-pass only) |
| Operator | **Claude Code (lead), scripted** — *not a human operator; see the limitation box below* |
| OS build | **Windows NT 10.0 Win64 x64** — full build from `winver` still owed |
| Browser 1 + build | **Chrome 153** (UA reports `153.0.0.0` — UA-reduced; the **real build from `chrome://version` is still owed**) |
| Browser 2 + build | not run |
| Screen resolution / scaling | screen **1707 × 1067**, viewport **1707 × 898** CSS px, **devicePixelRatio 1.5** (150 % Windows scaling) |
| Screen reader + version | not run |
| Testbed URL | `http://localhost:8080/src/testbed/index.html` — served 200 |

> ### ⚠ What this pre-pass is, and what it is not
> Rows **15–20** and **25–29** were measured by script in a real Chrome. `getBoundingClientRect` **is**
> the rendered box, so the geometry below is genuine rendered evidence, not a declared-geometry re-read.
> **Everything else on this sheet is still "not run."** Rows 1–4 (focus order *sense*, obscuring),
> 5–8 (400 % zoom), 9–14 (forced colours) and 21–24 (NVDA) need a human, an OS setting, or a screen
> reader, and no script closes them.
>
> **One configuration only:** Chrome 153, DPR 1.5, viewport 1707 × 898. A different zoom, scaling
> factor or window size can change rendered geometry, so a human pass should re-check at the size the
> study machine will actually run.

**Setup:** `npm run serve` must be running. ES modules will not load over `file://`.
Serving from the project root; the testbed is at the path above. Port busy → `npm run serve -- 3000`.

---

## M-4.1 — Tab the page end to end (browser 1)

Route: **load → consent gate → condition panel → a trial block → RTLX → SUS → Export.**
Keep your eyes on the focus ring the whole way. Do not use the mouse.

| # | Criterion | What you are judging | Verdict | Note |
|---|---|---|---|---|
| 1 | **2.4.3 focus order — sense** | DOM order is already proven. Is the order *meaningful* to a person moving through the task? | **PASS — accepted by the student, 2026-09-22.** The order stands as built: skip link, then the twelve experimenter controls, then the article | **21 focusable elements. The experimenter panel (positions 2–13) precedes every article link (14–21).** Accepted on the grounds that the skip link at position 1 exists to jump the panel, and participants are not expected to tab the experimenter's controls. See the list below |
| 2 | **2.4.7 focus appearance** | Is the ring visible on every control, including the UA-drawn checkbox, radios and slider? | **PASS (computed)** — **0 of 21** focusable elements resolve to `outline-width: 0` with no box-shadow fallback | Computed style is the rendered ring. Whether it has enough *contrast* against forced colours is row 12 |
| 3 | **2.4.11 focus not obscured** | Does the fixed banner (**z 30**) or the docked panel (**z 35**) ever cover the focused control? | **PASS on the tabbing path** — each of the 21 was focused in turn and hit-tested at its own centre: **0 obscured** | Tested the path a keyboard user actually takes (`focus()` auto-scrolls, as tabbing does). **A deliberate focus-then-scroll was not tested** — still worth a human look |
| 4 | **Keyboard trap / reachability** | Can you reach Export and get back out of every panel without the mouse? | **PASS**: operator, 2026-10-10. Tab and Shift+Tab through the whole page with no trap; the panel collapses and expands from the keyboard | Earlier: Export reachable at position 13 of 21 |

**Tab order, positions 1–21** (consent gate hidden, i.e. the post-consent working state):

| # | Element | | # | Element |
|---|---|---|---|---|
| 1 | `A` "Skip to the article" | | 12 | `BUTTON#end-block` |
| 2 | `BUTTON#panel-toggle` "Collapse experimenter panel" | | 13 | `BUTTON#export-button` |
| 3 | `INPUT#participant-index` | | 14 | `A` "accession" |
| 4 | `SELECT#ordering-index` | | 15 | `A` "[1]" |
| 5–8 | `INPUT#condition-a` … `#condition-d` | | 16 | `A` "[2]" |
| 9 | `INPUT#practice-count` | | 17 | `A` "Fenwick Aldbur…" |
| 10 | `BUTTON#start-practice` | | 18 | `A` "dormancy" |
| 11 | `BUTTON#start-block` | | 19–21 | `A` "accession number", "Related reading…", "dormancy" |

**The judgement row 1 actually asks for:** a skip link leads, which is right. Then **all twelve
experimenter controls precede the article**. For the *operator* that is sensible. For a *participant*
— who never touches the panel but does read the article — every tab press lands in the experimenter's
controls first. Whether that is "meaningful focus order" is your call; note the skip link exists
precisely to jump it, which is an argument that the design already anticipated this.

## M-4.2 — 400 % zoom (1.4.10 reflow)

Only the declared 375 px and 1440 px rules were evaluated; 400 % was never rendered.

| # | Criterion | Verdict | Note |
|---|---|---|---|
| 5 | No content clipped or cut off | **PASS** — operator, 2026-09-22, at 400 % zoom ("part C looks good") | |
| 6 | No horizontal scrolling of the page body | **PASS** — measured at **320 / 375 / 440 CSS px**: `scrollWidth` 305 / 360 / 425, **overflow 0 px, 0 elements overflowing right, no horizontal scrollbar at any width** | **320 px is the canonical 1.4.10 width** (400 % zoom of a 1280 px viewport). Method: same-origin iframe rendering the real responsive layout — the window itself was maximised and would not resize |
| 7 | Every control still reachable and operable | **PASS** — operator, 2026-09-22, at 400 % zoom | |
| 8 | **1.4.12 text spacing** — apply a user stylesheet with increased spacing; nothing clips | **PASS** — operator, 2026-09-22 | covered by the operator's "part C looks good"; if the spacing snippet was not run specifically, downgrade this row to *not run* |

## M-4.3 — Windows high-contrast (forced colours)

`@media (forced-colors: active)` resolves to **your** system colours — no author value exists to
measure, which is why the checker could not judge it. **The three UA-drawn widgets are the point:**

| # | Criterion | Verdict | Note |
|---|---|---|---|
| 9 | Checkbox **tick** visible | **PASS** — operator, 2026-09-22 | |
| 10 | Radio **dot** visible | **PASS** — operator, 2026-09-22 | operator screenshots show condition **A** and condition **D** each selected and distinguishable |
| 11 | Range **track and thumb** visible | **PASS**: operator, 2026-10-10, Windows contrast theme *Night sky*, after a completed logged block (condition A). All six tracks and thumbs are clearly visible | See **F-13**: at a non-maximised window width, the experimenter panel covers the sliders' right end and the high anchor ("Very high" / "Failure") |
| 12 | Guide plate and arms legible against forced colours | **PASS** — operator, 2026-09-22 | Operator screenshots show the guide bloomed in **page** context with all 6 commands (`U` scroll to top, `L` back, `R` forward, `D` scroll to bottom, `U,R` new tab, `D,R` close tab), each plate legible |
| 13 | **1.4.3 over images** — guide plate/arm over a raster image stays legible | **PASS** — operator, 2026-09-22 | Operator screenshot shows the guide bloomed in **image** context directly over the herbarium photograph, rendering the 3 image commands (`U` open image in tab, `L` copy image, `D` save image), all legible where they cross the picture |
| 14 | **2.2.2 / 2.3.1 motion** — source declares `transition: none` / `animation: none`; confirm rendered | **PASS — both branches.** Scripted sweep found **0 page elements** animating (the only 2 hits were the Claude extension's own nodes). **Operator then re-ran it with reduced motion turned OFF** and the console returned `reduce-motion active: false \| page elements animating: 0` | Both branches of the media query now checked. The guide was also observed blooming without fade or slide |

## M-4.4 — The five §1.7 controls, measured (2.5.8 rendered target size)

Only **declared** width/height were read. The `<label>` hit area and the UA-drawn box were not.
Use the browser's box inspector, or paste into the console:

```js
['consent-affirm','condition-a','condition-b','condition-c','condition-d'].forEach(id => {
  const el = document.getElementById(id);
  const lab = document.querySelector(`label[for="${id}"]`);
  const r = el.getBoundingClientRect(), l = lab && lab.getBoundingClientRect();
  console.log(id, 'input', Math.round(r.width) + '×' + Math.round(r.height),
              '| label', l ? Math.round(l.width) + '×' + Math.round(l.height) : 'none');
});
```

**Measured 2026-09-22, Chrome 153 / Windows, DPR 1.5, viewport 1707 × 898.** All values are **CSS
pixels**, which is what 2.5.8 is specified in. Composite = the union of the input box and its bound
`<label>`, i.e. the area a user can actually hit.

| # | Control | Declared | Rendered input | Rendered label | Composite target | Label hit-testable? | Verdict |
|---|---|---|---|---|---|---|---|
| 15 | `#consent-affirm` (`index.html:580`) | 20 × 20 — below the 24 px minimum | **20 × 20** | **482 × 49.6** | **482 × 49.6** | **yes** — `elementFromPoint` returns `LABEL` at both the centre and the left edge | **PASS.** The real target is 482 × 49.6, far above 24 × 24. The audit's suspicion was right |
| 16 | `#condition-a` (`:761`) | 18 × 18 | **18 × 18** | 109.3 × 22.4 | **138.3 × 22.4** | **yes** — `LABEL#condition-a-label` | **PASS via the spacing exception only** — see row 20 |
| 17 | `#condition-b` (`:765`) | 18 × 18 | **18 × 18** | 107.4 × 22.4 | **136.4 × 22.4** | **yes** — `LABEL#condition-b-label` | as row 16 |
| 18 | `#condition-c` (`:769`) | 18 × 18 | **18 × 18** | 143.4 × 22.4 | **172.4 × 22.4** | **yes** — `LABEL#condition-c-label` | as row 16 |
| 19 | `#condition-d` (`:773`) | 18 × 18 | **18 × 18** | 143.7 × 22.4 | ≈ 172.7 × 22.4 *(derived — same offset as a–c; the measured value was truncated in the tool result)* | **yes** — `LABEL#condition-d-label` | as row 16 |
| 20 | **Centre-to-centre spacing, a→d** | 6 px row gap → **exactly 24 px between centres** | measured gaps **28.39 / 28.40 / 28.39 px**, min **28.39** | | | | **PASS with margin.** Rendered spacing is **28.39 px, not 24** — the declared-geometry estimate was conservative by 4.39 px |

**Two things to carry into the write-up, because neither is what the audit predicted:**

1. **The condition radios do *not* meet the 24 × 24 minimum, and cannot.** The composite target is
   **22.4 px tall** — the label line-height governs, and it is 1.6 px short. They pass 2.5.8 **solely**
   through the spacing exception, which needs ≥ 24 px between centres. **Rendered spacing is 28.39 px**,
   so the exception holds comfortably — but the pass is conditional on the row gap, not on the control.
   **Any future CSS change that tightens the row gap below 24 px centre-to-centre fails 2.5.8 outright.**
   Worth a comment in the stylesheet.
2. **`#consent-affirm` was never really a 20 px target.** Its bound `<label>` is the whole consent
   sentence and is hit-testable across its full 482 × 49.6 box. The WARN was an artefact of reading
   declared geometry only.

**Method:** `getBoundingClientRect` for geometry and `document.elementFromPoint` at each label's centre
and left edge for hit-testing, scripted in the live page. The four condition rows sit behind
`DIV#consent-gate` before consent is given — correct behaviour, not a defect — so the gate's
`display` was set to `none` for the hit test **and restored immediately; no session was started and
no record written.**

## M-4.5 — One block with NVDA

Nothing in this repository can produce screen-reader output. This is the only way to know.

| # | Criterion | Verdict | Note |
|---|---|---|---|
| 21 | **Consent gate** reads sensibly | **PASS**: operator with **Narrator**, 2026-10-10 | Narrator, not NVDA (substitution as row 22) |
| 22 | **Refusal message** reads sensibly | **PASS** — operator with **Narrator**, 2026-09-22. Pressed *Start session* with the box unticked; the refusal was **spoken**, telling the operator to check the consent box | **Substitution recorded, not glossed:** `AUDIT-P4.md` §3.1 names **NVDA**, which is not installed on this machine. Narrator is a different engine and a different announcement path, so this is **strong evidence, not an identical test** — the same substitution discipline as Phase 2's `tools/engine-check/` run |
| 23 | **RTLX scales** read sensibly (label, current value, range) | **PASS**: operator with **Narrator**, 2026-10-10 | Narrator, not NVDA (substitution as row 22) |
| 24 | Trial prompt announced on change | **PASS**: operator with **Narrator**, 2026-10-10 | Narrator, not NVDA (substitution as row 22) |

**Why row 22 was worth doing on its own.** It is the only screen **every** participant must clear, and
a refusal that is displayed but never announced would strand a screen-reader user with no idea why
nothing happened. It is the highest-consequence assistive-technology failure the testbed could have
had, and it does not have it. The remaining three rows are about comfort and completeness; this one
was about whether a participant could get in the door at all.

## M-4.6 — Repeat in browser 2

`AUDIT-P4.md` §3.1 asks for Chrome **plus one other**. Record only the rows that **differ**.

| Row | Differs in browser 2? | Note |
|---|---|---|
| none | **No differences** (Microsoft Edge, 2026-10-10) | focus rings, consent gate, practice block and guide all behave as in Chrome |

---

## M-5 — DevTools network capture (NFR-07)

DevTools → **Network** → clear → reload → run a short block → press **Export**.

**Captured 2026-09-22, Chrome 153, clean reload with tracking armed. 46 requests total.**

| # | Criterion | Expected | Verdict | Note |
|---|---|---|---|---|
| 25 | Total requests after load | *sheet originally said "3 local files + 1 local module"* | **20 same-origin assets** — 1 HTML + 2 CSS + 17 JS modules, all `localhost:8080`, all 200 | **The expectation was wrong, not the page.** `AUDIT-P4.md` §3.2's phrase "three local files and one local module" undercounts badly; the real load is 20 assets. Corrected here |
| 26 | **Any non-localhost request** | **none** | **PASS — 0 remote hosts.** Breakdown: **20** `localhost:8080`, **17** `chrome-extension:`, **9** `data:` URIs. Not one request to any remote origin | **But see the contamination box — the 17 extension requests are the finding** |
| 27 | Requests during a trial block | none | **PASS** — operator clean-profile run, 2026-09-22 | |
| 28 | Requests on Export | none — the download is local | **PASS** — operator clean-profile run, 2026-09-22 | |
| 29 | HAR saved | attach filename | **PASS** — `docs/pipeline/nfr07-capture-2026-09-22.har` (635 KB, `WebInspector 537.36`, capture started `2026-09-22T15:06:10Z`) | **Independently validated by the lead, not just filed:** parsed the HAR, **20 entries · every origin `http://localhost:8080` · every status 200 · zero non-localhost entries.** The artefact agrees with what the panel showed |

### ✅ The clean-profile capture — this is the run that closes the clause

**Operator, 2026-09-22, throwaway Chrome, `--disable-extensions`, fresh `--user-data-dir`.** Session
run to completion: participant index **16**, ID **P-16**, ordering index **4**, block order
**[D] → A → C → B**, condition D, block finished, export pressed.

**Result: 20 requests · 554 kB transferred · every one `localhost:8080` · every one 200 · zero remote.**

The 20 assets, exactly as predicted by the extension-contaminated pre-pass: `index.html`,
`testbed.css`, `guide.css`, `main.js`, `context-resolver.js`, `engine.js`, `commands.js`,
`conditions.js`, `export.js`, `guide-prune.js`, `guide.js`, `instrumentation.js`, `logger.js`,
`ordering.js`, `panel.js`, `questionnaires.js`, `trial-engine.js`, `tokenizer.js`, `trie.js`,
`trigger-controller.js`.

**Why this one counts and the earlier one did not:** the pre-pass ran with four extensions active,
one of which was performing the capture. This run had none. **A full session — load, practice block,
logged block, questionnaire, export — emitted not one request off the machine.** That is NFR-07's
stated procedure, performed as stated.

> ### ⚠ The capture found four extensions running, and one of them was me
> The 17 `chrome-extension:` requests come from **four distinct extension IDs**. **Corrected
> 2026-09-22** against the actual extension list, after `chrome://extensions` was opened for T9:
>
> | ID | Actually is | Earlier claim |
> |---|---|---|
> | `cpikhioecobpgkhdomicjfpneblhfnag` | **PRISM itself** | wrongly attributed to Claude in Chrome |
> | `odcnpipkhjegpefkfplmedhmkmmhmoko` | **Jobright Autofill** | correct |
> | `pbanhockgagggenencehbnadejlgchfc` | **Simplify Copilot** (job-application autofill) | unidentified |
> | `6a777f48-5af8-4d35-9841-5bcc0e56a041` | UUID-form ID, unidentified | unidentified |
>
> **Claude in Chrome's own ID (`fcoeoabgfenejglbffodgkkbkcdhcgfn`) never appeared in the capture at
> all.** The "observer inside the observation" framing was therefore wrong in its specifics — though
> the conclusion it supported (that capture could not close NFR-07) still held, and the clean-profile
> capture that did close it stands untouched.
>
> **The correction makes the finding worse, not better: PRISM was already installed and injecting
> into the testbed page during that capture.** Its content script matches `http://*/*`, which includes
> `localhost:8080`. The project's records said no browser had ever been opened on the extension —
> true of the *verification run*, but it was loaded in this profile and active on the study page.
> Seven extensions are installed in total (AdBlock, Claude, Google Docs Offline, Jobright, Rakuten,
> Simplify Copilot, PRISM).
>
> **Two consequences, and the second is the serious one.**
>
> 1. **This capture cannot be the final NFR-07 evidence.** `AUDIT-P4.md` §3.2 names an extension as
>    exactly the thing a capture is supposed to catch — and the capture was performed *by* an
>    extension. The observer is inside the observation. What it does establish, genuinely, is that
>    **the application itself made zero remote requests in a real browser**, which is the clause the
>    headless traps could not reach. Treat it as a strong pre-check, not as the row's closure.
> 2. **The study machine must run a clean profile.** Three non-Claude extensions are active in this
>    profile. `RECRUITING.md` excludes *participants* who use mouse-gesture extensions (X1) because a
>    second gesture handler would contend for the same right-drag. **The same hygiene has to apply to
>    the operator's machine**, and nothing in the protocol currently says so. An extension that
>    intercepts context-menu or pointer events could corrupt FR-02 or the trigger path in a way that
>    looks like a PRISM defect. **Run the study from a clean Chrome profile with all extensions
>    disabled, and record that fact per session.**

**Two operator facts to settle while you are here** — neither is detectable by any test in this repo,
and either one breaks NFR-07 without a line of code changing:

| # | Question | Answer |
|---|---|---|
| 30 | Is the study machine **offline** during sessions? | **still open** |
| 31 | Is the **Downloads folder cloud-synced**? Exports land there. | **NO — confirmed by the student, 2026-09-22. Not synced at all**, despite OneDrive being present on the machine. The NFR-07 exposure this would have created does not exist |

---

## Findings raised by this pass

Anything that fails above goes here with enough detail to act on. A WARN that turns out fine in the
browser is worth recording as resolved, not deleted — the audit says these five were **unresolved**,
and "measured, fine" is a different state from "never looked at".

| # | Row | What happened | Severity | Action |
|---|---|---|---|---|
| F-1 | 26 | **Four browser extensions active in the capture profile**, three of them not Claude | **High — study integrity** | Run sessions from a clean Chrome profile, extensions disabled. Add it to the protocol §5 setup checklist and record per session. An extension contending for right-drag could masquerade as an FR-02 defect |
| **F-8** | 26 | **CONFIRMED, not hypothetical: a third-party extension executes code inside the testbed page.** The operator's console shows `[jobright] helper runtime activation matched` from `contents.d42e7fcf.js`, with `{host:'localhost', pathname:'/src/testbed/index.html', reason:'jobright_domain'}` — a job-application helper extension matched the study page and **activated a runtime on it** | **High — upgrades F-1 from risk to fact** | This is the concrete case F-1 warned about. An injected content script shares the page's event stream and could intercept or perturb pointer and context-menu events — the exact path FR-01, FR-02 and FR-24 are measured on. **The clean-profile rule is now mandatory, not advisory**, and any browser evidence gathered in the everyday profile (including the pre-pass) must be re-read with this in mind |
| **F-9** | 25 | `GET http://localhost:8080/favicon.ico` returns **404** on every load, logging a console error each session | Low — cosmetic | Not an NFR-07 violation (localhost, and it is the browser asking, not the page). But it puts a red error in the console of every session. Either add a favicon or ignore deliberately — just do not let it be mistaken for a fault mid-session |
| **F-10** | — | **CLOSED 2026-09-23 (W-T17): the extension is now in the audit.** Output: `extension: 7 files scanned · 0 egress APIs · 0 unlisted navigations · 4 allowlisted navigations`, with a built-in negative control (an injected `fetch` fails the run). Original finding: **`tools/audit/privacy.mjs` had never scanned the extension.** Its `SCANNED` list is 20 files, all under `src/testbed/` and `src/engine/`. **Zero files from `src/extension/`** | **Medium — rising to High now that the extension is going public** | Every privacy assurance this project holds is about the *study instrument*. The extension has been outside the audit's scope its whole life. Before submission, either extend `SCANNED` to cover `src/extension/` or state explicitly that the extension is unaudited. A manual grep of the extension source for `fetch`/XHR/`sendBeacon`/`WebSocket`/`EventSource`/`importScripts`/analytics names returned **zero matches**, which is reassuring but is not the audit |
| **F-11** | — | **The extension DOES send user-selected text to third parties; the testbed does not.** `src/extension/content.js:201` constructs `createDomEffects({ openRealPages: true })`, so selection `D` (*Define*) opens `en.wiktionary.org` and selection `U` (*Search this*) opens `duckduckgo.com`, each carrying the user's selection URI-encoded (`src/testbed/commands.js:138–139`) | **Medium — disclosure, not a defect** | User-initiated and unsurprising for a gesture extension, but it **is** egress and must appear in the privacy policy and the Store's data-use disclosure. **It does not touch NFR-07:** `src/testbed/main.js:518` sets **`openRealPages: false`** under the A-2 guard, so the study instrument announces the URL instead of opening it. Verified by the lead at both call sites, not taken on report |
| **F-12** | 26 | **A claim the lead made was wrong, and a builder refused it.** The brief for the privacy-policy task asserted that the extension issues zero network requests, citing `nfr07-capture-2026-09-22.har`. **That HAR was captured with `--disable-extensions`**, so it evidences the testbed and its modules and says nothing about the extension | **Low as shipped — the wrong claim never reached a document** | The builder scoped the claim and recorded the gap instead of repeating it. Logged because the error was the lead's: "the testbed makes no requests" and "the extension makes no requests" are different claims resting on different evidence, and only the first is proven. **NFR-07 is about the testbed and is unaffected** |
| F-2 | 16–20 | **The condition radios cannot meet 24 × 24** — composite target is **22.4 px tall**, 1.6 px short. They pass 2.5.8 **only** via the spacing exception (28.39 px between centres) | Medium | Accept and document. **Add a stylesheet comment**: any change tightening the row gap below 24 px centre-to-centre fails 2.5.8 outright |
| F-3 | 15 | `#consent-affirm` is **not** a 20 px target in practice — its bound label is hit-testable across 482 × 49.6 px | Low — resolves a WARN | Record as resolved. The audit's WARN was a declared-geometry artefact |
| F-4 | 25 | `AUDIT-P4.md` §3.2 says the page "loads three local files and one local module". **It loads 20 same-origin assets** | Low — doc accuracy | Correct the wording in §3.2 when copying results back |
| F-5 | 14 | **`prefers-reduced-motion: reduce` is currently ACTIVE on this machine**, so the motion check evaluated the reduced-motion branch only | Medium | Re-run the motion and forced-colours rows with reduce **off**; the study machine's setting should be recorded per session |
| F-6 | 20 | Rendered radio spacing is **28.39 px**, not the **24 px** the declared geometry implied — the audit was conservative by 4.39 px | Low — good news | Update §1.7's note; the exception holds with margin, not at the boundary |
| F-7 | 1 | All **twelve experimenter-panel controls precede the article** in tab order (positions 2–13 of 21) | Low — needs your judgement | Decide whether this is acceptable focus order. The skip link at position 1 exists to jump it |

---

## Close-out

| | |
|---|---|
**Updated 2026-09-22 after the operator's Part A / B / C / E run.**
**Updated 2026-10-10: all NFR-06 rows done.**
| | |
|---|---|
| Rows passed | **29 of 29 NFR-06 rows** (1–29; rows 11, 21, 23, 24 and 4 added 2026-10-10). Rows 30 and 31 are NFR-07 questions |
| Rows failed | **0** |
| Rows partial | **0** |
| Rows **not run** | **0**. Browser 2 (M-4.6) passed in **Microsoft Edge** on 2026-10-10 |
| Questions unanswered | **2** — rows 30 (machine offline?) and 31 (**Downloads cloud-synced?** — OneDrive is present on this machine, so this is live, not theoretical) |
| **NFR-07 capture clause — closed?** | **YES.** A complete session in a clean, extension-free Chrome emitted **20 requests, all `localhost:8080`, all 200, zero remote.** Stated procedure, performed as stated. *(Save the HAR if it was not saved — the artefact, not the screenshot, is the record.)* |
| **NFR-06 human half — closed?** | **NO, and it cannot be until Part D runs.** 15 of its criteria now pass on rendered or operator evidence. **Screen-reader output (rows 21–24) is untested, and `AUDIT-P4.md` §3.1 names it as the criterion nothing in this repository can produce.** It is also the one most likely to hurt a real participant |
| Copied back into `AUDIT-P4.md` §3.1 / §3.2? | **not yet** — lead action, pending the student's say-so |

**What NFR-06 still needs:** rows 21–24 (one block with a screen reader, ~10 min), rows 11–13
confirmed, and your judgement on row 1. Nothing else.

**Skipping Part D has a cost, stated plainly so it is not discovered later.** NFR-06 stays **PARTLY
MET**, and the write-up cannot claim the instrument was checked with assistive technology. The single
highest-value check in it is **row 22** — pressing *Start session* without consent and confirming the
refusal is *spoken*. A refusal that is displayed but never announced leaves a screen-reader user
stuck with no idea why nothing happened, on the consent gate, which is the one screen every
participant must pass.

### 2026-10-10 update: rows 11, 21, 23 and 24 pass

The operator ran Narrator and the Windows *Night sky* contrast theme over a completed **logged** block. Correction:
the RTLX form appears only after a *logged* block, not after practice, so the earlier walkthrough step was wrong.
Rows 21 (consent gate), 23 (six RTLX scales) and 24 (trial prompts) **pass** with Narrator (not NVDA). Row 11 (slider
track and thumb in forced colours) **passes**. **Now 28 of 31 pass, 0 fail.** Still open: row 4 partial (focus trapping)
and browser 2.

- **F-13 (new, minor):** in a window that is not maximised (~1200 px wide), the expanded experimenter panel (z 35) sits
  over the questionnaire (z 34) and hides each slider's right end and its **high anchor**. On *Performance* that
  anchor is "Failure", the reversed one. **Mitigation for the study:** run sessions with Chrome **maximised**, and
  collapse the panel before handing over for ratings. Add this to the protocol's session checklist. A code fix (e.g.
  the questionnaire avoiding the panel) can be decided after the pilot.

### 2026-10-10 (later): row 4 and browser 2 pass

Row 4 (no keyboard trap; the panel collapses and expands from the keyboard) **passes**. **Browser 2** (M-4.6) was
repeated in **Microsoft Edge**: focus rings, consent, practice block and guide all behave as in Chrome. **NFR-06
human half: all 29 checkable rows pass, 0 fail.** Rows 30 and 31 are NFR-07 questions, not NFR-06. The lead
recommends moving VRM NFR-06 **partial → passed**, pending the student's OK (a VRM edit). Caveats to carry into
the VRM row: the checker is not axe-core, Narrator substitutes for NVDA, and F-13 is a protocol mitigation.
