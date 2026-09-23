# Extension demonstrator — VRM verification record (FR-21, FR-22, FR-23)

**Executed:** 2026-09-20 · **Machine:** Windows 11 (10.0.26200), Node **v24.15.0**, npm 11.14.0 ·
**Repo state:** extension demonstrator complete through X-T3b on the Phase 2 engine and the Phase 4
guide · **644 tests**, `node_modules` absent · **Task:** X-T4.

**Scope.** The three VRM rows the extension demonstrator exists to satisfy: **FR-21, FR-22, FR-23**.
Each is recorded with its VRM procedure verbatim, what was actually run, what was observed, a verdict
and the evidence — the format of `docs/pipeline/VERIFICATION-P4.md`.

**`docs/VRM.md` is read-only** (CONTEXT.md), so at the time of writing its Status column still read
"Not started". This file is the verification record; the matrix is updated by the lead, not by this
task. **Since updated:** the lead moved all three rows to **passed** on 2026-09-22 after the §4
operator run — see §4.4 and `DECISIONS.md`.

**All three rows are `Should` priority (raised 2026-09-22) and the study depends on none of them — see §5 before
scheduling anyone's time against this document.**

---

## 0. Headline — three rows

| Req | Priority | Verdict |
|---|---|---|
| **FR-21** | Should | **PASSED 2026-09-22** — a human ran §4 in Chrome 153.0.8010.53 / Windows 11 25H2 on a trackpad. Background-tab open with the article keeping focus; guide bloomed with **exactly the four** reachable link commands; prune without re-anchor; FR-24 cancel ran nothing; **FR-02 survived both a ≤ 10 px right-click and a dwell-bloom released without movement** |
| **FR-22** | Should | **PASSED 2026-09-22** — the binding survived **a real browser restart**, not a fake `chrome.storage.local` handed to a second constructor. Execution proved through the merged trie, and the deletion control showed the guide **losing the `L` entry** — absence from a visible change, not from inaction |
| **FR-23** | Should | **PASSED 2026-09-22** — warning counts **1 / 2 / 0**, including **both collision kinds at once** on `D`/page/Back, and **both cancellations wrote nothing** ("Nothing was saved.", Saved gestures unchanged) |

**0 rows failed. 3 rows passed. 0 await an operator.** The operator script §4 was executed in full;
results are in **§4.4**. The 28 harness cases below stand as supporting detail, not as the evidence.

> **Priority raised `Could` → `Should` on 2026-09-22** (tenth student-approved amendment, `DECISIONS.md`).
> The extension is now a publicly distributed build, not only a demonstrator. **The study still depends
> on none of it.**

**A prior operator observation exists and is not one of these rows.** An operator has confirmed on a
live Wikipedia page that the real engine loads from `src/engine` under the unpacked extension (X-T1).
That establishes the loader, not the technique: it predates the trigger, the guide, the native
commands and every line of FR-22 and FR-23.

---

## 1. What ran, and on what

| Instrument | What it is | Used for |
|---|---|---|
| `npm run verify` | `check-syntax` + the whole `node:test` suite | the gate; every row's regression evidence |
| `node --test tests/extension-host.test.js` | 28 cases over `gesture-host.js` + `commands-bridge.js` on a DOM shim with a fake `chrome` | **FR-21** |
| `node --test tests/bindings.test.js` | 19 cases over `bindings.js` against a fake `chrome.storage.local` | **FR-22, FR-23** |
| `node --input-type=module -e …` against `src/extension/bindings.js` | `detectCollisions` printed directly for six candidate sequences | **FR-23** (Appendix B) |
| `node --test tests/guide.test.js`, `guide-prune.test.js` | the Phase 4 guide the host drives unchanged | **FR-21**, carried in from `VERIFICATION-P4.md` §5.1–5.2 |

**No browser was opened in this task.** Nothing below is a browser observation. Every `chrome.*` API
named in this record was a stub written by the test file; `chrome.tabs.create`, `chrome.windows.create`,
`chrome.bookmarks.create` and `chrome.storage.local` have never been called by Chrome in this project.

---

## 2. Result — one row per requirement

