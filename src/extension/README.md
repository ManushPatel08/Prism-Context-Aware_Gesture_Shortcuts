# PRISM extension demonstrator — operator guide

A Chrome MV3 extension that carries the PRISM technique onto live pages
(SRS §3.5, FR-21…FR-23 — all **Should** priority). It is loaded **unpacked** for
development and operator verification, and it is also packaged and submitted to
the Chrome Web Store as a publicly distributed build.

**What exists right now:** the whole demonstrator. The right-drag trigger, the
contextual 16-cell vocabulary, the feedforward guide and its per-token prune,
the five browser-privileged commands performed natively through the service
worker (A-3), user-recorded custom gestures persisted in `chrome.storage.local`
(FR-22) and the equal/prefix/extension collision warning (FR-23). None of it is
a copy: the technique is the **same** `src/engine/` and `src/testbed/` modules
the study instrument runs, imported at runtime.

**The research does not depend on this.** Nothing here may change `src/engine/`
or `src/testbed/` — the study instrument outranks the demonstrator absolutely,
and neither directory was edited in this phase.

**FR-21/22/23 are not verified yet.** They are verified by a human at a live
page, and the record plus the numbered operator script is
`docs/pipeline/VERIFICATION-EXT.md`. The suite passing is not that verification.

---

## 1. Where the extension root is — read this before you click anything

**The extension root is `src/`, not `src/extension/`.** `manifest.json` lives at
`src/manifest.json`; the extension's own code lives one level down in
`src/extension/`, and the manifest refers to it as `extension/content.js`,
`extension/background.js` and `extension/options.html`.

That looks back to front, so here is why. The demonstrator **does not contain a
copy of the engine**. There is one engine, the tested one, in `src/engine/`, and
one guide, in `src/testbed/`; the extension imports both at runtime
(`web_accessible_resources` + `await import(chrome.runtime.getURL(...))` — see
the header of `content.js`). Chrome resolves every extension resource
**relative to the folder that holds `manifest.json`**, and a path containing
`..` is normalised away before it is resolved, so an extension can never reach a
file above its own root. With the manifest in `src/extension/`, `src/engine/`
was above the root and unreachable. Moving the manifest up to `src/` makes
`engine/` and `testbed/` plain subdirectories of the root: no copy, no
filesystem link, no bundler, no build step (SRS §2.4 constraint 5, NFR-09). See
`docs/pipeline/DECISIONS.md`, "Extension demonstrator — X-T1 blocker", for the
ruling and the options it rejected.

One consequence, stated so it is not a surprise: `src/testbed/` sits inside the
extension root, and **five of its files are web-accessible** because the guide
is one of the modules the content script imports. Exactly which five, and what
that does and does not expose, is §4.

## 2. Load it unpacked

1. Open `chrome://extensions` in Chrome (desktop; MV3; version **102 or later**).
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked**.
4. Select the folder **`src`** — the one that directly contains `manifest.json`,
   alongside `engine/`, `extension/` and `testbed/`.
   **Do not select `src/extension`**, which is the obvious guess and is wrong:
   there is no manifest there, so Chrome refuses the folder outright. Do not
   select the project root either.
5. The card "PRISM — contextual gesture shortcuts (demonstrator)" appears. It
   should show **no** "Errors" button. If it shows one, click it — the usual
   cause is having loaded the wrong folder.

Nothing has to be created, linked or built first, and nothing new appears in
`git status` when you load the extension.

## 3. Confirm it is running

1. Open an ordinary article page over `http`/`https` (any news or Wikipedia
   article). Reload it if it was already open — content scripts are injected on
   load.
2. Open devtools (F12) → **Console** → make sure the context selector is set to
   the page, and clear any site-origin filter.
3. Exactly one line, logged once, should begin:

   ```
   [PRISM] live on this page — right-drag to gesture, hold still 250 ms for the
   guide. Context precedence is selection > image > link > page (A-7); a
   right-click of 10 px or less still opens this site's own context menu (FR-02).
   ```

   Expand the object attached to it. It carries the live values the technique is
   actually running with — `moveThresholdPx` **10**, `tokenThresholdPx` **34**,
   `dwellMs` **250**, the four contexts, the native command ids, and
   `customBindings`: the gestures read back out of `chrome.storage.local` on
   this page load (empty on a fresh profile). Those numbers are read off the
   started host and the started guide, not restated by the log line, so the line
   is evidence of the real modules running rather than of files being fetched.
