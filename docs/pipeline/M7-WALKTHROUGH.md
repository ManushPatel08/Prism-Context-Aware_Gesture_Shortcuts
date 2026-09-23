# T9 / M-7 — the extension run, step by step

The 22-step operator script of `VERIFICATION-EXT.md` §4, expanded with what to expect and what each
step is actually proving. **Write your verdicts into `VERIFICATION-EXT.md` §4.4** — it currently reads
**"(not run)"** on every field.

**Closes FR-21, FR-22, FR-23.** No browser has ever been opened on this extension: the existing
evidence is 28 harness cases against a DOM shim with a fake `chrome` object, and **a Demonstration
row may not be closed on unit tests** (§2.1). That is why this run exists.

**~25 minutes · one Chrome profile you are willing to restart · one deliberate browser restart in
the middle.** No terminal, no `npm install`, no build — Chrome loads the source as written.

**A check you did not run is recorded "not run", never "pass."**

---

## Pre-flight — already done for you, 2026-09-22

Manifest validated: **MV3, all 16 referenced files present, nothing missing.** It will load.
`minimum_chrome_version: 102`, permissions `bookmarks` + `storage` only.

Two findings that do **not** affect this run but block a Web Store submission later:

- **No `icons` key.** Chrome loads unpacked without it (default puzzle-piece icon). The Web Store
  requires icons.
- **The `description` field says *"Loaded unpacked from src/; never submitted to the Web Store."***
  That string would appear in your store listing.

---

# ① Install — steps 1–5

1. Open **`chrome://extensions`**. Turn on **Developer mode** (top-right toggle).
2. Click **Load unpacked** and select the folder **`src`** — the one that directly contains
   `manifest.json`, alongside `engine/`, `extension/` and `testbed/`.
   **⚠ Not `src/extension`** (no manifest there; Chrome refuses it). **Not the project root.**
3. Confirm the card **"PRISM — contextual gesture shortcuts (demonstrator)"** appears with **no
   "Errors" button**. **Record the extension ID.**
   *If there is an Errors button, click it — the usual cause is the wrong folder in step 2.*
4. Open the article: **`https://en.wikipedia.org/wiki/Fitts%27s_law`**
   *If it was already open, reload it — content scripts inject on load.*
5. Press **F12** → **Console**. Set the context selector to the page, clear any origin filter.
   **Exactly one `[PRISM]` line** should be present, beginning:
   *"[PRISM] live on this page — right-drag to gesture, hold still 250 ms for the guide."*
   Expand its attached object and **record**: `moveThresholdPx` (**10**), `tokenThresholdPx` (**34**),
   `dwellMs` (**250**), `customBindings` (**`[]`** on a fresh profile).
   **There must be no PRISM error or warning. 📷 Screenshot this.**

> **📣 CHECKPOINT ① — report:** Errors button present? The four console values? Extension ID?

---

# ② FR-21 — the technique on a live page — steps 6–10

