# PRISM — Chrome Web Store listing copy (draft, for pasting)

Everything below is **draft text for the student to paste into the Developer Dashboard**. Nothing
here is a claim about study results: the study has not run, so the listing says nothing about
speed, error rate, learnability or preference. Keep it that way until there is data.

Fields are in the order the dashboard presents them. Character limits are Chrome's.

---

## 1. Item name (45 char limit)

```
PRISM — contextual gesture shortcuts
```

*(36 characters. The manifest's `name` is what the Store actually uses; see the pre-submission
checklist in §8.)*

---

## 2. Short description (132 char limit — this draft is 122)

```
Research demonstrator: right-drag a page, link, image or selection to see its commands, then flick a direction to run one.
```

---

## 3. Detailed description

```
PRISM is a research demonstrator from a Human–Computer Interaction course project at Stony Brook
University. It puts one interaction technique on real web pages so that it can be tried, shown and
discussed. It is a prototype, not a polished or supported product, and it is published in that
spirit.

WHAT IT DOES

Hold the right mouse button and drag. Instead of the usual context menu, PRISM reads what is under
your cursor — a page, a link, an image, or text you have selected — and offers only the commands
that make sense there. Flick in a direction and the command runs.

If you hold still for a quarter of a second before moving, a guide blooms around where you pressed
and shows the directions available and what each one does. Start moving and the guide prunes itself
down to the options still reachable from the direction you have taken. The guide is there to be
read while you are learning and ignored once you are not; you never have to wait for it.

Right-click still works. A right-click that moves 10 pixels or less always opens the website's own
context menu, exactly as that site intended. The gesture only takes over once you have clearly
started dragging.

THE COMMAND SET

19 commands across four contexts:

  Page       scroll to bottom, scroll to top, back, forward, new tab, close tab,
             reopen closed tab, new incognito window
  Link       open in a background tab, open in a new window, open in an incognito window,
             copy link, bookmark link
  Image      save image, open image in a new tab, copy image
  Selection  define, search this, copy

The new commands mirror the ones you already know: down-right closes a tab and down-left brings it
back; "up, then left" means incognito on a page and on a link alike.

You can also record your own gesture on the options page and bind it to any command in that
context's list. Custom gestures are checked against the existing ones for collisions, are stored
locally, and survive a browser restart.

SETTINGS

- Trackpad mode: hold Alt and drag with the left button (or one finger on a trackpad) instead of
  right-dragging. A short Alt+click still works as normal.
- Sensitivity: standard, or "larger movements" for a less sensitive start (useful with a shaky hand
  or a sensitive trackpad).
- Turn PRISM off on chosen sites, for example maps or games that use right-drag themselves.

HONEST LIMITS

- This is a course research prototype. Expect rough edges, and expect it to stop being updated when
  the project ends.
- The technique needs a mouse or a trackpad. It is not usable with a keyboard alone, and it is not
  designed for touch.
- Chrome doesn't let any extension run on its own pages (settings, the new tab page, the Chrome Web
  Store, the built-in PDF viewer). Google Docs and Sheets draw their content as pictures, so links
  inside them aren't recognised as links.
- Tested on Windows. On macOS and Linux, Chrome opens the right-click menu as soon as the button is
  pressed, which can get in the way of right-drag gestures; trackpad mode (Alt-drag) avoids this.
- No study results are claimed. The evaluation this prototype was built for has not been run.

PRIVACY

No analytics, no telemetry, no server, no account, no tracking, and no data collection of any kind.
The only things it stores are the custom gestures you record yourself and your settings, in local
browser storage on your machine. Five permissions are requested: "bookmarks", spent by the single
call that the bookmark-link gesture makes; "storage", for your gestures and settings; "downloads", so
the save-image gesture saves the picture to your Downloads folder; "sessions", for the single call
that reopens your most recently closed tab; and "scripting", so tabs you already had open get the
gestures after an install or update without a reload. Host access to http and https sites
is used for one thing only: when you draw copy image, the extension re-fetches that one picture
(without cookies) so the picture itself, not just its address, can go on your clipboard. The full
policy, including what the copy commands put on your clipboard and which two commands open a
third-party website at your request, is linked from this listing.

The privacy policy is public, and the installed code is readable: Chrome extensions ship their
JavaScript to your computer, so you can inspect exactly what PRISM runs.
```

