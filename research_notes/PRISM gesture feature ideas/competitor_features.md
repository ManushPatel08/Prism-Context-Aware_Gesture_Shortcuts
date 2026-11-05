# Competitor feature inventory for PRISM (mouse-gesture and shortcut tools, as of Nov 2026)

Scope note: PRISM baseline used for the "PRISM lacks" flags = right-button drag only; 4 directions; up to 2 strokes; context-dependent (selection > image > link > page); 16 commands (page: scroll bottom/top, back, forward, close tab [D,R], new tab [U,R]; link: background tab, new window, copy link, bookmark link; image: save, open in tab, copy; selection: define, search, copy); 250 ms dwell feedforward guide; <10 px right-click passes through to native menu; options page with gesture recording and collision warnings; chrome.storage.local only; Chrome only. Privacy-conflict flags use PRISM's constraints: free, no analytics, no remote code, zero dependencies.

Reddit (reddit.com) could not be fetched by the research tools (domain blocked for the crawler), so Reddit opinion is only represented second-hand (via IT Home, Opera forums and X posts that quote Reddit). See Gaps.

## Q1. Which features do the comparable tools offer, and which does PRISM lack?

### Takeaway
Every mature competitor offers more gesture *types* than PRISM (rocker, wheel, left-button "super drag", sometimes diagonals, shapes, touch) and a much larger command vocabulary (Gesturefy: 80+ commands; Grand Gesture/smartUp: tab, window, page and "mini-app" commands), plus per-site blocklists (Edge, Our Mouse Gesture), trail/hint styling, sync (FlowMouse via Chrome sync) and onboarding tutorials (FlowMouse). PRISM's distinctive pieces are its context model across four target types and its feedforward dwell guide; no competitor documentation I found describes a feedforward map of available commands before a stroke is finished.

### Cited Findings