> **⚠ Read the Verdict column below as history, not as current status.** This section is task X-T4's
> record of **2026-09-20**, when no browser had been opened. Its three *AWAITING OPERATOR* verdicts
> were correct then and are **superseded by the operator run of 2026-09-22** recorded in **§4.4**:
> all three rows now read **PASSED**. The section is kept unedited because it documents exactly what
> the harness could and could not establish — which is the reason the operator run was necessary.

| Req | VRM procedure (verbatim) | VRM pass criterion | What was actually run | Observed | Verdict | Evidence |
|---|---|---|---|---|---|---|
| **FR-21** | "Install the extension; browse to a live article; gesture D on a link; dwell for guide" | Link opens in background tab; guide renders reachable commands | `node --test tests/extension-host.test.js` — 28 cases driving the real `trigger-controller`, `tokenizer`, `trie`, `context-resolver`, `guide.js` and `guide-prune.js` through `gesture-host.js` on a DOM shim with a fake clock and a fake `chrome` | `D` on a link plans `ACTION_BACKGROUND_TAB` and the request **carries the link's URL**; `D` on body text scrolls to bottom instead (context, not markers); the 250 ms dwell blooms **exactly the 4 link commands**; each token prunes; release removes the layer; the 5 privileged cells map 1:1 to worker actions and **nothing else does**; an 8 px right-click still yields the site's menu, a 40 px right-drag suppresses it | **AWAITING OPERATOR** — "install", "browse to a live article" and "opens in a background tab" are a browser, a tab strip and a human. **Not one of those 28 cases installed anything** | §3.1; `tests/extension-host.test.js`; §4 steps 1–10; Appendix A |
| **FR-22** | "Record U,L; bind to scroll-to-top; restart browser; execute" | Binding survives restart and executes | `node --test tests/bindings.test.js` — 19 cases, including `FR-22: U,L bound to scroll-to-top survives a restart and executes` against a fake `chrome.storage.local` whose contents are carried across a **simulated** process boundary | The recorder takes its tokens from the **engine tokenizer** (pointer or keyboard); the command list is fixed and is the context's own §3.2 commands; `U,L → scroll-to-top` is written to the single key `prism.custom-bindings`, read back by a fresh store, merged into the page trie by `createBindingLayer`, and executes; delete removes it from storage; a corrupt or foreign-version payload never becomes a binding | **AWAITING OPERATOR** — the row's verb is **"restart browser"**. A fake storage object handed to a second constructor is not a restarted Chrome; it cannot fail the way a real one can (profile not flushed, `storage.local` cleared with the profile, the options page and the content script disagreeing) | §3.2; `tests/bindings.test.js`; §4 steps 11–18 |
| **FR-23** | "Attempt to bind D where D exists; attempt a non-colliding bind" | Warning + required confirmation for the collision; none otherwise | `node --test tests/bindings.test.js` (the 9 FR-23 cases) plus `detectCollisions` printed for six candidates (Appendix B) | `link D` → **equal**, one warning; `page D` → **equal + prefix**, both reported; `page U,L` → **extension**; `image R` and `selection R` → **no collision, `requiresConfirmation: false`**. A colliding save returns `needs-confirmation` and **writes nothing** until `confirmed` is set; the three kinds are worded differently because they shadow differently; collisions are per context (FR-07) | **AWAITING OPERATOR** — the detector is proved; the **warning** is not. "Warn" and "require explicit confirmation" are claims about a panel in `options.html` that **no human has ever seen**, its focus order and its wording under a real screen reader | §3.3; §4 steps 19–21; Appendix B |

### 2.1 FR-23's Method column says "Test" — read this before shortening the row

`docs/VRM.md` gives FR-21 and FR-22 the method **Demonstration** and gives FR-23 the method
**Test**. That is not a licence to close FR-23 on `tests/bindings.test.js` alone. The row's own
procedure — *"Attempt to bind D where D exists"* — is an **attempt to bind**, and binding happens in
`options.html`. The unit tests exercise `detectCollisions` and `createBindingsStore`, which are the
*decision*; the row's pass criterion is about a **warning** and a **required confirmation**, which are
the *presentation*. §3.3 splits the row on exactly that line. Treat FR-23 as `Test` for the detector
and `Demonstration` for the warning, and close it only when both halves are in hand.

The same caution in one sentence: **no row here may be marked passed on the strength of unit tests.**

