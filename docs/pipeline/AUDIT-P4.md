# Phase 4 — accessibility and privacy audit (NFR-06, NFR-07)

**Executed:** 2026-09-19 · **Machine:** Windows 11 (10.0.26200), Node v24.15.0 · **Task:** P4-T4 ·
**Artifacts:** `tools/audit/a11y.mjs`, `tools/audit/privacy.mjs`, `tools/audit/README.md`, this file.

| Row | Verdict | One line |
|---|---|---|
| **NFR-06** | **PARTLY MET — 3 contrast violations; the keyboard/focus half passes outright** | 120 contrast pairs computed over 606 elements: **3 fall below AA** (one form-control boundary at **2.99:1**, two figure labels at **3.97:1** and **4.18:1**). **100 % of experimenter controls (18 of 18) are keyboard-operable with an authored, measured focus ring.** The scan is a source checker, **not axe-core** — §3 lists what it cannot decide. |
| **NFR-07** | **PASS on every clause testable without a browser** | A scripted full session — 104 strokes, 104 trial records, 4 × RTLX + SUS, 4 exports — with `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket` and 5 more replaced by throwing traps: **0 network requests attempted**. **0 PII fields** across **61 reviewed fields**. **9 of 9** attempts to start without consent were blocked. A DevTools capture on the study machine is still owed (§3.2). |

`docs/VRM.md` is read-only (CONTEXT.md); this file is the verification record, and the matrix is
updated by the lead.

---

## 0. What was audited, and with what

The audit runs against the page **as it now is** — P4-T3 and P4-T9 wired the guide, the pruner and
the questionnaires in, so all three are on the page and all three are in scope.

| Surface | How it entered the audit |
|---|---|
| `src/testbed/index.html` + `testbed.css` + `guide.css` + the inline `<style>` | parsed: 152 CSS rules, 606 elements |
| The RTLX form (6 scales) | **built by the real `questionnaires.js`** into a DOM shim and spliced into the parsed page at `#questionnaire-mount` — 55 elements |
| The SUS form (10 items × 5 choices) | the same, 197 elements |
| The feedforward guide | **a real layer bloomed by `guide.js`** at a page-context stroke origin — 33 elements |
| The whole running testbed | `createTestbed` driven end to end by `privacy.mjs` with the real engine, resolver, logger, trial engine, questionnaire schedule, export **and the real `createDomEffects`** |

**Two viewports** were evaluated (1440 px and 375 px) and **17 state variants** discovered in the
CSS itself (`[data-state='error']`, `[data-kind='error']`, `:disabled`, `:hover`, `:focus-visible`,
…) were replayed as forced states, so the error, disabled, hover and focused palettes are measured
rather than assumed.

**This is not an axe-core scan.** NFR-06's VRM procedure names axe-core; NFR-09 and CONTEXT.md
forbid installing it. The checker has no layout engine, no accessibility tree, no renderer and no
screen reader. Its contrast maths was validated against the WCAG reference pair — `#767676` on
`#ffffff` computes to **4.5422:1**, the published value. Everything it cannot decide is in §3, and
the tool prints that list on every run.

---

## 1. NFR-06 — WCAG 2.2 AA

**VRM procedure:** "Run axe-core (or equivalent) scan; manual keyboard-operability pass over all
experimenter controls."
**Pass criterion:** "0 AA contrast/focus violations; 100 % of controls keyboard-operable."

### 1.1 Contrast — 120 distinct pairs, computed (1.4.3, 1.4.11)

Every pair below is a computed ratio between two parsed colour values, with the threshold taken from
the computed font size and weight (3:1 at ≥ 24 px or ≥ 18.66 px bold; 4.5:1 otherwise; 3:1 for
non-text). Nothing here is copied from a CSS comment — and one CSS comment turns out to be wrong.

**Three pairs fall below their AA threshold. All three are named here.**

| # | Ratio | Needs | Pair | Where | Why it matters |
|---|---:|---:|---|---|---|
| **A-1** | **2.99:1** | 3:1 | `--rule #8d96a3` border on `--surface #ffffff` | `#participant-index`, `#ordering-index`, `#practice-count` (3 controls) | The input's fill **is** the section's fill, so this 1 px border is the *only* thing that identifies the control (1.4.11). `testbed.css` states `--rule: #8d96a3; 3.1:1 on --surface` — the real value is **2.9898:1**. It misses by 0.01. |
| **A-2** | **3.97:1** | 4.5:1 | `#8a7a5e` 12 px on `#fdf9ef` | the "pencil only" label inside Figure 5 (the envelope) | Text inside `<svg role="img">` is an image of text, so 1.4.3 applies. |
| **A-3** | **4.18:1** | 4.5:1 | `#8a7a5e` 12 px on `#ffffff` | the "stamp" label inside Figure 5 | Same. |

**Remediation, for the lead — three one-line CSS/markup changes, none of which touches behaviour:**

