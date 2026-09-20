# Accessibility and privacy audit harness

**Phase 4 instruments (P4-T4).** Two zero-dependency checkers that produce the evidence VRM rows
**NFR-06** (WCAG 2.2 AA) and **NFR-07** (local-only data, no PII, consent gate) ask for — the two
requirements that protect the participant rather than the technique.

```
node tools/audit/a11y.mjs         WCAG 2.2 AA source checks; exit 1 on any FAIL
node tools/audit/privacy.mjs      NFR-07 runtime + schema + gate checks; exit 1 on any violation
node tools/audit/a11y.mjs --json  the same findings as JSON (both tools)
node tools/audit/<tool> --help
```

Both print deterministic reports: no wall-clock, no durations, no absolute paths, so two runs are
byte-identical and a report can be diffed across commits.

```
node tools/audit/a11y.mjs > a.txt ; node tools/audit/a11y.mjs > b.txt   # a.txt == b.txt
```

The findings of the run that produced `docs/pipeline/AUDIT-P4.md` are recorded there, with the
remediation list. This file describes the instruments.

---

## `a11y.mjs` — what it is, and what it is **not**

**It is not an axe-core scan, and not an equivalent of one.** NFR-06's VRM procedure names
axe-core; this project installs nothing (NFR-09, CONTEXT.md), so the alternative is a checker built
from what is decidable in source. It has **no layout engine, no accessibility tree, no renderer and
no screen reader.** Every run ends with a `WHAT THIS RUN COULD NOT CHECK` section naming the WCAG
2.2 AA criteria it cannot decide; nothing it prints licenses the claim "0 AA violations".

### How it gets its numbers

1. **It parses the real page.** `src/testbed/index.html` is walked into a tree; `testbed.css`,
   `guide.css` and the inline `<style>` block are parsed into rules.
2. **It audits the page as it really is.** The RTLX form and the SUS form are built by the real
   `questionnaires.js` into a DOM shim and spliced into the parsed tree at `#questionnaire-mount`,
   and a real guide layer is bloomed by `guide.js` into `<body>`. The generated markup is audited,
   not a hand-written imitation of it.
3. **It runs a small cascade.** Selectors are matched with real specificity plus source order,
   including `:is()`, attribute selectors, structural pseudo-classes and the `>` `+` `~`
   combinators; `var(--x)` is resolved from `:root`; `color`, `font-size` and `font-weight` inherit;
   translucent backgrounds (`rgba`, `opacity`) are composited down the ancestor chain.
4. **It computes contrast, it does not read it from a comment.** Relative luminance and the WCAG
   ratio are computed for every element that carries text. The checker's maths agrees with the WCAG
   reference pair (`#767676` on `#ffffff` = 4.54:1).
5. **It replays the states the CSS declares.** Every `[data-*='…']`, `:disabled`, `:hover` and
   `:focus-visible` rule is discovered and re-run as a forced state, so the error, disabled, hover
   and focused palettes are measured rather than assumed. Both viewports named in the UI
   requirements (1440 px and 375 px) are evaluated.
6. **It measures the guide where it is actually painted.** The guide arms and plate edge are
   measured against every distinct opaque fill the content box declares, not only against the page
   background — a stroke origin can land on any of them.

### The checks

| § | Check | Criteria |
|---|---|---|
| 1 | Every distinct foreground/background pair with its computed ratio and threshold: text, SVG figure text, form-control boundaries, focus rings, guide arms | 1.4.3, 1.4.11 |
| 2 | Every focusable control with its tag, tabindex and the authored `:focus-visible` rule that matches it; every element a module binds a listener to must be natively focusable | 2.1.1, 2.4.7 |
| 3 | Accessible names, `<label for>` / wrapper labels, `alt`, SVG `role="img"` + name | 1.1.1, 3.3.2, 4.1.2 |
| 4 | Duplicate ids, `aria-*` id references, heading order, `lang`, zoom not blocked, skip link, positive `tabindex`, focusables inside the guide overlay | 1.3.1, 2.4.1, 2.4.3, 3.1.1, 4.1.1 |
| 5 | Every region a module writes text into, and whether it is a live region | 4.1.3 |
| 6 | Declared width/height of controls against the 24 × 24 px minimum, with the spacing exception computed from declared gaps | 2.5.8 |