---

## 3. What the unit tests cover, and what only a browser can show

### 3.1 FR-21

| Covered by `tests/extension-host.test.js` (28 cases, all passing) | Only a browser can show |
|---|---|
| Context inference from a real press point — link, image, page, and selection beating the link under it (A-7) | That an arbitrary site's DOM — nested spans, overlays, `::before` hit areas — resolves to the context a human would name |
| `D` on a link plans `ACTION_BACKGROUND_TAB` carrying the link URL; the other four privileged cells map to their own actions and nothing else does | That `chrome.tabs.create({ active: false })` actually opens a tab **behind** the current one, and that focus does not move |
| The 250 ms dwell blooms the 4 link commands; each token prunes; release removes the layer | That the guide is **painted**, at the stroke origin, legibly, above the site's own z-index, and is not clipped by a scroll container |
| An 8 px right-click opens the site's menu, before **and** after the guide has bloomed; a 40 px drag suppresses it; the host installs no `contextmenu` listener of its own | That Chrome's own menu is what appears, and that a site with its own menu handler still gets its handler |
| The status surface shows pending → success/error; a worker failure is reported, never thrown | That the banner is visible on a real page and does not sit under fixed site chrome |
| A worker rejection resolves to an error; stop is idempotent and leaves no listeners | That the service worker wakes from idle inside the latency the banner implies |

### 3.2 FR-22

| Covered by `tests/bindings.test.js` | Only a browser can show |
|---|---|
| The recorder's tokens come from the engine tokenizer, by pointer **or** by keyboard; the sequence cap holds | That the pad is operable, focusable and announced in a real options tab |
| `U,L → scroll-to-top` round-trips through a fake `chrome.storage.local` into a fresh store and executes through the merged trie | **That the binding survives an actual Chrome restart.** This is the row. A fake store handed to a second constructor cannot lose the profile write |
| Custom bindings never reach the study vocabulary; delete removes the row from storage | That the content script's read on the **first page load after relaunch** finds it |
| A corrupt row, a foreign `version`, or a refusing storage area degrades to "no custom gestures", never to a broken page | That a real `storage.local` quota or profile-sync interaction does not intervene |

### 3.3 FR-23

| Covered by `tests/bindings.test.js` + Appendix B | Only a browser can show |
|---|---|
| All three kinds detected: equal, prefix, extension — and all kinds reported when one candidate collides several ways | That the **warning is displayed**, names its kind, and is reachable in the tab order |
| A colliding save writes nothing until `confirmed` is set | That the Save button really does not write, and that Confirm/Cancel are distinguishable |
| A free sequence saves in one step with no warning (`image R`, `selection R`) | That the panel does **not** appear in the free case — a silent false positive is invisible to a unit test |
| Collisions are per context (FR-07) | That the wording is intelligible to someone who has not read `bindings.js` |

---

## 4. Operator script — the run that closes all three rows

Self-contained: everything needed is below. No terminal, no `npm install`, no build. **One Chrome
profile, one sitting, ~25 minutes, and one deliberate restart of the browser in the middle.**

**Before you start**

- Chrome desktop, version **102 or later** (`chrome://version` — record the full build string).
- The repository checked out. Nothing to compile: what Chrome loads is the source as written.
- Use a profile you are willing to restart. Step 21 cleans up the gestures you add.
- Keep this file open and fill §4.4 as you go. **A check you did not run is recorded "not run",
  never "pass".**

**The script**

1. Open `chrome://extensions`. Turn on **Developer mode** (top-right).
2. Click **Load unpacked** and select the folder **`src`** — the one that directly contains
   `manifest.json`, alongside `engine/`, `extension/` and `testbed/`. **Not `src/extension`**, which
   has no manifest and which Chrome refuses; not the project root.
3. Confirm the card **"PRISM — contextual gesture shortcuts (demonstrator)"** appears with **no
   "Errors" button**. Record the extension ID. If there is an Errors button, click it — the usual
   cause is the wrong folder in step 2.
4. Open the named live article: **`https://en.wikipedia.org/wiki/Fitts%27s_law`**. If it was already
   open, reload it — content scripts inject on load.
