# Software Requirements Specification

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Author** | Manush Patel |
| **Course** | CSE 518 — Foundations of Human-Computer Interaction, Stony Brook University |
| **Instructor** | Prof. Xiaojun Bi |
| **Date** | September 17, 2026 |
| **Version** | 1.0 |

---

## 1. Introduction

### 1.1 Purpose

This document specifies the software requirements for **Prism**, a browser-based gesture interaction system and its accompanying study testbed, developed as a solo one-semester project for CSE 518. It is written for the course instructor, for study personnel, and for the developer, and serves as the baseline against which the Verification Requirements Matrix (VRM) verifies the system.

### 1.2 Scope

Prism is a web application in which a single pointer stroke means different things depending on what lies under the cursor when the stroke begins: the same downward stroke scrolls a page, opens a link in a background tab, saves an image, or defines selected text. Because such context-dependent vocabularies cannot be used from memory alone, Prism pairs them with **feedforward guidance**: when a stroke begins, the interface renders every command still reachable from the current position and prunes those paths live as the stroke advances.

The software to be delivered comprises:

- a **gesture engine** (trigger handling, stroke capture, direction tokenization, per-context trie matching);
- a **feedforward guide renderer**;
- a **study testbed** web page implementing the four conditions of a 2 × 2 within-subjects experiment (vocabulary: fixed/contextual × guidance: absent/present) with trial prompting and full logging;
- a **Chrome extension demonstrator** carrying the technique onto live pages (a demonstrator *and* a publicly distributed build — the research never depends on it).

Out of scope, permanently: mobile and touch platforms (no Chrome extension support on Android; touch has no right-drag idiom), OS-level or system-wide gestures (a web page is sandboxed to its own viewport), and any paid infrastructure.

### 1.3 Definitions and Acronyms

| Term | Definition |
|---|---|
| **Context** | The category of page element under the pointer at stroke start: *page* (body text/background), *link*, *image*, or *selection* (highlighted text). |
| **Direction token** | One symbol of the 4-symbol alphabet U (up), D (down), L (left), R (right), emitted as the stroke advances. |
| **Trie** | A prefix tree storing gesture sequences per context; walking it performs prefix matching, and the current node's remaining branches are exactly the still-reachable commands. |
| **Feedforward** | Guidance shown *before* command commitment: the set of commands still reachable from the current partial stroke, with the remaining path to each. |
| **Dwell** | Holding the pointer still (movement below a small threshold) for a set duration while the secondary button is held, whether or not capture has armed; used to trigger the guide (FR-10). |
| **Fixed vocabulary** | Study condition in which each stroke has one meaning everywhere on the page, regardless of context. |
| **Contextual vocabulary** | Study condition in which stroke meaning is resolved from the context at stroke start. |
| **Condition** | One cell of the 2 × 2 design: {fixed, contextual} × {guide absent, guide present}. |
| **Trial** | One prompted command: the testbed names a target command; the participant attempts it with a gesture. |
| **SRS** | Software Requirements Specification (this document). |
| **VRM** | Verification Requirements Matrix. |
| **NASA-TLX** | NASA Task Load Index, a six-scale subjective workload instrument; RTLX is its unweighted (raw) scoring. |
| **SUS** | System Usability Scale, a ten-item usability questionnaire scored 0–100. |
| **WCAG** | Web Content Accessibility Guidelines. |
| **MV3** | Chrome extension Manifest Version 3. |
| **AC** | Acceptance criterion. |

### 1.4 References

1. Project proposal: *Prism: Context-Aware Gesture Shortcuts*, M. Patel, CSE 518, 2026 (PrismProposal.pdf).
2. Project handoff document: PRISM-HANDOFF.md, 2026.
3. Bau, O. & Mackay, W. E. *OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets.* UIST '08, Proc. 21st Annual ACM Symposium on User Interface Software and Technology, Monterey, CA, USA, 2008, pp. 37–46.
4. Kurtenbach, G. & Buxton, W. *The Limits of Expert Performance Using Hierarchic Marking Menus.* INTERCHI 1993, pp. 482–487.
5. Wobbrock, J. O., Wilson, A. D., & Li, Y. *Gestures without Libraries, Toolkits or Training: A $1 Recognizer for User Interface Prototypes.* UIST 2007, pp. 159–168.
6. ISO/IEC/IEEE 29148:2018, *Systems and software engineering — Life cycle processes — Requirements engineering* (structural template for this SRS).
7. WCAG 2.2, W3C Recommendation, 2023.
8. Working prototype — contextual vocabularies (core mechanic): https://claude.ai/code/artifact/1af89893-6d13-4fc5-a641-f87b39fbc6a2
9. Working prototype — OctoPocus-style guidance, three guidance levels: https://claude.ai/code/artifact/21d97f6a-c19b-46c9-88ca-78276113d0e3

---

## 2. Overall Description

### 2.1 Product Perspective

Prism is a new, self-contained system, not a component of an existing product. It consists of a client-side web application (the testbed) with no server-side logic: all computation — capture, tokenization, trie matching, guide rendering, logging — runs in the browser. Static hosting (free tier) suffices. The optional extension demonstrator repackages the same engine as an MV3 Chrome extension.