`FAIL` is reserved for something decidable from source. `WARN` marks a row that needs a human or a
browser — an undersized *declared* target box whose real hit area includes a `<label>`, a decorative
rule, a guide arm over a figure fill. The exit code is 1 if any row is `FAIL`.

### SVG figure text

Text inside the article's `<svg role="img">` figures is images of text, so 1.4.3 applies. The
checker finds the fill behind each `<text>` by testing its anchor point against every `<rect>` in
the same figure (transforms are not applied; none are used), falling back to the figure's canvas
rect. Text over a `<path>` or `<ellipse>` is measured against the canvas, which can understate a
failure — that limitation is printed.

---

## `privacy.mjs` — the three clauses of NFR-07

### 1. Zero network requests, proved by running the thing

Before any module is imported, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `Worker`,
`importScripts`, `navigator.sendBeacon`, `window.open` and `form.submit` are replaced by traps that
**throw and record the call with its stack**. A whole session is then scripted through the real
testbed: consent, four blocks of practice + 24 logged trials, every trial answered by a real
right-drag through the real engine (some with the FR-10 dwell, so the guide blooms too), the RTLX
after each block, the SUS at session end, and an FR-19 export after every block per protocol §9.1.

Command effects are the **real** `createDomEffects`, not a recording stub, so the code path a
participant drives is the code path audited. Local host calls the commands legitimately make
(`window.scrollTo`, `history.go`, `navigator.clipboard.writeText`) are recorded and printed with
their payloads rather than hidden — they are not network traffic, and the report says what they
carry.

### 2. Zero PII fields, reviewed field by field

The exported JSON is walked to its leaves. Every distinct field path is printed with its type, how
many times it occurs, the values seen and why it is not personal data. Two rules decide it:

- a **key name** matching any of 16 personal-data patterns (`name`, `mail`, `ip`, `address`, `dob`,
  `student`, `signature`, `photo`, `geo`, `comment`, …) is a failure;
- a **string value** must be a member of a closed vocabulary declared in source (`TRIAL_FIELDS`, the
  FR-08 command table, the contexts, the conditions, the instruments, the RTLX/SUS item ids), or an
  ISO timestamp, or the `P-nn` label, or the `[a-z0-9-]` export label. Anything else is reported as
  free text, because free text is the only place a name could ever land.

### 3. The consent gate, attacked from every direction

Nine attempts, each of which must fail: the gate showing on load; *Start practice* and *Start logged
block* pressed before consent; a full right-drag drawn before consent; *Start session* with the box
unticked; `logger.recordTrial()` called directly; `recordConsent({ affirmed: false })`; a reload
after consent (the gate must close and then reopen on the fresh load); and an export taken before
consent, which must carry zero trials and a null consent record.

### 4. A static scan behind the traps

Twenty source files — the page, the three stylesheets' worth of CSS, every testbed module and every
engine module — are scanned with comments stripped first (so a comment that *names* `fetch` is not
mistaken for a call to it) for network calls, remote URLs, `@import` of a remote sheet, persistent
storage, analytics and extension messaging.

---

## What neither tool can do

Both reports end with their own list. In short:

- **No browser.** Reflow at 400 % zoom, focus order *sense*, focus obscured by the fixed banner or
  the docked panel, rendered target sizes, the UA-drawn checkbox/radio/slider, screen-reader output
  and forced-colours rendering are all human or browser jobs. `npm run serve` and a real pass remain
  necessary.
- **No network capture.** The traps prove the *application* makes no request. A DevTools capture on
  the study machine remains the confirming evidence for NFR-07's stated procedure.
- **The gesture technique is out of scope by NFR-06's own wording** ("all interface elements other
  than the gesture technique under study"). The right-drag has no keyboard equivalent; the native
  context menu (FR-02) remains the non-dragging route to the same commands. Both tools say so rather
  than quietly passing it.