5. Press **F12** → **Console**. Set the context selector to the page and clear any origin filter.
   Exactly one `[PRISM]` line should be present, beginning:
   `[PRISM] live on this page — right-drag to gesture, hold still 250 ms for the guide.`
   Expand its attached object and record `moveThresholdPx` (10), `tokenThresholdPx` (34),
   `dwellMs` (250) and `customBindings` (`[]` on a fresh profile). **There must be no PRISM error or
   warning.** — *evidence for FR-21; screenshot it.*
6. **FR-21, first half.** Put the pointer on a body-text link (e.g. "human–computer interaction"),
   press and hold the **right** button, drag **straight down about 60 px**, release.
   Expect: a new tab appears in the tab strip, **the current tab stays focused and the article stays
   on screen**, and the on-page status banner reads pending then success. Switch to the new tab and
   confirm it is the link's target. — *FR-21 pass criterion, clause 1.*
7. **FR-21, second half.** Press and hold the right button on a link and **hold still** (under 5 px)
   for at least a second. Expect the guide to bloom **at the press point** with **exactly four**
   entries: `D Open in background tab · U Open in new window · L Copy link · R Bookmark link`. —
   *FR-21 pass criterion, clause 2; screenshot it.*
8. Without releasing, drag **down** past 34 px. Expect the guide to prune to the `D` subtree and
   **not** to re-anchor. Return to the origin and release (FR-24): expect the layer to be removed
   from the page and **no** command to run.
9. **FR-02 survives (do not skip — this is the one that regresses silently).** Right-click a link and
   release **within 10 px**: the site's own context menu must open. Now right-click, hold still past
   the dwell so the guide blooms, then release without moving: **the menu must still open.**
10. **A-10, declared not defended.** Open `chrome://extensions` in a tab and right-drag on it.
    Nothing happens and there is no PRISM console error. That is Chrome's rule for every extension
    (§6), not a PRISM defect. Record it as observed, not as a failure.
11. **FR-22, record.** Open the options page: `chrome://extensions` → PRISM → **Details** →
    **Extension options**. It opens in a tab.
12. Under **1. Record the sequence**, enter **U then L** — right-drag on the pad, or use the
    **↑ Up** and **← Left** buttons (keyboard route: Tab to them and press Enter). The
    **Recorded sequence** readout must read `U,L`. `Undo last direction` and `Clear` are there if
    you overshoot.
13. Under **2. Bind it**, set **Context** = `page` and **Command** = **Scroll to top**.
14. Press **Save gesture**. **Expect a collision warning — this is correct. Read §4.3 before
    reacting.** The panel should be headed **"Collision — confirm before saving"** and the entry
    should read **"Your new gesture is shadowed"** (the `extension` kind), naming `U,L`, `U` and
    "Scroll to top".
15. Press **Save anyway — I understand what it shadows** (wording corrected 2026-09-22; an earlier version said "Confirm and save"). Expect a success status and a new row in **Saved gestures**:
    `page · U,L · Scroll to top`, with a Delete button.
16. **Restart Chrome — the whole browser.** Close every window. On Windows, check the notification
    area and Task Manager for a lingering `chrome.exe`; if "Continue running background apps when
    Chrome is closed" is on, quit it from the tray. Relaunch Chrome.
17. **FR-22, survival.** Reopen the article from step 4 and look at the `[PRISM]` console line: its
    `customBindings` array must now read **`page U,L → scroll-to-top`**. Open the options page and
    confirm the row is still in **Saved gestures**. — *FR-22 pass criterion, clause 1.*
18. **FR-22, execution.** Scroll the article well down. Right-press on empty body text (page
    context), drag **up** past 34 px, **hold still** — the pruned guide should now offer your custom
    **`L → Scroll to top`** beside the study's `R → New tab`, which is the visible proof the binding
    is in the merged trie. Continue **left** past 34 px **without releasing**, then release. The page
    jumps to the top. — *FR-22 pass criterion, clause 2.*
    **Control, because `U` alone also scrolls to top:** in the options page, Delete the `U,L` row,
    reload the article, and draw the same `U,L` stroke. Nothing happens (FR-05 — an unmatched
    sequence executes nothing). That null result is what makes step 18's scroll attributable to the
    custom binding rather than to the study's `U`.
