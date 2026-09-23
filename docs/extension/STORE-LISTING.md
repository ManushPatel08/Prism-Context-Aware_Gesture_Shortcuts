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

16 commands across four contexts:

  Page       scroll to bottom, scroll to top, back, forward, new tab, close tab
  Link       open in a background tab, open in a new window, copy link, bookmark link
  Image      save image, open image in a new tab, copy image
  Selection  define, search this, copy

You can also record your own gesture on the options page and bind it to any command in that
context's list. Custom gestures are checked against the existing ones for collisions, are stored
locally, and survive a browser restart.

HONEST LIMITS

- This is a course research prototype. Expect rough edges, and expect it to stop being updated when
  the project ends.
- The technique needs a mouse or trackpad with a right button and a drag. It is not usable with a
  keyboard alone, and it is not designed for touch.
- No study results are claimed. The evaluation this prototype was built for has not been run.

PRIVACY

No analytics, no telemetry, no server, no account, no tracking, and no data collection of any kind.
The only thing it stores is the custom gestures you record yourself, in local browser storage on
your machine. Three permissions are requested: "bookmarks", spent by the single call that the
bookmark-link gesture makes; "storage", for those custom gestures; and "downloads", so the
save-image gesture saves the picture to your Downloads folder. Host access to http and https sites
is used for one thing only: when you draw copy image, the extension re-fetches that one picture
(without cookies) so the picture itself, not just its address, can go on your clipboard. The full
policy, including what the copy commands put on your clipboard and which two commands open a
third-party website at your request, is linked from this listing.

Source code and the privacy policy are open; read them before installing if that matters to you.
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
Required to save the custom gestures the user records on the extension's options page. The extension
writes one key, "prism.custom-bindings", to chrome.storage.local, holding only the gestures the user
created: the context (page, link, image or selection), the direction tokens, the id of the command
to run, and a creation timestamp. There are exactly two calls, a get and a set, on that one key.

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

What the content script actually does on a matched page: it adds pointer event listeners, injects
its own stylesheet and its own overlay element for the guide, and reads the user's saved gestures
from chrome.storage.local once per page load. At the moment a right-drag begins, and only then, it
inspects the element under the pointer — its tag name, a link's href, an image's src — and the
current text selection, solely to decide which of the four contexts applies and which command the
stroke maps to. Nothing it reads is stored or retained after the gesture ends.

The content script does not read page text beyond the user's own selection, does not touch form
fields, passwords, cookies or site storage, does not scrape or collect page content, does not record
browsing history, and issues no network requests (copy image's one fetch is made by the service
worker, as described under host permissions). It installs no contextmenu handler and calls
preventDefault() nowhere, so the site's own context menu still opens on a short right-click.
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

## 8. Before you submit — items outside this document's scope

These are flagged, not changed, because this task only writes these two files. Each one is a
submission blocker or an inconsistency a reviewer will notice.

1. **Host the privacy policy.** The dashboard requires a **public URL**, not a repository path.
   Publish `docs/extension/PRIVACY.md` as a page (GitHub Pages or any public host) and paste that
   URL into the Privacy practices tab.
2. **`src/manifest.json` contradicts the submission.** Its `description` currently ends with
   *"Loaded unpacked from src/; never submitted to the Web Store."* That sentence must be rewritten
   before upload — a reviewer reads the manifest description. The `name` also carries
   "(demonstrator)", which is accurate and worth keeping, but the name and short description should
   agree.
3. **No `icons` key in the manifest.** The Store requires a 128×128 store icon, and an extension
   without manifest icons looks unfinished in the toolbar. Add icons before packaging.
4. **Listing assets.** At least one 1280×800 or 640×400 screenshot is required. A screenshot of the
   guide bloomed over a real page is the obvious one; make sure no personal browsing content is
   visible in it.
5. **Version.** The manifest is at `0.1.0`. Any resubmission must increment it.
6. **Package root.** The extension root is `src/`, the folder holding `manifest.json` — the uploaded
   ZIP must be zipped from there, not from `src/extension/`.
7. **Consistency check.** If the technique's numbers (10 px, 34 px, 250 ms) change after the pilot,
   the detailed description's "10 pixels" and "quarter of a second" must change with them.