- **A-1:** darken `--rule` from `#8d96a3` to `#8a929f` (3.14:1) or darker. It is used for input
  borders, the read-only `<output>` frames and figure frames; nothing else depends on its exact value.
- **A-2 / A-3:** change the two `fill="#8a7a5e"` labels in the Figure 5 SVG to `#7a6a4e`
  (5.25:1 on `#ffffff`, 4.99:1 on `#fdf9ef`) or bump them from 12 px to 14 px and darken slightly.

Neither file is in P4-T4's scope, so **nothing was changed**; the numbers and the fixes are recorded
for whoever owns the change.

**Everything else clears AA, including the surfaces this phase added.** Worth recording:

| Surface | Lowest measured pair | Result |
|---|---:|---|
| Body text, article | `#14181f` on `#ffffff` 17 px | 17.79:1 |
| Prompt banner | `#48505c` on `#eef1f6` 13 px | 7.19:1 |
| Experimenter panel text | `#48505c` on `#ffffff` 12 px | 8.14:1 |
| Panel error state (`#panel-message[data-kind='error']`) | `#8a1c1c` on `#fbeaea` 14 px bold | 7.97:1 |
| Consent gate | `#14181f` on `#ffffff` 16 px | 17.79:1 |
| RTLX / SUS forms | `#48505c` on `#ffffff` 13 px anchors | 8.14:1 |
| Guide plate label | `#14181f` on `#ffffff` 15 px | 17.79:1 |
| Guide path chip | `#ffffff` on `#1a4fd6` 15 px | 6.70:1 |
| Focus ring `--focus #0b3fb8` | against `#f4f6f9` / `#ffffff` / `#eef1f6` | 8.02 / 8.68 / 7.67:1 |

### 1.2 The guide over content — 16 pairs, 4 of them thin (reported, not failed)

The guide plate is opaque by design (LOFI §2.2 rule 5). **The arms are not**: a 4 px bar in
`#1a4fd6` is painted over whatever the stroke origin landed on. Measured against every distinct
opaque fill the content box declares:

| Fill it crosses | Where | Ratio |
|---|---|---:|
| `#1a4fd6` | the hub dots and legend key in Figure 3 — *the same blue as the arm* | **1.00:1** |
| `#48505c` | axis lines and axis labels, Figures 2 and 4 | 1.22:1 |
| `#4f7a52` | the five bars of Figure 2 | 1.35:1 |
| `#14181f` | dark figure label text | 2.65:1 |
| `#a9c694` … `#ffffff` (12 more fills) | everything else | 3.57:1 – 6.70:1 |

These are reported as **WARN**, not FAIL: whether an arm crossing a bar is "required to understand"
is a 1.4.11 judgement, and the arm is a transient overlay during a held button. **The lead should
know it exists**, because the arm over the Figure 3 hub dots is *literally invisible* — same colour,
no outline. A 1 px white casing on `.prism-guide__stem` would close it for every fill at once.

### 1.3 Keyboard operability and focus — 86 controls, 0 failures (2.1.1, 2.4.7)

**All 18 experimenter controls are natively focusable and every one is matched by an authored
`:focus-visible` rule that draws a 3 px `--focus` outline at a 2 px offset.** Listed individually,
as the criterion asks:

| Control | Tag | Focus rule |
|---|---|---|
| `#consent-affirm`, `#consent-start` | `input[checkbox]`, `button` | `.consent-gate :is(button, input):focus-visible` |
| **`#panel-toggle`** (the collapse toggle) | `button` | `.experimenter-panel :is(button, input, select):focus-visible` |
| `#recovery-expand`, `#recovery-cancel` | `button` × 2 | same |
| `#participant-index`, `#practice-count` | `input[number]` × 2 | same |
| `#ordering-index` | `select` | same |
| `#condition-a` … `#condition-d` | `input[radio]` × 4 | same |
| `#condition-confirm-apply`, `#condition-confirm-cancel` | `button` × 2 | same |
| `#start-practice`, `#start-block`, `#end-block`, `#export-button` | `button` × 4 | same |

**The questionnaire forms pass too**, and they are the participant's surface: 6 RTLX sliders, 50 SUS
radios, 2 submit buttons and `#questionnaire-continue` all match
`.questionnaire-gate :is(button, input):focus-visible`. The 8 article links and the skip link match
`a:focus-visible`. **No rule anywhere sets `outline: none`.** No element carries a positive
`tabindex`; exactly one `autofocus` exists (the consent checkbox); the rendered guide layer holds
**0 focusable elements** and is `aria-hidden="true"`, so it never enters the tab order.

Every element the modules bind a listener to was checked against the markup:

| Bound control | Tag | Events | Verdict |
|---|---|---|---|
| `#consent-start` | `button` | `click` | keyboard-operable |
| `#questionnaire-continue` | `button` | `click` | keyboard-operable |
| `#testbed-content` | `main` | `pointerdown/move/up/cancel` | **not a control** — the stroke surface, i.e. the technique under study, which NFR-06 scopes out by its own wording (see §3.1) |