4. There should be **no errors or warnings** from PRISM on the page console. If
   the technique could not start, one `console.error` says so and the page is
   left exactly as it was.
5. Optional: on `chrome://extensions`, click the extension's **service worker**
   link to open its own console. It logs the install line and one line
   acknowledging the content script's hello, which shows the content
   script ↔ service worker channel is live.
6. `window.__prism` on the page exposes `{ host, announcer, effects, bindings }`
   for an operator recording a session. Nothing in the technique depends on it.

For the full run that verifies FR-21, FR-22 and FR-23 — including the browser
restart FR-22 requires — follow the numbered script in
`docs/pipeline/VERIFICATION-EXT.md` §4.

## 4. Permissions, and why each one is here

`manifest.json` must stay strictly valid JSON for Chrome to load it, so the
justification lives here and in the header of `background.js` instead of in a
comment inside the file. `tests/extension-host.test.js` asserts the manifest
against the list the code exports, so this table cannot silently drift from what
is requested.

| Manifest entry | Value | Why |
|---|---|---|
| `permissions` | **`["bookmarks", "storage"]`** — two, and no more | **`bookmarks`** is spent by exactly one line: `chrome.bookmarks.create` in `background.js`'s `ACTION_BOOKMARK`, the `link R` cell of §3.2. It is the only API the worker calls that Chrome gates at all. **`storage`** is required by FR-22 and spent by two calls in `bindings.js` — `get` and `set` on the single key `prism.custom-bindings` in `chrome.storage.local`. FR-22 demands a binding survive a **browser restart**, which rules out every in-page store: a content script's `localStorage` belongs to the visited site, so it is per-origin, cleared with site data, and invisible to the options page. `chrome.storage.sync` is **not** used — one local key, no network, no profile data read. |
| Permissions deliberately **not** requested | `tabs`, `downloads`, `unlimitedStorage`, `windows`, `activeTab` | `chrome.tabs.create` / `.remove` and `chrome.windows.create` need no permission; `tabs` would only buy read access to a tab's url, title and favicon, none of which this extension reads, and the tab a close acts on is `sender.tab.id`, which every content-script message carries for free. `downloads` is absent because `image D` / save image stays **simulated** — a permission nothing uses cannot be justified. `unlimitedStorage` is absent because the bindings are a handful of short token arrays under one key. There is no `windows` permission to request. |
| `host_permissions` | `[]` (empty) | The content script's own `matches` grant the page access it needs. No cross-origin `fetch` is made — by anything, anywhere in this extension. |
| `content_scripts[].js` | `extension/content.js` | Resolved against the extension root `src/`. |
| `content_scripts[].matches` | `http://*/*`, `https://*/*` | Narrower than `<all_urls>`: it excludes `file://`, `ftp://` and extension pages. FR-21 is demonstrated on arbitrary live articles, so a single-site pattern would not serve it. |
| `content_scripts[].all_frames` | `false` (default, stated) | The demonstrator acts on the top frame only; injecting into every ad iframe would be needless page access. |
| `background.service_worker` | `extension/background.js` | Same root, same reason as the content script. |
| `background.type` | `module` | The service worker is an ES module. Content scripts cannot be, which is the whole reason for the dynamic-import approach. |
| `options_ui` | `extension/options.html`, `open_in_tab: true` | FR-22's recorder and FR-23's collision warning. A tab rather than a popup because the recording pad needs room and a popup closes on any click outside it. |
| `web_accessible_resources` | **13 files by name**, on `http`/`https` only | Below. |

### The web-accessible list, in full

The content script is a classic script and imports two entry points by URL; the
rest of the list is their import graph, which the browser resolves from the
extension origin. Every file is named individually — no `engine/*`, no
`testbed/*` — so the exposed surface cannot grow silently when a file is added.