---

## 4. Single-purpose statement

```
PRISM has a single purpose: to let the user issue commands for the current tab by drawing a
direction gesture with the right mouse button, with an on-screen guide that shows, before the
gesture is completed, which commands are available for the page, link, image or text selection under
the cursor. Every permission, page and script in the extension serves that one technique; the
extension does nothing else.
```

---

## 5. Permission justifications

Chrome's review form asks for one justification per permission, and per host permission. Paste each
block into its own field. Each is written to be checkable against the source.

### `bookmarks`

```
Required by exactly one command in the extension's command set: "Bookmark link", which the user runs
by right-dragging to the right on a link. It is implemented by a single call to
chrome.bookmarks.create({ title, url }), in the background service worker, with the title and URL of
the link the user gestured on. That is the only bookmarks API the extension calls anywhere: it never
reads, searches, lists, edits, moves or removes bookmarks, and it never enumerates the bookmark tree.
Without this permission that command cannot be performed and the link context of the command set is
incomplete.
```

### `storage`

```
Required to save the custom gestures the user records on the extension's options page, and the
user's settings. The extension writes two keys to chrome.storage.local: "prism.custom-bindings",
holding only the gestures the user created (the context, the direction tokens, the id of the command
to run, and a creation timestamp), and "prism.settings", holding trackpad mode on/off, the
sensitivity (standard or larger), and the list of site names the user typed in to turn PRISM off
there. The content script reads both and listens for changes so a new setting applies without a
reload.

chrome.storage.local is used rather than an in-page store because a custom gesture must survive a
browser restart, and because the options page and the content script must both reach it — a content
script's localStorage belongs to the visited site, so it is per-origin, cleared with site data, and
invisible to the options page. chrome.storage.sync is deliberately not used: nothing is uploaded to
the user's Google account. No page content, URL, title or identifier is ever stored.
```

### `downloads`

```
Required by exactly one command in the extension's command set: "Save image", which the user runs by
right-dragging down on an image. The background service worker calls
chrome.downloads.download({ url, filename, saveAs: false }) with the address of the image the user
gestured on (or a data: URL of an inline SVG figure's own markup), so the file is saved to the
browser's default Downloads folder without a dialog, under a sanitised name derived from the image's
description. To report truthfully whether the save finished, it reads the state of that one download
only (chrome.downloads.search by its id, and onChanged filtered to that id). The extension never
lists, opens, removes or erases any other download, and never reads the download history. Without
this permission the command cannot be performed.
```

### `sessions`

```
Required by exactly one command: "Reopen closed tab", which the user runs by right-dragging down and
then left on a page. It is implemented by a single call to chrome.sessions.restore() with no
argument, in the background service worker, which reopens the most recently closed tab or window,
the same as Chrome's own Ctrl+Shift+T. The extension never calls getRecentlyClosed or getDevices: it
never lists, reads or searches closed tabs or other devices' tabs, and it reads no URL or title.
Without this permission the command cannot be performed.
```

### `scripting`

```
Used for one purpose: when the extension is installed or updated, Chrome does not inject content
scripts into tabs that are already open, so gestures would silently fail there until each page was
reloaded. On chrome.runtime.onInstalled (reasons "install" and "update" only), the service worker
queries the open http and https tabs and calls chrome.scripting.executeScript with files:
["extension/content.js"], the same packaged content script the manifest already declares for those
pages. No other code is ever injected, no function or argument is passed, and no result is read
back. Tabs that are discarded or cannot be scripted are skipped silently.
```