The research contribution is the empirical test of an interaction effect — that feedforward guidance is not merely helpful but *enabling* for context-dependent vocabularies — so the testbed, not the extension, is the critical artifact. Related systems (Gesturefy, crxMouse) execute gestures "blind" with at most the currently matched command name; no browser extension previews branching alternatives or swaps vocabularies by cursor context.

### 2.2 User Classes and Characteristics

| User class | Characteristics | Interaction |
|---|---|---|
| **General web users** (primary; represented in the study by ~16 recruited participants) | Broad population of laptop browser users; ordinary web literacy; no gesture-interface experience assumed; mix of mouse and trackpad users; no accessibility exclusions beyond ability to operate a pointer | Perform gestures on testbed content; read the feedforward guide; complete prompted trials and questionnaires |
| **Experimenter** (the author) | Expert user; configures and administers sessions | Selects condition and ordering, monitors trials, exports logs |
| **Course reviewers** (instructor/TAs) | Evaluate the project; may try the demo briefly | Use the testbed or extension demonstrator hands-on |

### 2.3 Operating Environment

- **Devices:** laptop and desktop computers with a mouse or precision trackpad. Mobile and touch devices are explicitly out of scope (§1.2).
- **Browsers:** current stable Chrome, Edge, and Firefox on Windows 11 and macOS. The controlled study runs on Chrome.
- **Display:** viewport of at least 1280 × 720 CSS pixels.
- **Hosting:** static file hosting over HTTPS (free tier); the testbed also runs from local files during development.
- **Extension demonstrator:** Chrome desktop only, MV3.

### 2.4 Design and Implementation Constraints

1. **Direction-trie recognition, not template matching.** Gestures are 4-symbol direction sequences matched in a per-context trie. Template matchers such as $1 require the complete stroke (resampling, rotation by indicative angle, scaling, translation) and therefore cannot drive live guidance; this decision is fixed.
2. **Trigger must work on a trackpad.** Right-drag is the default trigger, but it is a mouse idiom; the trigger choice (right-drag vs. Alt+drag vs. long-press-then-drag) is piloted in Phase 1 before recognition code is written. Requirements below name right-drag; if the pilot selects a different trigger, FR-01/FR-02 are amended by the same thresholds.
3. **Real right-clicks must survive.** The native context menu is suppressed only when the pointer has actually moved (≥ 10 px) before release.
4. **Fixed study vocabulary.** The study uses controlled, pre-defined vocabularies; user-defined gestures appear only in the extension demonstrator.
5. **Client-side only; free-tier infrastructure; no build-step dependencies for the testbed** (vanilla JavaScript modules).
6. **Single-session study design** (~35 minutes, N = 16, within-subjects); no retention arc.
7. **Solo developer, one semester** (September 17 – December 4, 2026).

### 2.5 Assumptions and Dependencies

All assumptions made where the project description leaves something unsettled are listed here:

- **A-1.** The Phase 1 trigger pilot confirms a workable trigger; thresholds (10 px context-menu threshold, 34 px token displacement, 250 ms dwell) are starting values and may be tuned during the pilot without changing requirement structure.
- **A-2.** The "define" command opens a dictionary lookup for the selected text in a new browser tab (no third-party API dependency); "search this" opens the default search engine similarly.
- **A-3.** Browser-privileged commands that a web page cannot perform on itself (close tab, new tab, bookmark, save image without dialog) are *simulated* in the testbed with an equivalent, observable in-page effect, and performed natively only in the extension demonstrator. Simulation preserves the study's validity because the measured behavior is command *selection*, not command *effect*.
- **A-4.** In the fixed-vocabulary condition, the page-context vocabulary (§3.2, first column) applies uniformly everywhere on the page.
- **A-5.** Participants are recruited from the campus population; the course does not require formal IRB review for classroom studies, only informed consent. If IRB review turns out to be required, the consent flow of NFR-07 is extended accordingly.
- **A-6.** NASA-TLX is administered in its unweighted RTLX form inside the testbed; SUS is administered once at session end.
- **A-7.** Context precedence when categories overlap at stroke start is: selection > image > link > page.
- **A-8.** Browsers in scope deliver `PointerEvent.getCoalescedEvents()`; where a browser does not, raw pointer events are used and the limitation is logged.
- **A-9.** The OctoPocus citation was re-verified in Phase 1, ahead of the final write-up relying on it (handoff §7.1); the verified citation is recorded in `docs/memos/prior-art.md` §2.1 and carried in §1.4 reference 3. Prior-art search for existing contextual-vocabulary-switching extensions completes in Phase 1 (handoff §7.2). Neither affects the requirements below.
- **A-10.** The extension demonstrator cannot act on browser-privileged pages (`chrome://` URLs, the Chrome Web Store, the new tab page). This is a stated known limitation of all Chrome extensions, not a defect, and is declared in the write-up before a reviewer can raise it. FR-21's verification runs on ordinary live pages.

---

## 3. Functional Requirements

Each requirement is atomic, testable, and stated in "The system shall…" form, with priority (Must/Should/Could), rationale, and a binary acceptance criterion (AC).

### 3.1 Feature Group: Gesture Trigger and Stroke Capture