6. **FR-21, first half.** Put the pointer on a **body-text link** (e.g. "human–computer
   interaction"), press and hold the **right** button, drag **straight down about 60 px**, release.
   **Expect:** a new tab appears in the tab strip, **the current tab stays focused and the article
   stays on screen**, and the on-page status banner reads *pending* then *success*. Switch to the new
   tab and confirm it is the link's target.
7. **FR-21, second half.** Press and hold the right button **on a link** and **hold still** (under
   5 px) for at least a second.
   **Expect:** the guide blooms **at the press point** with **exactly four** entries:
   `D Open in background tab` · `U Open in new window` · `L Copy link` · `R Bookmark link`.
   **📷 Screenshot this.**
8. **Without releasing**, drag **down** past 34 px.
   **Expect:** the guide prunes to the `D` subtree and **does not re-anchor**.
   Now return to the origin and release (**FR-24**): the layer is removed from the page and **no
   command runs**.
9. **FR-02 survives — do not skip this. It is the one that regresses silently.**
   - Right-click a link and release **within 10 px** → **the site's own context menu must open.**
   - Now right-click, **hold still past the dwell so the guide blooms**, then release **without
     moving** → **the menu must still open.**
10. **A-10 — declared, not defended.** Open `chrome://extensions` in a tab and right-drag on it.
    **Expect:** nothing happens, and **no PRISM console error**. That is Chrome's rule for every
    extension (§6), **not a PRISM defect**. Record it as *observed*, not as a failure.

> **📣 CHECKPOINT ② — report:** background tab opened with the article still focused? Exactly four
> guide entries? **And both halves of step 9 — did the native menu open both times?**

---

# ③ FR-22 — record a custom gesture, then restart — steps 11–17

11. Open the options page: **`chrome://extensions` → PRISM → Details → Extension options.**
    It opens in a tab.
12. Under **"1. Record the sequence"**, enter **U then L** — right-drag on the pad, or use the
    **↑ Up** and **← Left** buttons *(keyboard route: Tab to them and press Enter)*.
    **The "Recorded sequence" readout must read `U,L`.** *`Undo last direction` and `Clear` are there
    if you overshoot.*
13. Under **"2. Bind it"**, set **Context = `page`** and **Command = Scroll to top**.
14. Press **Save gesture**.
    **⚠ EXPECT A COLLISION WARNING — THIS IS CORRECT, NOT A FAULT.** Read §4.3 before reacting.
    The panel should be headed **"Collision — confirm before saving"** and the entry should read
    **"Your new gesture is shadowed"** (the `extension` kind), naming `U,L`, `U`, and "Scroll to top".
    **📷 Screenshot this.**
15. Press **Confirm and save**.
    **Expect:** a success status and a new row in **Saved gestures**: `page · U,L · Scroll to top`,
    with a Delete button.
16. **Restart Chrome — the whole browser.**
    Close **every** window. On Windows, **check the notification area and Task Manager for a lingering
    `chrome.exe`**; if "Continue running background apps when Chrome is closed" is on, quit it from
    the tray. **Then relaunch.**
    *If the browser did not actually die, FR-22's persistence claim proves nothing.*
17. **FR-22, survival.** Reopen the article from step 4 and look at the `[PRISM]` console line:
    **`customBindings` must now read `page U,L → scroll-to-top`.**
    Open the options page and confirm the row is still in **Saved gestures**.

> **📣 CHECKPOINT ③ — report:** did step 14 warn (it should)? After the restart, what does
> `customBindings` say?

---

# ④ FR-22 — execution, and the control that makes it mean something — step 18

18. **Execution.** Scroll the article well down. Right-press on **empty body text** (page context),
    drag **up** past 34 px, **hold still**.
    **Expect:** the pruned guide now offers your custom **`L → Scroll to top`** beside the study's
    **`R → New tab`** — that is the visible proof the binding is in the merged trie.
    Continue **left** past 34 px **without releasing**, then release. **The page jumps to the top.**

    **⚠ Now the control — do not skip it.** `U` alone *also* scrolls to top, so the jump above proves
    nothing on its own.
    In the options page, **Delete the `U,L` row**, reload the article, and draw the **same `U,L`
    stroke**. **Expect: nothing happens** (FR-05 — an unmatched sequence executes nothing).
    **That null result is what makes the scroll attributable to your custom binding** rather than to
    the study's `U`.

> **📣 CHECKPOINT ④ — report both halves:** did `U,L` scroll to top, **and** did the redraw after
> deletion do nothing?

---

# ⑤ FR-23 — collision warnings, three binds — steps 19–21

19. **The VRM's collision.** In the options page record **D**, Context = **`link`**,
    Command = **Copy link**, press **Save gesture**.
    **Expect exactly ONE warning**, headed **"Replaces an existing gesture"** (the `equal` kind),
    naming `D` in the link context and "Open in background tab".
    Press **Cancel**, and **confirm Saved gestures is unchanged** — a cancelled collision must have
    written nothing.
20. **Two kinds at once.** Record **D**, Context = **`page`**, Command = **Back**.
    **Expect TWO entries:** **"Replaces an existing gesture"** (equal, vs Scroll to bottom) **and**
    **"Shadows a longer gesture"** (prefix, vs `D,R` Close tab). **Cancel** again.
21. **The non-colliding control.** Record **R**, Context = **`image`**, Command = **Copy image**,
    press **Save gesture**.
    **Expect NO collision panel at all** and a one-step save. That is the *"none otherwise"* half of
    the criterion.
    Then **Delete it, and delete anything else you added**, so the profile is left clean.

> **📣 CHECKPOINT ⑤ — report:** warning counts for the three binds (1 / 2 / 0), and that Saved
> gestures was unchanged after each Cancel.

---

# 22. Write it up

Fill **`VERIFICATION-EXT.md` §4.4** with:

- browser build (`chrome://version`), OS build, pointing device
- a verdict per row — **FR-21, FR-22, FR-23**
- attach the screenshots from steps **5, 7 and 14**

**A check you did not run is recorded "not run", never "pass."**

---

## The three ways this run goes wrong

1. **Loading `src/extension` instead of `src`** — no manifest, Chrome refuses it.
2. **Treating step 14's warning as a bug** — it is the correct behaviour and §4.3 explains why.
3. **Skipping step 18's control** — without the null result, the scroll is not attributable to the
   custom binding, and FR-22's execution half proves nothing.

## After this run

These three rows are **`Could` priority and the study does not depend on them.** But they are the
three you need passing before any Chrome Web Store submission — you should not publish an extension
whose three requirements read "(not run)".