#### Tool status snapshot (2026)
| Tool | Platform | Status as of Nov 2026 | Scale / rating |
|---|---|---|---|
| CrxMouse: Mouse Gestures | Chrome | Active; v7.7.1, updated Oct 20 2026 — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo) | 700,000 users; 3.5/5 from 11.6K ratings — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo) |
| smartUp Gestures | Chrome/Edge/Firefox | **Discontinued**: GitHub repo archived Mar 16 2024 — [GitHub](https://github.com/zimocode/smartup); pulled from Chrome Web Store ~June 2024 with a malware flag — [IT Home](https://www.ithome.com/0/772/921.htm) | 134 open issues at archive — [GitHub](https://github.com/zimocode/smartup) |
| Grand Gesture (smartUp fork) | Chrome | "a fork of the discontinued smartUp Gestures extension"; small (14 stars) — [GitHub](https://github.com/david-04/grand-gesture) | n/a |
| Gesturefy | Firefox only | Active; v3.2.19, updated Sep 25 2026 — [AMO](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/) | 83,485 users; 4.5/5 from 1,447 reviews — [AMO](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/) |
| Foxy Gestures | Firefox | Not archived; 72 open issues, 10 open PRs; features added "as my time allows" — [GitHub](https://github.com/marklieberman/foxygestures) | n/a |
| FlowMouse | Chrome + Firefox | Active; v2.6, updated Nov 2 2026; open source (github.com/Hmily-LCG/FlowMouse) — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp); Firefox listing — [AMO](https://addons.mozilla.org/en-US/firefox/addon/flowmouse/) | 30,000 users; 4.9/5 from 307 ratings — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp) |
| Our Mouse Gesture | Chrome | Active; v2.1.0 (Nov 2026) — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma) | 4,000 users; 3.7/5 from 48 — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma) |
| Mouse Gesture Events | Chrome | Last updated Feb 15 2024 (v3.0.2) — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc) | 100,000 users; 3.9/5 from 294 — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc) |
| Microsoft Edge built-in | Edge | Built in since Edge 114 (2023) — [Winaero](https://winaero.com/microsoft-edge-gets-support-for-16-mouse-gestures) | n/a |
| Vivaldi built-in | Vivaldi | Built in — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/) | n/a |
| Opera built-in | Opera | Built in — [Opera Help](https://help.opera.com/en/latest/shortcuts/) | n/a |
| StrokesPlus.net | Windows | **Discontinued**: final release 0.5.8.0, "No longer updated"; successor is Input.Observer — [strokesplus.net](https://www.strokesplus.net/) | n/a |
| StrokeIt | Windows | Effectively dormant: Snapfiles listing last updated Jan 2010 (v9.7) — [Snapfiles](https://www.snapfiles.com/get/StrokeIt.html); Make Tech Easier says last active development ended 2005 — [MTE](https://maketecheasier.com/control-your-windows-desktop-with-mouse-gestures) (sources disagree on date) | n/a |
| Easystroke | Linux (X11) | Listed as discontinued — [AlternativeTo](https://alternativeto.net/software/easystroke) | n/a |
| BetterTouchTool | macOS, paid | Active (scopes added in v6.034) — [BTT docs](https://docs.folivora.ai/docs/701_drawings.html) | n/a |
| Logi Options+ gesture button | Win/macOS, Logitech mice | Active; old Logitech Options is end-of-support — [Logitech hub](https://hub.sync.logitech.com/options/post/programming-buttons-and-keys-in-options-ntwM6VsAEKhHACY) | n/a |
| Manifest V2 context | Chrome | Google has removed all remaining MV2 extensions from the Chrome Web Store (reported Sep 2026) — [AlternativeTo news](https://alternativeto.net/news/2026/9/google-has-removed-manifest-v2-extensions-from-chrome-web-store-including-ublock-origin/) | n/a |

#### A. Gesture types (PRISM has: right-button drag, 4 directions, ≤2 strokes)
- **Rocker gestures** (click one button while holding the other) — **PRISM lacks.**
  - Gesturefy: "left-click while holding the right mouse button and vice versa" — [GitHub](https://github.com/Robbendebiene/Gesturefy)
  - Vivaldi: enabled by default, mapped to Back/Forward, and each of the two rocks can be assigned a command with type-to-search — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/rocker-gestures/)
  - Opera: right→left = back, left→right = forward; toggle "Enable rocker gestures" — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
  - Our Mouse Gesture added rocker in v1.0.9 (May 2025), reworked it in v2.0.0, and in v2.1.0 moved the trigger to button *press* — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
  - Also in smartUp — [GitHub](https://github.com/zimocode/smartup), Grand Gesture — [GitHub](https://github.com/david-04/grand-gesture); a single-purpose "Rocker Gestures" extension exists just for back/forward — [CWS](https://chromewebstore.google.com/detail/rocker-gestures/mpkefiplbfhlleedjbofbcjflaapblhf?hl=en)
- **Wheel gestures** (scroll wheel while holding a button) — **PRISM lacks.**
  - Gesturefy: wheel while holding left, middle or right — [GitHub](https://github.com/Robbendebiene/Gesturefy)
  - CrxMouse: right button + wheel up = scroll to top; left button + wheel down = scroll to bottom — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
  - Our Mouse Gesture: actions for wheel up/down while right-clicking ("Wheel Gesture") — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
  - Vivaldi's wheel gesture was historically limited to tab switching, on/off only (older forum request) — [Vivaldi forum](https://forum.vivaldi.net/topic/37039/mouse-rocker-wheel-gesture-customization/4)
  - Common wheel use in Gesturefy requests: a "popup" list (tabs, history) that you scroll through with the wheel (#245) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc)
- **Super drag / simple drag** (left-button drag of a link, image or selected text to act on it) — **PRISM lacks** (PRISM uses right-button for everything).
  - CrxMouse: drag link → (R) new tab, (L) background tab, (L,D,R) copy text, (R,D,L) copy URL; drag text → (L) search in background tab, (R) search in new tab — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
  - FlowMouse: super drag on text (custom search engines, copy), images (open in new tab, save, copy URL, reverse image search) and links (open, copy URL) — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
  - smartUp listed "simple drag, super drag" — [GitHub](https://github.com/zimocode/smartup); Grand Gesture super drag for text, links, images — [GitHub](https://github.com/david-04/grand-gesture)
- **Longer stroke sequences (3+)** — **PRISM lacks** (cap of 2). CrxMouse defaults include 3-stroke gestures: new window (D,R,U), force refresh (U,D,U), close window (D,R,D) — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo); Gesturefy reviews mention gestures like "up-right-up" — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **Diagonal / 8-direction strokes** — **PRISM lacks.** Mouse Gesture Events supports diagonals (UR = refresh, DL = reopen closed tab, DR = forward, UL = back) and double strokes (U,U = top; D,D = bottom) — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc); a Gesturefy user asked for "an 8-direction gesture option" as a middle ground — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **Shape (free-form) recognition** — **PRISM lacks.** BetterTouchTool uses the $1 Unistroke Recognizer; you record a drawing several times; "Drawing direction does NOT matter" option for circles; recognition-certainty threshold default 0.7 — [BTT docs](https://docs.folivora.ai/docs/701_drawings.html). StrokeIt recognizes "more than 80 pre-configured mouse gestures and can be easily trained to recognize more" — [Snapfiles](https://www.snapfiles.com/get/StrokeIt.html). Easystroke: draw shapes to run commands, simulate key presses, control windows (X11) — [Make Tech Easier](https://maketecheasier.com/add-mouse-gestures-to-linux)
- **Alternative trigger buttons / modifiers** — **PRISM lacks.**
  - Gesturefy: gestures with left, middle or right button — [GitHub](https://github.com/Robbendebiene/Gesturefy)
  - Vivaldi: hold ALT instead of right button, recommended for trackpads/touchpads — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/)
  - Gesturefy requests: modifier keys instead of mouse buttons (#274), "Keypress Gestures" (#47) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc)
  - StrokesPlus: gestures plus mouse/keyboard modifiers, global hotkeys — [Portable Freeware](https://portablefreeware.com/index.php?id=2372)
  - Opera: Shift + drag-down on a link opens it in a new window (modifier changes the command) — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
- **Touch / pen / trackpad input** — **PRISM lacks** (known gap). smartUp listed "Touch Gestures" — [GitHub](https://github.com/zimocode/smartup); Grand Gesture lists touch gestures — [GitHub](https://github.com/david-04/grand-gesture); BTT supports 3/4/5-finger trackpad drawing and Magic Mouse triggers — [BTT docs](https://docs.folivora.ai/docs/701_drawings.html). Gesturefy is "designed for mice, not touchpads" — [AMO](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/); Opera warns gestures with Magic Mouse/trackpad "can cause unpredictable behavior" — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
- **Other triggers bound to the same action set** — **PRISM lacks.** smartUp/Grand Gesture also bind actions to the toolbar icon, context menu entries, double-click and keyboard shortcuts — [smartUp](https://github.com/zimocode/smartup), [Grand Gesture](https://github.com/david-04/grand-gesture)
- **Per-device / desktop analogue**: Logitech gesture button = hold button + move in one of 4 directions, plus a click action (5 slots); presets like "Virtual desktops" (left/right switch desktops, up/down volume) — [Logitech hub](https://hub.sync.logitech.com/options/post/programming-buttons-and-keys-in-options-ntwM6VsAEKhHACY); mappings can differ per application — [Logitech MX software](https://logitech.com/en-au/mx/mx-software)

#### B. Context sensitivity (PRISM's core idea) — how competitors compare
- Opera's built-in gestures are context-sensitive for links: on links D = new tab, D,U = background tab, Shift+D = new window; on empty page D = new tab — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
- Gesturefy 3.0 (2020) *removed* "the option to have the same gesture perform different actions depending on whether or not it is started on a link", and a 2021 user still asked for 'new tab' vs 'open link in new tab' on the same gesture — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- Super-drag designs are implicitly context-sensitive (separate action sets for link, text, image) — [CrxMouse CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo), [FlowMouse CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
- Desktop tools scope by application rather than by target: StrokeIt "per-application basis ... same gesture with different actions" — [Snapfiles](https://www.snapfiles.com/get/StrokeIt.html); StrokesPlus.net successor migrates "app groups" — [strokesplus.net](https://www.strokesplus.net/); BTT "Scopes" tie gestures to the starting trigger — [BTT docs](https://docs.folivora.ai/docs/701_drawings.html)
- Edge's 16 gestures are documented as one global table (no link/image context) — [Winaero](https://winaero.com/microsoft-edge-gets-support-for-16-mouse-gestures)

#### C. Command vocabulary (beyond PRISM's 16) — see also Q3 table
- Gesturefy: "More than 80 different predefined commands", plus special commands: popup (list of tabs/history), user script, multi-purpose, and cross-add-on ("Send message to other addon") — [GitHub](https://github.com/Robbendebiene/Gesturefy), [Wiki](https://github.com/Robbendebiene/Gesturefy/wiki/Commands)
- Grand Gesture (smartUp lineage) action families — [GitHub](https://github.com/david-04/grand-gesture):
  - Tabs: close one/many, close all except current, new tab, switch previous/first/last/left/right, reopen closed tab, move tab left/right/start/end, detach tab to new window, pin/unpin, duplicate, mute, reopen current tab in incognito
  - Navigation: back/forward via history *or page "next" links or URL number increment/decrement*, parent page (go up a URL level), reload, stop, open URL from fixed address or clipboard
  - Windows: open, close, minimize, maximize, merge all windows
  - Page: view source, save page, print, screenshot, fullscreen, zoom in/out/reset, scroll, paste text, bookmark page, copy title or URL, run custom JavaScript, open downloads folder, email link
  - Text: copy, search, QR code, text-to-speech. Links: open, bookmark, copy URL/text/HTML, QR code, save. Images: open, save, copy, search similar images
  - "Mini apps": lists of open tabs, history, recently closed tabs, bookmarks, synced tabs; case conversion, base64, numeral conversion, torrent hash → magnet; periodic auto-reload; RSS
- Our Mouse Gesture: 31 actions including new window, close tab, reload, duplicate tab, scroll one page, open link in new tab and focus it; Home/End and PageUp/PageDown-style scrolling; "instant scrolling" option — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
- Mouse Gesture Events extras: close all tabs except current, pin/unpin, minimize window, close window, duplicate tab — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc)
- Images: FlowMouse offers reverse image search and copy image URL — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
- Requested commands not yet in Gesturefy: PageUp/PageDown (#75), go to first page of history (#103), save page (#137), "save anything under mouse pointer, not only image" (#134), open multiple links at once (#298), Firefox containers (#234), popup lists of tab/session history and searches (#99) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc)
- **No source found for a dedicated "translate" or "tab group" gesture command** in any of the documented tools (see Gaps).

#### D. Customization
- Unlimited custom gestures (FlowMouse) — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp). PRISM has custom recording; whether it caps count is a PRISM question.
- Record-by-drawing editors exist elsewhere too: Vivaldi "New Gesture" → pick command → draw in highlighted area → Save; Our Mouse Gesture v2.0.0 "gestures set by performing the movement" — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/), [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma). PRISM already matches this.
- Sensitivity / minimum stroke length: Vivaldi "Gesture Sensitivity" slider sets the minimum stroke length — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/); Our Mouse Gesture "adjustable gesture distance" — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma); BTT recognition-certainty slider — [BTT docs](https://docs.folivora.ai/docs/701_drawings.html). **PRISM lacks** a user-adjustable threshold (its 10 px and 250 ms are fixed per the brief).
- Edge: each of 16 gestures can be changed or disabled via drop-down; "Reset all gestures"; but no new custom patterns (per early coverage) — [Winaero](https://winaero.com/microsoft-edge-gets-support-for-16-mouse-gestures), [Eleven Forum](https://elevenforum.com/t/enable-or-disable-mouse-gesture-in-microsoft-edge.20054/). **"Reset to defaults" and "disable a single gesture"**: PRISM status unknown; flag to check.
- Per-command options (e.g. open-tab position, focus): Gesturefy says some commands "have further settings" — [Wiki](https://github.com/Robbendebiene/Gesturefy/wiki/Commands); a Gesturefy request asks for an "additional option for opening tabs" (#578) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc). **PRISM lacks** (e.g. background vs foreground choice per command).
- User scripts / custom JavaScript: Gesturefy "Execute user script"; Grand Gesture "run custom JavaScript"; StrokesPlus Lua engine — [Gesturefy wiki](https://github.com/Robbendebiene/Gesturefy/wiki/Commands), [Grand Gesture](https://github.com/david-04/grand-gesture), [Portable Freeware](https://portablefreeware.com/index.php?id=2372). **Conflict risk for PRISM** (see Inferences).
- Cross-extension messaging (Gesturefy "Send message to other addon") — [Wiki](https://github.com/Robbendebiene/Gesturefy/wiki/Commands)
- UI conveniences requested: rearrange gestures in list (#501), labels for wheel/rocker gestures (#456), rename command display names (#594), keyboard shortcut to toggle the extension on/off (#606) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc). Vivaldi already has a "Toggle Mouse Gestures" Quick Command and a bindable keyboard shortcut — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/). **PRISM lacks a global on/off toggle shortcut** (as far as the brief states).
- Custom cursor image upload (CrxMouse) — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
- Themes: Gesturefy light, dark and high-contrast themes — [GitHub](https://github.com/Robbendebiene/Gesturefy)

#### E. Visual feedback / trails / hints
- Trail: Gesturefy "Customizable gesture trace and status information style" — [GitHub](https://github.com/Robbendebiene/Gesturefy); FlowMouse adjustable trail color and width plus action tooltips — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp); Edge "Show Mouse Track" toggle — [Anoop C Nair](https://www.anoopcnair.com/action-hint-for-mouse-gesture-in-microsoft-edge/); Our Mouse Gesture auto-removes trails after a configurable period — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma). **PRISM lacks a drawn trail** unless its guide includes one (check).
- Live action name while drawing: Edge "Show Action Hint" shows the action the current pattern will trigger (Edge 121 Canary, Apr 2024) — [Anoop C Nair](https://www.anoopcnair.com/action-hint-for-mouse-gesture-in-microsoft-edge/); CrxMouse displays the recognized action (a review says "the correct action is displayed but it just happens nothing") — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews)
- Arrow-icon direction indicators (Our Mouse Gesture v2.0.0) — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
- Requested: control over how long the gesture text stays visible after the gesture (#232) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc)
- Overlay control matters: a CrxMouse reviewer complained about a new overlay with no clear off switch; developer pointed to "Hide Trash" and overlay controls — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews)

#### F. Per-site rules / blocklists
- Edge: "Configure Block List" → Add sites where gestures are disabled — [Eleven Forum](https://elevenforum.com/t/enable-or-disable-mouse-gesture-in-microsoft-edge.20054/); Neowin headline "Microsoft Edge will let you disable mouse gestures on specific websites" — [Neowin](https://www.neowin.net/news/microsoft-edge-will-let-you-disable-mouse-gestures-on-specific-websites/) (page body not retrievable, 403)
- Our Mouse Gesture v2.1.0 (Nov 2026): "disable all gesture actions on specified websites" — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
- Enterprise policy: Edge "Mouse Gesture Enabled" admin policy — [Anoop C Nair](https://www.anoopcnair.com/?p=291939)
- Per-app scoping in desktop tools (StrokeIt, Logitech, StrokesPlus app groups) — see section B
- **PRISM lacks per-site disable.**

#### G. Sync / import / export
- FlowMouse: settings sync via "Chrome's built-in encrypted sync service", the only network exception to "zero network requests" — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
- smartUp had cross-device sync (cited as a reason it was popular) — [IT Home](https://www.ithome.com/0/772/921.htm)
- CrxMouse: import/export of configurations (search-snippet level; from tech-press summary, not verified on the current listing) — [Make Tech Easier](https://maketecheasier.com/mouse-gestures-addon-chrome-firefox)
- Sync can backfire: a Gesturefy user's custom settings "kept getting reset", developer suspected Firefox Sync overwriting them — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **PRISM lacks sync and import/export** (storage.local only).

#### H. Cross-browser / cross-platform
- smartUp shipped for Chrome, Edge and Firefox — [GitHub](https://github.com/zimocode/smartup); FlowMouse ships for Chrome and Firefox — [AMO](https://addons.mozilla.org/en-US/firefox/addon/flowmouse/); Gesturefy and Foxy Gestures are Firefox only — [Gesturefy](https://github.com/Robbendebiene/Gesturefy), [Foxy](https://github.com/marklieberman/foxygestures)
- CrxMouse is described as supporting Windows, Linux and Mac (search-snippet level) — [Make Tech Easier](https://maketecheasier.com/mouse-gestures-addon-chrome-firefox); Our Mouse Gesture is "verified only on Windows 11 with Chrome" — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
- Built-in browser gestures (Edge, Vivaldi, Opera) remove the need for an extension in those browsers — [Winaero](https://winaero.com/microsoft-edge-gets-support-for-16-mouse-gestures), [Vivaldi](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/), [Opera](https://help.opera.com/en/latest/shortcuts/)
- Localization: Gesturefy via Crowdin volunteers — [GitHub](https://github.com/Robbendebiene/Gesturefy); FlowMouse 39 languages; CrxMouse 14; Mouse Gesture Events 17 — [FlowMouse CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp), [CrxMouse CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo), [MGE CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc)

#### I. Onboarding / learning aids
- FlowMouse opens "an interactive tutorial" after installation — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
- Edge's action hint and trail serve as in-the-moment learning aids — [Anoop C Nair](https://www.anoopcnair.com/action-hint-for-mouse-gesture-in-microsoft-edge/)
- Learning curve is a documented complaint: CrxMouse reviewer (Oct 31 2026) notes "a high learning curve" — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews)
- I found no competitor that documents a *feedforward* display of all available commands around the cursor before the gesture is complete (PRISM's dwell guide). Gesturefy's "popup" command is a list launched *by* a gesture, not a guide — [Wiki](https://github.com/Robbendebiene/Gesturefy/wiki/Commands)

#### J. Engineering robustness features
- Works in iframes: Foxy Gestures injects into every frame and relays events to the top via postMessage — [GitHub](https://github.com/marklieberman/foxygestures)
- Works before page load completes: Our Mouse Gesture v0.4.3 "Gestures work before page load completes" — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma); Gesturefy requires the page to be "partially loaded" — [GitHub](https://github.com/Robbendebiene/Gesturefy)
- Size: Mouse Gesture Events 29.87 KiB, FlowMouse 920 KiB, CrxMouse 7.75 MiB — [MGE](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc), [FlowMouse](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp), [CrxMouse](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)

### Inferences
- **Highest-value gaps for PRISM (by how many tools offer them):** (1) reload and reopen-closed-tab commands, (2) switch tab left/right, (3) rocker gestures, (4) wheel gestures, (5) per-site blocklist, (6) a drawn trail plus live action label, (7) sync/import-export. Each appears in at least three of the documented tools.
- PRISM's grammar (4 directions × ≤2 strokes = 4 + 12 = 16 slots) is exactly the space Edge's 16 built-in gestures occupy; FlowMouse's 16 defaults reuse the same command set as Edge. PRISM spreads the same 16-slot grammar over four contexts (up to 64 slots), so it can add commands without lengthening gestures. This is a defensible design story for the HCI report.
- Context sensitivity is a real differentiator: only Opera (links only) and pre-3.0 Gesturefy did it for right-button gestures, and Gesturefy users complained when it was removed. PRISM's image and selection contexts appear to go further than any documented competitor.
- Privacy-compatibility of candidate features:
  - **Compatible (local APIs only):** reload, stop, reopen closed tab, tab switching/moving/pinning/muting/duplicating, close others, fullscreen, zoom, scroll page, screenshot, print, view source, rocker, wheel, trail, action hint, per-site blocklist, keyboard toggle, sensitivity slider, JSON import/export to a local file, onboarding tutorial. Several need new permissions (I believe reopen-closed-tab needs `sessions`; not verified here), so ship them as optional permissions like Gesturefy does — [AMO](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/).
  - **Compatible but sends data to a third party only when the user fires the command** (same category as PRISM's existing Wiktionary/DuckDuckGo commands): translate selection, reverse image search, search with custom engine.
  - **Opt-in only:** chrome.storage.sync (data goes to Google's sync, not to the developer; FlowMouse frames it as the single exception to "zero network requests").
  - **Conflicts:** analytics/AI features (CrxMouse's 2026 "AI Smart/Analytics" drew complaints); any developer-hosted cloud sync; user-script/custom-JS commands (MV3 bans remote code; running user-written code would need a special API and invites store-review risk; my understanding, not verified in this round); QR code generation (needs a library or a hand-written encoder, so a zero-dependency cost); shape recognition is feasible without dependencies ($1 Unistroke is a short algorithm) but adds complexity.
- PRISM's "<10 px right-click opens native menu" behaviour likely does not hold on Linux/macOS Chrome, where `contextmenu` fires on mousedown (see Q2); competitors handle it with a double-right-click workaround.

### Gaps
- Reaction (thumbs-up) counts on Gesturefy issues were not visible in the fetched page; the list is in reactions order but counts are unknown.
- Gesturefy's own exclusion/blocklist and import/export features are not described in its README; I did not verify whether they exist.
- Foxy Gestures' full command list, rocker/wheel support and trail settings are only in its wiki, which I did not fetch.
- Edge's full drop-down action list and current (2026) settings path were not retrievable (Eleven Forum and Neowin returned 403).
- Vivaldi's full default gesture map is shown only as a screenshot on the help page; the claim that rocker customization reached stable in Vivaldi 5.4 came from a search snippet of a forum post I could not pin to a URL.
- Easystroke and StrokesPlus per-app/ignore-list details, and Input.Observer's feature set, were not verified.
- "Gestures for Chrome" (the specific extension by that name) was not researched.

## Q2. What do users praise, complain about and request most?

### Takeaway
Complaints cluster around (1) privacy/analytics creep and ownership-change malware (CrxMouse 2018 and 2026, smartUp 2024), (2) platform quirks: Linux/macOS right-click context-menu conflicts and broken Mac wheel gestures, (3) gestures not working on restricted pages (new tab page, chrome:// pages, Web Store, PDF viewer, CSP-locked pages), (4) recognition precision and lost settings after updates. Praise concentrates on small, open-source, zero-network tools (FlowMouse 4.9/5; Gesturefy 4.5/5). Top requests: popup lists of tabs/history, touch/pen support, modifier-key triggers, keyboard on/off toggle, per-site disable, rocker/wheel, 8-direction gestures.

### Cited Findings

#### Complaints
- **Privacy / analytics creep (2026):** CrxMouse reviews in Oct 2026 object to "AI 'Smart' and 'Analytics' additions", "added AI analytics and data collection unneeded and unwanted", an icon that shows an error/red exclamation when AI permissions or data collection are turned off, and "why do you need to collect this much data in a gesture extension" — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews). The current listing discloses that CrxMouse collects "Web history" and "User activity" — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
- **Reliability after updates:** CrxMouse reviews (Oct–Nov 2026): latest update "seems to break mouse gestures on Mac"; gestures recognized and the correct action displayed "but it just happens nothing"; one reviewer says gestures failed and praises FlowMouse instead — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews). Gesturefy 3.0 removed users' custom gestures and the link-context option; developer temporarily disabled 3.0 — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **Recognition precision / performance:** Gesturefy reviewer (2021): gestures "must be drawn very precisely", "up-right-up" often repeated; another says it slows the browser; tolerance tuning caused false matches — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **Linux/macOS right-click conflict:** In Chrome on Linux/macOS the `contextmenu` event fires before `mouseup` (on Windows, after), which breaks right-button gesture detection; NanoGestures' Chrome version "only worked on Windows"; Firefox has a pref that defers the menu, Chrome had no equivalent; linked Chromium issue 751142 — [NanoGestures #12](https://github.com/rotemdan/NanoGestures/issues/12), [Mozilla bug 1419426](https://bugzilla.mozilla.org/show_bug.cgi?id=1419426). A Brave user reports that several Web Store gesture add-ons "all require double click for context menu to appear on Linux" — [Brave community](https://community.brave.com/t/linux-mouse-gestures/103017). Mouse Gesture Events tells Linux/Mac users "Double right click to open context menu" — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc). Foxy Gestures' right-button gestures on OSX/Linux "work poorly" until FF58 — [GitHub](https://github.com/marklieberman/foxygestures)
- **Mac wheel gestures:** "Wheel gestures do nothing on MacOS" (#186) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc); Gesturefy README: on macOS Sierra "Wheel gestures currently doesn't work" — [GitHub](https://github.com/Robbendebiene/Gesturefy)
- **Restricted pages:** browsers block extensions on "the startup page, setting page, and PDF viewer" — [Power Mouse X FAQ](https://chrome.google.com/webstore/detail/mouse-gestures-power-mous/mnmmbiifajmgbpnbknbhnjclafhijgbn/support); "does not work on Chrome built-in pages such as 'New Tab Page' or on 'Chrome Web Store' pages" — [Our Mouse Gesture](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma); CrxMouse also notes built-in pages — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo); Gesturefy: AMO, about: pages — [GitHub](https://github.com/Robbendebiene/Gesturefy); pages whose Content-Security-Policy blocks the add-on (#258) and disabled input elements (#199) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc)
- **Pen/tablet:** Wacom pen button + drag only opens the right-click menu in Gesturefy (Nov 2024) — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **Overlays and noise:** CrxMouse users asked for "Hide trash" on by default and complained about a new overlay — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews)
- **Learning curve:** "high learning curve" (CrxMouse) — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews); Gesturefy default close gesture differs from other tools, confusing a user — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- **Abandonment / store removal:** smartUp users had to hunt for replacements after removal; a Japanese user recommended CrxMouse as the replacement — [X post](https://x.com/kaeruZangyo/status/1797594788117782856); Opera users found smartUp blocked and resorted to side-loading the GitHub .crx — [Opera forums](https://forums.opera.com/topic/74378/smartup-gestures-extension-is-been-blocked)

#### Requests (Gesturefy open issues, sorted by reactions, plus reviews)
- Drag gesture support (#200), keypress gestures (#47), modifier-key activation (#274), separate wheel gestures for all buttons (#389), wheel-scroll selection inside popup (#245), rearrange gestures (#501), first page of history (#103), keyboard shortcut to toggle on/off (#606), containers (#234), about: URLs (#64), PageUp/PageDown (#75), save page (#137), popup actions for tab/session history and searches (#99), touchscreen support (#98), gesture-text visibility time (#232), open multiple links at once (#298), labels for wheel/rocker gestures (#456) — [GitHub issues](https://github.com/Robbendebiene/Gesturefy/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc)
- 8-direction gestures; Edge-style two-finger horizontal swipe for back/forward; same gesture = new tab on page vs open-link-in-new-tab on link — [AMO reviews](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/reviews/?score=3)
- Per-site disable was important enough for Edge to add a block list and for Our Mouse Gesture to ship a blacklist in Nov 2026 — [Eleven Forum](https://elevenforum.com/t/enable-or-disable-mouse-gesture-in-microsoft-edge.20054/), [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)

#### Praise
- FlowMouse: 4.9/5 (307 ratings), "Zero network requests, zero data collection, and zero data uploads", open source, interactive tutorial; a CrxMouse reviewer switched to it — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp), [CrxMouse reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews)
- Gesturefy: 4.5/5 from 1,447 reviews; "does not collect any data of any kind" — [AMO](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/), [GitHub](https://github.com/Robbendebiene/Gesturefy)
- smartUp was "popular and well-rated", with full Chinese UI and cross-device sync, before removal — [IT Home](https://www.ithome.com/0/772/921.htm)
- CrxMouse: "Very useful tool" (Aug 2026) — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews)

### Inferences
- PRISM should test its <10 px right-click passthrough on Linux and macOS Chrome; if `contextmenu` arrives on mousedown there, PRISM may need either a double-right-click fallback (the convention users already know) or a documented platform note.
- The restricted-pages complaint is unavoidable for any extension (new tab page, chrome://, Web Store, PDF viewer); the best a tool can do is say so clearly in the listing and onboarding, as Our Mouse Gesture and Mouse Gesture Events do.
- Users reward the exact positioning PRISM already has (free, local-only, open). The 2026 CrxMouse backlash shows a market opening for a trustworthy tool, provided PRISM matches the basic vocabulary (reload, reopen closed tab, tab switching).
- "Settings lost on update" (Gesturefy 3.0) argues for a schema-versioned storage migration plus local JSON export as a safety net.

### Gaps
- Reddit threads (r/chrome, r/firefox, r/vivaldi) could not be fetched; the only Reddit signal is second-hand (IT Home citing a Reddit user on smartUp's removal).
- Chrome Web Store review text for smartUp (removed) and Vivaldi/Opera forum feature-request vote counts were not collected.
- Requests specifically for tab-group commands or gestures on PDFs did not surface in any fetched source; I could not confirm demand level.
- Only the 3-star Gesturefy review page and one page of CrxMouse reviews were read; star breakdowns for individual CrxMouse reviews were not visible.

## Q3. Which commands are most common in default vocabularies?

### Takeaway
Back, forward, close tab, new tab, reload, reopen closed tab, switch to left/right tab, scroll to top/bottom and stop loading form the near-universal core. PRISM covers back, forward, close tab, new tab and scroll top/bottom, but **lacks reload, reopen closed tab and tab switching**, which appear in almost every default set. Duplicate, pin, mute, close-others, fullscreen, zoom, incognito, view source and screenshot appear in extended command lists (Grand Gesture, Mouse Gesture Events, Gesturefy) rather than in defaults. I found no default "translate" command in the documented tools.

### Cited Findings

#### Default gesture maps
- **Opera:** L back; R forward; D new tab; U,D reload; D,R close tab; on links D new tab, D,U background tab, Shift+D new window; rocker back/forward — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
- **Edge (16 defaults, Edge 114 era):** L back; R forward; U scroll up; D scroll down; D,R close tab; L,U reopen closed tab; R,U new tab; R,D refresh; U,L switch to left tab; U,R switch to right tab; D,L stop loading; L,D close all tabs; U,D scroll to bottom; D,U scroll to top; L,R close tab; R,L reopen closed tab — [Winaero](https://winaero.com/microsoft-edge-gets-support-for-16-mouse-gestures)
- **CrxMouse:** D,R close tab; D,R,U new window; L back; L,U reopen closed tab; R forward; R,D scroll to bottom; R,U scroll to top; U scroll up one page; U,D refresh; U,D,U force refresh; U,L left tab; U,R right tab; D,R,D close window — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
- **FlowMouse (16 defaults):** back, forward, scroll up/down, close current tab, reopen closed tab, new tab, reload, switch left/right tab, stop loading, close all tabs, scroll to top/bottom — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
- **Mouse Gesture Events:** U new tab; D close tab; R right tab; L left tab; UR refresh; DL reopen closed tab; DR forward; UL back; U,U top; D,D bottom; optional close-others, pin/unpin, minimize, close window, duplicate — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc)
- **Vivaldi rockers:** back/forward by default — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/rocker-gestures/)

#### Frequency table (default sets only: Opera, Edge, CrxMouse, FlowMouse, Mouse Gesture Events)
| Command | In defaults of | PRISM |
|---|---|---|
| Back | 5/5 | Has |
| Forward | 5/5 | Has |
| Close tab | 5/5 (D,R in Opera, Edge, CrxMouse) | Has (D,R, same convention) |
| Reload / refresh | 5/5 | **Lacks** |
| New tab | 4/5 (Opera D; Edge R,U; FlowMouse; MGE U) | Has (U,R) |
| Reopen closed tab | 4/5 (Edge, CrxMouse, FlowMouse, MGE) | **Lacks** |
| Switch left/right tab | 4/5 (Edge, CrxMouse, FlowMouse, MGE) | **Lacks** |
| Scroll to top/bottom | 4/5 (Edge, CrxMouse, FlowMouse, MGE) | Has |
| Scroll up/down (page) | 3/5 (Edge, CrxMouse, FlowMouse) | **Lacks** |
| Stop loading | 2/5 (Edge, FlowMouse) | **Lacks** |
| Close all tabs | 2/5 (Edge, FlowMouse) | **Lacks** |
| New window / close window | 1/5 default (CrxMouse) | Lacks (has "link → new window" only) |
| Force refresh | 1/5 (CrxMouse) | **Lacks** |

#### Extended (non-default) commands found
- Duplicate tab: Grand Gesture, Mouse Gesture Events, Our Mouse Gesture — [Grand Gesture](https://github.com/david-04/grand-gesture), [MGE](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc), [OMG](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
- Pin/unpin: Grand Gesture, Mouse Gesture Events — same sources
- Mute tab; reopen in incognito; detach/move/merge; view source; save page; print; screenshot; fullscreen; zoom in/out/reset; copy title/URL; QR code; text-to-speech; reverse image search ("search similar images"); URL increment/parent page; auto-reload — [Grand Gesture](https://github.com/david-04/grand-gesture)
- Close others: Grand Gesture, Mouse Gesture Events — same sources
- Reverse image search, copy image URL: FlowMouse super drag — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp)
- Open link in new tab *and focus it*: Our Mouse Gesture — [CWS](https://chromewebstore.google.com/detail/our-mouse-gesture/jmohbogdcndleclcgnmjnfmghegbdfma)
- Desktop-level commands (outside browser scope): Logitech gesture-button presets for virtual desktops, volume, Mission Control/App Exposé, Task View — [Logitech hub](https://hub.sync.logitech.com/options/post/programming-buttons-and-keys-in-options-ntwM6VsAEKhHACY), [Logitech MX](https://logitech.com/en-au/mx/mx-software)

### Inferences
- Adding **reload, reopen closed tab, switch tab left/right** to PRISM's page context would close the most visible gap. Edge's conventions (R,D reload; L,U reopen; U,L/U,R switch tabs) do not collide with PRISM's existing D,R close and U,R new tab, but U,R is "switch to right tab" in Edge and CrxMouse, so PRISM's U,R = new tab conflicts with their convention for users switching tools.
- Opera's link-context mapping (D = new tab on links, D,U = background tab) shows a precedent for link commands that PRISM could align with for transfer of learning.
- Commands for link context in competitors (open in foreground tab, open in incognito, copy link text) and image context (reverse image search, copy image URL) are natural PRISM extensions; selection-context "translate" and "text-to-speech" are less common but fit PRISM's selection context.

### Gaps
- No documented default "translate", "tab group" or "open in incognito" gesture appeared in any fetched default map; only Grand Gesture lists "reopen in incognito" as an available action.
- Gesturefy's complete 80+ command list was not retrieved (wiki page only showed the Advanced group).
- Vivaldi's default mouse-gesture map was image-only on its help page.

## Q4. Privacy/security incidents involving gesture extensions, and the trust signals users look for

### Takeaway
Gesture extensions have a real incident history: CrxMouse was caught exfiltrating browsing history in 2018 and in 2026 still discloses collecting web history and user activity while adding AI analytics; smartUp Gestures was pulled from the Chrome Web Store in June 2024 with a malware flag amid unverified claims that the extension changed hands around Dec 2023; Smooth Gestures was earlier reported as adware and disappeared from the store. The broader 2025–2026 pattern (QuickLens/ShotBird) shows that store badges like "Featured" survive an ownership transfer, so users lean on open source, a "no data collected" disclosure, small size, minimal permissions and a non-commercial developer.

### Cited Findings

#### Incidents
- **CrxMouse (2018):** A blogger found an unpublished private URL receiving hits from Russian IPs; Wireshark isolated traffic to an AWS IP (52.203.161.145) whose HTTPS certificate was issued for crxmouse.com; the privacy policy said "non-identifiable aggregated information" is "licensed to a third party", which the author argues amounts to full browsing history — [oakleys.org.uk, 22 Feb 2018](https://www.oakleys.org.uk/blog/2018/02/finding_the_privacy_leak_crxmouse). gHacks reported an AdGuard analysis that crxMouse collected user data, removed its link and recommended the "Clean crxMouse Gestures" fork (search-snippet level; page returned 403) — [gHacks, Jun 2018](https://www.ghacks.net/2018/06/01/crxmouse-chrome-gestures-extension/)
- **CrxMouse (2026):** listing discloses "Web history" and "User activity" collection while saying data is not sold — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo); Oct 2026 reviews object to new AI "Smart"/"Analytics" features and data collection — [CWS reviews](https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo/reviews). Note: the same listing carries "good record with no history of violations" badges — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
- **smartUp Gestures (2024):** IT Home (June 4 2024) reports the extension was removed after being flagged as malware, its store link returned 404, and GitHub community feedback suggested the author "may have sold" it to a new owner who distributed malware (unverified) — [IT Home](https://www.ithome.com/0/772/921.htm). A store review claimed someone took over ownership at the end of Dec 2023 and pushed an update that made it unreliable (single user claim, via search summary) — [CWS listing](https://chrome.google.com/webstore/detail/smartup-gestures/detail/smartup-gestures/bgjfekefhjemchdeigphccilhncnjldn). The GitHub repo was archived Mar 16 2024 — [GitHub](https://github.com/zimocode/smartup)
- **Smooth Gestures (early 2010s):** Hacker News commenter says it had "done the same thing for well over a year" and stayed listed despite reports — [HN](https://news.ycombinator.com/item?id=7048215); Make Tech Easier notes it is "no longer available in the Web store" — [MTE](https://maketecheasier.com/smooth-gesture-adds-mouse-gestures-to-google-chrome); Habr commenters describe it as adware that became paid — [Habr](https://habr.com/en/post/209600/comments). No official Google removal notice found.
- **Broader ownership-transfer pattern (not gesture-specific):**
  - QuickLens (~7,000 users) and ShotBird (~800) turned malicious after changing hands (QuickLens owner change Feb 1 2026, malicious update Feb 17 2026); the update stripped security headers and fetched JavaScript from a server every five minutes, so "the actual malicious code never appears in the extension's source files"; ShotBird pushed fake Chrome-update ClickFix lures; ShotBird had a "Featured" badge — [The Hacker News, Mar 2026](https://thehackernews.com/2026/03/chrome-extension-turns-malicious-after.html)
  - Browsers do not announce new owners; a new owner's release is a valid update for the same ID — [Spin.ai](https://spin.ai/blog/the-ownership-transfer-blind-spot/); Google's review "isn't sufficient to keep up with every ownership and code review change" (researcher quote) — [CyberScoop](https://cyberscoop.com/browser-extension-sales-permissions-hidden-threat/)
  - Developers report buyers who "stuff it with malware" (affiliate hijacking, search tampering) or want to add tracking to resell data — [The Register, Aug 2023](https://www.theregister.com/2023/08/11/chrome_extension_developer_pressure/)
  - ShadyPanda (Dec 2025) turned Chrome/Edge extensions into spyware via updates; reports name no gesture extension — [Yahoo Tech](https://tech.yahoo.com/cybersecurity/articles/spyware-campaign-turn-browser-extensions-180829276.html)

#### Trust signals in use
- Explicit "no data" statements: Gesturefy "does not collect any data of any kind" — [GitHub](https://github.com/Robbendebiene/Gesturefy); FlowMouse "Zero network requests, zero data collection, and zero data uploads" and no third-party analytics or ads — [CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp); Mouse Gesture Events "no jQuery, ads, analytics, or malware", "Tiny and elegant" — [CWS](https://chromewebstore.google.com/detail/mouse-gesture-events/ogjdgjefnddnjhkibmblgiofbjdgnahc); CrxMouse "no paid edition or account and no advertisements" — [CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo)
- Open-source code links (FlowMouse, Gesturefy, Foxy Gestures) — [FlowMouse CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp), [Gesturefy](https://github.com/Robbendebiene/Gesturefy), [Foxy](https://github.com/marklieberman/foxygestures)
- Chrome Web Store badges: "Created by the owner of the listed website", "good record with no history of violations", "Follows recommended practices" — [CrxMouse CWS](https://chromewebstore.google.com/detail/crxmouse-chrome-gestures/jlgkpaicikihijadgifklkbpdajbkhjo), [FlowMouse CWS](https://chromewebstore.google.com/detail/fnldhkfidchnjiokpoemdhoejmaojkgp); but "Featured" badges carried over through a malicious ownership change — [The Hacker News](https://thehackernews.com/2026/03/chrome-extension-turns-malicious-after.html)
- Optional rather than install-time permissions: Gesturefy requests bookmarks, history clearing, clipboard, downloads, recently closed tabs and tabs as optional permissions — [AMO](https://addons.mozilla.org/en-US/firefox/addon/gesturefy/)
- User advice: don't trust privacy-policy wording, prefer opt-in sharing, remember auto-updates can change behaviour, search "<name> privacy/adware", install few extensions — [oakleys.org.uk](https://www.oakleys.org.uk/blog/2018/02/finding_the_privacy_leak_crxmouse); treat ownership change as a "trust reset" — [Spin.ai](https://spin.ai/blog/the-ownership-transfer-blind-spot/)

### Inferences
- PRISM's existing constraints (no analytics, no remote code, zero dependencies, storage.local) map directly onto the trust signals users and researchers cite; making them visible (listing text, options-page "what this extension does not do" panel, link to source, permission rationale) is itself a feature competitors use.
- A public commitment against sale/transfer and a reproducible-build or source link would address the ownership-transfer fear that the smartUp and QuickLens cases illustrate; this is a policy, not code.
- Adding commands that need new permissions should go through `optional_permissions` (Gesturefy's pattern) so install-time warnings stay small.
- Any future "smart" or AI feature would be read through the lens of the 2026 CrxMouse backlash; PRISM should avoid it or keep it strictly local and opt-in.

### Gaps
- I found no confirmed 2024–2026 malware case involving a gesture extension other than smartUp, and smartUp's ownership-transfer claim is unverified (secondary sources only); the Chrome Web Store page for smartUp is gone.
- No official Google statement on CrxMouse (2018) or Smooth Gestures removal was found.
- Whether Chrome now notifies users of extension ownership changes could not be confirmed.
- AdGuard's original CrxMouse analysis was not retrieved (gHacks returned 403).