19. **FR-23, the VRM's collision.** In the options page record **D**, Context = `link`, Command =
    **Copy link**, and press **Save gesture**. Expect **one** warning, headed **"Replaces an existing
    gesture"** (the `equal` kind), naming `D` in the link context and "Open in background tab". Press
    **Cancel** and confirm **Saved gestures** is unchanged — the collision must have written nothing.
20. **FR-23, two kinds at once.** Record **D**, Context = `page`, Command = **Back**. Expect **two**
    entries: **"Replaces an existing gesture"** (equal, vs Scroll to bottom) **and** **"Shadows a
    longer gesture"** (prefix, vs `D,R` Close tab). Cancel again.
21. **FR-23, the non-colliding control.** Record **R**, Context = `image`, Command = **Copy image**,
    and press **Save gesture**. Expect **no collision panel at all** and a one-step save. Then Delete
    it, and delete anything else you added, so the profile is left clean. — *FR-23 pass criterion,
    clause 2: "none otherwise".*
22. Fill in §4.4 with the browser build, the OS build, the pointing device, and a verdict per row.
    Attach the screenshots from steps 5, 7 and 14.

### 4.3 Why step 14 warns, and why that is not a fault

**`U,L` is FR-22's own example, and it collides with the page vocabulary on purpose.** `U` in the
page context is already the study's **Scroll to top**, so `U,L` **extends** an existing sequence —
precisely the third of FR-23's three kinds. The warning in step 14 is FR-23 doing its job while you
are carrying out FR-22, and it must be confirmed once before the binding is written.

An operator meeting that panel unprepared would reasonably conclude something was broken, cancel, and
lose the run. It is not broken. Two rows are being exercised by one action:

- **FR-22** wants `U,L` recorded, bound, persisted and executed.
- **FR-23** wants a warning whenever a new sequence equals, prefixes or **extends** an existing one
  in the same context. `U,L` extends `U`. The warning is mandatory.

The practical consequence is in step 18: because `U` on its own already fires Scroll to top, a
release part-way through `U,L` fires the study command instead — which is exactly what the warning's
own text told you would happen. Draw `U` then `L` in one continuous stroke and release only at the
end. The delete-and-repeat control in step 18 exists because the two commands are indistinguishable
by their effect; the control makes the attribution unambiguous.

### 4.4 Result sheet — to be filled by the operator, not by this task

**RUN EXECUTED 2026-09-22.** This sheet is no longer "(not run)".

| Field | Value |
|---|---|
| Operator | Manush Patel (student), with the lead recording per checkpoint |
| Date | **2026-09-22**, ~11:51–12:27 local |
| Chrome build (`chrome://version`) | **153.0.8010.53** (Official Build, 64-bit), V8 15.3.76.13 |
| OS build | **Windows 11 Version 25H2 (Build 26200.9168)** |
| Pointing device (mouse / trackpad) | **Trackpad** |
| Extension ID | `cpikhioecobpgkhdomicjfpneblhfnag` |
| Profile | the everyday profile (`User Data\Default`), not a clean one — see note below |