`panel.js` binds its controls through its own element map, so they appear in the focus table above
rather than in this one; all 18 are `button`, `input` or `select`.

### 1.4 Names, labels and alternatives — 92 checked, 0 failures (1.1.1, 3.3.2, 4.1.2)

Every form control has a real accessible name: `#participant-index` → "Participant index",
`#ordering-index` → "Ordering index", `#practice-count` → "Practice trials", the four condition
radios → their `<label for>` text, `#consent-affirm` → the whole consent sentence. All 56
questionnaire controls take their name from a generated `<label for>`; all 6 figure `<svg>`s carry
`role="img"` and a descriptive `aria-label`; there are no `<img>` elements without `alt` because
there are no `<img>` elements at all.

### 1.5 Structure — 9 checks, 9 pass

139 ids across the page, the two generated forms and the guide layer, **all unique**; every
`aria-labelledby` / `aria-describedby` / `aria-controls` / `for` resolves to a real id (including
`#panel-toggle[aria-controls="panel-body"]`); 17 headings with no skipped level and exactly one
`h1`; `lang="en"`; zoom not blocked; a skip link to `#testbed-content`.

### 1.6 Status messages — 8 announced, 5 not (4.1.3, AA)

`#consent-status`, `#export-status` and `#panel-message` carry `role="status"` + `aria-live="polite"`;
`#participant-id` and `#block-order` are `<output>`, whose implicit role *is* `status`; the three
banner slots inherit `aria-live="polite"` from `.slot-body`.

**Five script-written regions are not announced** — `#status-block`, `#status-trial`,
`#status-engine`, `#export-counts` and `#condition-confirm-text`. All five are experimenter-facing.
The first four are continuously-updating read-only status; announcing them on every trial would be
noise, which is a legitimate reason not to make them live. `#condition-confirm-text` is different:
it is a **confirmation prompt that appears in response to an operator action** and is the one of the
five that a screen-reader user would actually miss. Recorded as a WARN for the lead, not fixed here.

### 1.7 Target size — 5 controls under 24 × 24 px on declared geometry (2.5.8, AA in WCAG 2.2)

| Control | Declared | Spacing | Note |
|---|---|---|---|
| `#consent-affirm` | 20 × 20 px | isolated on the card | below the minimum on declared geometry; its `<label>` is the whole consent sentence, so the real target is far larger |
| `#condition-a` … `#condition-d` | 18 × 18 px | 6 px row gap → **24 px between centres** | the 2.5.8 spacing exception holds at exactly 24 px on declared geometry; each has a clickable `<label>` |

Reported as WARN, never FAIL: the real hit area includes the bound `<label>` and the rendered box is
a browser question. **A human should confirm these five in a browser** (§3.1).

---

## 2. NFR-07 — local-only data, no PII, consent gate

**VRM procedure:** "Full session with DevTools network capture; schema review of exported JSON;
attempt to start without consent."
**Pass criterion:** "0 network requests carry study data; 0 PII fields; start blocked before consent."

### 2.1 Zero network requests, proved by running the session

Before a single module was imported, nine egress APIs were replaced by traps that **throw and record
the call with its stack**: `fetch`, `XMLHttpRequest.open/send`, `new WebSocket`, `new EventSource`,
`new Worker`, `importScripts`, `navigator.sendBeacon`, `window.open`, `form.submit`.

A whole session then ran through the real testbed:

| Step | Trials | Questionnaires |
|---|---:|---:|
| consent given | 0 | — |
| block 1 (A) — 2 practice + 24 logged + RTLX | 26 | 1 |
| block 2 (B) — 2 practice + 24 logged + RTLX | 52 | 2 |
| block 3 (D) — 2 practice + 24 logged + RTLX | 78 | 3 |
| block 4 (C) — 2 practice + 24 logged + RTLX, then the SUS | 104 | 5 |

**104 right-drags drawn through the real engine** (some held still past the FR-10 dwell, so the
guide bloomed and pruned during the audit too), **104 trial records** (96 logged + 8 practice),
**4 RTLX + 1 SUS**, **4 exports** (protocol §9.1, one after each block), 74 746 bytes in the last
file. Command effects were the **real** `createDomEffects`, not a stub.

> **NETWORK REQUESTS ATTEMPTED: 0.** No trap fired at any point in the session.

Local host calls the commands did make, printed rather than hidden: `window.scrollTo` × 17 (the
scroll commands) and `navigator.clipboard.writeText` × 8 (the FR-08 copy commands, carrying page
content such as `a selected passage` — never study data). Neither is network traffic; both are named
in SRS §5.2.