| ID | Requirement | Priority | Rationale | Acceptance criterion (binary) |
|---|---|---|---|---|
| FR-01 | The system shall begin gesture capture when the secondary (right) pointer button is pressed and the pointer then moves more than 10 px before release. | Must | Right-drag is the trigger idiom; the 10 px threshold separates gestures from clicks. | A scripted right-button drag of 30 px puts the engine in the capturing state (state exposed in the log); a 5 px drag does not. |
| FR-02 | The system shall allow the native context menu to open when the pointer moves 10 px or less between secondary-button press and release, and shall suppress it otherwise. | Must | Users still need real right-clicks; blanket suppression is hostile. | A right-click with ≤ 10 px movement opens the browser context menu; a 30 px right-drag does not. |
| FR-03 | The system shall record every coalesced pointer sample of an active stroke by reading `PointerEvent.getCoalescedEvents()` on each pointer event. | Must | Pointer events are throttled to display refresh; fast strokes skip segments without coalesced capture. | For a scripted stroke, the number of logged path points equals the total count of coalesced events reported by the browser for that stroke. |
| FR-04 | The system shall emit a direction token when pointer displacement from the last anchor point exceeds 34 px, snapping the token to the nearest of the four directions U, D, L, R, and shall not emit a token equal to the immediately preceding token. | Must | Direction segmentation converts raw paths into trie symbols; duplicate suppression keeps sequences canonical. | A scripted 100 px downward then 100 px rightward stroke yields exactly the sequence D, R; a wavering 200 px downward stroke yields exactly D. |
| FR-05 | The system shall execute no command and shall end capture (dismissing any visible guide) when the pointer is released on a token sequence that matches no command in the active context. | Must | Unmatched strokes must be safe to abandon; accidental commands destroy trust. | Releasing after the sequence R, L (mapped to nothing) in page context executes no command and returns the engine to idle, as shown in the log. |

### 3.2 Feature Group: Context Resolution and Command Vocabulary

The study vocabulary (16 commands over 4 contexts):

| Stroke | Page | Link | Image | Selection |
|---|---|---|---|---|
| D | Scroll to bottom | Open in background tab | Save image | Define |
| U | Scroll to top | Open in new window | Open image in tab | Search this |
| L | Back | Copy link | Copy image | Copy |
| R | Forward | Bookmark link | — | — |
| D, R | Close tab | — | — | — |
| U, R | New tab | — | — | — |

| ID | Requirement | Priority | Rationale | Acceptance criterion (binary) |
|---|---|---|---|---|
| FR-06 | The system shall resolve the active context at secondary-button press by walking up the DOM from the event target to the nearest context marker, classifying the origin as exactly one of selection, image, link, or page, applying the precedence selection > image > link > page. | Must | Context is fixed at stroke start by design; precedence makes overlapping targets (e.g., a selected link) unambiguous. | Pressing on a linked image resolves to image; pressing on selected text inside a link resolves to selection; each resolution appears in the log. |
| FR-07 | The system shall store the gesture-to-command mapping for each context in a separate trie and shall match token sequences only against the trie of the active context. | Must | Per-context tries are the mechanism that makes branching display exact and vocabularies independent. | The sequence D executes "scroll to bottom" when started on body text and "open in background tab" when started on a link, in the same session. |
| FR-08 | The system shall implement all 16 commands of the study vocabulary table above, each bound to the listed stroke in the listed context. | Must | This is the studied vocabulary; every cell must exist for the 2 × 2 conditions to be comparable. | Each of the 16 stroke × context cells, executed once in the testbed, produces its listed command's observable effect (native or simulated per A-3); 16 of 16 pass. |
| FR-09 | The system shall execute the matched command upon release of the secondary button when the accumulated token sequence matches a complete gesture in the active context. | Must | Commit-on-release lets users abort mid-stroke and is required for the guide to be previewing, not reacting. | With D drawn on a link and the button released, "open in background tab" (simulated) executes; with the button still held, it does not. |

### 3.3 Feature Group: Feedforward Guidance

