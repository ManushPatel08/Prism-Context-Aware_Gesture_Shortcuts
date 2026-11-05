# Chrome extension (MV3) APIs and platform features PRISM could add: permissions, review and privacy costs (as of Nov 2026)

Scope note: PRISM today ships `bookmarks`, `storage`, `downloads` plus `http://*/*` and `https://*/*` host permissions, and a content script on all http/https pages. Each candidate below lists the API, the permission it needs, the install warning (if any), and its limits. "No warning" means adding it as a required permission does not disable the extension on update. Release context: Chrome moved to a two-week stable cycle from Chrome 153 (stable 8 Sep 2026) ([Eleven Forum, quoting the Chrome for Developers blog](https://www.elevenforum.com/t/google-chrome-will-move-to-a-two-week-release-cycle-starting-september-2026.45016/latest)). Chrome 157 entered beta on 15 Oct 2026 ([Chrome 157 beta](https://developer.chrome.com/blog/chrome-157-beta)). Many reference pages now carry a "browser.* since Chrome 148" tag, because Chrome 148 exposed every extension API under `browser` as well as `chrome` ([Chrome: browser namespace](https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace)).

## 1. Tab and window commands: chrome.tabs, sessions, tabGroups, windows, and which need the "tabs" permission

### Takeaway
Almost every tab and window gesture PRISM might add (reload, duplicate, pin, mute, move, close others or to the right, discard, zoom, back/forward, new or incognito window, minimise, fullscreen, reopen closed tab, group or ungroup) needs **no new install warning**. The `"tabs"` permission only unlocks `url`, `title`, `pendingUrl` and `favIconUrl`, which these commands don't need. Collapsing, naming or colouring a tab group needs `tabGroups`, which warns, so it should be an optional permission. `sessions` alone shows no warning.

### Cited Findings
- "Most features don't require any permissions to use"; the docs give creating a tab, reloading a tab and navigating to another URL as examples. The `"tabs"` permission "grants an extension the ability to call `tabs.query()` against four sensitive properties" (`url`, `pendingUrl`, `title`, `favIconUrl`) and does **not** gate the `tabs` namespace. — [chrome.tabs reference](https://developer.chrome.com/docs/extensions/reference/api/tabs)
- Without `"tabs"` or a host permission, `Tab` objects omit `url`, `pendingUrl`, `title` and `favIconUrl`, and `query()` ignores those filters. Other fields (id, index, windowId, pinned, mutedInfo, groupId) stay available. — [chrome.tabs reference](https://developer.chrome.com/docs/extensions/reference/api/tabs); [chrome.windows reference](https://developer.chrome.com/docs/extensions/reference/api/windows)
- Methods in `chrome.tabs`, each with the Chrome version shown on the page: `reload`, `duplicate`, `update` (pinned, muted 45+, active), `move`, `remove`, `create`, `discard` (54+), `goBack`/`goForward` (72+), `getZoom`/`setZoom`/`setZoomSettings`, `group`/`ungroup`, `highlight`. Promise returns arrived in 88+. The page names no permission for these. — [chrome.tabs reference](https://developer.chrome.com/docs/extensions/reference/api/tabs)
- `tabs.captureVisibleTab()` needs `<all_urls>` or `activeTab`. Host permissions also grant it. It is rate-limited (92+). — [chrome.tabs reference](https://developer.chrome.com/docs/extensions/reference/api/tabs)
- Install warning for `tabs`: "Read your browsing history." This warning is not shown if the extension also requests `<all_urls>`. — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list); [Permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings)
- `sessions`: no warning on its own. With `tabs` it warns "Read your browsing history on all your signed-in devices"; with `history` it warns "Read and change your browsing history on all your signed-in devices." — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- `sessions.restore()`, `getRecentlyClosed()` and `getDevices()` are Chrome 96+ (promise form). `MAX_SESSION_RESULTS` = 25. `getDevices` lists devices with synced sessions. The page doesn't say whether url/title are returned without `tabs`. — [chrome.sessions reference](https://developer.chrome.com/docs/extensions/reference/api/sessions)
- `tabGroups` needs Chrome 89+ and the `tabGroups` permission, which warns "View and manage your tab groups." Grouping, ungrouping and querying group membership belong to `chrome.tabs`, not `tabGroups`. `tabGroups.update()` sets `collapsed`, `color` and `title`. `tabGroups.move()` works only for `"normal"` windows. The `shared` property is Chrome 137+. — [chrome.tabGroups reference](https://developer.chrome.com/docs/extensions/reference/api/tabGroups); [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- `chrome.windows` needs no permission of its own. `windows.create({incognito: true})` opens an incognito window, and the page states no "allowed in incognito" requirement. `WindowState` is one of `normal`, `minimized`, `maximized` or `fullscreen`. These states can't be combined with left/top/width/height, `focused:true` can't be combined with `minimized`, and `focused:false` can't be combined with `fullscreen` or `maximized`. — [chrome.windows reference](https://developer.chrome.com/docs/extensions/reference/api/windows)
- If an update adds a permission that triggers a warning, "the extension will be disabled until the user accepts the new permission." — [Permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings)

Candidate catalogue (permission cost relative to PRISM today):

| Gesture command | API call | Permission | New warning? |
|---|---|---|---|
| Reload / hard reload | `tabs.reload(id, {bypassCache})` | none | No |
| Duplicate tab | `tabs.duplicate` | none | No |
| Pin/unpin, mute/unmute | `tabs.update({pinned})`, `tabs.update({muted})` | none | No |
| Next/previous tab, move tab left/right/first/last | `tabs.query({currentWindow})` + `tabs.update({active})` / `tabs.move` | none (uses index, not url) | No |
| Close other tabs / tabs to the right | `tabs.query` + `tabs.remove` | none | No |
| Detach tab to new window | `windows.create({tabId})` | none | No |
| Reopen last closed tab or window | `sessions.restore()` | `sessions` | No (as long as `tabs`/`history` aren't added) |
| Zoom in/out/reset | `tabs.setZoom` | none | No |
| Discard (unload) tab | `tabs.discard` | none | No |
| Back/forward at browser level | `tabs.goBack`/`goForward` (72+) | none | No |
| Open link in incognito window | `windows.create({url, incognito:true})` | none | No |
| Minimise / maximise / fullscreen window | `windows.update({state})` | none | No |
| Group / ungroup tab | `tabs.group` / `tabs.ungroup` | none | No |
| Collapse / rename / recolour group | `tabGroups.update` | `tabGroups` | **Yes** ("View and manage your tab groups"), so request it as an optional permission |
| Screenshot visible area | `tabs.captureVisibleTab` + `downloads.download` | host permission (PRISM has it) or activeTab | No |

### Inferences
- Because PRISM already holds http/https host permissions, `Tab.url` and `title` are probably already visible for http/https tabs, since the docs say host permission substitutes for `tabs` here. Adding `"tabs"` would therefore buy little. Whether `http://*/*` + `https://*/*` suppresses the `tabs` warning the way `<all_urls>` does is untested. Verify by packing a test build and reading the install dialog.
- `sessions.restore()` called with no argument restores the most recent closed tab or window, so "reopen closed tab" needs no URL access and adds no warning. That makes it the cheapest high-value new command.
- "Close tabs to the right" and "close others" can work from `index` and `windowId` alone. They don't need URLs.
- Creating an incognito window doesn't appear to require PRISM to be allowed in incognito. PRISM's content script won't run inside the new window unless the user enables "Allow in Incognito", so gestures won't work there by default.

### Gaps
- The tabs reference doesn't explicitly confirm "no permission" for every method (duplicate, move, discard, zoom, group). The confirmation rests on the page's general statement and has not been tested.
- I found no source confirming whether `sessions.getRecentlyClosed()` returns `url`/`title` without `"tabs"` (relevant for a "recently closed" picker UI).
- There is no documented API for Chrome's split view or for opening a tab on another synced device; I found no source.

## 2. Reading and productivity: readingList, sidePanel, tts, i18n, translation and built-in AI, clipboard, downloads, search

### Takeaway
`search` (the user's default engine), `sidePanel`, `tts`, `i18n` and `contextMenus` are all **warning-free**. `readingList` and `clipboardWrite` add warnings, so make them optional or avoid them. Chrome's built-in **Translator, Language Detector and Summarizer** APIs have been stable since Chrome 138 and run on-device, which fits a no-data-collection policy. They are desktop-only and have heavy hardware requirements. The **Prompt API** is stable for extensions (Chrome 138) and for the web (Chrome 148). Writer, Rewriter and Proofreader are still developer or origin trials. No extension API drives Chrome's own page-translate feature.

### Cited Findings
**Search with the default engine**
- `chrome.search.query({text, disposition})` sends the text to the browser's default search provider. It needs Chrome 87+ (promise 96+) and the `search` permission, which shows **no warning**. `disposition` is `CURRENT_TAB`, `NEW_TAB` or `NEW_WINDOW`. `tabId` can't be combined with `disposition`, and the call returns no results. — [chrome.search reference](https://developer.chrome.com/docs/extensions/reference/api/search); [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- Edge supports `search`. — [Edge supported APIs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)

**Reading list**
- `chrome.readingList` needs Chrome 120+ and the `readingList` permission. Methods: `addEntry`, `query`, `removeEntry`, `updateEntry` (title, `hasBeenRead`). Entries are keyed by full URL, including hash and query. — [chrome.readingList reference](https://developer.chrome.com/docs/extensions/reference/api/readingList)
- Warning: "Read and change entries in the reading list." — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- `readingList` is **unsupported in Microsoft Edge**. — [Edge supported APIs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)

**Side panel** (gesture cheat sheet, gesture history, practice pad)
- `chrome.sidePanel` needs Chrome 114+ and the `sidePanel` permission, which shows **no warning**. `open()` "may only be called in response to a user action"; the docs give "a user interaction on an extension page or content script, such as clicking a button" as an example. Panels can be per-tab (`setOptions({tabId})`) or global. `setPanelBehavior({openPanelOnActionClick:true})` makes the toolbar icon toggle the panel. `close()` is Chrome 141+, and its semantics changed in Chrome 145. `getLayout()` (Chrome 140+) reports left or right side. — [chrome.sidePanel reference](https://developer.chrome.com/docs/extensions/reference/api/sidePanel); [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- Firefox has no `sidePanel`; it uses `sidebar_action` / `sidebarAction` instead. Edge supports `sidePanel`. — [MDN Chrome incompatibilities](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Chrome_incompatibilities); [Edge supported APIs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)

**Read selection aloud**
- `chrome.tts.speak(text, {rate 0.1–10, pitch 0–2, volume 0–1, lang, voiceName, enqueue})`, plus `stop`, `pause`, `resume`, `getVoices`. Chrome's built-in speech covers Windows (SAPI 5), macOS and ChromeOS; the page doesn't mention Linux. — [chrome.tts reference](https://developer.chrome.com/docs/extensions/reference/api/tts)
- `tts` shows **no warning**, but it is one of the few permissions that **cannot be optional**. — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list); [chrome.permissions reference](https://developer.chrome.com/docs/extensions/reference/api/permissions)

**i18n**
- `chrome.i18n` uses `_locales/<code>/messages.json` and a required `default_locale`, with `__MSG_name__` in the manifest and CSS and `getMessage()` in JS. It also offers `getUILanguage()`, `getAcceptLanguages()`, and `detectLanguage()` (CLD, up to 3 languages, `und` if unknown). The page lists no permission. — [chrome.i18n reference](https://developer.chrome.com/docs/extensions/reference/api/i18n)

**Translation and built-in AI (Gemini Nano, on-device)**
- Status table: Translator, Language Detector and Summarizer are stable in Chrome 138 for both web and extensions. Writer and Rewriter are in developer trial. Proofreader is in developer trial (the text also calls it an origin trial). For the Prompt API, the text says it is "available from Chrome 138 stable, only for Chrome Extensions", while the table lists Chrome 148 for the web. — [Chrome built-in AI APIs](https://developer.chrome.com/docs/ai/built-in-apis) (page internally inconsistent; last updated 12 Sep 2025 per the fetch, but it already shows Chrome 148)
- The Prompt API page (updated 21 Oct 2026) lists Chrome 148 for the web (Intent to Ship) and Chrome 138 for extensions. A separate origin trial covers sampling parameters. The old extension origin trial `aiLanguageModelOriginTrial` has expired, and extensions "should remove the expired origin trial permissions." Check for user activation before `create()`, which triggers the model download. — [Prompt API](https://developer.chrome.com/docs/ai/prompt-api)
- A Japanese report on Google I/O 2026 says the Prompt API became stable in Chrome 148, with multimodal input and JSON-structured output. — [Impress Watch](https://forest.watch.impress.co.jp/docs/news/2112093.html)
- The Translator API: Chrome 138; Edge 148 also listed; Firefox and Safari unsupported. It is **not available in Web Workers**. Top-level and same-origin iframes get it by default; cross-origin iframes need `allow="translator"`. 39 language codes are listed. It is desktop-only ("These APIs don't work on mobile devices"). — [Translator API](https://developer.chrome.com/docs/ai/translator-api)
- Hardware requirements: Windows 10/11, macOS 13+, Linux, or ChromeOS on Chromebook Plus (no Android or iOS). At least 22 GB free on the profile volume; the model is removed if free space drops below 10 GB. Either a GPU with more than 4 GB VRAM or a CPU with 16 GB+ RAM and 4+ cores. An unmetered network is needed only for the first download. "No data is sent to Google or third parties during model use." All the APIs are usable from extensions. — [Get started with built-in AI](https://developer.chrome.com/docs/ai/get-started)

**Clipboard**
- Without `clipboardWrite`, clipboard writes "only function after the extension's user performs transient activation"; with it, "transient activation isn't required." Clipboard read/write "are only available in secure contexts. Your extension can't use them from a content script running on `http:` pages." — [MDN: Interact with the clipboard](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Interact_with_the_clipboard)
- Chrome: "Starting in Chrome 157, extension service workers with the `clipboardWrite` permission can write to the clipboard using `navigator.clipboard`"; reading in a service worker is unsupported. Before 157, use `execCommand` in an offscreen document or `navigator.clipboard` in a content script or extension page. — [MDN: Interact with the clipboard](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Interact_with_the_clipboard)
- Chrome 122 tightened the requirement that the document have focus for clipboard writes ("Document is not focused"). — [W3C editing issue #458 thread](https://lists.w3.org/Archives/Public/public-webapps-github/2024Feb/0124.html)
- The offscreen API (Chrome 109+, `offscreen` permission, **no warning**) has a `CLIPBOARD` reason. Only one offscreen document can be open at a time. — [chrome.offscreen reference](https://developer.chrome.com/docs/extensions/reference/api/offscreen); [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- Warnings: `clipboardWrite` = "Modify data you copy and paste"; `clipboardRead` = "Read data you copy and paste." — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)

**Downloads (PRISM already holds `downloads`)**
- `DownloadOptions` include `filename` (relative to Downloads; no `..`), `saveAs` (forces the file chooser), `conflictAction` (`uniquify`/`overwrite`/`prompt`), `headers`, `method`, `body`. `downloads.show(id)` reveals a download in its folder; `showDefaultFolder()` opens the folder. `downloads.open(id)` needs the extra `downloads.open` permission, a user gesture, and Chrome 123+. `setUiOptions` (Chrome 105+) needs `downloads.ui`. `onDeterminingFilename` lets one listener per extension rename files. — [chrome.downloads reference](https://developer.chrome.com/docs/extensions/reference/api/downloads)
- `downloads.open` and `downloads.ui` carry the same warning text as `downloads` ("Manage your downloads"). — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)

**Context menu**
- `contextMenus` shows **no warning** — [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list) — and running a context-menu item grants `activeTab` — [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).

Candidate catalogue:

| Feature | API | Permission | Warning |
|---|---|---|---|
| Search selection with user's default engine | `search.query({text, disposition:'NEW_TAB'})` | `search` | None |
| Add page/link to Reading List | `readingList.addEntry` | `readingList` | "Read and change entries in the reading list" (make optional; not in Edge) |
| Gesture cheat sheet / history / trainer panel | `sidePanel` | `sidePanel` | None |
| Read selection aloud | `tts.speak` (or Web Speech in page) | `tts` | None (cannot be optional) |
| Translate selection on-device | `Translator` in content script or side panel | none (web API) | None |
| Summarise page/selection on-device | `Summarizer` | none | None |
| Detect selection language (choose dictionary/translation) | `i18n.detectLanguage` or `LanguageDetector` | none | None |
| "Save image as…" with chooser | `downloads.download({saveAs:true})` | existing `downloads` | None new |
| Show last download in folder | `downloads.show` | existing | None new |
| Copy without page focus / on http pages | offscreen `CLIPBOARD`, or Chrome 157+ SW + `clipboardWrite` | `offscreen` (no warning) / `clipboardWrite` (warning) | Offscreen: none; clipboardWrite: yes |

### Inferences
- Switching "search selection" from DuckDuckGo to `search.query` respects the user's own engine choice, adds no warning, and removes a hard-coded third-party destination from the privacy story. Keeping DuckDuckGo as an option would still be possible.
- On-device Translator and Summarizer fit PRISM's no-data-collection posture: the docs say no data leaves the device during model use. The 22 GB storage and 4 GB VRAM (or 16 GB RAM) bar means the feature must degrade gracefully when `availability()` says unavailable, and first use needs a user activation to start the multi-GB download. Because Translator isn't available in workers, run it in the content script or a side-panel page, not the service worker.
- `tts` can't be optional but has no warning, so adding it as a required permission is safe: no re-approval on update. Using `speechSynthesis` from the content script would avoid even the manifest entry. This isn't sourced here and is untested in a content script.
- PRISM's existing copy commands run in the content script, so they likely fail on plain `http:` pages, which are not secure contexts. An offscreen-document fallback (no warning) would fix that, though PRISM is currently "offscreen-free."
- `contextMenus` (no warning) could offer an "undo last gesture" or "PRISM: open link in background" entry as a fallback on platforms where right-drag conflicts with the context menu (see section 4).

### Gaps
- There is no `chrome.translate`-style extension API to trigger Chrome's built-in page translation; I found no source either way.
- I didn't find documentation on whether `sidePanel.open()` accepts a gesture relayed by `runtime.sendMessage` from a right-button drag in a content script, or whether a right-button `mousedown` counts as user activation for it. This needs testing.
- The exact Chrome 157 stable date isn't confirmed. With a two-week cadence after 156 (stable about 20 Oct 2026, per [ifeng/IT之家](https://tech.ifeng.com/c/8xPAX20U2pu)), 157 is probably reaching stable about now, which is an inference.
- The built-in AI pages give inconsistent version numbers (138 vs 148 for the Prompt API in extensions); check chromestatus.com before committing.

## 3. Sync: chrome.storage.sync limits and import/export

### Takeaway
`storage.sync` needs no new permission or warning, but it is small: **100 KB total, 8 KB per item, 512 items, 120 writes per minute, 1,800 per hour**. That holds settings and modest custom-gesture definitions if each gesture is stored compactly under its own key. Import/export via a JSON file needs no new permissions.

### Cited Findings
- `storage.sync`: `QUOTA_BYTES` 102,400; `QUOTA_BYTES_PER_ITEM` 8,192; `MAX_ITEMS` 512; `MAX_WRITE_OPERATIONS_PER_HOUR` 1,800; `MAX_WRITE_OPERATIONS_PER_MINUTE` 120. The sustained-write quota has been removed. — [chrome.storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage)
- If the user disables syncing, `storage.sync` behaves like `storage.local`. When the browser is offline, data is stored locally and syncs later. — [chrome.storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage)
- `storage.local` holds 10 MB (5 MB in Chrome 113 and earlier); `unlimitedStorage` lifts the limit and shows no warning. `storage.session` holds 10 MB in memory and is not exposed to content scripts by default. — [chrome.storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage); [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)
- Content scripts can read `storage.local`, `storage.sync` and `storage.managed` by default. — [chrome.storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage)
- `chrome.downloads.download` accepts `filename`, `saveAs` and `conflictAction`, enough to export a settings file. — [chrome.downloads reference](https://developer.chrome.com/docs/extensions/reference/api/downloads)

### Inferences
- Design: keep `storage.local` as the source of truth and mirror into `sync` when the user enables "Sync gestures across devices." Store one key per custom gesture (`g:<id>`), each under 8 KB. Encode strokes as a short direction string or a downsampled normalised point list rather than raw pointer samples, and debounce writes to stay under 120 per minute.
- Synced data travels through the user's own Google account sync, not PRISM's servers. The privacy policy can keep "no data collected" but should mention that, if sync is enabled, settings sync through Chrome Sync.
- Export: build a Blob in the options page and use an `<a download>` link or `downloads.download` (permission already held). Import: `<input type="file">` on the options page plus `FileReader`. Neither needs new permissions. Validate the schema on import and don't `eval` it, to stay within the no-remote-code posture.

### Gaps
- I didn't verify `storage.sync` quotas in Firefox and Edge, nor what happens when a Chrome user isn't signed in (the Chrome page is silent; presumably it behaves like local).

## 4. Input: Pointer Events for pen and touch, pointer capture, trackpad gestures, rocker and wheel gestures, Mac and Linux quirks

### Takeaway
Pointer Events give a single path for mouse, pen and touch. A pen's barrel button reports `button 2`, the same as a right mouse button, so pen right-drag gestures are cheap to add. Touch gestures conflict with the browser's own panning: a content script must set `touch-action` (which changes page behaviour) or accept `pointercancel`. Trackpad gestures reach content scripts only as `wheel` events: pinch arrives as a wheel event with `ctrlKey`, and two-finger swipes arrive as `deltaX`. There is no dedicated swipe event. On **Linux and macOS, Chrome fires `contextmenu` right after the right-button press**, before any movement. Unlike Firefox, Chrome has no setting to change this, which is the main cross-platform risk for a right-drag design.

### Cited Findings
- `pointerType` is `mouse`, `pen` or `touch`. Pens report `pressure` (0–1), `tangentialPressure`, `tiltX`/`tiltY` (−90 to 90) and `twist`. Pen barrel button: `button` 2, `buttons` 2 (the same row as the right mouse button). Pen eraser: `button` 5, `buttons` 32. — [MDN Pointer events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)
- `setPointerCapture()` retargets a pointer's events to one element. Capture is released implicitly after `pointerup` or `pointercancel`. The browser fires `pointercancel` if it "decided to interpret the interaction as a pan/zoom." `touch-action: none` disables native panning and zooming in a region; `pan-x` and `pan-y` limit it to one axis. — [MDN Pointer events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events)
- Chrome maps trackpad pinch to a wheel event with `ctrlKey = true`, and `preventDefault()` stops browser zoom. — [Mozilla bug 1052253](https://bugzilla.mozilla.org/show_bug.cgi?id=1052253); [pmndrs/use-gesture #80](https://github.com/pmndrs/use-gesture/issues/80)
- Trackpad swipe-to-navigate is a browser feature that can misfire after pinch-zoom (WebKit). Chrome's `#overscroll-history-navigation` flag behaves differently across platforms (forum report). — [WebKit bug 236583](https://bugs.webkit.org/show_bug.cgi?id=236583); [Zorin forum](https://forum.zorin.com/t/2-finger-left-swipe-on-trackpad-to-go-back-to-previous-page-chrome/10202)
- Event order: on Windows, `contextmenu` fires after `mouseup`; on Linux and macOS, Chrome fires it immediately after `mousedown`, before any `mousemove`, so "there's no point at which the extension can tell whether a gesture was intended." No Chrome setting changes this. Related Chromium issue 751142 was marked WontFix. Workarounds discussed: decide on `mousemove`, then finalise on whichever of `contextmenu`/`mouseup` comes first; or use the middle button, which was rejected as inconsistent. (Reported for Chrome 65 / Fedora, Apr 2018; the issue is still open.) — [NanoGestures issue #12](https://github.com/rotemdan/NanoGestures/issues/12)
- Firefox has a pref, `ui.context_menus.after_mouseup`, added for gesture add-ons on macOS and Linux. Bug 1419426 proposed exposing it to extensions as `contextMenuShowEvent`. — [Mozilla bug 1419426](https://bugzilla.mozilla.org/show_bug.cgi?id=1419426)
- Gesturefy requests "read and modify browser settings" specifically "to change the context menu behaviour for MacOS and Linux users to support the usage of the right mouse button." — [Gesturefy README](https://github.com/Robbendebiene/Gesturefy)
- An older Gesturefy fork listed **rocker gestures** (left-click while holding right, and vice versa) and **wheel gestures** (wheel while holding a button). It noted that "the contextmenu is not suppressed on right-click for macOS and Linux users" and that wheel gestures didn't work on macOS Sierra. — [isuhao/Gesturefy fork](https://github.com/isuhao/Gesturefy)
- A mouse-gesture add-on developer asked for a way to open the context menu programmatically, because on Linux and macOS the menu opens on mousedown. — [Mozilla Discourse](https://discourse.mozilla.org/t/open-a-context-menu-at-element-or-coordinates/15257)

Candidate catalogue:

| Feature | Mechanism | Permission | Notes / limits |
|---|---|---|---|
| Pen gestures (barrel button + drag) | `pointerdown` with `pointerType:'pen'` and `button:2` | none | Works where pen drivers emit Pointer Events; eraser (button 5) could be a second trigger |
| Touch gestures | Pointer Events + a trigger (long-press or two-finger) + `setPointerCapture` | none | The browser pans and fires `pointercancel` unless `touch-action` is set, and setting it on arbitrary pages breaks scrolling |
| Rocker gestures (L↔R) | `mousedown` with `buttons` bitmask 1+2 | none | Must suppress the following click and contextmenu; known flaky on macOS/Linux |
| Wheel gestures (right-hold + wheel = next/prev tab) | `wheel` while `buttons & 2` | none | Must `preventDefault` the wheel and suppress the context menu afterwards |
| Trackpad pinch shortcuts | `wheel` with `ctrlKey` | none | Collides with page zoom and Ctrl+wheel; ambiguous with real Ctrl+scroll |
| Two-finger horizontal swipe | `wheel` `deltaX` | none | The browser's own swipe-back may fire first; no clean way to distinguish a mouse tilt-wheel |

### Inferences
- PRISM's right-drag model is reliable on Windows. On macOS and Linux it needs one of the following:
  - (a) Always `preventDefault` the `contextmenu` and give users another route to the native menu: a short right-click with no movement re-dispatched on a second right-click, a modifier key, or a PRISM context-menu fallback.
  - (b) An alternative trigger such as middle-drag, Alt+left-drag, or pen barrel button.
  - (c) An onboarding toggle.
  This should be tested on a real Mac and a Linux desktop before claiming cross-platform support.
- macOS Ctrl+click generates a `contextmenu` with the primary button. PRISM should ignore `button 0`+`ctrlKey` sequences so it doesn't hijack Ctrl-click (not sourced; see Gaps).
- A Firefox port could use `browserSettings` to switch the context menu to show on mouseup. That makes Firefox the better-behaved target for Linux and Mac users, at the cost of one extra permission prompt there.
- Touch support is best limited to an explicit mode, such as a two-finger long-press or a floating "gesture pad" overlay, rather than hijacking single-finger drags that users expect to scroll.

### Gaps
- I found no authoritative Chromium doc for the current macOS and Linux `contextmenu` timing; the best source is a 2018 issue. Re-test on current Chrome.
- I found no source on how macOS Ctrl+click is reported in Chrome (`button` value and event order).
- I found no source on whether Chrome on Windows delivers precision-touchpad three-finger gestures to pages; they are most likely consumed by the OS.
- Chrome-specific docs on `overscroll-behavior-x` versus trackpad swipe-back were not found in this session.

## 5. Reach: chrome.commands, restricted pages, iframes, activeTab vs host permissions, optional permissions, review cost

### Takeaway
Keyboard `commands` (no warning) are the only way PRISM's **browser-level** actions can reach pages where content scripts can't run: `chrome://`, the Web Store, the new-tab page, and the PDF viewer. `activeTab` won't replace PRISM's host permissions, because a gesture inside a content script doesn't grant it. Gate new warning-carrying powers (`tabGroups`, `readingList`, `clipboardWrite`) behind `optional_permissions`, so an update never disables PRISM and review stays light.

### Cited Findings
**Commands**
- An extension can suggest at most **4** shortcuts; users can add or reassign more at `chrome://extensions/shortcuts`. Shortcuts must include Ctrl or Alt (on macOS, Command, MacCtrl or Option); Ctrl+Alt is not allowed; Shift is optional. OS and Chrome shortcuts always win. `"global": true` suggestions are limited to Ctrl+Shift+[0–9], and global commands don't work on ChromeOS. The manifest only declares `"commands"`. — [chrome.commands reference](https://developer.chrome.com/docs/extensions/reference/api/commands)
- Running a command, clicking the action, choosing a context-menu item or accepting an omnibox suggestion grants `activeTab`. "Access is not granted to restricted pages, such as `chrome://` pages." `activeTab` shows no warning. The page doesn't say a content-script gesture grants it. — [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)

**Restricted pages**
- Chromium has an `allow-scripting-gallery` switch to allow "injecting extensions and user scripts on the extensions gallery site. Normally prevented for security reasons", which confirms the Web Store is blocked by default. — [Chromium switches.cc](https://android.googlesource.com/platform/external/chromium_org/+/1e34f59/extensions/common/switches.cc)
- Chrome's PDF viewer runs in an out-of-process child frame that page CSS can't reach. — [DEV Community](https://dev.to/liuhao04/why-most-pdf-dark-mode-chrome-extensions-do-nothing-on-a-web-pdf-on5). A Chromium change described OOP iframes not letting "extensions … run with their normal permissions when iframed" (2015-era). — [Chromium code review 819983002](https://codereview.chromium.org/819983002)
- Firefox likewise doesn't inject content scripts into its built-in PDF viewer ("This is intentional"). — [Mozilla Discourse](https://discourse.mozilla.org/t/extensions-on-pdfjs-pages/28441)
- An enterprise `ExtensionsSettings` policy can also block scripting on chosen sites ("This page cannot be scripted due to an ExtensionsSettings policy"). — [Birdie docs](https://docs.birdie.so/birdie-docs/troubleshooting/extension/error-this-page-cannot-be-scripted-due-to-an-extensionssettings-policy)

**Frames**
- `all_frames` injects into every matching frame. `match_about_blank` covers `about:blank` frames whose parent matches. `match_origin_as_fallback` covers `about:`, `data:`, `blob:` and `filesystem:` frames created by a matching origin; it requires path `*` and takes priority over `match_about_blank`. `world` defaults to `ISOLATED`; in `MAIN` the page's CSP applies. — [Content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)

**Optional permissions**
- Declare `optional_permissions` and `optional_host_permissions` (for example `"https://*/*"`). "Permissions must be requested from inside a user gesture." Chrome prompts only if the new permissions add different warnings. "Chrome won't disable it for your users if the upgrade adds optional rather than required permissions." The permissions that cannot be optional are `debugger`, `declarativeNetRequest`, `devtools`, `geolocation`, `mdns`, `proxy`, `tts`, `ttsEngine` and `wallpaper`. — [chrome.permissions reference](https://developer.chrome.com/docs/extensions/reference/api/permissions)

**Review and policy cost**
- Signals that lengthen review include "new developers," "new extensions," "dangerous permission requests," "significant code changes," and broad host permissions such as `<all_urls>`. "For most extensions, review is completed within a few days, but it can take up to a few weeks." Updates go through the same review as new items. — [CWS review process](https://developer.chrome.com/docs/webstore/review-process)
- Policy: "Request access to the narrowest permissions necessary…"; don't "'future proof' your Product by requesting a permission that might benefit services…" — [CWS program policies: permissions](https://developer.chrome.com/docs/webstore/program-policies/permissions)
- A new required permission with a warning disables the extension until the user accepts. — [Permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings)

Permission-cost summary for features in this catalogue (from the [Permissions list](https://developer.chrome.com/docs/extensions/reference/permissions-list)):

| Permission | Warning text | Optional allowed? |
|---|---|---|
| sessions (alone) | none | yes |
| search, sidePanel, tts, contextMenus, offscreen, scripting, storage, unlimitedStorage, activeTab | none | yes (except tts) |
| tabGroups | "View and manage your tab groups" | yes |
| readingList | "Read and change entries in the reading list" | yes |
| clipboardWrite / clipboardRead | "Modify / Read data you copy and paste" | yes |
| tabs | "Read your browsing history" (hidden with `<all_urls>`) | yes |
| history | "Read and change your browsing history on all signed-in devices" | yes |
| topSites | "Read a list of your most frequently visited websites" | yes |
| downloads / downloads.open / downloads.ui | "Manage your downloads" | yes |
| webNavigation | "Read your browsing history" | yes |

### Inferences
- Keyboard commands are handled by the browser, not the page, so commands like "reopen closed tab", "close tab", "next tab" and "duplicate" should work on `chrome://` pages, the new-tab page, the Web Store and PDFs where right-drag can't. Page-dependent commands (scroll, copy link, define selection) won't, because `activeTab` isn't granted on restricted pages. This should be tested; the commands doc is silent on restricted pages.
- The new-tab page is a `chrome://` WebUI page, so the activeTab restriction applies. The only full workaround is overriding it with PRISM's own NTP (`chrome_url_overrides`), a big scope change that could raise single-purpose review questions. Not sourced; treat as speculative.
- For the PDF viewer, a workaround would be to intercept PDFs and render them in a bundled PDF.js page. That needs network-interception permissions and is out of proportion for PRISM.
- PRISM's `content_scripts` matches on http/https already count as broad host access (MDN notes Firefox 127+ shows `content_scripts` hosts in the install prompt). Dropping `host_permissions` alone probably wouldn't shrink the warning, and switching to `activeTab` would break gestures because content-script gestures don't grant it.
- Turning on `all_frames: true` with `match_origin_as_fallback: true` would let gestures start inside iframes (embeds, rich-text editors, Gmail's about:blank compose frames). Each frame then runs its own content script, so a stroke crossing a frame boundary needs a top-frame coordinator via messaging, and the trail overlay must be drawn in the top frame. This is the likely fix for "gesture doesn't work over embedded video or editor" reports.
- Recommended pattern: a settings toggle such as "Enable tab-group gestures" calls `permissions.request({permissions:['tabGroups']})` in its click handler. Warning-free additions (`sessions`, `search`, `sidePanel`, `tts`, `contextMenus`, `offscreen`) can ship as required permissions without disabling existing installs, but each update still gets reviewed.

### Gaps
- I found no official Chrome documentation listing every page where content scripts can't run (Web Store, `chrome://`, `chrome-extension://` of other extensions, the PDF viewer, `view-source:`, and so on). Evidence here comes from source switches and the activeTab doc.
- `file://` pages need the user to switch on "Allow access to file URLs"; not verified this session.
- I didn't find the exact Chrome install warning text for `http://*/*` + `https://*/*`, or whether it absorbs the `tabs` warning the way `<all_urls>` does.
- Whether `chrome.commands` fire while focus is in the PDF viewer or omnibox was not verified.

## 6. Cross-browser: Firefox, Edge, Safari, and how much porting work each takes

### Takeaway
**Edge is nearly free**: same code, free registration, and only `readingList` (among the APIs considered here) is unsupported. **Firefox** is a moderate port: background `scripts` alongside `service_worker`, a `gecko.id`, a mandatory `data_collection_permissions` declaration (`none` for PRISM), `sidebar_action` instead of `sidePanel`, and no offscreen or readingList. It also offers a better fix for the macOS/Linux context-menu issue. **Safari** needs the Xcode converter, a macOS/iOS wrapper app, and a **$99/year** Apple Developer Program membership. Since Chrome 148's `browser.*` namespace, one promise-based codebase can target all of them.

### Cited Findings
**Shared code**
- From Chrome 148, all extension APIs are available under `browser` as well as `chrome` (`chrome.tabs === browser.tabs`), and `runtime.onMessage` listeners can return a Promise. Extensions targeting 148+ can drop the webextension-polyfill. — [Chrome: browser namespace](https://developer.chrome.com/docs/extensions/develop/concepts/browser-namespace)

**Firefox**
- Firefox doesn't support `background.service_worker` ([bug 1573659](https://bugzil.la/1573659)); it uses `background.scripts` as an event page. Chrome 121+ ignores `scripts` in MV3 (earlier versions refused to load), so a manifest can list both `"scripts": ["background.js"]` and `"service_worker": "background.js"`. — [MDN manifest background](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)
- Pin the Firefox ID with `browser_specific_settings.gecko.id`; Chrome's `key` is unsupported. Firefox uses structured clone for messaging (Chrome uses JSON). It uses `sidebar_action` instead of `side_panel`. Content-script event-handler properties aren't isolated per world, so use `addEventListener`. — [MDN Chrome incompatibilities](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Chrome_incompatibilities)
- Since Firefox 127, host permissions from `host_permissions` **and** `content_scripts` appear in the install prompt. New host permissions in updates are not shown ([bug 1893232](https://bugzil.la/1893232)). — [MDN host_permissions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions)
- New extensions submitted from **3 Nov 2025** must declare `browser_specific_settings.gecko.data_collection_permissions`, using the "none required" value if they collect nothing. AMO blocks signing otherwise. Once adopted, every later version must keep it. The declaration is shown in the install prompt, on AMO and in about:addons. — [Mozilla Add-ons blog, 23 Oct 2025](https://blog.mozilla.org/addons/2025/10/23/data-collection-consent-changes-for-new-firefox-extensions/)
- heise reports that Mozilla planned to extend this to all existing extensions in the first half of 2026; I found no later confirmation. — [heise](https://heise.de/-10914352)
- Tab groups in Firefox: `tabs.group`/`ungroup` and `groupId` arrived in Firefox 138, and the `tabGroups` API was announced for Firefox 139. — [Mozilla Add-ons blog, 30 Apr 2025](https://blog.mozilla.org/addons/2025/04/30/webextensions-support-for-tab-groups/). Firefox doesn't show `tabGroups` in install prompts. — [MDN tabGroups](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/tabGroups)
- In Firefox, `clipboardWrite` works "from all extension contexts and content scripts." Safari supports `clipboardWrite` only in extension contexts, not content scripts, and doesn't support `clipboardRead`. — [MDN: Interact with the clipboard](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Interact_with_the_clipboard)
- Gesture add-ons don't run on addons.mozilla.org or `about:` pages. — [isuhao/Gesturefy fork](https://github.com/isuhao/Gesturefy)

**Edge**
- "Microsoft Edge allows you to port your Chrome extension … with minimal changes. The Extension APIs and manifest keys supported by Chrome are code-compatible." Steps: check the supported-API list, remove `update_url`, rebrand any "Chrome" in the name or description, sideload and test. — [Edge: Port a Chrome extension](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/port-chrome-extension)
- Edge supports `bookmarks`, `commands`, `contextMenus`, `downloads`, `offscreen`, `search`, `sessions`, `sidePanel`, `storage`, `tabGroups`, `tabs`, `tts` and `windows`. It does **not** support `readingList`, `gcm`, `instanceID`, `identity.getAuthToken`/`getAccounts`, or ChromeOS-only APIs (page updated Aug 2026). — [Edge supported APIs](https://learn.microsoft.com/en-us/microsoft-edge/extensions/developer-guide/api-support)
- There is no registration fee; you sign up through Partner Center, and the Primary Owner must be a personal Microsoft account. — [Edge: Register as a developer](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account). A third-party course claims there "might be a one-time registration fee", which contradicts Microsoft's own page. — [coddykit](https://www.coddykit.com/courses/browser_extensions/edge-add-ons-store-submission-2603158)

**Safari**
- `xcrun safari-web-extension-converter` generates an Xcode project wrapping the extension in a macOS and/or iOS/iPadOS app. — [Apple: Packaging a web extension for Safari](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari). Version, category and team must be set by hand afterwards. — [rxliuli blog](https://rxliuli.com/blog/convert-chrome-extension-to-safari)
- Distribution goes through App Store Connect with Apple review and needs the Apple Developer Program at $99/year. — [Apple Safari extensions submission](https://developer.apple.com/safari/extensions/submission); [rxliuli blog](https://rxliuli.com/blog/convert-chrome-extension-to-safari)
- Safari uses background `scripts` by default unless `preferred_environment` says otherwise. — [MDN manifest background](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background)

### Inferences
- **Effort ranking:**
  - Edge: about an hour (repackage, rebrand text, submit).
  - Firefox: about a day. Manifest keys, ID, data-collection declaration "none", replacing any offscreen/`sidePanel` usage, testing the image-copy path (Firefox clipboard works in content scripts, so this is simpler), and optionally `browserSettings` for the Mac/Linux context-menu timing.
  - Safari: days, plus money and Xcode. On iOS/iPadOS there is no right mouse button, so PRISM would need the touch or pen trigger from section 4 to be useful there.
- PRISM is "zero-dependency" and Chrome 148+ has `browser.*`, so the codebase can switch to `globalThis.browser ?? globalThis.chrome` without adding the polyfill.
- PRISM's "no data collected" policy maps directly to Firefox's `data_collection_permissions: { required: ["none"] }`. Confirm the exact syntax on MDN before shipping.

### Gaps
- Firefox support for `chrome.search.query` and `offscreen`, the Firefox `readingList` status, and the Firefox `storage.sync` quotas were not verified this session. MDN's incompatibilities page doesn't cover them.
- I didn't confirm whether Safari's Developer ID (outside the App Store) route is still possible for web extensions; the only source is a 2020 GitHub thread.
- Whether Edge 148+ also exposes `browser.*` (likely, since it follows Chromium) isn't confirmed.

## 7. Canvas apps: detecting links in Google Docs and Sheets

### Takeaway
There is **no robust, supported way** for a third-party extension to read links from Google Docs or Sheets canvas rendering. Google's 2021 guidance points extension developers to Workspace Add-ons. The allowlist form appears unanswered as of 2023–2025. The `_docs_force_html_by_ext` switch is limited to allowlisted extension IDs and was described as temporary. Internal globals such as `KX_kixApp` change without notice. The most legitimate option is the user turning on Docs' **"Screen reader support"**, which reportedly emits readable HTML, but how much link data that exposes is unverified.

### Cited Findings
- In May 2021 Google announced that Docs would move from HTML to canvas rendering, warned that some Chrome extensions might break, and recommended Workspace Add-ons for integrations. — [Google Workspace Updates, May 2021](https://workspaceupdates.googleblog.com/2021/05/Google-Docs-Canvas-Based-Rendering-Update.html)
- Developers were pointed to a feedback form for extensions they couldn't migrate. — [9to5Google](https://9to5google.com/2021/05/11/google-docs-canvas-rendering/). A developer with "hundreds of thousands of users" reported (6 Feb 2023) that the form got no response; a follow-up on 29 Jan 2025 went unanswered. — [Google Developers forum](https://discuss.google.dev/t/annotated-canvas-in-google-docs-for-chrome-extension/102700)
- Community findings: extensions can force HTML rendering through `_docs_force_html_by_ext`, but "only whitelisted extensions can use" it, and it was "just a temporary workaround" (1 Nov 2021). Users submitting the whitelist form in July 2025 got no reply. Someone suggested reusing a whitelisted extension's ID; nobody answered whether that risks a ban. — [google-docs-utils issue #10](https://github.com/Amaimersion/google-docs-utils/issues/10)
- The same thread: turning on Accessibility → "Screen reader support" makes Docs "emit readable HTML with the actual text" (27 May 2021). The `window.KX_kixApp` internal (used for selection data in July 2025) was reported gone from the global scope by 8 Oct 2025, possibly because of A/B testing. — [google-docs-utils issue #10](https://github.com/Amaimersion/google-docs-utils/issues/10)
- Google's help: Docs, Sheets and Slides need "screen reader support" turned on (Tools → Accessibility) to work with screen readers. — [Google Docs Help](https://support.google.com/docs/answer/6282736). Google said assistive-technology compatibility would not be affected by canvas rendering. — [WebAIM](https://webaim.org/blog/seismic-change-to-docs/)

### Inferences
- Using another extension's allowlisted ID to unlock `_docs_force_html_by_ext` would amount to impersonation and would conflict with CWS policy. PRISM should not do this.
- Options, from most to least robust:
  - (1) Detect the Docs/Sheets host and run **page-level gestures only** (scroll, tabs, back), without link actions, plus a one-time hint explaining why.
  - (2) If the user has turned on Screen reader support, try reading link `href`s from the accessible DOM (needs testing on Docs and Sheets).
  - (3) Detect the link hover or "link chip" popup that Docs and Sheets show when the caret or pointer is on a link, which is ordinary DOM, and read its anchor. This is fragile, because class names are obfuscated and change.
  - (4) Use `chrome.contextMenus` "link" contexts. These won't fire either, because Docs draws its own context menu (inference).
- A Workspace Add-on is a different product (Apps Script, server-side), outside PRISM's no-remote-code and zero-dependency posture.

### Gaps
- I found no source confirming whether the Docs/Sheets link-preview popup exposes the URL in the DOM, or whether screen-reader mode exposes link `href`s in Sheets cells.
- I found no current (2026) official statement on whether Google still runs an extension allowlist for Docs HTML rendering.
- The Chrome accessibility tree isn't readable from a content script (`chrome.automation` is a ChromeOS-only, accessibility-extension API). This is from memory and wasn't verified this session.