A static scan backs this up: **20 source files** (the page, all stylesheets, every testbed module and
every engine module) with comments stripped first, searched for network calls, remote URLs, remote
`@import`, `localStorage` / `sessionStorage` / `indexedDB` / `document.cookie`, analytics or
telemetry names, and extension messaging. **0 hits in all six categories.** The only path data takes
out of the page is FR-19's `Blob → createObjectURL → anchor.click() → revokeObjectURL`, which writes
a local file and issues no request.

### 2.2 Zero PII — 61 fields reviewed one by one

Every leaf of the exported JSON, with its type and the values actually seen:

| Group | Fields | What they hold |
|---|---|---|
| Envelope | `schema`, `schemaVersion`, `label`, `exportedAt`, `exportedAtIso`, `trialFields[]` | the schema name, version 1, the §9.1 label, the host clock, and the 13 FR-17 field names |
| Session | `participantId` (5), `participantLabel` (**`P-05`**), `orderingIndex`, `startedAt`, `consent.{affirmed, at, documentVersion}`, 9 × `counts.*` | **the index is the only identity in the file** |
| Trials × 104 | the 13 FR-17 values: `condition`, `trialNumber`, `phase`, `promptedCommand`, `resolvedContext`, `tokens[]`, `executedCommand`, `correct`, `strokePath[].{x,y,t}` (373 points), `captureStartAt`, `releaseAt`, `guideOnsetAt` | closed vocabularies and numbers only |
| Questionnaires × 5 | `participantId`, `instrument`, `condition`, `runOrdinal`, `responses.*` (6 RTLX scales / 10 SUS items), `recordedAt` | integers only |

**Result: 0 of 61 fields carry personal data, and there is no free-text field anywhere in the file.**
Every string value in the export is either a member of a vocabulary declared in source (`RTLX`,
`SUS`, `A`–`D`, `page`/`link`/`image`/`selection`, `practice`/`test`, the 16 command ids, the tokens
`U D L R`, the RTLX scale ids, the SUS item ids, the 13 field names, `prism-session-export`,
`session`, `none`), or an ISO timestamp, or `P-05`. No key name matches any of the 16 personal-data
patterns the checker tests.

The structural guarantee behind this is worth restating: **the UI has no free-text input at all.**
The consent screen has none by design (CONSENT §2.2), the panel's only text-ish inputs are
`type="number"` bounded 1–16 and 2–8, and the questionnaires are sliders and radios. A participant
cannot type a name because there is nowhere to type one.

### 2.3 The consent gate — 9 attempts, 9 blocked

| Attempt | Result | Evidence |
|---|---|---|
| The gate on a fresh load | **blocked** | `#consent-gate hidden=false` — it covers the viewport before anything else |
| *Start practice* before consent | **blocked** | panel refuses: "Record consent before starting a block (NFR-07)." |
| *Start logged block* before consent | **blocked** | 0 trials written, no prompt |
| A full right-drag drawn before consent | **blocked** | 0 trials written |
| *Start session* with the box unticked | **blocked** | "Tick the box to record consent. Nothing can start, and nothing is logged, until it is." |
| `logger.recordTrial()` called directly | **blocked** | throws: "consent has not been recorded — NFR-07 blocks every trial until it is" |
| `recordConsent({ affirmed: false })` | **blocked** | `recorded=false reason=not-affirmed` |
| A reload after consent (protocol §9.1 crash recovery) | **blocked** | gate closed after consent, then **a fresh load has `hasConsent=false` and the gate open again** — consent does not persist |
| *Export* pressed before consent | **blocked** | the file carries 0 trials and `consent: null` |

---

## 3. What was NOT checked

This section is the point of the audit as much as §1 and §2 are. **Neither tool ran a browser, and
neither is axe-core.** The following WCAG 2.2 AA criteria and NFR-07 procedures are *not* covered by
anything above, and no verdict in this file should be read as covering them.

### 3.1 NFR-06 — criteria only a human or a real browser can judge

| Criterion | Why the checker cannot decide it | Who must |
|---|---|---|
| **1.4.10 Reflow (400 % zoom)** | needs a rendering engine; only the declared 375 px and 1440 px rules were evaluated | a human, in a browser at 400 % |
| **1.4.12 Text spacing** | needs a renderer to apply a user stylesheet and detect clipping | a human |
| **2.4.3 Focus order — *sense*** | DOM order is proven; whether the order is *meaningful* is a judgement | a human, tabbing the page |
| **2.4.7 / 2.4.11 Focus appearance and obscuring** | the authored ring is measured, but whether the fixed banner (z 30) or the docked panel (z 35) covers a focused control at some scroll position is a rendered question | a human |
| **2.5.8 Target size — rendered** | only *declared* width/height were read; the `<label>` hit area and the UA-drawn checkbox, radio and slider thumb were not measured. **§1.7's five controls are unresolved** | a human, in a browser |
| **1.4.11 for the UA-drawn widgets** | the checkbox tick, the radio dot and the range track/thumb are painted by the browser, not by our CSS | a human |
| **Forced colours / high contrast** | the `@media (forced-colors: active)` block resolves to the *user's* system colours; no author value exists to measure | a human, in Windows high-contrast mode |
| **1.4.3 over images** | a guide plate or arm over a raster image sits on arbitrary pixels; only the declared SVG fills were measured (§1.2) | a human |
| **Motion (2.2.2, 2.3.1)** | source declares `transition: none` / `animation: none` on the guide and there is no other animation, but a rendered check is a human one | a human |
| **Screen-reader output** | nothing in this repository can produce it; role/name/value here are derived from source, not from an accessibility tree | a human with NVDA (Windows) and VoiceOver (macOS) |
| **2.5.7 Dragging movements** | **the technique under study.** The right-drag has no keyboard or single-tap alternative. NFR-06 scopes it out in its own wording ("all interface elements other than the gesture technique under study"), and the native context menu (FR-02) is still there for the same commands — but **the study task itself cannot be performed without a pointing device.** That is a recruiting and eligibility fact, not a defect the testbed can fix | the lead, in `RECRUITING.md` |