| Req | Steps | Observed | Verdict |
|---|---|---|---|
| **FR-21** | 1–10 | Loaded unpacked from `src`; card present with **no Errors button**. Console: one `[PRISM]` line, `moveThresholdPx: 10`, `tokenThresholdPx: 34`, dwell 250 ms, `customBindings: Array(0)`, `contexts: Array(4)`, `nativeCommands: Array(5)`. **Step 6:** right-drag down ~60 px on a body link opened a **background** tab; the article kept focus. **Step 7:** press-and-hold on a link bloomed the guide with **exactly four** entries — `D` Open in background tab, `U` Open in new window, `L` Copy link, `R` Bookmark link. **Step 8:** dragging past 34 px pruned to the `D` subtree ("release now → Open in background tab") without re-anchoring; return-to-origin released with no command run. **Step 9:** the site's native context menu opened on a ≤ 10 px right-click **and** after a dwell-bloom released without movement. **Step 10:** right-drag on `chrome://extensions` did nothing, no PRISM error — recorded as **observed**, per A-10 | **PASSED** |
| **FR-22** | 11–18 | **Steps 12–14:** recorded `U,L`, bound to page / Scroll to top; Save produced **"Collision — confirm before saving"**, one entry, **"Your new gesture is shadowed"** (`extension` kind), stating that `U,L` extends `U` and a release on the way through fires "Scroll to top". Saved gestures still read **"No custom gestures yet"** — the collision wrote nothing. **Step 15:** confirmed; *"Saved. U,L now runs 'Scroll to top' in the page context…"*, row `U,L · page · Scroll to top`. **Steps 16–17:** **whole browser restarted**; the row and the binding **survived**. **Step 18, execution:** right-press on page context, drag up past 34 px — the pruned guide offered the custom **`L → Scroll to top`** beside the study's **`R → New tab`**, proving the binding was in the merged trie; continuing left and releasing scrolled to top. **Step 18, control:** after *"Deleted U,L in the page context"*, the identical stroke at the identical scroll position showed **only** "release now → Scroll to top" and `R → New tab` — **the `L` entry was gone** | **PASSED** |
| **FR-23** | 19–21 | **Step 19** — `D` / link / Copy link: **exactly ONE** collision. *"D in the link context collides with one gesture. Nothing has been saved."* → **"Replaces an existing gesture"** (`equal`), naming the study's "Open in background tab". **Cancel → "Nothing was saved."**, Saved gestures unchanged. **Step 20** — `D` / page / Back: **TWO** entries at once. *"D in the page context collides with 2 gestures."* → **"Replaces an existing gesture"** (`equal`, vs Scroll to bottom) **and** **"Shadows a longer gesture"** (`prefix`, vs `D,R` Close tab). Cancelled. **Step 21** — `R` / image / Copy image: **no collision panel at all**, one-step save. Warning counts **1 / 2 / 0** exactly as specified | **PASSED** |

**Note on the control in step 18.** The script asks for a null result — redraw `U,L`, nothing happens.
What was captured is stronger: the **guide itself lost the `L` entry** after deletion, with the
before/after differing in exactly that one element. Absence inferred from a visible change in the
rendered reachable set, rather than from inaction.

**Note on the profile.** This run used the everyday profile, which carries six other extensions
(AdBlock, Claude, Google Docs Offline, Jobright Autofill, Rakuten, Simplify Copilot). That is
**acceptable for FR-21/22/23**, which are about this extension's own behaviour on live pages, and it
is arguably the more realistic condition. It is **not** acceptable for study sessions — see
`AUDIT-P4.md` §3.3 and `STUDY-PROTOCOL.md` §10.1.

**Chrome build drift, recorded because it matters for NFR-08.** `COMPATIBILITY-P4.md` §3.1 has Chrome
at **153.0.8010.52**; this run measured **153.0.8010.53**. Second drift observed on this machine
(Edge moved 4234.32 → 4234.48 earlier). Read the build per cell at run time; do not trust the
inventory.

**Documentation mismatch, step 15.** §4 originally said press **"Confirm and save"**; fixed 2026-09-22. The button is labelled
**"Save anyway — I understand what it shadows"**. Same action; the script's wording is stale.

### The device this ran on is itself a finding — read it carefully, and do not over-read it

**The entire 22-step run was performed on a trackpad.** That includes every motion the technique
depends on: right-button press-and-hold, drags past the **34 px** token threshold, **250 ms** dwells
held under 5 px, a **return to within 10 px of the press origin** mid-stroke, and multi-token strokes
(`U,L`, `D,R` prefixes) completed without releasing. **None of it was reported as difficult, and none
of it failed.**

**Why that is worth recording.** `COMPATIBILITY-P4.md` §3.5 flags the trackpad return-leg as the
fiddly part — *"a two-finger drag back to within 10 px of its own start is harder than with a
mouse"* — and protocol §11 Q1 (which device the study runs on) is still open. This run is the first
evidence on this machine that the full gesture repertoire is **executable** on a trackpad.

**What it is not.** **n = 1, and the operator is the author of the technique.** It says the
interaction is *possible* on a trackpad; it says nothing about whether a naive participant can
discover or perform it, which is precisely what the pilot exists to answer. It is **not** partial
credit toward NFR-08 cells 2, 4 or 6 — those require the 21-item checklist on the testbed, not the
extension. And the 10–34 px dead band was never deliberately probed here.

**Do not let this settle protocol §11 Q1.** It removes "the trackpad may be physically unworkable"
from the list of worries. The device ruling still belongs to the pilot.