### Host permissions (`host_permissions`: `http://*/*`, `https://*/*`)

```
Required by exactly one command: "Copy image", which the user runs by right-dragging left on an
image, and which puts the picture itself on the clipboard as a PNG. A web page cannot read the pixels
of an image served from another site (its canvas is tainted), so the content script cannot do this
alone. The background service worker makes a single fetch of the address of the image the user
gestured on, with credentials omitted and the HTTP cache preferred, decodes it with
createImageBitmap, re-encodes it as PNG with OffscreenCanvas, and returns the bytes to the content
script, which writes them to the clipboard. The bytes go nowhere else and nothing is stored. Images
can be on any site, so the grant covers http and https generally; it is not used to read, modify or
inject into pages. If the fetch or the clipboard write fails, the image's address is copied instead
and the user is told so. That fetch is the only network request the extension's code makes, and it
happens only on the user's gesture.
```

### Broad content-script match (`http://*/*`, `https://*/*`)

```
The extension's page access comes from one content script whose match patterns are http://*/* and
https://*/*, which is reviewed as broad host access.

The breadth is inherent to the feature. The extension replaces the right-click context menu with a
gesture, so it has to be present wherever the user right-drags. It cannot know in advance which
sites those will be, and a narrower match list would make the gesture work on some pages and
silently do nothing on others — an inconsistency that would defeat the purpose of the prototype,
which is to find out how the technique behaves in ordinary browsing.

What the content script actually does on a matched page: it adds pointer event listeners, adds its
own overlay element for the guide (its styles kept inside it), and reads the user's saved gestures
and settings from chrome.storage.local. It also runs in embedded frames of at least 200 × 150 px,
so gestures work inside embedded editors and players; smaller frames (typically ads) are left alone. At the moment a right-drag begins, and only then, it
inspects the element under the pointer — its tag name, a link's href, an image's src — and the
current text selection (including the selected part of a text box, never a password field), solely
to decide which of the four contexts applies and which command the stroke maps to. Nothing it reads is stored or retained after the gesture ends.

The content script does not read page text beyond the user's own selection, does not read form
fields beyond that selection, never reads passwords, cookies or site storage, does not scrape or collect page content, does not record
browsing history, and issues no network requests (copy image's one fetch is made by the service
worker, as described under host permissions). It cancels the browser's context menu only after a
right-drag of more than 10 px (so the menu doesn't pop up at the end of a gesture); a short
right-click still opens the site's own menu.
```

### Dashboard-length versions (as submitted for 1.1.0)

**Each justification box in the dashboard is capped at 1,000 characters** (found 2026-11-17). The
`storage` block above (1,068) and the two host blocks combined (2,968) don't fit, so these shortened
versions, which say the same things, are what goes in the boxes.

`storage` (911 characters):

```
Required to save the custom gestures the user records on the options page, and the user's settings. The extension writes two keys to chrome.storage.local: "prism.custom-bindings", holding only the gestures the user created (context, direction tokens, command id, creation timestamp), and "prism.settings", holding trackpad mode on/off, the sensitivity (standard or larger), and the list of site names the user typed in to turn PRISM off there. The content script reads both and listens for changes so a new setting applies without a reload. chrome.storage.local is used because a custom gesture must survive a browser restart and must be reachable from both the options page and the content script; a page's localStorage is per-site and invisible to the options page. chrome.storage.sync is not used, so nothing is uploaded to the user's Google account. No page content, URL, title or identifier is ever stored.
```

Host permission justification (929 characters; covers both the content-script match and copy image):

