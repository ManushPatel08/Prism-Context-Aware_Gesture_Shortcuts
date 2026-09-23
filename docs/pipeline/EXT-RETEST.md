# Extension retest — every command works, one pass (~15 min)

Run this after W-T19 (real Back/Forward, stale-tab handling) and W-T20 (real Save image, real Copy image).
It replaces the need to re-run all 22 steps of `VERIFICATION-EXT.md` §4. Write a ✅ or ❌ in each box and
report anything that isn't ✅.

**How to gesture:** press and hold the **right** button (or the trackpad's secondary click), drag about
60 px in the direction shown, then release. A two-letter gesture such as `D,R` means drag down, then
continue right **without releasing**.

---

## 0 · Load the new build (2 min)

1. In PowerShell, from the project folder, run `npm run pack`. This rebuilds `dist/prism-extension-1.0.0.zip`.
2. Unzip it into a **new, empty** folder.
3. Go to `chrome://extensions`. **Remove** both old PRISM cards. Removing them, rather than only
   switching them off, avoids leftover scripts from old copies. Then **Load unpacked** on the new folder.
4. **Chrome will list the new permissions:** it now also asks to *manage your downloads*. That's
   expected, because Save image needs it.
5. Confirm the card shows **no Errors button**.
6. **Close every existing Wikipedia tab**, then open a **new** tab. Old tabs would still be running the
   previous copy.

## 1 · Page — on `https://en.wikipedia.org/wiki/Fitts%27s_law`, press on plain body text

First click through to one other article (e.g. "human–computer interaction") and back, so the tab has real history.

| ☐ | Gesture | Command | Expect |
|---|---|---|---|
| ☐ | `D` | Scroll to bottom | page jumps to the bottom |
| ☐ | `U` | Scroll to top | page jumps to the top |
| ☐ | `L` | **Back** | **actually goes back** to the previous article, with no "simulated" toast |
| ☐ | `R` | **Forward** | **actually goes forward** again |
| ☐ | `U,R` | New tab | a new tab opens |
| ☐ | `D,R` | Close tab | **do this last in a spare tab**: the tab closes |

## 2 · Link — press on a blue link in the article body

| ☐ | Gesture | Command | Expect |
|---|---|---|---|
| ☐ | `D` | Open in background tab | new tab appears, and you **stay** on the current page |
| ☐ | `U` | Open in new window | the link opens in a new window |
| ☐ | `L` | Copy link | paste into the address bar: the link's URL |
| ☐ | `R` | Bookmark link | the page appears in your bookmarks (check with Ctrl + Shift + O) |
| ☐ | hold still 1 s | guide | blooms with **exactly four** entries |
| ☐ | right-click, release within 10 px | FR-02 | **Chrome's own right-click menu** opens |

## 3 · Image — press on the diagram in the Fitts's law article

| ☐ | Gesture | Command | Expect |
|---|---|---|---|
| ☐ | `D` | **Save image** | **a real file appears in your Downloads folder**, with no Save-As dialog |
| ☐ | `U` | Open image in tab | the image opens in a new tab |
| ☐ | `L` | **Copy image** | paste into Paint, Word or a chat box: **the picture itself** is pasted, not a URL |

If Copy image says it copied the *address* instead, note which site. Some sites block it, and the
extension is designed to say so honestly rather than claim success.

## 4 · Selection — select a word by double-clicking it, then press on the selection

| ☐ | Gesture | Command | Expect |
|---|---|---|---|
| ☐ | `D` | Define | Wiktionary opens for that word |
| ☐ | `U` | Search this | DuckDuckGo opens for that word |
| ☐ | `L` | Copy | paste elsewhere: the selected text |

## 5 · After an update — the stale-tab fix (1 min)

1. Keep a Wikipedia tab open.
2. On `chrome://extensions`, click the **reload arrow** on the PRISM card.
3. Go back to the old Wikipedia tab **without reloading it**, and try a link `D`.

| ☐ | Expect |
|---|---|
| ☐ | one friendly message: **"PRISM was updated — reload this page…"** — **not** "Extension context invalidated" |
| ☐ | after that, a normal right-click shows **Chrome's own menu** (the old copy has stopped intercepting) |
| ☐ | after reloading the page (Ctrl + R), gestures work again |

---

**All boxes ✅ → the packaged build is verified and `dist/prism-extension-1.0.0.zip` is ready to upload.**
Tell the lead the result, or send a screenshot of any ❌.