Anything unexpected goes in `docs/pipeline/FINDINGS.md` with its step number. **Do not edit §2's
verdicts from memory** — paste what you saw.

---

## 5. Priority: these three rows are `Should` since 2026-09-22, and the study still does not depend on them

Stated plainly, because this document looks like a study deliverable and is not one:

- **FR-21, FR-22 and FR-23 are `Should` priority** in `docs/SRS.md` §3.5, raised from `Could` on
  2026-09-22 when the public release became a deliverable (tenth amendment, `DECISIONS.md`).
  *`docs/VRM.md` does not record priority at all — an earlier version of this line said it did.*
- **The study depends on none of them.** The instrument is `src/testbed/`, which the demonstrator
  imports and has never modified. Every `Must` and `Should` row of the research — FR-01…FR-20,
  FR-24, the NFRs — is verified against the testbed in `VERIFICATION-P2/P3/P4.md` and is untouched by
  anything recorded here.
- **`docs/PLAN.md` schedules the extension demonstrator as the first candidate for cut**, after the
  report tasks. If operator time is scarce, `NFR-08` (0 of 12 browser/OS combinations executed,
  `VERIFICATION-P4.md` §6) and the outstanding `Must` rows of `VERIFICATION-P4.md` §2.1 outrank §4 of
  this file absolutely.
- Consequently: **all three rows may be left AWAITING OPERATOR through submission without affecting
  the study's results.** They are a demonstration that the technique leaves the testbed, not evidence
  for any hypothesis.
- `NFR-08`'s checklist deliberately **excludes** FR-21…FR-23 (`docs/VRM.md`, NFR-08 as amended). The
  §4 script is their only verification route and is not part of the compatibility matrix.

---

## 6. A-10 — the limitation, declared before a reviewer raises it

`docs/SRS.md` §2.5 **A-10**: the extension demonstrator cannot act on browser-privileged pages —
`chrome://` URLs, the Chrome Web Store, the new tab page. Chrome forbids **every** extension from
injecting a content script there; no permission unlocks it and no manifest entry changes it. It is a
platform rule, not a PRISM defect.

Two consequences for this record:

- **Step 10 of §4 is an observation, not a failure.** On such a page the content script does not run
  at all, and where it is injected on a scheme it cannot serve it exits quietly rather than
  half-initialising (`content.js`, `isSupportedDocument`).
- **FR-21's procedure names "a live article"**, which is an ordinary `https` page. A-10 therefore
  constrains nothing the row asks for.

---

## Appendix A — commands run in this task, with exit codes

```
node -v                                   v24.15.0
npm -v                                    11.14.0

npm run verify                            exit 0
  check: 48 files checked · check: OK
  ℹ tests 644 · ℹ pass 644 · ℹ fail 0 · ℹ skipped 0 · ℹ duration_ms 274.990

node --test tests/extension-host.test.js  exit 0   tests 28 · pass 28 · fail 0
node --test tests/bindings.test.js        exit 0   tests 19 · pass 19 · fail 0
node --test tests/commands.test.js        exit 0   tests 23 · pass 23 · fail 0
```

`src/engine/` and `src/testbed/` were not edited in this phase; their suites are inside the 644 and
are unchanged from `VERIFICATION-P4.md`.

## Appendix B — `detectCollisions`, printed for six candidates

```
node --input-type=module -e "
  import { detectCollisions } from './src/extension/bindings.js';
  … for each candidate: print kinds, requiresConfirmation, and every message
"

link      D      -> equal              | confirm: true
    equal     : Replaces an existing binding: D in the link context is the study gesture for
                “Open in background tab”. Saving binds D to your command instead, and “Open in
                background tab” is left with no gesture in this context.
page      D      -> equal+prefix       | confirm: true
    equal     : Replaces an existing binding: D in the page context is the study gesture for
                “Scroll to bottom”. …
    prefix    : Shadows a longer gesture: D is a prefix of D,R, the study gesture for “Close tab”
                in the page context. Once D is bound, releasing there fires your command, so D,R is
                reachable only by drawing straight past D without releasing.
page      U,L    -> extension          | confirm: true
    extension : Your own gesture is shadowed: U,L extends U, the study gesture for “Scroll to top”
                in the page context. A release on the way through U fires “Scroll to top”, so U,L is
                reached only if the stroke carries on to the end.
link      D,L    -> extension          | confirm: true
image     R      -> none               | confirm: false
selection R      -> none               | confirm: false
```