```
The content script runs on http and https pages because the gesture replaces the right-click menu and must work wherever the user right-drags; a narrower list would make it silently fail on some sites. On a page it only adds pointer listeners and its own guide overlay (also in embedded frames of at least 200 x 150 px). At the moment a right-drag starts, it inspects the element under the pointer (tag, link href, image src) and the user's own text selection (never a password field) to choose the command. Nothing is stored or sent, and a short right-click still opens the site's own menu. Host access is also used by one command, "Copy image": the service worker fetches the one image the user gestured on (credentials omitted) and re-encodes it as PNG for the clipboard, because a page cannot read the pixels of another site's image. That fetch is the only network request the extension makes, and only on the user's gesture.
```

---

## 6. Privacy practices tab — the answers to give

| Dashboard field | Answer |
|---|---|
| Privacy policy URL | the public URL where `PRIVACY.md` is hosted (see §8) |
| Does this item collect user data? | **No** |
| Every data-type checkbox (PII, health, financial, authentication, personal communications, location, web history, user activity, website content) | **leave unchecked** — none is collected |
| "I do not sell or transfer user data to third parties, outside of the approved use cases" | **certify** |
| "I do not use or transfer user data for purposes that are unrelated to my item's single purpose" | **certify** |
| "I do not use or transfer user data to determine creditworthiness or for lending purposes" | **certify** |
| Remote code | **No.** All JavaScript ships in the package. The content script uses `import(chrome.runtime.getURL(...))` to load modules **from the extension's own origin** (declared in `web_accessible_resources`) because an MV3 content script is a classic script and cannot use a top-level import. Nothing is fetched from a remote server and `eval` is not used. If the form offers a free-text box, paste that sentence into it. |

---

## 7. Review timing — submit early

**Broad host access (`http://*/*`, `https://*/*`) puts the item into Chrome's in-depth review
queue.** Items that request access to all sites are reviewed more slowly than narrowly scoped ones;
in-depth review is measured in days and can run into weeks, and any rejection restarts the clock.

Practical consequence for this project: **submit as soon as the package is valid, not when the
write-up is finished.** A rejection or a clarification request on the permission justification is a
normal outcome and costs another review cycle, so leave room for at least two.

If the extension only needs to be reachable by the student, the committee and study participants
rather than by the public, set the item's visibility to **Unlisted** — the review is the same, but
it avoids presenting a course prototype as a general-audience product.

---

## 8. Before you submit — status as of 2026-09-23

| # | Item | Status |
|---|---|---|
| 1 | **Privacy policy at a public URL** | ✅ **Done:** `https://manushpatel08.github.io/Prism-privacy_policy/` (public repo `Prism-privacy_policy`, file `index.md`, a copy of `docs/extension/PRIVACY.md`). **When the policy changes, update both copies.** |
| 2 | **Manifest description** | ✅ **Done:** now *"Research demonstrator from an HCI course project: contextual direction-gesture shortcuts with live feedforward guidance."* (W-T10) |
| 3 | **Icons** | ✅ **Done:** 16/32/48/128 px in `src/icons/` ("S1 mint"). Store icon = `src/icons/icon128.png`. |
| 4 | **Screenshots** (≥ 1, 1280×800 or 640×400) | ⬜ **Student:** capture the guide over a real page, following `docs/pipeline/GO-LIVE.md` step 3. Keep personal browsing content, the bookmarks bar and other tabs out of frame. |
| 5 | **Small promo tile** (440×280) | ✅ **Generated:** `store-assets/promo-small-440x280.png` (W-T25). |
| 6 | **Version** | ✅ 1.0.0. **Every resubmission must increment it** (e.g. 1.0.1) in `src/manifest.json`; then run `npm run pack`. |
| 7 | **Package** | ✅ `npm run pack` builds `dist/prism-extension-1.0.0.zip` with `manifest.json` at the root (W-T18). |
| 8 | **Consistency with the pilot** | ⬜ If the pilot changes 10 px / 34 px / 250 ms, update the detailed description (§3) and resubmit with a bumped version. |

Step-by-step submission: `docs/pipeline/GO-LIVE.md`.