Also not evaluated: the two media queries `(forced-colors: active)` and
`(prefers-reduced-motion: reduce)`; and the checker's own selector support has limits — it reports
any selector construct it does not implement, and on this page it reported none.

**Suggested human pass, ~30 minutes, once, before Phase 5** (`npm run serve`, Chrome + one other):
tab the whole page from load to export and watch the ring; repeat at 400 % zoom; repeat in Windows
high-contrast; measure the five §1.7 controls with the browser's own box inspector; run one block
with NVDA on and confirm the consent gate, the refusal message and the RTLX read sensibly.

### 3.2 NFR-07 — what the traps cannot see

- **A DevTools network capture is still owed.** The traps prove *the application* issues no request.
  A browser can still emit traffic this process never sees — favicon, DNS prefetch, an extension.
  The page loads three local files and one local module and nothing else, but VRM's stated procedure
  is a capture, and only the study machine can produce it.
- **`npm run serve` serves over localhost.** That is a loopback request for the page itself, not a
  request carrying study data. Whether the study machine is otherwise offline is an operator matter.
- **Nothing here covers the exported file after it is written** — where it is stored, backed up or
  synced. Protocol §9.1 and the consent text own that, and a cloud-synced Downloads folder would
  break NFR-07 without a single line of code changing.
- **The clipboard** receives page content during the copy commands (§2.1). Sanctioned by SRS §5.2,
  not network traffic, and it carries no study data — but it does leave the page's sandbox, so it is
  named rather than omitted.

---

## 3.3 Addendum — the human pass ran, 2026-09-22. What §3.1 and §3.2 now have.

**Full record: `M4-M5-RESULT-SHEET.md`.** §3.1 and §3.2 above are **unchanged** — this addendum records
what was executed against them, in the same style as the X-T11 addendum. **24 of 31 rows pass, 0 fail.**

**§3.1 — NFR-06.** Eleven criteria were listed as undecidable by the checker. Nine now have verdicts:

| Criterion | Result |
|---|---|
| **1.4.10 reflow (400 %)** | **PASS.** Measured at **320 / 375 / 440 CSS px** — `scrollWidth` 305 / 360 / 425, **0 px overflow, 0 elements overflowing, no horizontal scrollbar.** 320 px is the canonical width. Operator confirmed no clipping at 400 % zoom |
| **1.4.12 text spacing** | **PASS** — operator, 400 % zoom with the spacing override |
| **2.4.3 focus order — sense** | **PASS, accepted by the student.** 21 focusable elements; the twelve experimenter controls precede the article, accepted because the skip link at position 1 exists to jump them |
| **2.4.7 / 2.4.11 focus appearance and obscuring** | **PASS.** Each of the 21 was focused in turn and hit-tested at its own centre: **0 obscured**, and **0** resolve to `outline-width: 0`. The z-30 banner and z-35 panel cover nothing on the tabbing path |
| **2.5.8 target size — rendered** | **PASS, and §1.7's five are resolved — see below** |
| **1.4.11 UA-drawn widgets** | **PASS** for checkbox tick and radio dot in forced colours (operator). **Range track/thumb NOT RUN** — the RTLX sliders only render after a completed block, and none was completed in high contrast |
| **Forced colours** | **PASS** on the guide plate and arms, and on the guide over the raster image (operator screenshots) |
| **1.4.3 over images** | **PASS** — guide bloomed in image context over the herbarium photograph, all 3 commands legible |
| **Motion (2.2.2, 2.3.1)** | **PASS, both branches.** Scripted sweep: **0 page elements** carry a non-zero `transition-duration` or named `animation`. Re-run by the operator with reduced motion **off**: `reduce-motion active: false \| page elements animating: 0` |
| **Screen-reader output** | **PARTIAL. The refusal message is spoken** — *Start session* with consent unticked announces the refusal (operator, **Narrator**). **Rows 21, 23, 24 remain not run**, and **NVDA is not installed on this machine**, so the tool §3.1 names was not the tool used |
| **2.5.7 dragging movements** | unchanged — a recruiting and eligibility fact, not a testbed defect |