`page U,L` is the collision §4.3 warns the operator about. `image R` and `selection R` are the only
first-token-free cells in the §3.2 vocabulary — every single-token stroke in the `page` and `link`
contexts is already bound — which is why step 21's non-colliding control uses `image R`.

## Appendix C — fidelity notes

- The fake `chrome` in `tests/extension-host.test.js` resolves `sendMessage` itself. It proves the
  content script **asks** for the right action with the right payload; it cannot prove the worker
  **performs** it, because the worker's four API calls are Chrome's.
- The DOM shim counts elements and records attributes. It proves the guide's entry set and geometry.
  It renders no pixels, so "the guide renders" stays a browser claim here exactly as it does for
  FR-10…FR-12 in `VERIFICATION-P4.md` §2.1.
- `chrome.storage.local` in `tests/bindings.test.js` is an in-memory object. "Restart" there means a
  second store constructed over the same object — a **simulated** process boundary, named as such in
  §3.2, and the reason FR-22 cannot be closed without §4 step 16.

---

## Addendum 2026-09-23 — two defects found by the packaged-build smoke test

Found while the student was smoke-testing `dist/prism-extension-1.0.0.zip`. **Neither changes the FR-21/22/23
verdicts:** each row's pass criterion was demonstrated as written. Both are gaps in what §4 exercised.

1. **Page Back / Forward never navigated.** The extension reused the testbed's session-guarded `historyGo`.
   That guard deliberately refuses to step outside history created since page load, so a Back stroke can never
   leave the study and lose an unexported log (FR-17, FR-19). On live sites (Wikipedia, dl.acm.org) `L` and `R`
   always showed "No in-session entry … (simulated)" even though the browser had real history. **§4 never
   drew page `L` or `R`**, which is why the run missed it. Fixed in `src/extension/content.js` only (W-T19);
   the testbed guard is unchanged.
2. **Orphaned content script after disable, reload or update.** Chrome leaves the old content script in open
   tabs, where it keeps intercepting right-drags while its runtime is dead. Every worker-routed command then
   fails with a raw "Extension context invalidated" toast. Web Store auto-updates would do this to every user.
   Fixed in W-T19: the script detects the dead context, shows a reload prompt, and removes its listeners so
   native right-click returns.

**Lesson for §4:** add a step that draws page `L` and `R` on a site with real history, and a step that
reloads the extension with a tab open. Re-run steps 6–9 plus those two after W-T19.

**Update 2026-09-23 (W-T19, W-T20): every extension command is now real.** Back and Forward use real browser
history. The stale-context guard shows a reload prompt and releases right-click. Save image downloads with
`chrome.downloads` (no dialog). Copy image puts PNG bytes on the clipboard, and falls back honestly to the
address. The manifest adds `downloads` and `host_permissions` for http/https. **None of this has been exercised
in a real browser yet.** Re-verification is `docs/pipeline/EXT-RETEST.md`, one pass over all 16 commands plus
the stale-tab check. Until it passes, FR-21's browser evidence describes the pre-W-T19 build.

**Update 2026-09-23 — EXT-RETEST reported passed by the student:** "every functionality works". This was across
live sites including Wikipedia and stackoverflow.com, after W-T19/W-T20. One cosmetic defect was found. With the
press near a viewport edge, guide plates render partly or wholly off-screen: on Stack Overflow the `U` plate was
hidden and `U,R` was half-clipped. Being fixed extension-side in W-T21. The testbed guide is unchanged.

**Update 2026-09-23, 13:43 — W-T21 confirmed in a real browser.** Loaded unpacked from `src/` on
stackoverflow.com, with the press near the top of the viewport. All six page plates are fully visible, and
`U` / `U,R` are nudged below the top edge; the arms stay as drawn, per design. The earlier "still clips"
report was a stale build: the card had been loaded from a folder unzipped before W-T21, and reloading it
re-read that folder. **Lesson: during development, load unpacked from `src/`. Load the unzipped current
`dist/` ZIP once, as the final pre-submission check.**