| ID | Requirement | Priority | Rationale | Acceptance criterion (binary) |
|---|---|---|---|---|
| FR-10 | The system shall display the feedforward guide when, at any point from the secondary-button press onward — whether or not capture has armed — the pointer moves less than 5 px for 250 ms (dwell), and not before. | Must | Dwell-triggered guidance keeps expert strokes unencumbered while giving hesitant users help exactly when they hesitate; and because press-and-wait is the natural instinct, arming the dwell only after capture (FR-01) would hide the guide from exactly the hesitant user it exists for — a participant in a guided condition who never discovers the guide is functionally unguided while counted as guided, attenuating the interaction effect the study exists to measure. | Holding still for 300 ms after the secondary-button press without ever crossing the FR-01 10 px arm gate shows the guide, as does holding still for 300 ms after capture has armed; a stroke completed in under 250 ms never shows it. |
| FR-11 | The system shall render, whenever the guide is visible, every command reachable from the current trie node in the active context, each with its remaining direction path and its command label. | Must | Rendering the *exact* remaining branch set is the enabling mechanism of the whole design. | With the guide open at stroke start on a link, exactly the 4 link commands are displayed with paths D, U, L, R; no page/image/selection commands appear. |
| FR-12 | The system shall update the visible guide on every emitted token by removing commands no longer reachable and shortening the displayed remaining paths of those that are. | Must | Live pruning is what makes the guide a mid-stroke preview rather than a static cheat sheet. | With the guide open in page context, after the token D is emitted exactly two entries remain ("Scroll to bottom" complete, "Close tab" via R); the other four have been removed. |
| FR-13 | The system shall provide a guidance-off mode in which the guide never renders while stroke capture, tokenization, matching, and execution remain fully functional. | Must | The study's guide-absent conditions require recognition without feedforward. | In guidance-off mode, a 10 s dwell during capture renders no guide, and the D gesture still executes its command. |
| FR-24 | The system shall reset the matched prefix to the root of the active context's trie — discarding the tokens emitted so far in that stroke — when the pointer returns within 10 px of the press origin, and shall, wherever the active condition permits the guide (FR-13), re-render the guide with the full reachable set for the active context. | Should | Returning to where the stroke started is the natural way to take a half-drawn gesture back, and in trie terms it is simply walking to the root rather than a special case. Without it, backtracking merely emits an opposite token, leaving garbage accumulated in the sequence and the guide pruned towards empty, so the only recovery is to release and start the gesture again. The 10 px radius is deliberately FR-01's existing gate rather than a new constant: inside it the system already treats the pointer as not having moved, and since a token needs 34 px, a legitimate stroke returning within 10 px of its own origin is not a realistic accident. | With the guide open in page context and the token D emitted (2 entries remaining per FR-12), returning the pointer within 10 px of the press origin leaves the logged token sequence empty and the guide showing all 6 page commands again; releasing at that point executes no command. |

**Note — FR-10's dwell and FR-02's context menu (amendment, 2026-09-19).** FR-10's dwell timer starts at the secondary-button press, not at the FR-01 capture arm, so a press held still for 250 ms blooms the guide before any movement. **FR-02 is unchanged and still governs the release:** a release with 10 px or less of movement opens the native context menu *even if the guide bloomed during the hold*. Suppressing the menu once the guide has bloomed was considered and **rejected** — it would widen the measured 10–34 px dead band into "any press held a quarter-second also loses its menu", and silently eating right-clicks is a defect where a brief guide flash before the menu is only a cosmetic oddity. The guide and the menu are separated by duration, not by suppression: a press released in under 250 ms gives the menu and no guide; a press held longer gives the guide and still the menu on a ≤ 10 px release.

### 3.4 Feature Group: Study Testbed