**§1.7's five controls — resolved, and not as predicted.** Measured in Chrome 153, DPR 1.5, viewport
1707 × 898, in CSS pixels:

- **`#consent-affirm` was never a 20 px target.** Its bound `<label>` is hit-testable across
  **482 × 49.6 px** (`elementFromPoint` returns `LABEL` at centre and left edge). The WARN was an
  artefact of reading declared geometry. **Resolved — pass.**
- **The four condition radios cannot meet 24 × 24 and never will.** Composite target (input ∪ label)
  is **22.4 px tall** — the label line-height governs, 1.6 px short. They pass 2.5.8 **solely** via
  the spacing exception. **Rendered centre-to-centre is 28.39 px, not the 24 px §1.7 inferred** — the
  declared-geometry estimate was conservative by 4.39 px, so the exception holds with margin rather
  than at the boundary. **Any CSS change tightening the row gap below 24 px centre-to-centre fails
  2.5.8 outright**; that is now the standing constraint on this component.

**§3.2 — NFR-07. The owed capture exists.** `nfr07-capture-2026-09-22.har`, taken in a throwaway
Chrome (`--disable-extensions`, fresh `--user-data-dir`) across a **complete session** — load,
practice block, logged block, questionnaire, export, participant P-16, ordering index 4, block order
[D] → A → C → B.

**20 entries · every origin `http://localhost:8080` · every status 200 · zero non-localhost.**
Parsed and validated by the lead, not accepted on a screenshot. **§3.2's first bullet — "a DevTools
network capture is still owed" — is discharged.**

Two corrections to §3.2 while it is being read:

1. **"The page loads three local files and one local module" undercounts badly.** It loads **20
   same-origin assets** — 1 HTML, 2 CSS, 17 JS modules. The HAR enumerates them.
2. **The extension risk §3.2 names in the abstract is real on this machine.** An earlier capture in
   the everyday profile found **four extension IDs emitting requests**, and the console recorded
   `[jobright] helper runtime activation matched`, with
   `{host:'localhost', pathname:'/src/testbed/index.html', reason:'jobright_domain'}` — a
   job-application extension **activating a content script inside the testbed page**. It shares the
   page's event stream, which is the path FR-01, FR-02 and FR-24 are measured on. **Sessions must run
   from a clean profile with extensions disabled, and that fact recorded per session** (now written
   into `STUDY-PROTOCOL.md` §10.1, task Z-T1).

   **Attribution corrected 2026-09-22**, once `chrome://extensions` was opened for the T9 run. The
   four IDs were **PRISM itself** (`cpikhioecobpgkhdomicjfpneblhfnag`), **Jobright Autofill**
   (`odcnpipkhjegpefkfplmedhmkmmhmoko`), **Simplify Copilot** (`pbanhockgagggenencehbnadejlgchfc`),
   and one unidentified UUID-form ID. An earlier note in this addendum's source sheet attributed the
   first to Claude in Chrome; that was wrong — **Claude's own ID never appeared in the capture.**
   **The correction strengthens the finding:** PRISM's content script matches `http://*/*`, so the
   extension was **already installed and injecting into the testbed page** while the pre-pass ran.
   Seven extensions are installed on the machine in total. None of this touches the clean-profile
   capture, which ran with `--disable-extensions` and remains the evidence for this row.

**Still open on §3.2's other clauses:** whether the study machine is offline during sessions, and
**whether the Downloads folder is cloud-synced** — OneDrive is present on this machine, so the second
is live rather than theoretical. Exports land in Downloads; a synced folder sends study data off the
machine without a line of code changing.

**Verdict movement.** NFR-06 stays **PARTLY MET** — three screen-reader rows and one forced-colours
row are unrun, and the tool named in §3.1 was substituted. **NFR-07's capture clause is satisfied.**
Changing either VRM row is a `docs/VRM.md` edit and needs the student's authorisation; nothing in
this addendum touches it.

---

## 4. Judgement, and what the lead has to decide

The task asked for a plain judgement on the residual gap, since this study puts human participants
in front of this software.

**My judgement: the residual gap is acceptable to carry into the pilot, and not acceptable to carry
into Phase 5 unclosed.** The reasoning:

1. **Nothing found is a barrier to taking part.** The three contrast failures are a 0.01 miss on an
   input border and two 12 px labels inside a decorative figure that is not part of any task. No
   control is unreachable, unlabelled or unfocusable; the consent gate and both questionnaires are
   fully keyboard-operable with a measured focus ring.
2. **The uncovered criteria are uncovered, not passed.** §3.1 is a list of things nobody has checked
   yet, and it includes the ones most likely to hurt a real user (screen-reader output, zoom,
   high-contrast). Claiming NFR-06 on this file alone would be a false claim, which is why the
   verdict at the top says PARTLY MET.
