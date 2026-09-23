# M-4 / M-5 — what you do by hand, keystroke by keystroke

Companion to `M4-M5-RESULT-SHEET.md` (where you write the answers) and `MANUAL-STEPS.md` (why).
**11 of 31 rows are already closed by the scripted pre-pass.** This file covers only what is left.

**Total: ~25 minutes.** Parts A–D can be done in one sitting. Part E is separate and matters most.

**Before you start:** the server is already running — `http://localhost:8080/src/testbed/index.html`
returns 200. If it ever stops, restart it with `npm run serve` from the project folder.

**A note on the consent box.** Parts A and D need a running session, so you will tick the consent
checkbox yourself. That is fine — you are the operator testing your own instrument, not a
participant. **Use participant index `16`** and **throw the export away afterwards**; label anything
you keep as a test artefact so it never reaches the study folder.

---

# PART A — Reduced motion (~2 min) → closes row 14 properly

**Why:** your machine currently has reduced motion **on**, so the scripted check only saw the
reduced-motion branch. You need to check the *other* branch.

1. Press **Win + I** → **Accessibility** → **Visual effects**.
2. Find **Animation effects**. It is currently **Off** — that is what makes
   `prefers-reduced-motion: reduce` match. **Turn it On.**
3. Go back to Chrome and press **Ctrl + Shift + R** (hard reload).
4. Press **F12** → **Console** tab → paste this and press Enter:

```js
(() => { const m = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const a = [...document.querySelectorAll('*')].filter(e => {
    if (/claude/i.test(e.id + ' ' + e.className)) return false;
    const c = getComputedStyle(e);
    return (c.transitionDuration || '').split(',').some(v => parseFloat(v) > 0)
        || (c.animationName && c.animationName !== 'none'); });
  return `reduce-motion active: ${m} | page elements animating: ${a.length}`; })()
```

5. **Expect:** `reduce-motion active: false | page elements animating: 0`.
6. **Now look with your eyes.** Right-press on the article body and **hold still for a second** until
   the guide blooms. It should **appear, not fade or slide in**. Release without moving.
7. **Write row 14 in the sheet.** Then put **Animation effects** back however you like.

---

# PART B — Windows high contrast (~5 min) → closes rows 9–13

**Why:** `@media (forced-colors: active)` resolves to *your* system colours. No author value exists,
so nothing in the repo can measure it. Three of the widgets are painted by Chrome, not by our CSS.

1. Press **Win + I** → **Accessibility** → **Contrast themes**.
2. Pick **Aquatic** from the dropdown → click **Apply**. (Shortcut: **Left Alt + Left Shift + PrtScn**.)
3. Back in Chrome, **Ctrl + Shift + R**.
4. **Look at exactly four things** and write a verdict for each:

| Row | Look at | Passes when |
|---|---|---|
| 9 | The **consent checkbox** — tick it, untick it | The tick mark is visible in both states |
| 10 | The **condition radios** A/B/C/D in the right panel | The selected dot is visible and you can tell which is selected |
| 11 | The **RTLX sliders** (you will see them after a block, or just check any range control) | Track **and** thumb both visible; you can see where the thumb sits |
| 12 | The **guide plate and arms** — right-press and dwell to bloom it | Text and arms legible against the forced background |
| 13 | The **guide over the article's photograph** — right-press **on the image** and dwell | Still legible where it crosses the picture |

5. **Turn it back off:** same screen, Contrast themes → **None** → **Apply**.

---

# PART C — 400 % zoom (~3 min) → closes rows 5, 7, 8

**Why:** the script proved nothing *overflows* at 320/375/440 px. You are checking the things eyes
must judge: clipping and operability.

1. In Chrome press **Ctrl + 0** to reset zoom, then **Ctrl + Plus** repeatedly until the zoom
   indicator in the address bar reads **400%**.
2. **Row 5 — clipping.** Scroll the whole page top to bottom. Is any text cut off, any control
   half-hidden, any panel overlapping the article?
3. **Row 7 — operability.** Still at 400 %: click a **condition radio**, type into **Participant
   index**, and click **Export session JSON**. All three must work.
4. **Row 8 — text spacing.** Press **F12** → **Console**, paste this, Enter:

```js
(() => { const s = document.createElement('style'); s.id = 'wcag-1412';
  s.textContent = `*{line-height:1.5 !important;letter-spacing:.12em !important;
    word-spacing:.16em !important}p{margin-bottom:2em !important}`;
  document.head.appendChild(s); return 'spacing applied — look for clipping, then run the remover'; })()
```

   Look for clipped or overlapping text, then remove it:

```js
document.getElementById('wcag-1412')?.remove()
```

5. **Ctrl + 0** to reset zoom.

---

# PART D — Screen reader (~10 min) → closes rows 21–24

**⚠ NVDA is not installed on this machine.** I checked: nothing in Program Files. **Narrator is
available** (it ships with Windows). Two options:

- **Option 1 — install NVDA** from `nvaccess.org` (free, ~5 min). `AUDIT-P4.md` §3.1 names NVDA
  specifically, so this is the one that closes the row exactly as written.
- **Option 2 — use Narrator** (**Ctrl + Win + Enter** to start and to stop). Faster, and it will find
  most problems. **If you do this, write "Narrator, not NVDA" in the sheet's note column** — this
  project records substitutions rather than glossing them, exactly as Phase 2 did when the engine
  check ran on `tools/engine-check/` instead of the testbed.

**Then, with the reader running:**

1. Reload the page. **Row 21 — consent gate.** Tab to the consent checkbox. Does it announce *what*
   you are agreeing to, or just "checkbox"?
2. **Row 22 — refusal.** **Without ticking the box**, press **Start session**. The refusal message
   must be *spoken*, not just shown. This is the one most likely to fail — a visually-shown message
   that is never announced leaves a screen-reader user stuck with no idea why nothing happened.
3. Tick consent, enter **Participant index 16**, press **Start practice (4)**.
4. **Row 24 — trial prompts.** As each trial changes, is the new prompt announced?
5. Finish the practice block. **Row 23 — RTLX.** Tab through the six scales. Each must announce its
   **label**, its **current value**, and its **range**. A slider that says only "slider" is a fail.
6. Stop the reader (**Ctrl + Win + Enter**).

---

# PART E — Clean-profile network capture (~5 min) → NFR-07

**Do this one properly — it is the one that actually closes the requirement.** My capture found
**four extensions running**, one of which was the tool doing the capturing, so it cannot stand as
evidence.

1. Close Chrome. Open **PowerShell** and run this — it launches a throwaway Chrome with **no
   extensions and a fresh profile**:

```powershell
& "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" --disable-extensions --no-first-run --user-data-dir="$env:TEMP\prism-clean" "http://localhost:8080/src/testbed/index.html"
```

2. In that window press **F12** → **Network** tab → tick **Preserve log** → click the **🚫 clear** icon.
3. Press **Ctrl + R** to reload.
4. Tick consent, participant index **16**, **Start practice (4)**, complete the four trials, then
   press **Export session JSON**.
5. **Read the request list.** Every row should be `localhost:8080`. **Sort by Domain** to check fast.
   - **Expected: 20 requests, all localhost, all 200.** Zero to any other host.
   - If anything non-localhost appears, note the exact URL — that is a real NFR-07 finding.
6. **Right-click anywhere in the request list → "Save all as HAR with content"**. Save it as
   `docs/pipeline/nfr07-capture-2026-09-22.har`.
7. Close that Chrome window. The throwaway profile lives in `%TEMP%\prism-clean` and can be deleted.

**While you are here, answer the two questions that no test can:**

- Is the study machine **offline** during sessions?
- Is your **Downloads folder cloud-synced**? Exports land there. A synced folder sends study data off
  the machine — that breaks NFR-07 without a line of code changing.

---

# When you are done

1. Fill the verdicts into `M4-M5-RESULT-SHEET.md`.
2. Tell me, and I will copy the results into `AUDIT-P4.md` §3.1 / §3.2 and update the VRM status for
   NFR-06 and NFR-07.

**And the finding worth acting on regardless of any of the above:** add **"clean profile, all
extensions disabled"** to the protocol's session-setup checklist, and record it per session.
`RECRUITING.md` already excludes participants who run gesture extensions (X1) because a second
handler contends for the same right-drag — the operator's machine needs the same rule, and currently
nothing says so.