| ID | Requirement | Priority | Rationale | Acceptance criterion (binary) |
|---|---|---|---|---|
| FR-14 | The system shall provide a testbed page containing at least 5 link targets, at least 5 image targets, at least 5 selectable-text passages, and body-text regions, all marked with machine-readable context markers. | Must | Every study condition needs enough targets of every context type for repeated trials. | A DOM query on the testbed counts ≥ 5 elements per marker type; body-text regions present. |
| FR-15 | The system shall let the experimenter select any of the four study conditions (fixed/contextual × guide absent/present), applying the selected condition to all subsequent trials until changed. | Must | The 2 × 2 design is the experiment; conditions must be switchable within one session. | Selecting each of the four conditions in turn changes engine behavior accordingly (verified via FR-13 behavior and FR-07/A-4 vocabulary behavior) without reloading the page. |
| FR-16 | The system shall present trials by displaying one prompted command at a time (command name and target context), advancing to the next trial when the participant either executes any complete gesture or abandons the stroke. | Must | Prompted selection is the measured task; ill-defined trial boundaries would corrupt every dependent variable. | Running a 10-trial block presents exactly 10 prompts, each advancing on gesture completion or abandonment, as shown in the log. |
| FR-17 | The system shall record for every trial: participant ID, condition, trial number, trial phase (practice or test), prompted command, resolved context, emitted token sequence, executed command (or none), correctness, raw stroke path, timestamps for capture start, guide onset (if any), and button release, and — where a guide appeared — the guide trigger, which of the two dwells raised it: a press-held dwell before capture armed, or a dwell during active capture. | Must | These fields are the study's dependent measures (accuracy, selection time, error rate) and its audit trail; because practice trials are run and excluded from analysis (protocol §6.3), the phase must be distinguishable within a single logged record rather than requiring a second, non-logging code path; and because FR-10's dwell now runs from the press, two different events raise the guide and they mean opposite things about the participant — asking before attempting anything versus getting stuck part-way through a stroke — which is exactly the distinction the claim that feedforward is enabling rather than a training wheel is read off, and it is unrecoverable once the sessions have run. | After a 10-trial block, the log contains 10 records each with all 12 always-populated fields non-empty out of the 14 atomic values recorded (guide onset and guide trigger, the two conditional values, empty only where no guide appeared — in guide-absent conditions or on unguided strokes — and empty together, never one without the other). |
| FR-18 | The system shall present the six NASA-TLX (RTLX) rating scales after each completed condition block and record the six responses with the participant ID, the condition, and the run ordinal (1 for that condition's first block in the session, incrementing on each repeat). | Should | Perceived workload is one of the four study measures; in-testbed capture avoids transcription errors; and because UC-05 permits a block to be repeated after an interruption, without a run ordinal two records for the same participant and condition are indistinguishable. | Completing a condition block displays 6 scales; submitting stores 6 values tagged with participant, condition, and run ordinal, reading 1 for that condition's first block; repeating the same condition's block stores a second record reading 2. |
| FR-19 | The system shall export, on experimenter command, the complete session data (all trial records and questionnaire responses) as a single JSON file downloaded to the local machine. | Must | Analysis happens offline; data must leave the browser only by explicit local export. | Pressing Export downloads one JSON file that parses without error and contains every trial and questionnaire record of the session. |
| FR-20 | The system shall accept a condition-ordering index (1–4) per participant and administer the four condition blocks in the Latin-square order given by that index. | Should | Counterbalancing order effects is standard for within-subjects designs. | Entering each index 1–4 yields four distinct block orders matching a 4 × 4 Latin square. |

### 3.5 Feature Group: Extension Demonstrator (post-study; demonstrator *and* publicly distributed build)

The extension is both the demonstrator by which FR-21…FR-23 are verified **and** a publicly distributed build: it is packaged and submitted to the Chrome Web Store, not only loaded unpacked by the author, and its release is carried as a Phase 6 work item in `PLAN.md` rather than as a requirement. **The published build differs from the verified build in metadata only** — icons, description, and version 1.0.0 — and in no behaviour, so the browser verification of 2026-09-22 (`VERIFICATION-EXT.md` §4.4) describes exactly what ships. The research itself still does not depend on it: the study runs entirely in the testbed.

| ID | Requirement | Priority | Rationale | Acceptance criterion (binary) |
|---|---|---|---|---|
| FR-21 | The system shall provide a Chrome MV3 extension that applies the contextual vocabulary and feedforward guide on live web pages. | Should | The demo carries the technique into real browsing; the research never depends on it. | On a live article page with the extension installed, the D gesture on a link opens it in a background tab and the guide renders per FR-11. |
| FR-22 | The system shall let an extension user record a custom direction sequence and bind it to a command from a fixed command list, persisting the binding locally across browser restarts. | Should | User-defined gestures are the natural extension feature; excluded from the study to keep vocabularies controlled. | A recorded U, L gesture bound to "scroll to top" persists after browser restart and executes. |
| FR-23 | The system shall warn the user, at gesture-creation time, when the new token sequence equals, prefixes, or extends an existing sequence in the same context, and shall require explicit confirmation to save it. | Should | Collisions silently shadow existing gestures; detection at creation is cheap in a trie. | Attempting to bind D in a context where D exists triggers the warning; saving requires a confirmation action. |

**Note — the extension is distributed, and FR-21…FR-23 are `Should` (amendment, 2026-09-22, student-approved).** This feature group was scoped as demonstration-only, loaded unpacked and never distributed. That is no longer the intent — a developer account has been purchased and the build is going to the Chrome Web Store — so the scoping sentence above is reworded and the group's heading with it. Two things follow, and nothing else in this document changes. **First, FR-21, FR-22 and FR-23 move from `Could` to `Should`.** The project now depends on them, and all three were verified **passed** in a real browser on 2026-09-22 (`VERIFICATION-EXT.md` §4.4), so raising the priority closes nothing that was open and reopens nothing that was closed; it makes the priority honest rather than aspirational. Their requirement text, rationale and acceptance criteria are untouched. **Second, distribution is carried by `PLAN.md` Phase 6 as a work item, not by a requirement: no FR and no NFR is added here.** A requirement reading "shall be published on the Chrome Web Store" could be closed only by **Google's** approval, on Google's queue — this extension's content script matches `http://*/*`, and broad host access puts the item into in-depth review, which is measured in days and runs to weeks, with a rejection restarting the clock. This project has already paid once for an acceptance criterion whose evidence it could not produce: NFR-08 had to be narrowed on 2026-09-21 when six of its twelve cells proved permanently unreachable for want of a Mac. PLAN's milestone is therefore **submission**, which the project can evidence on the day it happens, not **approval**, which it cannot. **`VRM.md` is unchanged and stays at 34 rows** — it records verification status and evidence, not priority, and these three rows keep the status and evidence they already had.

---

## 4. Non-Functional Requirements

Every NFR carries a numeric target.

| ID | Category | Requirement | Priority | Rationale | Acceptance criterion (binary) |
|---|---|---|---|---|---|
| NFR-01 | Performance | The system shall update the visible feedforward guide within 50 ms of each direction-token emission. | Must | Pruning must read as instantaneous or the guide lags the stroke it explains. | Instrumented timestamps over 100 scripted token emissions show 95th-percentile token-to-render latency ≤ 50 ms. |
| NFR-02 | Performance | The system shall execute the matched command within 100 ms of secondary-button release, and per-pointer-event processing shall average ≤ 8 ms over any stroke. | Must | Release-to-effect latency is the perceived responsiveness of the whole technique; per-event cost bounds guarantee no frame starvation during capture. | Instrumented logs over 50 scripted gestures show release-to-execution ≤ 100 ms in all cases and mean per-event processing ≤ 8 ms. |
| NFR-03 | Usability — effectiveness | The system shall enable novice participants in the contextual-vocabulary-with-guide condition to reach a mean command accuracy of at least 80% within a single session after a familiarization of at most 5 minutes. | Must | The design claim is that guidance makes contextual vocabularies usable; 80% first-session accuracy operationalizes "usable." | Study data (N = 16): mean accuracy across participants in the contextual+guide condition ≥ 80%. |
| NFR-04 | Usability — efficiency | The system shall enable a mean command selection time of at most 4 seconds per prompted trial in the guided conditions during each participant's final trial block. | Must | Feedforward must not price the technique out of practical use. | Study data: mean selection time in guided conditions, final block, ≤ 4.0 s. |
| NFR-05 | Usability — satisfaction & workload | The system shall achieve a mean SUS score of at least 68 across participants, and a mean NASA-RTLX score of at most 50/100 in the contextual-vocabulary-with-guide condition. | Should | 68 is the published SUS average (usable-or-better); RTLX ≤ 50 bounds workload of the flagship condition. | Questionnaire data: SUS mean ≥ 68 and RTLX mean (contextual+guide) ≤ 50. |
| NFR-06 | Accessibility | The system's testbed and experimenter UI (all interface elements other than the gesture technique under study) shall conform to WCAG 2.2 AA: text contrast ≥ 4.5:1, non-text contrast ≥ 3:1, visible focus indicators on all controls, and all experimenter controls operable by keyboard alone; guide-overlay text shall also meet ≥ 4.5:1 contrast. | Must | Study and demo interfaces must not exclude users on accessibility grounds; the gesture technique itself is the studied variable and is exercised only under informed consent. | An axe-core (or equivalent) scan reports zero AA contrast/focus violations on testbed and experimenter UI, and every experimenter control is reachable and operable via keyboard in a manual pass. |
| NFR-07 | Security & privacy | The system shall transmit no study data over the network: 100% of trial and questionnaire records shall remain in the browser until exported locally by FR-19, logs shall contain no personal data beyond an opaque participant ID, and each session shall begin with a consent screen requiring explicit affirmative action. | Must | Participant data protection; local-only logging also removes any server dependency. | With DevTools network capture running through a full session, zero requests contain study data; the exported JSON contains no name/email/IP fields; the session cannot start before consent is confirmed. |
| NFR-08 | Compatibility | The system's testbed shall pass its full functional acceptance suite — every testbed requirement, i.e. FR-01…FR-20 **and FR-24** (21 checks); FR-21…FR-23 are the extension demonstrator of §3.5, are not testbed behaviour, and are deliberately excluded, being verified in Phase 6 — on current stable Chrome, Edge, and Firefox on **Windows 11 only** (narrowed from Windows 11 *and* macOS, amendment 2026-09-21), at viewports ≥ 1280 × 720, using both a mouse and a precision trackpad. **The cost of that narrowing, stated in the requirement because it changes what the requirement can prove: macOS is untested, so WebKit/Safari is untested entirely, and because Chrome and Edge are both Blink, the three remaining browsers cover two engines — Blink and Gecko — not three. WebKit is reachable only on macOS/Safari, so it cannot be recovered on Windows by any browser choice.** | Must | The technique must not be an artifact of one browser's event model; the study itself runs on Chrome. **After the narrowing this evidences two engines, not three, and one OS — a weaker version of the same argument, kept deliberately rather than left permanently unpassable (see note).** | The 21-item acceptance checklist (FR-01…FR-20 and FR-24) passes 100% in each of the 3 Windows 11 browsers, once with mouse and once with trackpad — **6 cells, 126 checks**; no check may be recorded as passing on any combination that was not executed. |
| NFR-09 | Maintainability | The system's tokenizer and trie engine shall be covered by automated unit tests achieving ≥ 90% statement coverage, and the testbed shall run with zero runtime dependencies (vanilla JavaScript modules, no build step). | Should | A solo project survives on testability of its core; zero dependencies keeps free-tier hosting and grading friction-free. | Coverage report shows ≥ 90% statement coverage for tokenizer + trie modules; the testbed loads and passes FR-08's AC when served as static files with an empty node_modules. |
| NFR-10 | Reliability | The system shall resolve identical token sequences in identical contexts to identical commands in 100% of cases, and 100% of completed trials shall produce complete log records per FR-17. | Must | Deterministic recognition is what "exact, not approximate" branching means; missing log rows silently bias study results. | A scripted replay of 200 recognitions shows zero divergent outcomes; a full pilot session shows zero incomplete trial records. |

**Note — NFR-08's suite and FR-24 (amendment, 2026-09-19).** NFR-08 was written when FR-20 was the last functional requirement, so "FR-01…FR-20" then meant "all of the testbed". FR-24 (return-to-origin cancel) was added afterwards and is testbed behaviour on the same trigger path as FR-01/FR-02, whose event model is exactly what this requirement exists to test across browsers; leaving the range at FR-20 would have shipped the cancel untested everywhere but Chrome/Windows. The suite is therefore **FR-01…FR-20 and FR-24 — 21 checks per combination, 252 in all.** **FR-21…FR-23 remain deliberately outside it:** they are the §3.5 extension demonstrator, they run in a Chrome MV3 extension rather than in the testbed, and they are verified in Phase 6 by Demonstration, so a cross-browser testbed matrix cannot execute them. This amendment adds no requirement and no VRM row; only NFR-08's own text, acceptance criterion and VRM row change.

**Note — NFR-08 narrowed to Windows 11, and what that costs (amendment, 2026-09-21, student-approved).** NFR-08 required 3 browsers × 2 OS × 2 input devices = 12 cells, 252 checks. **It is now 3 browsers × Windows 11 × 2 input devices = 6 cells, 126 checks.** The 21-item checklist itself is unchanged (FR-01…FR-20 and FR-24).

- **Why it was cut.** There is no macOS hardware available to this project — no Mac, no VM, no remote or hosted macOS runner (`docs/pipeline/COMPATIBILITY-P4.md` §3.1). Six of the twelve cells were therefore permanently BLOCKED rather than merely outstanding, and a Must-priority requirement that can never be executed blocks PLAN's study-readiness gate indefinitely. The choice was between an unmet requirement and an honestly smaller one; the smaller one was taken **on the condition that the loss is stated, not buried.**
- **What is lost — the engine count, which is the real cost.** Chrome and Edge are both **Blink**. The three Windows browsers therefore cover **two engines: Blink (Chrome, Edge) and Gecko (Firefox)**. **WebKit is lost entirely**, and WebKit ships only on macOS/iOS Safari, so no Windows browser can stand in for it. NFR-08 exists to show that the technique is not an artifact of one browser's event model; two engines on one OS is a materially weaker version of that argument than three engines on two. Also untested, and specific to macOS: when the platform raises the native context menu relative to the press (Windows raises it late; macOS conventionally raises it on press), which is exactly the assumption FR-02's suppression design rests on, and the platform's trackpad secondary-click gestures (two-finger tap, ctrl-click). If either behaves differently on macOS, the **trigger** fails, not the guidance.
- **This is a declared limitation, not an oversight.** It must appear as such in the write-up: PRISM's cross-browser evidence is Windows 11 / Blink + Gecko, and Safari/WebKit and macOS were never tested because the project had no macOS machine.
- **What it does and does not affect.** §2.3 already scopes the **controlled study to Chrome**, so no participant will ever use an untested browser: the cut does not weaken the **internal validity** of the study, and it is a **generalisability** limit. Be precise about how far that reassurance goes — it is not a clean bill of health. §2.3 still lists macOS in the *operating environment*, so the product's claimed environment now exceeds its tested environment; the report may not claim the technique works on macOS or in Safari, and any statement about "browsers" generally must be narrowed to the configurations actually executed.
- **Nothing is marked passing by this amendment.** As of 2026-09-21, **0 of the 6 remaining cells have been executed and 0 pass**; they await an operator (Firefox is not yet installed on the machine). Narrowing the scope reduces the work outstanding; it does not complete any of it.
- **To complete the original 12**, a future reader needs a macOS machine and must run Chrome, Firefox and Edge on it, mouse and trackpad — and, to answer WebKit at all, add Safari, which is not in the 3-browser grid because Safari does not exist on Windows (`COMPATIBILITY-P4.md` §3.2) and would itself require a further amendment.

This amendment adds no requirement and no VRM row; only NFR-08's own text, acceptance criterion and VRM row change. §2.3's operating-environment list is left as written and is now a claim wider than the tested scope, which is the point of the paragraph above.

---

## 5. External Interface Requirements

### 5.1 User Interfaces

- **Testbed page:** realistic mixed content (text passages, links, images) with visible experimenter panel (condition selector, participant ID, ordering index, trial controls, export button). All controls meet NFR-06.
- **Feedforward guide overlay:** rendered at the stroke origin; shows each reachable command's remaining direction path and label; visually distinguishes the active (partially matched) path; disappears on release or abandonment.
- **Trial prompt banner:** fixed-position display of the current prompted command and target context.
- **Questionnaire screens:** NASA-TLX scales per block (FR-18); SUS at session end (NFR-05); consent screen at session start (NFR-07).
- **Extension demonstrator UI (Should):** browser-action popup with enable/disable toggle and gesture recorder (FR-22, FR-23).

### 5.2 Software Interfaces — Browser APIs

| API | Use |
|---|---|
| Pointer Events (`pointerdown/move/up`, `getCoalescedEvents`, `setPointerCapture`) | Trigger detection and full-rate stroke capture (FR-01, FR-03) |
| `contextmenu` event | Conditional suppression for right-drag (FR-02) |
| Selection API (`window.getSelection`) | Selection-context resolution (FR-06) |
| Clipboard API (`navigator.clipboard.writeText`) | Copy link / copy text commands (FR-08) |
| History API / `window.open` / `scrollTo` | Navigation and scroll commands, and in-testbed simulations per A-3 (FR-08) |
| Blob + anchor download | Local JSON export (FR-19) |
| `chrome.*` extension APIs — `tabs`, `windows`, `bookmarks`, `downloads`, `storage`, `scripting` (MV3) | Native command effects and persistence in the extension demonstrator only (FR-21, FR-22) |

### 5.3 Hardware Interfaces

Standard pointing devices only (mouse, precision trackpad) via the browser's pointer-event abstraction. No external hardware.

### 5.4 Communications Interfaces / Third-Party Services

- **Static HTTPS hosting** (free tier) for the testbed; no backend, no database, no analytics, no third-party scripts.
- **No third-party APIs.** Dictionary "define" and "search this" open public web pages in a new tab (A-2); no keys, no quotas.

---

## 6. Use Cases

### UC-01 — Execute a contextual gesture with guidance (novice)

| | |
|---|---|
| **Actor** | General web user (study participant) |
| **Precondition** | Testbed loaded; condition = contextual + guide; engine idle |
| **Main flow** | 1. User presses the right button on a link and drags 15 px. 2. Engine resolves context = link and begins capture (FR-01, FR-06). 3. User hesitates; after 250 ms the guide renders all four link commands with paths (FR-10, FR-11). 4. User strokes down; token D emits; guide prunes to the matched command (FR-04, FR-12). 5. User releases; "open in background tab" executes (FR-09, FR-08). |
| **Alternate flows** | 3a. User never hesitates → guide never appears; flow continues at 4 (FR-10). 5a. Sequence matches nothing → no command, capture ends (FR-05). |
| **Postcondition** | Command effect observable; trial record written (FR-17) |
| **FRs exercised** | FR-01, FR-04, FR-05, FR-06, FR-08, FR-09, FR-10, FR-11, FR-12, FR-17 |

### UC-02 — Expert stroke without guidance

| | |
|---|---|
| **Actor** | General web user (experienced) |
| **Precondition** | Any condition with capture active; user knows the stroke |
| **Main flow** | 1. User right-drags D, R on body text in one fluid motion (< 250 ms). 2. Tokens D then R emit (FR-04). 3. User releases; "close tab" (simulated) executes (FR-09). Guide never rendered (FR-10). |
| **Alternate flows** | 2a. Stroke wavers but stays within snap tolerance → same token sequence (FR-04). |
| **Postcondition** | Command executed with no guide shown; log records guide onset = none (FR-17) |
| **FRs exercised** | FR-01, FR-04, FR-06, FR-08, FR-09, FR-10 (negative), FR-17 |

### UC-03 — Ordinary right-click still works

| | |
|---|---|
| **Actor** | General web user |
| **Precondition** | Testbed loaded, any condition |
| **Main flow** | 1. User right-clicks a link without dragging (movement ≤ 10 px). 2. System does not enter capture (FR-01) and lets the native context menu open (FR-02). |
| **Alternate flows** | 1a. Movement exceeds 10 px before release → menu suppressed, capture begins (FR-01, FR-02). |
| **Postcondition** | Native context menu visible; no gesture state entered |
| **FRs exercised** | FR-01, FR-02 |

### UC-04 — Participant completes a condition block

| | |
|---|---|
| **Actor** | General web user (participant); Experimenter (secondary) |
| **Precondition** | Consent given (NFR-07); participant ID and ordering index entered (FR-20); condition selected (FR-15) |
| **Main flow** | 1. Testbed presents trial 1's prompted command (FR-16). 2. Participant attempts the gesture; trial advances on completion or abandonment (FR-16). 3. Each trial is logged in full (FR-17). 4. After the block, NASA-TLX scales appear and responses are stored (FR-18). |
| **Alternate flows** | 2a. Wrong command executed → logged as incorrect, block continues (FR-17). 4a. Guide-absent block → identical flow with guide disabled (FR-13). |
| **Postcondition** | Block's trials and TLX responses stored locally |
| **FRs exercised** | FR-13, FR-15, FR-16, FR-17, FR-18, FR-20 |

### UC-05 — Experimenter runs and exports a session

| | |
|---|---|
| **Actor** | Experimenter |
| **Precondition** | Testbed open on the study machine (Chrome) |
| **Main flow** | 1. Experimenter enters participant ID and ordering index (FR-20). 2. Participant proceeds through all four blocks (UC-04) in Latin-square order. 3. SUS form completes the session (NFR-05). 4. Experimenter presses Export; one JSON file downloads containing all records (FR-19). |
| **Alternate flows** | 2a. A block must be repeated (e.g., interruption) → experimenter reselects the condition (FR-15); both runs remain in the log with trial numbering intact (FR-17). |
| **Postcondition** | Complete session data on local disk; nothing transmitted (NFR-07) |
| **FRs exercised** | FR-15, FR-16, FR-17, FR-18, FR-19, FR-20 |

### UC-06 — Define a custom gesture in the extension (demonstrator)

| | |
|---|---|
| **Actor** | General web user (extension user) |
| **Precondition** | Extension installed and enabled (FR-21) |
| **Main flow** | 1. User opens the gesture recorder from the popup. 2. User draws U, L; the recorded sequence is shown. 3. User binds it to "scroll to top" (FR-22). 4. System checks the active context's trie for equal/prefix/extension collisions; none found; binding saves and persists (FR-22, FR-23). |
| **Alternate flows** | 4a. Collision detected → warning shown; user must explicitly confirm or cancel (FR-23). |
| **Postcondition** | Custom gesture active on live pages and persistent across restarts |
| **FRs exercised** | FR-21, FR-22, FR-23 |

---

*End of SRS v1.0 — 24 functional requirements (FR-01…FR-24), 10 non-functional requirements (NFR-01…NFR-10). Every requirement above appears exactly once in the VRM and is scheduled for verification in the project plan.*