| Resource | Why it is exposed |
|---|---|
| `extension/gesture-host.js` | Entry point. The wiring that drives the technique on a page. |
| `extension/commands-bridge.js` | Entry point. Routes A-3's five privileged cells to the worker and everything else to the testbed runner. |
| `extension/bindings.js` | FR-22/FR-23: the recorder, the store, the merged trie, the collision detector. Shared with `options.js`. |
| `engine/tokenizer.js`, `engine/trie.js`, `engine/trigger-controller.js`, `engine/context-resolver.js`, `engine/engine.js` | The engine, imported and never copied. |
| **`testbed/guide.js`**, **`testbed/guide-prune.js`** | **The feedforward guide (FR-10…FR-12) and its per-token prune.** The demonstrator shows the same guide the study shows, which is the whole point of FR-21, so these are imported rather than reimplemented. |
| `testbed/commands.js` | The 16-cell §3.2 vocabulary, single-sourced (FR-08). `guide.js` imports it. |
| `testbed/instrumentation.js` | `guide-prune.js` imports it for NFR-01's timestamps. |
| `testbed/guide.css` | The guide's appearance, added to the page as a `<link>`. Positions are written inline by the renderer, so without it the guide still blooms in the right places, unstyled. |

**What this does and does not mean.** An extension reveals to web pages only
what `web_accessible_resources` lists, and a listed file can be fetched by any
`http`/`https` page that knows the extension id. All thirteen are **source
modules with no data in them**: vocabulary tables, geometry, matching, a
stylesheet. **No study data, no participant record, no logger and no session
export is reachable** — `src/testbed/main.js`, `logger.js`, `trial-engine.js`,
`conditions.js`, `ordering.js`, `questionnaires.js` and the testbed's pages are
**not** on the list, so no page can fetch them.

No bundler, no build step, no dependencies (SRS §2.4 constraint 5, NFR-09):
what Chrome loads is the source as written.

## 5. Known limitation — A-10, stated up front

The demonstrator **cannot act on browser-privileged pages**:

- `chrome://` URLs (including `chrome://extensions` and Chrome's Settings),
- the Chrome Web Store,
- the new tab page,
- other extensions' pages, and `view-source:` / PDF viewer surfaces.

Chrome forbids **every** extension from injecting content scripts there. This is
a platform rule, not a PRISM defect and not something a permission can unlock
(SRS §2.5 A-10). FR-21 is verified on ordinary live pages, which is exactly what
the VRM's procedure calls for. On such a page the content script exits quietly:
it never half-initialises and never logs an error. Right-dragging on
`chrome://extensions` doing nothing is the expected observation, not a bug.

Two further limits worth stating in the same breath, because they are also
deliberate and not defects:

- **`image D` / save image stays simulated**, as it is in the testbed. Doing it
  natively needs the `downloads` permission, which is not requested (§4).
- **The demonstrator runs no study.** No conditions, no trial engine, no logger,
  no questionnaires, no FR-17 record. Nothing you do here produces study data.

## 6. Files

| File | Role |
|---|---|
| `src/manifest.json` | MV3 manifest, at the extension root. Service worker, one content script, an options page, two permissions, thirteen web-accessible modules. |
| `src/extension/background.js` | Service worker (ES module). Performs A-3's five privileged commands — background tab, new window, bookmark, close tab, new tab — plus the foreground-tab opens. Its header carries the permission justification in full. |
| `src/extension/content.js` | Classic script, the bootstrap. Checks the page is one we may serve (A-10), dynamically imports the module graph, reads the saved gestures, starts the host, logs one line. It decides nothing about the technique. |
| `src/extension/gesture-host.js` | The technique on a live page: trigger, context resolution, guide bloom and prune, execution. Drives the imported study modules exactly as `src/testbed/main.js` does. |
| `src/extension/commands-bridge.js` | Redirects the five simulated-in-the-testbed cells to the worker, hands everything else to the testbed runner, and owns the on-page `role="status"` banner (pending → success/error). |
| `src/extension/bindings.js` | FR-22 and FR-23: the sequence recorder, the `chrome.storage.local` store, the study + custom merged trie, and the equal/prefix/extension collision detector with its warning text. |
| `src/extension/options.html` · `options.js` | The options page — record a sequence, bind it to a command from the context's fixed list, see the collision warning, confirm or cancel, list and delete saved gestures. |
| `src/extension/README.md` | This guide. Chrome ignores non-manifest files, so it is harmless inside the root. |
| `src/engine/` | The live, tested engine — imported at runtime, **never copied and never modified** by this phase. |
| `src/testbed/` | The study instrument. Inside the extension root as a side effect; the guide and vocabulary modules are imported and web-accessible (§4), everything else is not, and none of it is touched. |
| `docs/pipeline/VERIFICATION-EXT.md` | The FR-21/22/23 verification record and the operator script that closes it. |
