# Accessibility, onboarding and input-modality features for PRISM

Scope note: PRISM is a free, privacy-first, zero-dependency Chrome extension. Gestures: hold right button, 1–2 directional strokes (10 px to arm, 34 px per token), context = page/link/image/selection, guide after 250 ms dwell, <10 px right-click = native context menu. Effort tags used in Inferences: **S** = under a day for one student, **M** = 1–3 days, **L** = more than 3 days or needs design/testing rounds. Every "Feature" line in Inferences is a recommendation derived from the cited findings, not a fact.

## Onboarding and discoverability in gesture products

### Takeaway
Evidence favours learn-by-doing practice in a low-stakes sandbox, contextual (in-the-moment) tips and an always-available reference over up-front tutorials. PRISM's 250 ms guide already follows the marking-menu "press-and-wait" model. Research suggests making the delay user-adjustable and adding a private "skill" view to nudge users from guide-reading to flicking.

### Cited Findings
- NN/g (Kendrick, 21 Jun 2020) defines onboarding as feature promotion, customization and instructions. It advises avoiding onboarding where possible and, if used, giving "a highly visible Skip option" — [NN/g: Mobile-App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/)
- NN/g reports that deck-of-cards tutorials "didn't improve task performance" in its research. It says instructional onboarding "should not be used to supplement poor design" — [NN/g: Mobile-App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/)
- NN/g says onboarding does help when features are unique or unfamiliar. Interactive walkthroughs "enable users to learn by doing," ideally in a low-stakes setting, and tips shown in context are often more effective than a full tutorial — [NN/g: Mobile-App Onboarding](https://www.nngroup.com/articles/mobile-app-onboarding/)
- NN/g says showing several coach marks in a row strains short-term memory and makes an app look daunting. It recommends a font distinct from the main UI so hints aren't mistaken for controls (from a search excerpt; full article not opened) — [NN/g: Mobile instructional overlay](https://www.nngroup.com/articles/mobile-instructional-overlay/)
- NN/g says user-initiated small help overlays are "far less jarring and annoying than system-initiated pop-ups" (from a search excerpt) — [NN/g: Pop-up adaptive help](https://www.nngroup.com/articles/pop-up-adaptive-help/)
- Marking menus (Kurtenbach & Buxton, CHI 1994): the user presses and waits about 1/3 s before the radial menu appears. Menu and mark modes coexist, so novices "rehearse" the expert mark. Experts still return to the menu to refresh their memory of the layout — [Buxton: User learning and performance with marking menus](https://billbuxton.com/MMUserLearn.html); [Autodesk PDF](https://research.autodesk.com/app/uploads/2023/03/user-learning-and-performance.pdf_recFBbPwmG7SW9uDe.pdf)
- Lewis (Waterloo MMath thesis 2019, advisor D. Vogel) notes that most rehearsal-based interfaces open novice mode after 150–500 ms. Across three crowdsourced experiments (an 8-item marking menu with delays from 200 ms to about 2 s, plus FastTap clones), longer delays led to more successful expert selections. "imperceptible delays of 200ms harm long term retention of menu items." — [UWSpace: Longer Delays in Rehearsal-based Interfaces Increase Expert Use](https://uwspace.uwaterloo.ca/items/2a8e2051-d9fe-4112-85b7-f4098d832263/full). A later published version appears to be DOI 10.1145/3418196 (not verified) — [Crossref](https://api.crossref.org/works/10.1145%2F3418196)
- Skillometers (Malacria, Scarr, Cockburn, Gutwin, Grossman, 2013) are lightweight displays that show the benefit of practising or switching to a faster technique. In a controlled experiment a hotkey skillometer encouraged earlier and faster hotkey learning. The venue is listed inconsistently: Autodesk says UIST 2013, another index says CHI 2013 — [Autodesk Research: Skillometers](https://www-pt.autodesk.com/research/publications/skillometers); [PDF](https://research.autodesk.com/app/uploads/2023/03/skillometers-reflective-widgets-that.pdf_reco6nF5Pb4FQHd2x.pdf)
- Grossman, Dragicevic & Balakrishnan (CHI 2007) report from the abstract that hotkey learning "can indeed be significantly increased with little modifications to the standard menu/hotkey paradigm". A secondary lecture deck summarises the effective designs as audio feedback and disabling menu items (unverified against the paper) — [Paper PDF](https://www.dgp.toronto.edu/~ravin/papers/chi2007_learninghotkeys.pdf); [LRI slides](https://www.lri.fr/~fanis/courses/ISI2014/slides/2Dgestures.pdf)
- Superhuman nudges users toward the keyboard: after a mouse action it prompts them to use the shortcut next time, and hovering an icon shows its shortcut. Its Cmd+K menu shows each action's shortcut letter on the right (from a search excerpt of the help centre) — [Superhuman: Shortcuts and Cmd+K](https://help.superhuman.com/article/478-superhuman-command); [Superhuman: Speed Up With Shortcuts](https://help.superhuman.com/hc/en-us/articles/45191759067411-Speed-Up-With-Shortcuts)
- Shortcut Coach (an Office add-in) reminds users of the shortcut they "could (should) have used" after a mouse action — [Automate Excel: Shortcut Coach](https://automateexcel.com/shortcutcoach/)
- Vimium shows a help dialog listing all key bindings at any time when the user types `?` — [Vimium README](https://github.com/philc/vimium)
- VS Code's Command Palette (Ctrl+Shift+P) gives "access to all functionality". Typing `?` in it lists available commands — [VS Code: User Interface](https://code.visualstudio.com/docs/getstarted/userinterface)
- Vivaldi records custom gestures in a dialog: choose a command, then "draw in the highlighted area" and save. A Gesture Sensitivity slider sets the minimum stroke length. The help page documents no tutorial, cheat sheet or trail settings — [Vivaldi Help: Mouse Gestures](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/)
- Opera's help lists the default gestures as text (for example back = left, close tab = down then right) and documents no on-screen hint UI — [Opera Help: Shortcuts](https://help.opera.com/en/latest/shortcuts/)
- Microsoft Edge's built-in mouse gestures are off by default and are configured at `edge://settings/mouseGesture` — [NinjaOne](https://www.ninjaone.com/blog/enable-or-disable-mouse-gestures-in-microsoft-edge/). Users report conflicts on sites that use right-drag themselves, such as chess.com arrows — [Microsoft Q&A](https://learn.microsoft.com/en-us/answers/a/1270645). Per-site disabling reportedly reached Edge Canary (headline and search excerpt only) — [Windows Central](https://windowscentral.com/software-apps/browsing/microsoft-edge-mouse-gestures-are-no-longer-one-size-fits-all)
- Apple's trackpad support page says System Settings > Trackpad lets you "learn which gestures work with your Mac" — [Apple Support 102482](https://support.apple.com/en-us/102482)

### Inferences
- **Feature: interactive practice page on first run (skippable).** Open an extension page on install with a fake link, image and paragraph. Give 3–4 tasks ("drag left to go back"), each simulated so nothing really navigates. Show a visible Skip and a "Practice again" entry in the options page. Precedent: NN/g learn-by-doing in a low-stakes setting; PRISM gestures are "unique or unfamiliar". **Effort M.**
- **Feature: no deck-of-cards tour and no chained coach marks.** At most one sentence per step, styled differently from real controls (NN/g). **Effort S (a design rule).**
- **Feature: user-adjustable guide delay.** Offer "Always show immediately (0 ms)", 250 ms (current), 500 ms, 1000 ms and "Never". Precedent: the marking-menu delay sits in the 150–500 ms band, and Lewis/Vogel found longer delays raise expert use. 0 ms helps novices and users with motor or cognitive impairments, and "Never" suits experts. 250 ms is a defensible default; Lewis's 200 ms caution concerns imperceptible delays. **Effort S.**
- **Feature: an always-available cheat sheet.** Show a "?" or "All gestures" view in the options page and the popup, grouped by context (page/link/image/text). Make it an HTML table, not an image, so screen readers and translation work, and make it printable. Precedent: Vimium `?`, VS Code `?`. **Effort S.**
- **Feature: rate-limited contextual tips.** If a user completes the same command via the guide (slow path) N times, show one dismissible line once: "Tip: you can flick ↓→ without waiting". Add a global "Don't show tips" toggle. Precedent: Superhuman nudge, Shortcut Coach, Grossman 2007. Respect NN/g's annoyance warning: user-dismissable, never modal, at most one per session. **Effort M.**
- **Feature: a local "skillometer".** In the options page, show the share of gestures completed before the guide appeared ("expert flicks") and median time-to-command, per week. Store only in `chrome.storage.local` (see the Trust section). Precedent: Skillometers. **Effort M.**
- **Feature: "What's new" note only on updates that add gestures.** NN/g says feature promotion suits new or advanced features, not first launch. **Effort S.**
- **Feature: per-site disable (blocklist) plus a quick "pause on this site" toggle.** Sites like chess.com, maps, Figma and games use right-drag themselves (Edge conflict reports). **Effort S.**
- The guide plates are PRISM's built-in "self-revelation". Keep them reachable for experts, since Kurtenbach found experts return to the menu.

### Gaps
- No primary source found for a Vivaldi gesture tutorial, Opera's historical on-screen gesture hint UI, or Apple's hover-to-play gesture videos in Trackpad settings. All three are commonly described, but none was confirmed this session.
- Linear's shortcut-coaching UI was not researched (no source retrieved).
- I could not confirm from the fetched VS Code page that the Command Palette shows keybindings beside commands. It's widely observed but not verified here.
- No quantitative study was found on annoyance with in-context tips in gesture products specifically. The NN/g findings are about mobile apps.

## Motor accessibility (thresholds, dwell, sticky gestures, tremor, one-handed, left-handed)

### Takeaway
WCAG 2.2 expects author content to offer a single-pointer, non-path, non-drag alternative to path gestures and drags. Mature OS settings (ClickLock, Drag Lock, Alternate pointer actions, Mouse Keys, sensitivity sliders) show the patterns to copy. The most valuable PRISM additions are adjustable arm and token thresholds, a latched ("sticky") guide that needs no held button, and click-able guide plates.

### Cited Findings
- **WCAG 2.5.1 Pointer Gestures (A):** "All functionality that uses multipoint or path-based gestures for operation can be operated with a single pointer without a path-based gesture, unless ... essential." A path-based gesture is one where "the movement of the pointer along a specific path matters," e.g., swipes "only recognized when the user moves in a mostly straight line." Free dragging in any direction is excluded and handled by 2.5.7 — [W3C Understanding 2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html)
- 2.5.1 covers gestures in author-provided content, not "gestures defined by the operating system, user agent, or assistive technology". The Understanding doc does not address browser extensions. Sufficient techniques: G215 (controls achieving the same result) and G216 — [W3C Understanding 2.5.1](https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures.html)
- **WCAG 2.5.7 Dragging Movements (AA):** "All functionality that uses a dragging movement for operation can be achieved by a single pointer without dragging". Its intent cites people who cannot drag precisely and users of trackballs, head pointers, eye gaze and speech-controlled mouse emulators. Sufficient technique: G219 — [W3C Understanding 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
- **WCAG 2.5.2 Pointer Cancellation (A):** completion must happen on the up-event with a way to abort, or be undoable, or be reversed on the up-event. Users "who have difficulty accurately using a mouse ... benefit greatly" from being able to move away before release — [W3C Understanding 2.5.2](https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html)
- **WCAG 2.5.8 Target Size (Minimum) (AA)** requires targets of at least 24×24 CSS px or adequate spacing. This is a standard criterion; the page was not fetched this session — [W3C Understanding 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- **Steady Clicks** (Trewin, Keates & Moffatt, ASSETS 2006) freezes the cursor during clicks and suppresses clicks made while the mouse moves above a velocity threshold. Unassisted, motor-impaired users made 224 incorrect clicks per 100 target activations, mostly unintended drags (124) and wrong-target drags (55). Steady Clicks significantly reduced target dragging, and 9 of 11 participants preferred it (figures via search excerpts of the paper and repository pages) — [ACM DOI 10.1145/1168987.1168993](https://doi.org/10.1145/1168987.1168993); [paper PDF](https://courses.cs.washington.edu/courses/cse590w/06au/resources/p26-trewin.pdf)
- A secondary review summary reports that in Montague et al.'s ASSETS 2014 in-the-wild study (9 motor-impaired participants, 4 weeks), the default tap recognizer reached only 82.9% accuracy. This is unverified against the paper — [a11y-paradise review](https://a11y-paradise.onrender.com/reviews/69ceef685e7368e62c275f75); [Northumbria record](https://researchportal.northumbria.ac.uk/en/publications/motor-impaired-touchscreen-interactions-in-the-wild/)
- Mott, Vatavu, Kane & Wobbrock (CHI 2016, Best Paper) documented touch behaviour of 10 people with motor impairments and proposed Smart Touch template matching to resolve intended targets — [CHI'16 PDF](https://faculty.washington.edu/wobbrock/pubs/chi-16.01.pdf)
- Gesture-A11Y (Terenti, Bilius, Ungurean & Vatavu, W4A 2025) is an open-access database of more than 22,000 gesture records from 122 users with visual and/or motor impairments (via a secondary review page) — [a11y-paradise: Gesture-A11Y](https://a11y-paradise.onrender.com/reviews/69bf17581fd25f0d71212a76)
- The **1€ filter** (Casiez, Roussel & Vogel, CHI 2012) is a speed-adaptive low-pass filter. Its low cutoff at slow speed cuts jitter and its higher cutoff at speed cuts lag. It has two parameters (min cutoff, beta) and reference implementations in many languages — [Casiez: 1€ filter](https://cristal.univ-lille.fr/~casiez/1euro); [HAL paper](https://hal.archives-ouvertes.fr/hal-00670496)
- **Windows ClickLock** "allows highlighting or dragging of items without holding down the mouse button". It is set under Mouse > Additional mouse settings > Buttons — [Microsoft Support: Change mouse settings](https://support.microsoft.com/en-us/windows/hardware/input-devices/change-mouse-settings). The hold time is adjustable, and ClickLock follows the swapped primary button (third-party source) — [GeekRewind](https://geekrewind.com/how-to-change-primary-mouse-button-assignment-in-windows-11-mouse-pointer-settings/)
- **Windows Mouse Keys** move the pointer from the numeric keypad and press or release the active button for dragging, under Settings > Accessibility > Mouse — [Microsoft Support: Mouse keys](https://support.microsoft.com/en-us/accessibility/windows/use-mouse-keys-to-move-the-mouse-pointer)
- **macOS Pointer Control** offers these trackpad dragging styles:
  - "Without Drag Lock"
  - "With Drag Lock": "dragging continues when you lift your finger, and stops when you tap the trackpad once"
  - "Three Finger Drag"

  "Alternate pointer actions" perform left-click, right-click, double-click or drag-and-drop "using keyboard keys, assistive switches" or facial expressions. Drag-and-drop uses the same switch twice, once to start and once to drop. Mouse Keys and Head pointer are also offered — [Apple: Pointer Control settings](https://support.apple.com/guide/mac-help/change-pointer-control-settings-for-accessibility-unac899/mac). Dwell has its own article (listed, not fetched) — [Apple: Use Dwell](https://support.apple.com/guide/mac-help/use-dwell-mchl437b47b0/mac)
- **Android** gesture navigation has separate left-edge and right-edge back-sensitivity sliders. TalkBack offers a 2-finger edge swipe for back as an alternative — [Android Help: Get around](https://support.google.com/android/answer/9079644?hl=en); [TalkBack gestures](https://support.google.com/accessibility/android/answer/6151827?hl=en)
- **Vivaldi** exposes a Gesture Sensitivity slider ("minimum stroke length") — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/)
- **Gesturefy** lets gestures be drawn with the left, middle or right button. It also supports rocker and wheel gestures and themes, including high-contrast — [Gesturefy GitHub](https://github.com/Robbendebiene/Gesturefy)
- **Logitech Options+** lets any mouse button act as the "Gestures button": hold it and move in 4 directions, or tap for a 5th action — [Logitech Options+ hub](https://hub.sync.logitech.com/options/post/programming-buttons-and-keys-in-options-ntwM6VsAEKhHACY)
- **Opera** warns that enabling rocker gestures with a Magic Mouse or trackpad "can cause unpredictable behavior" — [Opera Help](https://help.opera.com/en/latest/shortcuts/)

### Inferences
- **Feature: sensitivity presets plus advanced sliders.**
  - Presets: "Standard" (10 px arm / 34 px token), "Larger movements" (for example 20/60 px) and "Steady" (adds filtering and slip tolerance, below).
  - Advanced sliders for arm distance, token length and guide delay.
  - A live test area in the options page to try settings.

  Precedent: Vivaldi sensitivity slider, Android per-edge sensitivity, ability-matched settings in OS pointer panels. **Effort S** (values are already constants).
- **Feature: click-slip tolerance.** Steady Clicks shows that unintended drags dominate motor-impaired click errors. A tremor can carry a plain right-click past 10 px and fire a gesture instead of the menu. Add an option to treat a press-release with low net displacement or short duration as a click. Optionally ignore movement in the first ~100 ms after the press, mirroring Steady Clicks' cursor freeze. **Effort S.**
- **Feature: tremor filtering for direction classification.** Run pointer samples through a 1€ filter, or classify on net displacement once the token length is reached rather than on instantaneous angle. Widen the angular tolerance per direction. The 1€ filter is ~30 lines and fits the zero-dependency rule. **Effort S–M.**
- **Feature: latched ("sticky") guide mode, so no button is held.** Trigger by keyboard command, a modifier + right-click, or a long right-press without movement. The guide stays pinned, and the user then:
  - (a) clicks a plate, or
  - (b) moves onto a plate and dwells, or
  - (c) presses Esc to cancel.

  Precedent: macOS "With Drag Lock", Windows ClickLock, Apple Alternate pointer actions (start and drop as two separate actions). This gives a 2.5.1/2.5.7-style single-pointer, non-path alternative and suits head-pointer, eye-gaze and dwell-click users. **Effort M.**
- **Feature: plates as real, click-able controls.** Use `button`-like elements with accessible names. Size them at least 24×24 CSS px (2.5.8), and larger in an "accessible" preset for dwell users. For two-stroke commands, the first click should reveal the second ring. **Effort M** (pairs with the latched mode).
- **Feature: explicit abort, documented.** Esc, or returning to the start point, cancels before release (2.5.2). If PRISM already does this, surface it in the guide footer ("Esc to cancel"). An "Undo last" for reversible commands (for example, reopen a closed tab) is a bonus. **Effort S.**
- **Feature: trigger-button choice** (right by default; middle; Alt/Option + left; optionally side buttons). This serves left-handed users who don't swap buttons at OS level, users of trackballs or vertical mice, and trackpad users (see the next section). Precedent: Gesturefy, Logitech Options+, Vivaldi Alt-key gestures. **Effort S–M.**
- **Left-handed note.** When a user swaps primary/secondary at OS level, the browser receives logical buttons, so PRISM's "secondary button" should already follow the swap. This is inferred from how ClickLock follows the primary button; test on Windows and macOS. A PRISM-level "use primary button + modifier" option still helps people who keep default OS buttons. **Effort S (verify) + S (option).**
- **Avoid rocker or two-button chords** as defaults; they need dual-button dexterity (Opera's trackpad warning). Avoid any time limit for finishing a stroke. **Effort: none (design rule).**
- **Testing data.** The Gesture-A11Y database could provide motor-impaired stroke samples for offline tuning of thresholds. It is for touch strokes, so transfer to mouse is uncertain.

### Gaps
- No study was found that measures right-button mouse-gesture (direction-token) performance specifically for users with motor impairments. Most evidence is on clicking (Steady Clicks) or touch strokes.
- The findings of Ungurean, Vatavu, Leiva & Plamondon, "Gesture input for users with motor impairments on touchscreens: Empirical results based on the kinematic theory" (CHI 2018), were not retrieved ([Polytechnique Montréal listing](https://publications.polymtl.ca/view/person/Ungurean,_Ovidiu-Ciprian.html)).
- Whether WCAG SCs formally apply to a browser extension's own gestures is unresolved. The Understanding docs exclude user agent and assistive-technology gestures but don't mention extensions. Treat WCAG as the design bar regardless.
- Apple Dwell settings (dwell time, movement tolerance) were not fetched in detail.
- Switch Access (ChromeOS/Android) compatibility was not researched. Inference only: a keyboard-operable guide would also work with switch-to-key mapping.

## Keyboard and voice equivalents

### Takeaway
Yes: every gesture command should be reachable without a path gesture. The cheapest compliant route is a "PRISM" submenu in Chrome's native context menu (`chrome.contextMenus` supports exactly PRISM's four contexts). Add a keyboard-invoked guide (`chrome.commands`, arrow keys inside) and optionally a searchable command palette. Use modifier shortcuts to stay clear of WCAG 2.1.4.

### Cited Findings
- `chrome.contextMenus` requires the `"contextMenus"` permission. Context types include `page`, `selection`, `link`, `image` (plus `frame`, `editable`, `video`, `audio`, `action`, `tab`). `%s` in a title inserts the selected text. When more than one item from an extension is visible, Chrome collapses them into a single parent menu. `ACTION_MENU_TOP_LEVEL_LIMIT` is 6 for the toolbar action menu — [Chrome: contextMenus](https://developer.chrome.com/docs/extensions/reference/api/contextMenus)
- `chrome.commands`:
  - "may specify at most four suggested keyboard shortcuts", and users can add more at `chrome://extensions/shortcuts`.
  - Shortcuts "must include either Ctrl or Alt" (Command/MacCtrl on macOS), and "Ctrl+Alt are not permitted".
  - Global commands are limited to Ctrl+Shift+[0..9].
  - Some OS and Chrome shortcuts always take priority.

  — [Chrome: commands](https://developer.chrome.com/docs/extensions/reference/api/commands)
- **WCAG 2.1.4 Character Key Shortcuts (A):** single-character shortcuts must be able to be turned off, remapped to include a non-printable key, or be "only active when that component has focus". The intent cites speech-input users, whose dictated words fire letter shortcuts, and keyboard users with dexterity issues. Ctrl/Alt modifier shortcuts are not covered — [W3C Understanding 2.1.4](https://www.w3.org/WAI/WCAG22/Understanding/character-key-shortcuts.html)
- WCAG 2.5.7's intent names speech-controlled mouse emulators among the inputs for which dragging is cumbersome — [W3C Understanding 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)
- Command palette and quick-command precedents:
  - VS Code Ctrl+Shift+P gives "access to all functionality" — [VS Code UI](https://code.visualstudio.com/docs/getstarted/userinterface)
  - Vivaldi exposes "Toggle Mouse Gestures" in Quick Commands and lets users bind a keyboard shortcut to it — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/)
  - Superhuman's Cmd+K shows each action's shortcut as you type — [Superhuman: Cmd+K](https://help.superhuman.com/article/478-superhuman-command)
- Vimium (MIT): "You may remap or unmap any of the default key bindings in the 'Custom key mappings' on the options page" — [Vimium README](https://github.com/philc/vimium)
- Opera lets users customise keyboard shortcuts for most actions. Single-key shortcuts sit behind an "advanced keyboard shortcuts" opt-in — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
- macOS Alternate pointer actions can issue right-click and drag via keys, switches or facial expressions — [Apple: Pointer Control](https://support.apple.com/guide/mac-help/change-pointer-control-settings-for-accessibility-unac899/mac)

### Inferences
- **Feature: "PRISM" context-menu submenu** mirroring the current context's commands (page, link, image, selection, with `%s` for "Search '%s'"). This is a click-only path that meets the spirit of 2.5.1/2.5.7 (G215: controls achieving the same result). Voice users can say "right-click" then the item name. Cost: one more permission, a few lines, and some menu clutter, so make it a toggle. **Effort S–M.**
- **Feature: keyboard-invoked guide.**
  - Bind a `chrome.commands` shortcut (suggest Alt+Shift+G; user-remappable at `chrome://extensions/shortcuts`).
  - It opens the guide anchored to the focused element: a focused link means link context, an active text selection means selection context, otherwise page.
  - Arrow keys enter direction tokens (two arrows = two strokes), Enter executes, Esc cancels.
  - Arrow keys are active only while the guide has focus, which complies with 2.1.4.
  - Announce choices via the existing live region.

  **Effort M.** Image context by keyboard needs focusable images, which are rare, so it's a known limitation.
- **Feature: optional mini command palette** (type to filter PRISM commands; shows each command's gesture arrows next to it, teaching gestures as Superhuman/VS Code teach shortcuts). **Effort M.** Lower priority than the two items above.
- **Feature: user-remappable direct shortcuts** for the top 4 commands, via `chrome.commands` suggested keys. Remaining commands are assignable by the user at `chrome://extensions/shortcuts`. Never ship bare single-letter page shortcuts. **Effort S.**
- **Voice.** No PRISM-specific voice engine; it would conflict with privacy and zero-dependency goals. Make labels speakable: unique, plain-language names in the context submenu and palette so OS voice control (Voice Control / Voice Access) can target them. **Effort: none beyond the above.**

### Gaps
- Not confirmed: whether the `contextMenus` permission triggers an install-time warning. The fetched page is silent.
- No data on how many PRISM users would use a keyboard path. No survey of gesture-extension users was found.
- Windows Voice Access and macOS Voice Control drag/grid commands were not researched in detail.

## Trackpad, pen and touch

### Takeaway
Right-drag is awkward or impossible on most laptop trackpads (secondary click is a two-finger tap or click, and OS drag aids target the primary button). Gesture products answer this with a modifier + primary-button drag (Vivaldi "Perform Gestures with ALT Key") or a configurable trigger button. Pen barrel buttons map to the same `button = 2` as a right mouse button in Pointer Events, so pen support may come almost free. A true touch mode is low value for a desktop Chrome extension.

### Cited Findings
- **macOS:** secondary click is "Click or tap with two fingers". Dragging uses three-finger drag (an accessibility setting) or tap-drag with or without Drag Lock — [Apple Support 102482](https://support.apple.com/en-us/102482); [Apple: Pointer Control](https://support.apple.com/guide/mac-help/change-pointer-control-settings-for-accessibility-unac899/mac)
- **Windows touchpads:** right-click is a two-finger tap or a press in the lower-right corner. "Tap, immediately tap and hold, then drag" performs a primary drag. Some gestures need a precision touchpad — [Microsoft: Touch gestures for Windows](https://support.microsoft.com/en-us/windows/hardware/input-devices/touch-gestures-for-windows); [Microsoft: Surface touchpad](https://support.microsoft.com/en-us/surface/surface-touchpad-use-and-settings-6c32fd32-23f4-c2d3-a3f9-cfc70feff233)
- **Vivaldi:** gestures can be drawn holding the right button or holding Alt. "For trackpads or touchpads, tick 'Perform Gestures with ALT Key'" — [Vivaldi Help](https://help.vivaldi.com/desktop/shortcuts/mouse-gestures/)
- **Gesturefy** describes itself as a "pure mouse gesture extension" "only suited for mice and not touchpads". On macOS and Linux it changes context-menu behaviour so the right button can gesture, which needs the "read and modify browser settings" permission — [Gesturefy GitHub](https://github.com/Robbendebiene/Gesturefy). Its Chromium port Cesturefy notes that on Linux and macOS "right-click menu gestures require a double click to trigger" — [Chrome Web Store: Cesturefy](https://chromewebstore.google.com/detail/bifgfhokfobhebifcogneljkpaaloonp)
- A left-button drag extension's listing says "LEFT mouse is so important for touch pad users" (search excerpt) — [Chrome Web Store: Drag and Go (related)](https://chrome.google.com/webstore/detail/drag-and-go/jaikcnhlohebodlpkmjepipngegjbfpg/related). "Trackpad Gestures" lets gestures be triggered with keyboard or right-click triggers (listing excerpt) — [Chrome Web Store: Trackpad Gestures](https://chromewebstore.google.com/detail/fidihidllbemadhflngbncjcjjbkfecj)
- **Opera:** rocker gestures with Magic Mouse or trackpad "can cause unpredictable behavior" — [Opera Help](https://help.opera.com/en/latest/shortcuts/)
- **Pointer Events Level 3:** `button` is 2 for both "Right Mouse" and "Pen barrel button"; `buttons` is 2 for both. Pen eraser is `button` 5 / `buttons` 32. "Touch contact" is `button` 0 / `buttons` 1. `pointerType` is `mouse`, `pen` or `touch`. Panning and zooming must be controlled with CSS `touch-action`, because `preventDefault()` on pointer events doesn't stop them. `getCoalescedEvents()` exposes high-rate samples — [W3C Pointer Events 3](https://www.w3.org/TR/pointerevents3/)
- **Logitech Options+** gestures can also be assigned to touchpads — [Logitech Options+ hub](https://hub.sync.logitech.com/options/post/programming-buttons-and-keys-in-options-ntwM6VsAEKhHACY)
- **Android:** edge back-gesture sensitivity is adjustable per edge — [Android Help](https://support.google.com/android/answer/9079644?hl=en)

### Inferences
- **Feature: "Trackpad mode" — modifier + primary-button drag.** Use Alt/Option + left drag, or Shift+Alt to avoid clashing with Alt-drag in some apps; make it user-selectable. It reuses the same direction tokens and guide. Precedent: Vivaldi. Mac users can combine it with tap-drag or three-finger drag so no physical click is held. **Effort S–M.** Highest-value modality addition.
- **Check macOS/Linux context-menu timing.** On those platforms the context menu opens on press, not release (implied by Gesturefy's settings change and Cesturefy's double-click note). PRISM's "<10 px opens normal context menu" behaviour should be checked there. **Effort S (test) / M (fix).**
- **Feature: pen support via Pointer Events.** If PRISM listens to `pointerdown`/`pointermove` and checks `button === 2`, barrel-button strokes on Windows Ink pens should behave like right-drag. Gate this behind a "Pen barrel button gestures" toggle and test on a Surface or Wacom device. `getCoalescedEvents()` can feed the tremor filter. **Effort S (if already pointer-event based) – M.**
- **Touch mode: deprioritise.** Desktop Chrome extensions run mainly on mouse/trackpad devices. Touch contact is `button` 0 and collides with scrolling (`touch-action`). A touch mode would need long-press-then-drag and conflicts with text selection and OS edge gestures. Consider it only for ChromeOS tablets later. **Effort L.**
- **Feature: drop or never-default rocker/wheel gestures** for trackpad users (Opera warning). **Effort: none.**
- **Feature: onboarding asks one question: "Mouse, trackpad, or pen?"** It presets the trigger (right-drag / Alt+drag / barrel button) and thresholds. This is the "customization" kind of onboarding NN/g says is appropriate. **Effort S.**

### Gaps
- No official Apple or Microsoft documentation found on whether a sustained secondary-button drag (right-drag) is possible on their trackpads. The assumption that it is impractical comes from the documented secondary-click methods and gesture-extension notes, not a direct statement.
- Whether Chrome desktop dispatches pen barrel-button presses as `button 2` on all platforms (Windows Ink vs macOS Wacom drivers) was not verified.
- Samsung One UI / S Pen Air actions and Windows Ink workspace precedents were not researched in depth.
- No data on the share of PRISM users on trackpads.

## Internationalisation (labels, RTL, locale-appropriate Define/Search)

### Takeaway
`chrome.i18n` gives zero-dependency localisation of all strings, including manifest and CSS. It also provides built-in bidi tokens (`@@bidi_dir`, `@@bidi_start_edge`) for RTL and a language detector for choosing Define sources. Guide plates must size to translated text, which is longer in German and Finnish and taller in East Asian scripts. Whether to mirror left/right gesture meanings in RTL locales is an open design decision with no authoritative guidance found.

### Cited Findings
- `chrome.i18n` uses `_locales/<locale>/messages.json`; `default_locale` is required if `_locales` exists. `__MSG_name__` works in the manifest and CSS. Lookup goes from the preferred locale to the base language to the default locale, and missing strings fall back to the default — [Chrome: i18n](https://developer.chrome.com/docs/extensions/reference/api/i18n)
- Predefined messages: `@@ui_locale`, `@@bidi_dir` ("ltr"/"rtl"), `@@bidi_reversed_dir`, `@@bidi_start_edge`, `@@bidi_end_edge`. For example, `direction: __MSG_@@bidi_dir__;` in CSS. Also `getUILanguage()`, `getAcceptLanguages()` (user's preferred languages, distinct from the UI locale) and `detectLanguage(text)` (CLD, with percentages and a reliability flag) — [Chrome: i18n](https://developer.chrome.com/docs/extensions/reference/api/i18n)
- Microsoft's localisation guidance says German and Finnish text runs longer and East Asian fonts need more height. It advises against baking in "absolute positioning, fixed widths, or fixed heights", recommends pseudo-localising to catch layout issues, and says some images must be mirrored for RTL. FlowDirection is not set automatically from the user's display language — [Microsoft Learn: Adjust layout and fonts, and support RTL](https://learn.microsoft.com/en-us/windows/apps/design/globalizing/adjust-layout-and-fonts--and-support-rtl)
- Gesturefy is multilingual, with volunteer translations through Crowdin — [Gesturefy GitHub](https://github.com/Robbendebiene/Gesturefy)

### Inferences
- **Feature: move all UI strings to `_locales/en/messages.json` now**, even before translating. Use `__MSG_…__` in the manifest and options HTML/CSS, and `chrome.i18n.getMessage` in the content script. This is zero-dependency and needs no build step. **Effort M** (mechanical, touches every string).
- **Feature: pseudo-locale test build** (for example "[Ŝéàŕçĥ ţĥé ŵéƀ !!!]" strings ~40% longer) to check guide plate sizing. This matters because 1.0.2 just fixed per-word label wrapping. **Effort S.**
- **Feature: RTL-ready guide and options.** Use `dir`/`direction` from `@@bidi_dir`, CSS logical properties (`inset-inline-start`, `margin-inline`), and mirrored arrow glyphs where they mean "back/forward". **Effort S–M.**
- **Design decision: mirror horizontal gesture meanings in RTL?** In RTL UIs "back" points right, so "drag left = back" may feel reversed. Recommendation: don't silently remap. Offer "Mirror left/right gestures" in settings, defaulting on only when `@@bidi_dir` is rtl, and say so in onboarding. Validate with RTL-reading users. **Effort S** (a mapping flip).
- **Feature: locale-appropriate Define/Search.**
  - Search: open the user's own default search engine, which is locale-appropriate and privacy-neutral, rather than a hard-coded provider. The `chrome.search` API exists for this but was not verified this session.
  - Define: run `detectLanguage(selection)` and open a dictionary in that language (for example, the matching-language Wiktionary). Fall back to `getUILanguage()` when detection is unreliable. Never send text anywhere except the destination the user invoked.

  **Effort S–M.**
- **Feature: community translations.** Accept `messages.json` pull requests on the open repo, following the Gesturefy/Crowdin model. Crowdin itself is optional and adds a third party. Start with the course team's own languages. **Effort S per language.**

### Gaps
- No authoritative guidance found on mirroring directional gestures (as opposed to icons) in RTL. The Material Design bidirectionality page failed to load (JS-rendered), and Apple HIG was not checked.
- Not confirmed from the docs: whether an extension can override its locale independently of Chrome's UI language. The i18n page describes only browser-driven selection.
- `chrome.search` API behaviour and permission warnings were not verified.

## Trust and transparency for a privacy-first extension

### Takeaway
Concrete, low-cost trust signals:
- a public source repo with no build step, so the store package can be diffed against tagged source;
- Chrome Web Store "verified uploads" (developer-held signing key, opt-in since May 2025);
- a plain-language permission explainer with rarely needed permissions moved to runtime `optional_permissions`;
- a strictly local usage and skill view;
- an opt-in, user-initiated export of gesture logs for the HCI study, modelled on consent-forward data donation (Mozilla Rally).

### Cited Findings
- Chrome guidance on permissions:
  - Optional permissions: "Improve the onboarding experience by requesting permissions at runtime," which lets you "provide more context around a particular permission".
  - `activeTab` "does not display a permission warning".
  - "Ensure you only request permissions that support the extension's main functionality."

  — [Chrome: Permission warnings](https://developer.chrome.com/docs/extensions/develop/concepts/permission-warnings)
- Chrome Web Store verified uploads (from May 7, 2025): developers can opt in to require uploads signed with a private key they control by registering an RSA public key in the Developer Dashboard's Package tab. Unsigned uploads are rejected. This protects against a compromised account or publishing workflow — [Chrome blog: Verified uploads](https://developer.chrome.com/blog/verified-uploads-cws)
- Mozilla's add-on review rebuilds extensions from submitted source when code is minified or bundled. "There must be no differences" between rebuilt and submitted code. Build tools "must be open source" and "cannot be web-based" — [Mozilla Extension Workshop: Source code submission](https://extensionworkshop.com/documentation/publish/source-code-submission/)
- Open-source precedents: Gesturefy (GPL-3.0) — [GitHub](https://github.com/Robbendebiene/Gesturefy); Vimium (MIT) — [GitHub](https://github.com/philc/vimium)
- An anecdotal user review of crxMouse says the reviewer left it because it was "fat and freezes whole Chrome when its telemetry tracking is blocked". This is a single review, not systematic evidence — [gHacks: crxMouse](https://www.ghacks.net/?p=144857)
- Mozilla Rally (launched 2021) was an opt-in Firefox add-on for donating browsing data to specific academic studies (Princeton, Stanford):
  - data encrypted before leaving the browser;
  - each research partner saw only its own study's data;
  - data deleted when a study ended;
  - users enrolled in or left studies at will.

  — [Mozilla Hacks: Control your data for good with Rally](https://hacks.mozilla.org/2021/10/control-your-data-for-good-with-rally/); [Duo Decipher](https://duo.com/decipher/mozilla-rally-aims-to-give-control-of-personal-data-back-to-users)
- Skillometers show that a reflective, personal performance display can motivate skill growth — [Autodesk Research: Skillometers](https://www-pt.autodesk.com/research/publications/skillometers)
- Edge's mouse-gesture feature can be centrally controlled via a `MouseGestureEnabled` policy (from search excerpts), a precedent for admin control in managed or lab settings — [NinjaOne](https://www.ninjaone.com/blog/enable-or-disable-mouse-gestures-in-microsoft-edge/)

### Inferences
- **Feature: public repo + "verify this build" page.** PRISM is zero-dependency and needs no build step, so the store package should be byte-comparable to a tagged commit. Publish SHA-256 hashes of each release zip and a 5-step "download the CRX, unzip, diff against tag v1.0.x" guide. This exceeds Mozilla's reproducibility bar with no tooling. **Effort S.**
- **Feature: opt in to CWS verified uploads**, keeping the signing key offline. **Effort S.**
- **Feature: permission explainer screen**, shown in onboarding and the options page "About & privacy" tab. One row per permission: what it allows, why PRISM needs it, what PRISM never does (no network, no analytics, no remote code). Move anything not core (for example, a context-menu or downloads permission for "save image") to `optional_permissions`, requested at the moment of first use. **Effort S–M.**
- **Feature: local-only "Your PRISM week" view.** Show gestures per day, top commands, expert-flick %, and accidental-cancel count, all stored in `chrome.storage.local`. Store no URLs, page titles or selected text; keep only command ID, context type, stroke count, guide-shown flag and duration bucket. Include a "Clear" button and a toggle to stop recording, plus an explicit statement that it never leaves the device. **Effort M.** Doubles as the skillometer from the onboarding section.
- **Feature: opt-in research export.** An "Export my log (JSON/CSV)" button that the user saves and shares manually. No upload code ships, so it stays privacy-first and avoids remote endpoints. Show a preview of exactly what is in the file, an optional participant code, and a study consent note. Rally's model (per-study scope, deletion, revocable enrolment) is the consent template. **Effort S–M.**
- **Feature: optional managed-policy support** (`chrome.storage.managed`) so lab or school admins can preset thresholds or disable gestures. **Effort M.** Low priority; the API was not verified this session.

#### Cross-cutting priority shortlist (inference, all questions)
1. Sensitivity presets + adjustable guide delay + slip tolerance (S) — motor access, cheapest.
2. Alt/modifier + left-drag "trackpad mode" + trigger-button choice (S–M) — biggest new-audience gain.
3. PRISM context-menu submenu (S–M) — click-only alternative, WCAG 2.5.1/2.5.7 spirit.
4. Skippable interactive practice page + cheat sheet (M + S).
5. Latched/sticky guide with click-able plates, plus a keyboard-invoked guide (M + M).
6. Strings to `_locales` + pseudo-locale test (M + S); RTL and mirroring option later.
7. Permission explainer, verified uploads, build-verification page (S each); local stats/skillometer and opt-in export (M).

### Gaps
- Mozilla Rally's current status (believed discontinued) was not confirmed by any source retrieved.
- No precedent found of a gesture extension with a local-only usage dashboard. The closest are Skillometers (research) and OS features like Screen Time (not researched).
- Chrome Web Store-specific "Limited Use" and privacy-practices disclosure requirements were not fetched this session.
- `chrome.storage.managed` was not verified.