3. **Installing axe-core was the alternative, and it is forbidden** by NFR-09 and CONTEXT.md. I did
   not install it. If the lead decides the residual gap is unacceptable, the decision is theirs and
   the cost is a dependency plus a browser runner, not a code change here.

**Three things for the lead:**

- **Fix or waive A-1, A-2, A-3** (§1.1). Three one-line changes, none behavioural. Until then NFR-06
  cannot be marked pass.
- **Book the 30-minute human pass** in §3.1 before Phase 5, and the DevTools capture in §3.2 during
  the pilot — the pilot session is already a full session on the study machine, so the capture costs
  one extra DevTools tab.
- **Decide the pointer-only question** (§3.1, last row). The study cannot be done without a pointing
  device. That belongs in recruiting material, not in the software.

Two smaller items, recorded and not fixed: the guide arm invisible over the Figure 3 hub dots
(§1.2), and `#condition-confirm-text` not being announced (§1.6).

---

## 5. Reproducing this

```
node tools/audit/a11y.mjs          # exit 1 — the 3 findings of §1.1
node tools/audit/privacy.mjs       # exit 0 — §2
node tools/audit/a11y.mjs --json   # the same findings, machine-readable
npm run verify                     # 567 tests, exit 0
```

Both reports are deterministic — no wall-clock, no durations, no absolute paths — so two runs are
byte-identical and any drift shows up in a diff. `tools/audit/README.md` describes how each checker
works and what it refuses to claim.

---

## Lead finding, 2026-09-19 — the guide is discoverable only after the arm gate

**Observed:** the operator triggered a gesture in the testbed and reported no guide appearing.

**Not a defect.** The guide's dwell watcher is armed only once the engine reports the FR-01 arm, and FR-10
says "during active capture". Capture requires **> 10 px of movement** while the secondary button is held.
So the guide requires **press → move past 10 px → then hold still 250 ms**. Pressing and holding still from
the outset arms nothing, so nothing can bloom. The implementation matches FR-01 and FR-10 exactly.

**The finding is about discoverability, and it matters to the study.** "Press and wait for help" is the
natural instinct — it is what the operator did, and they built the system. A participant with that instinct
in condition B or D dwells, sees nothing, concludes there is no help, and proceeds unguided. They would then
be **functionally in the unguided condition while counted in the guided one**, which attenuates precisely the
interaction effect the study exists to measure (handoff §3). A quiet misclassification of that kind is worse
than a visible failure, because the data looks clean.

**Carry into the pilot (PILOT-GUIDE.md):** watch whether piloters discover the guide unprompted in B/D, and
record how. Do not prompt them before first contact — the point is whether it is discoverable, not whether it
works once known.

**Options if the pilot confirms it, for the student to weigh — none applied:**
- Say it explicitly in the §6.1 familiarization script: move first, then hesitate.
- Arm the dwell watcher from `pointerdown` rather than from the FR-01 arm, so a press-and-hold blooms too.
  **This is an SRS change** — FR-10 says "during active capture" — and it interacts with FR-02's context-menu
  gate, since a press that never moves is a right-click the participant may well want.
- Leave it, and treat guide discovery as part of what the familiarization demonstration teaches.

Threshold and requirement changes remain the pilot's call under A-1, not the lead's.

---

## Addendum, 2026-09-20 (X-T11) — the checker now verifies enumerated fields instead of flagging them

**Why this exists: the checker cried wolf on a field that was not a risk.**

X-T6 added FR-17 field 14, `guideTrigger`, to the trial record. The next run of
`node tools/audit/privacy.mjs` reported **1 violation**:

```
FAIL  trials[].guideTrigger  null | string  104  null | mid-stroke  free text — a person could be named here
```

That was a **false positive**. `guideTrigger` holds one of exactly two names — `press-hold` or
`mid-stroke` — and the audit's own *values seen* column showed nothing else across all 104 records.
The §2.2 review only knew two categories of string: a member of one of the vocabularies gathered in
`allowedStrings()`, or free text. A new closed vocabulary that nobody had added to that set landed
in the second category by default.

**The fix was not an exemption.** Silencing the field would have swapped a false positive for a
blind spot: a name written into `guideTrigger` by some future bug would then have passed unread.
An audit that is waved through once is worth nothing, and this one is the evidence for NFR-07.

### The enum check

`privacy.mjs` now has a third category of string field: **enumerated**. `ENUMERATED_FIELDS` declares
a field path together with the closed set of values it may hold, and the set is **imported from the
module that defines it** — `GUIDE_TRIGGERS` from `src/testbed/guide.js` — never retyped here, so the
audit cannot drift from the source. Whether the field may be empty is read from
`CONDITIONAL_TRIAL_FIELDS` in `src/testbed/logger.js`, so FR-17's own list of conditional values
stays the single authority on that too.

The rule is **stricter** than the heuristic it replaces, not laxer:

| | Free-text heuristic | Enum check |
|---|---|---|
| Passes when | the string is a member of *any* declared vocabulary in the export | *every* value at that path is a member of *this field's* set |
| `press-hold` in some other field | would pass, had it been added to `allowedStrings()` | still FAILs — the permission is scoped to the path |
| An unexpected value | "free text — a person could be named here" | FAIL naming the offending value and the set it violated |

Scope is deliberately narrow. **Only fields explicitly declared in `ENUMERATED_FIELDS` are treated
this way; every other string field keeps the conservative free-text treatment**, and nothing was
added to `allowedStrings()`, so a trigger name appearing anywhere else in the file would still fail.

### Result — 0 violations, `guideTrigger` PASSing because it was verified

Real output of `node tools/audit/privacy.mjs` (exit 0), §2 row and the new §2a:

```
PASS  trials[].guideTrigger  null | string  104  null | mid-stroke  verified value by value against
      the closed set {press-hold | mid-stroke} declared in GUIDE_TRIGGERS, src/testbed/guide.js

2a. ENUMERATED FIELDS — a closed set declared in source, checked value by value

RESULT  FIELD                  PERMITTED SET              DECLARED IN                           EMPTY?        VALUES CHECKED                        OUTSIDE THE SET
------  ---------------------  -------------------------  ------------------------------------  ------------  ------------------------------------  ---------------
PASS    trials[].guideTrigger  {press-hold | mid-stroke}  GUIDE_TRIGGERS, src/testbed/guide.js  null allowed  104 values: mid-stroke x20, null x84  0
```

All **104** values at that path were checked individually: 20 `mid-stroke`, 84 `null` (no guide
bloomed — the FR-17 conditional case), **0 outside the set**. The field review now covers **62**
fields rather than the 61 of §2.2, because field 14 joined the record after that section was written.

### Proof that the check bites — the negative control

A check that cannot fail proves nothing, so the tool now injects values it must reject and prints
the result. Each declared member, `null`, and five out-of-set values go through the classifier
directly; the last row splices a name into `trials[0].guideTrigger` of the real export and takes it
through the whole §2 walk, so the end-to-end path is proved and not just the unit:

```
2b. NEGATIVE CONTROL — the same check, fed values it must reject

RESULT       FIELD                  VALUE INJECTED                              EXPECTED  GOT   WHY
-----------  ---------------------  ------------------------------------------  --------  ----  ----------------------------------------------------------------
AS EXPECTED  trials[].guideTrigger  "press-hold"                                PASS      PASS  a declared member of the set
AS EXPECTED  trials[].guideTrigger  "mid-stroke"                                PASS      PASS  a declared member of the set
AS EXPECTED  trials[].guideTrigger  null                                        PASS      PASS  conditional per CONDITIONAL_TRIAL_FIELDS, src/testbed/logger.js
AS EXPECTED  trials[].guideTrigger  "Rebecca Whitfield"                         FAIL      FAIL  "Rebecca Whitfield" is outside the declared set {press-hold | mi
AS EXPECTED  trials[].guideTrigger  "PRESS-HOLD"                                FAIL      FAIL  "PRESS-HOLD" is outside the declared set {press-hold | mid-strok
AS EXPECTED  trials[].guideTrigger  "press_hold"                                FAIL      FAIL  "press_hold" is outside the declared set {press-hold | mid-strok
AS EXPECTED  trials[].guideTrigger  ""                                          FAIL      FAIL  "" is outside the declared set {press-hold | mid-stroke} (GUIDE_
AS EXPECTED  trials[].guideTrigger  7                                           FAIL      FAIL  7 is outside the declared set {press-hold | mid-stroke} (GUIDE_T
AS EXPECTED  trials[].guideTrigger  "Rebecca Whitfield" spliced into trials[0]  FAIL      FAIL  "Rebecca Whitfield" is outside the declared set {press-hold | mi

9 injected values classified exactly as required — the enum check fails when it should.
```

Note the near-misses: `PRESS-HOLD` and `press_hold` are rejected, so a typo or a casing change in
source cannot quietly satisfy the audit. **A negative-control row that did not behave as required is
itself counted as a violation** and exits 1 — the checker refuses to certify a check it cannot prove
still fires. The summary line now reads:

```
SUMMARY: 0 network attempts · 0 PII fields · 0 blind enum checks · 0 consent bypasses · 0 static findings.
privacy: NFR-07 holds on every clause tested here.
```

### For the next reader

- **Adding a field with a closed set?** Declare it in `ENUMERATED_FIELDS` with its set imported from
  the defining module. Do not add its values to `allowedStrings()` — that would permit them
  everywhere in the file instead of at the one path where they belong.
- **Adding a genuinely open string field?** It will FAIL, and it should: NFR-07's structural
  guarantee is that no free-text value ever reaches the export.
- Output remains deterministic (two runs diff clean). `npm run verify` exits 0 — **665 tests**.
  No file under `src/` was changed by this task.
