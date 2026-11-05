# Research-grounded feature ideas for PRISM (gesture shortcuts, marking menus, feedforward)

Scope note: PRISM = right-button drag, 4 directions (U/D/L/R), sequences up to 2 tokens, context = page/link/image/selection at press time, 16 commands, guide after 250 ms dwell, 10 px arm, 34 px per token. Repo check (docs/pipeline/DECISIONS.md, src/testbed/guide.js): PRISM **already has** return-to-origin cancel (FR-24, 10 px radius, guide re-blooms), prefix pruning of the guide as tokens arrive (FR-12), and quick right-click (< 250 ms) still opens the native menu. An "immediate-then-fade" guide is recorded but not built.

Tags used below:
- **[EXT]**: can go into the public extension only, with no change to the frozen study apparatus.
- **[APP]**: would change the study apparatus or the conditions (frozen before the pilot). Adopt only before the freeze or in a follow-up study.
- **[PROTO]**: changes the study protocol or measures, not the software.

Note on sources: numbers marked "primary" were read from the paper's full text (PDF). Numbers marked "abstract-level" come from an abstract or a catalogue page only.

---

## 1. Novice-to-expert transition: which feedforward/feedback variants help learning and recall?

### Takeaway
Marking menus work because the novice action (press, wait, follow the menu) physically rehearses the expert flick. Dynamic feedforward plus feedback (OctoPocus) speeds novice input and improves recall over cheat sheets. However, the more a guide does during training, the less users retain without it (guidance hypothesis). A guide that fades over time keeps most of the learning benefit. The press-and-wait delay is not clearly necessary.

### Cited Findings
- **Marking menu basics (Kurtenbach & Buxton, InterCHI '93).** Novices press and hold about 1/3 s to pop up the radial menu. Experts draw the mark immediately. Novices "learn on the job" because the two actions are so similar. In an earlier field study a mark was about 3.5x faster than using the menu, even after subtracting the 1/3 s pop-up delay (one user averaged 0.2 s per mark vs 0.7 s per menu selection). Menu display itself took about 0.15 s; most of the cost was the user reacting to the display (primary). — [Kurtenbach & Buxton 1993, "The limits of expert performance using hierarchic marking menus"](https://www.billbuxton.com/MMExpert.html); [PDF](https://research.autodesk.com/app/uploads/2023/03/the-limits-of-expert.pdf_recyw5wL6ekPqcE4Q.pdf)
- **Field study (Kurtenbach & Buxton, CHI '94).** Two real users of a Mac editing app (ConEd) made 5,237 selections over 8.55 h and 10.1 h. The menu (novice path) was used for 6.6% of selections by the experienced user and 45% by the novice user. Mark use dropped after lay-offs (breaks), and users fell back to the menu to relearn; the dips shrank with experience. Frequent commands were more likely to be invoked by mark (r² = 0.81 and 0.88). Mean times were mark 0.18 s vs menu 1.097 s (user A) and 0.404 s vs 1.543 s (user B). Marks stayed faster after subtracting the 0.33 s delay (about 4.2x and 3.0x). Design guidelines: even numbers of items up to 12; put frequent commands in the menu; match mark directions to the spatial structure; make inverse commands toggle the same mark; allow seamless switching between menu and mark. — [Kurtenbach & Buxton 1994, "User learning and performance with marking menus"](https://billbuxton.com/MMUserLearn.html)
- **OctoPocus (Bau & Mackay, UIST 2008).** The guide appears after a press-and-wait of about 250 ms, the same as PRISM. It shows each gesture's full remaining path with its command label from the cursor. As the user draws, less likely paths get thinner and vanish ("consumable error rate" mapped to line thickness). Returning to the start point without releasing resets the guide. Users can start a gesture and then hesitate to see only the remaining candidates (primary). — [Bau & Mackay 2008, OctoPocus PDF](https://perso.lisn.upsaclay.fr/mbl/FundHCI/papers/Octopocus-UIST2008.pdf)
  - **Experiment 1:** 16 participants; 16 arbitrary gestures mapped to city names; OctoPocus vs an alphabetical Help-menu cheat sheet; the procedure describes a mouse button. Results:
    - Novice-mode overall time was 5.7 s vs 5.9 s (p = .024).
    - Errors during training, including expert trials, were 4% vs 8% (p = .008).
    - Participants chose help more often with OctoPocus: 40% vs 32% of trials (p = .002). They called it "less risky".
    - Expert-trial errors were 4% vs 7% (p = .010).
    - **Final no-guide post-test error was 27% vs 43%** (p = .012).
    - 13 participants preferred OctoPocus' learning-by-drawing (primary).
  - **Experiment 2 (closest analogue to PRISM):** 12 participants; Wacom pen; **16 two-stroke marks = 2-level hierarchical marking menu with 4 items per level**. Novice-mode input time was 2.6 s with OctoPocus vs 3.1 s with the hierarchical marking menu (555 ms difference, p = .001). Error differences were not significant (4% vs 2%, p = .058), and neither was learning over post-tests (primary).
  - The authors did not implement Kurtenbach et al.'s on-screen "crib sheet" because with 16 gestures it would occlude too much of the screen (primary). — [same PDF](https://perso.lisn.upsaclay.fr/mbl/FundHCI/papers/Octopocus-UIST2008.pdf)
- **Guidance hypothesis for gesture guides (Anderson & Bischof, CHI 2013).** 36 participants; pen display; 4 simple gestures; 4 guide types, tested between subjects (primary). — [Anderson & Bischof 2013 PDF](https://sites.ualberta.ca/~wfb/publications/C-2013-Anderson-CHI.pdf)
  - **Guide types:**
    - Crib-notes: half-scale picture of the gestures in a screen corner.
    - Static-tracing: a full-scale traceable template.
    - Dynamic-tracing: OctoPocus-like opacity updates.
    - Adaptive: the static guide, which disappears once the stroke reaches the full path length on the first trial and half the path length midway through training, and is absent by the final trial.
  - **During training,** error from lowest to highest was static, dynamic, adaptive, crib.
  - **In retention tests without the guide** (after 15 min and 24 h), participants trained with **crib-notes or the adaptive guide had significantly lower error than those trained with either traceable guide** (GuideType F3,32 = 2.93, p = .049).
  - Transfer (left hand) correlated with retention (r = 0.85), though the main effects there were not significant.
  - The dynamic guide "has no benefit for performance or learning".
  - Guide type had no effect on stroke duration.
  - The authors explain the results with the guidance hypothesis and propose adaptive guides to balance performance and learning (primary).
- **Effort-inducing interfaces (Cockburn, Kristensson, Alexander & Zhai, CHI 2007, "Hard Lessons").** A "frost-brushing" interface hides guidance until the user brushes it away, so they must try recall first. In Experiment 1 (keypad locations), it gave more correct recall selections (13.4 vs 11.9, p < .05) and smaller miss distances (498 vs 754 px, p < .01). In Experiment 2 (gesture/shape-writing trajectories), it gave higher recall scores (0.50 vs 0.36, F1,20 = 4.3, p = .05) with no significant cost in error (8% vs 12%, ns). Participants found it less enjoyable and more challenging. It did not make them faster when the visual display was present (primary). — [Hard Lessons PDF](https://www.lri.fr/~anab/teaching/evaluation/papers/hard-lessons.pdf)
- **Delay may be unnecessary (Henderson, Malacria, Nancel & Lank, CHI 2020).** Three controlled experiments compared delayed marking menus with menus displayed immediately. They found "no obvious and systematic performance or usability advantages" to delay and mark mode. The only exception was "very constrained settings — after significant training and only two items to learn", where delayed menus were about 260 ms faster; otherwise delay reduced performance. A final study failed to show that an immediately displayed menu is more visually disruptive (abstract-level). — [Waterloo seminar abstract](https://uwaterloo.ca/computer-science/events/phd-seminar-human-computer-interaction-investigating-necessity-of-delay-in-marking-menu-invocation); [HAL record](https://hal.archives-ouvertes.fr/hal-02463247)
- **Rehearsal via physical similarity (Malacria, Bailly, Harrison, Cockburn & Gutwin, CHI 2013, ExposeHK).** Holding a modifier overlays hotkeys on toolbar/menu/ribbon commands, so novice use rehearses expert hotkey use. Across 3 studies, participants used more hotkeys and were faster than with pointing or other hotkey methods (abstract-level). — [HAL hal-01894253](https://hal.archives-ouvertes.fr/hal-01894253)
- **250 ms hold as a mode threshold is common (Lafreniere, Gutwin, Cockburn & Grossman, CHI 2016).** In WristTap/TwoTap on watches, a 250 ms touch reveals the menu, but practiced selections finish in under 250 ms without opening it. Users reached about 1.0 s per selection, about one third of the time of standard commercial techniques (primary). — [Faster Command Selection on Touchscreen Watches PDF](https://research.autodesk.com/app/uploads/2023/03/faster-command-selection-on.pdf_recE8suF8ilOFFlFL.pdf)
- **Framework (Cockburn, Gutwin, Scarr & Malacria 2014).** A survey organizes expertise support into four domains: intramodal improvement, intermodal improvement, vocabulary extension and task mapping (abstract-level; the venue is believed to be ACM Computing Surveys, DOI 10.1145/2659796). — [Supporting novice to expert transitions in user interfaces](https://www.springerprofessional.de/doi/10.1145/2659796)

### Inferences
- PRISM's design (same drag for novice and expert, guide after 250 ms) is a faithful marking-menu or OctoPocus "rehearsal" design. Its dwell (250 ms) matches OctoPocus and is shorter than Kurtenbach's 1/3 s.
- **F1. Show both strokes at once, OctoPocus style.** OctoPocus Exp 2 (16 two-stroke 4x4 marks, identical in structure to PRISM's 2-token vocabulary) cut novice time by about 0.5 s versus a level-by-level hierarchical menu, with no error or learning cost. If PRISM's guide currently reveals level 2 only after token 1, rendering full 2-stroke paths from the cursor, with labels at path ends, is evidence-backed. **[APP]** (it changes what the guide shows); **[EXT]** if only shipped publicly.
- **F2. Continuous within-token feedback.** Map progress toward the 34 px token threshold and angular confidence onto path thickness or opacity, OctoPocus-like. PRISM prunes only on token emission. Anderson & Bischof found an OctoPocus-like dynamic guide gave no learning benefit for shape accuracy. For 4-direction marks, the value is mainly confirming the reading of the stroke, not teaching its shape. **[EXT]** (low priority).
- **F3. Fading or adaptive guide based on per-command skill.** Track successful guide-less executions per command and context. After N successes, stop auto-showing the full guide for that command. Options are to show only a small crib-style hint, or require a longer dwell. This directly follows Anderson & Bischof's adaptive guide and the guidance hypothesis. **[EXT]**. It must stay out of the study apparatus: it would confound the guide on/off factor. **[APP]** only as a separate future condition.
- **F4. Optional "effortful practice" mode.** Guide labels are blurred or frosted until the user holds still longer or hovers them, so the user tries recall first (Hard Lessons). Opt-in only, given the enjoyment cost. **[EXT]**.
- **F5. Immediate guide or user-set delay.** Henderson et al. 2020 undercuts the assumption that a dwell is needed to protect experts. That supports keeping the recorded "immediate-then-fade" option as a valid alternative, and adding a "guide delay: 0 / 250 / 500 ms" setting in the public extension. **[EXT]**. For the report, the dwell value is a design parameter the literature does not settle; mention it as a limitation. **[PROTO]** text only.
- **F6. Mark confirmation after expert flicks.** Kurtenbach's system shows the resulting selection after each mark. OctoPocus argues that showing the recognized command's label lets users diagnose wrong associations. A 300–500 ms toast naming the executed command after a guide-less flick would help users notice errors. **[EXT]**; **[APP]** if it should be present in the study (it changes error noticing).
- **F7. Retention test in the study design.** The guide-on condition may look better in-session but retain less (Anderson & Bischof; OctoPocus post-tests). Adding a short no-guide retention block, for example at the end of the session or the next day, would measure learning separately from performance. **[PROTO]**.

### Gaps
- No primary-text numbers were obtained for Henderson et al. 2020 beyond the abstract (the HAL PDF was bot-blocked). The exact delay values and tasks are unverified.
- ShadowGuides (Freeman, Benko, Morris & Wigdor, ITS 2009) is cited by Anderson & Bischof as evaluated with immediate recall only. No numbers were retrieved.
- No study was found that tests a dwell-triggered guide specifically with mouse right-button drags in a web browser.
- FastTap (Gutwin, Cockburn, Scarr, Malacria & Olson, CHI 2014; DOI 10.1145/2556288.2557012) is a key "rehearsal with delay-triggered overlay" paper, but its full text was not retrieved. Only later descriptions (a 5x4 grid of 19 commands, and two-finger expert selection) were found, via [a 2025 follow-up](https://scitepress.org/publishedPapers/2025/133192/pdf/index.html).

---

## 2. Gesture learnability and memorability: user-defined vs designer-defined, mnemonics, spatial consistency, adaptive guides

### Takeaway
Self-defined gestures are remembered better (up to a 24% recall difference), and the gain comes from the command association, not the shape. Stroke shortcuts are recalled far better than keyboard shortcuts. Mnemonic and spatially meaningful mappings (opposites, letters, spatial direction) aid recall. Guides for authoring custom gestures (Fieldward) help users make gestures that are both memorable and recognizable.

### Cited Findings
- **User-defined vs pre-designed gesture sets (Nacenta, Kamber, Qiang & Kristensson, CHI 2013).** Three studies with 33 participants compared user-defined, author-designed and random gesture sets.
  - User-defined gestures were easier to remember both immediately and the next day, with **up to a 24% difference in recall rate** compared with pre-designed gestures.
  - Differences were **mostly association errors, not gesture-form errors**.
  - Users rated user-defined sets as easier, more fun and less effortful. They believed creating them took less time than learning pre-designed sets; the actual time difference was negligible.
  - (abstract-level) — [St Andrews research portal](https://research-portal.st-andrews.ac.uk/en/publications/memorability-of-pre-designed-and-user-defined-gesture-sets/); [author PDF](https://research-repository.st-andrews.ac.uk/bitstream/10023/3486/5/NacentaKamberQiangKristensson_GestureMemorability.pdf)
- **Strokes vs keyboard shortcuts (Appert & Zhai, CHI 2009).** With the same practice, participants recalled more stroke shortcuts and made fewer errors. Total times (recall plus execution) converged with practice.
  - On day 2 they recalled **about 3x as many stroke shortcuts as keyboard shortcuts**.
  - Across 8 blocks they used shortcuts (rather than the menu) on 96% of trials with strokes vs 88.5% with keyboard shortcuts.
  - With free choice on day 2, they used strokes 77.7%, keyboard 20.3% and menu 2% of the time.
  - (primary; F1,13 implies 14 participants) — [Appert & Zhai 2009 PDF](https://www.lri.fr/~appert/website/papers/StrokeShortcuts.pdf)
- **Mnemonic letter gestures (Roy, Malacria, Guiard, Lecolinet & Eagan, CHI 2013 short paper, "Augmented Letters").** Gestures are built from the command's initial letter plus a directional tail. An experiment suggests Augmented Letters outperform Marking Menus in user recall (abstract-level). DBLP lists a different author set; the IP Paris portal and Guiard's page agree on the list given here. — [IP Paris portal](https://researchportal.ip-paris.fr/en/publications/augmented-letters-mnemonic-gesture-based-shortcuts/)
- **Semantic placement (Kurtenbach & Buxton 1994).** Match mark directions to the spatial structure of the content. Make a command's inverse toggle the same mark. Frequent commands are the ones that migrate to marks (r² = 0.81 and 0.88). — [Kurtenbach & Buxton 1994](https://billbuxton.com/MMUserLearn.html)
- **Memorize only what you use (Kurtenbach & Buxton 1993).** Users need to memorize marks only for the items they use most, not the whole hierarchy. Mixing menu breadths caused no significant performance problem, possibly because the labels strongly suggested the angle (primary). — [Kurtenbach & Buxton 1993](https://www.billbuxton.com/MMExpert.html)
- **Guides for defining your own gestures (Malloch, Griggio, McGrenere & Mackay, CHI 2017, "Fieldward and Pathward").** Two dynamic guides show the "negative space" of unused gestures. Pathward is OctoPocus-inspired and suggests 4 possible completions; Fieldward shows colour gradients for good directions. 27 participants each created 42 personal gesture shortcuts on a smartphone. **Fieldward performed best, was preferred, and gestures created with it were remembered more easily.** The most common strategy was to make a memorable gesture first, then adapt it until the recognizer accepted it (abstract-level). — [EX-SITU project page](https://ex-situ.lisn.upsaclay.fr/projects/pathward-and-fieldward); [HAL hal-01614267](https://hal-universite-paris-saclay.archives-ouvertes.fr/LISN/hal-01614267); [PDF (UBC)](https://www.cs.ubc.ca/labs/edapt/papers/malloch2017.pdf)
- **Adaptive guide retention (Anderson & Bischof 2013).** See Q1: the adaptive guide matched crib-notes on retention and beat traceable guides. — [PDF](https://sites.ualberta.ca/~wfb/publications/C-2013-Anderson-CHI.pdf)

### Inferences
- PRISM's gesture *shapes* are trivial (4 directions). Per Nacenta et al., the memory problem is the **command↔direction association**. The most valuable customization is therefore letting users **reassign which direction triggers which command** (direction-level rebinding), not only recording free-form shapes. **[EXT]**.
- **F8. Fieldward-style recording aid for custom gestures.**
  - While recording, show which direction sequences are already taken in the current context and which are free.
  - Warn when the new gesture is close to an existing one.
  - Encourage the "memorable first, then adapt" strategy by showing live recognition confidence.
  - **[EXT]**.
- **F9. Semantic mapping rules for the vocabulary.**
  - Put inverse pairs on opposite directions (e.g. Back = L, Forward = R; scroll top = U, bottom = D).
  - Keep "the same meaning in the same direction" across contexts (e.g. D = save/download for link and image; U = open in new tab/window).
  - Put the most frequent commands on single strokes.
  - This is a vocabulary change, so **[APP]** if applied to the study vocabulary. It can be offered as the default public preset **[EXT]**.
- PRISM's planned "contextual vocabulary" condition is a natural place to apply consistent cross-context semantics. If the contextual set reuses directions with analogous meanings, the study tests the best version of "contextual". If not, mention this as a threat to validity. **[PROTO]**.
- The Appert & Zhai and Nacenta results justify PRISM's premise (gesture shortcuts can be more memorable than hotkeys) in the report's related-work section.

### Gaps
- No study was found that directly measures whether context-dependent mappings (the same gesture meaning different commands depending on the target under the cursor) hurt or help recall compared with fixed mappings. This is exactly PRISM's research question, which is a good sign for novelty, but the related-work claim is unverified.
- Wobbrock, Morris & Wilson's guessability / user-defined gestures work (CHI 2009) is relevant to choosing directions by elicitation. Its numbers were not retrieved in this pass.
- No numbers were retrieved for the Augmented Letters recall advantage.

---

## 3. Error handling: undo, cancel-by-return, ambiguity and recognition errors, dead bands, false activation

### Takeaway
Classic marking menus give three in-gesture escape routes: return to centre to cancel, point back to a parent menu's centre to back up a level, and fall back to the visible menu. PRISM has the first. On-axis directions are the most reliable, and compound (zig-zag) marks degrade faster than separate strokes, especially off-axis. Error aversion keeps users from expert mode, so cheap recovery matters.

### Cited Findings
- **In-gesture cancel and backtrack (Kurtenbach & Buxton 1993).** "At any time a user can indicate 'no selection' by moving the pen back to the center of the menu before lifting", or change the selection by highlighting another item. "A user can 'back-up' to a previous menu by pointing to its center" (primary). — [Kurtenbach & Buxton 1993](https://www.billbuxton.com/MMExpert.html)
- **Error tolerance.** Acceptable error depends on "the consequences of errors, the cost of recovery, and user attitude". Users can always fall back to the slower pop-up menu. In their experiment, an incorrect selection triggered a beep and the selection was shown after each mark (primary). — [Kurtenbach & Buxton 1993](https://www.billbuxton.com/MMExpert.html)
- **On-axis vs off-axis.** Off-axis items were the most error-prone (axis level had significant effects on time and errors), and the pen degraded less than the mouse on off-axis targets. Guideline: put frequently used items on-axis (primary). — [Kurtenbach & Buxton 1993](https://www.billbuxton.com/MMExpert.html)
- **Compound vs simple marks (Zhao & Balakrishnan, UIST 2004).** "Simple marks" (separate straight strokes with pen lifts) vs traditional compound zig-zag marks:
  - Accuracy was 93% vs 80% overall, across 4-2, 4-3, 8-2 and 8-3 layouts and three sizes.
  - Total time was 2.92 s vs 3.09 s.
  - Compound marks were more accurate on-axis (86.05%) than off-axis (75.87%) or mixed (77.20%).
  - Simple marks also need less physical space.
  - (primary) — [Zhao & Balakrishnan 2004 PDF](https://www.dgp.toronto.edu/~ravin/papers/uist2004_simplemm.pdf)
- **Reset by return (Bau & Mackay 2008).** OctoPocus resets when the user returns to the start point without releasing the button. Showing the recognized label lets users find out why a wrong command fired, by re-entering novice mode to see which gesture they should have drawn (primary). — [OctoPocus PDF](https://perso.lisn.upsaclay.fr/mbl/FundHCI/papers/Octopocus-UIST2008.pdf)
- **Recognition errors with mouse vs pen (Appert & Zhai 2009).** 6 participants, 16 strokes.
  - First-attempt recognition errors were 7.4% with the mouse vs 3% with the pen.
  - Most were corrected on the second attempt (73% mouse, 76% pen).
  - Removing the 3 most complex strokes brought first-attempt errors to under 0.001% (mouse) and 0% (pen). Simple strokes are nearly error-free even with a mouse.
  - (primary) — [Appert & Zhai 2009 PDF](https://www.lri.fr/~appert/website/papers/StrokeShortcuts.pdf)
- **Error aversion blocks expert use (Goguey, Malacria, Cockburn & Gutwin 2019).** Work on FastTap suggests users avoid expert techniques partly because of "the aversion of making errors" (abstract-level; venue not confirmed). — [IIHM publication page](https://iihm.imag.fr/en/publication/GMC+19a/)
- **Disabling the slow path (Grossman, Dragicevic & Balakrishnan 2007).** This is the "cost" approach to pushing expert use; see Q4 for numbers. It is relevant here because it trades higher error cost for faster learning. — [Grossman et al. 2007 PDF](https://www.dgp.toronto.edu/~ravin/papers/chi2007_learninghotkeys.pdf)

### Inferences
- PRISM already implements the most-cited recovery path (return-to-origin cancel, FR-24, which re-blooms the guide).
- **F10. Back up one level.** Kurtenbach's second recovery mechanism: returning to the corner where token 1 ended (within the 10 px radius) pops only token 2 and re-shows the level-2 options. This fits PRISM's trie model ("walk back one node"). **[APP]** (engine change); **[EXT]** if kept out of the study build.
- **F11. Undo toast for destructive or irreversible commands.**
  - Examples: close tab, or anything that navigates away.
  - Show a short "Closed tab — Undo" toast that restores via the browser's session-restore capability.
  - Following Kurtenbach's "cost of recovery" argument, put destructive commands on 2-stroke sequences rather than single flicks.
  - Feasibility via Chrome extension APIs should be verified by the builder.
  - **[EXT]**.
- **F12. Keep 4 on-axis directions with generous sectors.** All PRISM directions are on-axis, which the literature identifies as the most reliable case. PRISM's compound 2-token sequences are the "compound mark" case that Zhao & Balakrishnan found weaker. But with breadth 4 and depth 2, error stays under 10% even for the mouse (Kurtenbach 1993; see Q5). No change is needed. Any future dead band should stay angular (sector-based), not added off-axis directions.
- **F13. Lower the cost of errors so users dare to flick.**
  - Combine cancel (exists), back-up (F10), mark confirmation (F6) and undo (F11).
  - Goguey et al. suggest error aversion is a key barrier, so in-study logging of how often users cancel vs complete may also be worth reporting.
  - Logging is **[PROTO]** if it adds no UI; the features are **[EXT]**.
- False activation: PRISM separates quick right-click (< 250 ms, native menu) from held drags by duration and the 10 px gate. This is consistent with marking-menu practice, but no primary paper with numbers for this exact right-click design was retrieved.

### Gaps
- No primary study was found that measures undo for gesture commands specifically.
- Mode-switching and delimiter literature for pen gesture phrases was not verified in this pass. This includes Li, Hinckley, Guan & Landay, CHI 2005 (mode switching techniques) and Hinckley et al., CHI 2005 (Scriboli delimiters).
- Mankoff et al.'s toolkit work on recognition ambiguity was not verified either. Cite these only after checking.
- No published data on accidental right-drag activation on web pages, for example while selecting text or dragging images, was found.

---

## 4. Discoverability: how users find that gestures exist (onboarding, cheat sheets, in-context nudges, skill feedback)

### Takeaway
Users rarely adopt faster methods by themselves. The interventions with the biggest measured effects are:
- in-context feedback at the moment the slow path is used: spoken hotkey on menu use, +100% or more hotkey use;
- reflective "skillometer" displays: 50% vs 28% hotkey use;
- practice-oriented gesture explorers instead of static cheat sheets: 87.6% vs 58.4% gesture coverage.

### Cited Findings
- **Hotkey learning strategies (Grossman, Dragicevic & Balakrishnan, CHI 2007).** The paper manipulates feedback and cost on menu selection.
  - **Pilot (5 participants):** hotkey use was audio 70%, disabled menu 69.2%, delayed menu 59.1%, control 57.1%, visual 50%.
  - **Formal experiment:** hotkey use was **control 28.9%, audio 66.6%, disabled menu items 72.8%**, an increase of "over 100%", with reduced task times.
  - "Audio" means that when a menu item is clicked, the command name *and* its hotkey are spoken.
  - "Delay" means a 2 s progress bar showing the hotkey before the command runs.
  - (primary) — [Grossman et al. 2007 PDF](https://www.dgp.toronto.edu/~ravin/papers/chi2007_learninghotkeys.pdf)
- **Skillometers (Malacria, Scarr, Cockburn, Gutwin & Grossman, UIST 2013).** These are lightweight displays of how much faster a user could be (e.g. "Your average selection time is 8.6s per command…"). Time savings were estimated with a KLM value of 200 ms per hotkey.
  - Hotkey use averaged **50% vs 28%** for control (p < .05).
  - **80% of commands were done with hotkeys by the 10th repetition vs 42%** for control.
  - Four design goals: visualize the possibility to improve; show how to improve; motivate; minimize disruption.
  - (primary) — [Skillometers PDF](https://research.autodesk.com/app/uploads/2023/03/skillometers-reflective-widgets-that.pdf_reco6nF5Pb4FQHd2x.pdf)
- **Blur (Scarr, Cockburn, Gutwin & Quinn, CHI 2011, "Dips and ceilings").** Blur observes users in unmodified desktop applications and uses calm notifications to suggest hotkey alternatives. Users switched early and kept using them, with better performance and satisfaction (abstract-level via publisher listing; not verified against full text). — [Publisher listing, DOI 10.1145/1978942.1979348](https://www.springerprofessional.de/doi/10.1145/1978942.1979348)
- **ExposeHK (Malacria et al., CHI 2013).** Hotkeys are revealed on demand while a modifier is held. It increased hotkey use and speed across 3 studies (abstract-level). — [HAL](https://hal.archives-ouvertes.fr/hal-01894253)
- **GestureBar (Bragdon, Zeleznik, Williamson, Miller & LaViola, CHI 2009).**
  - **Design:** a familiar toolbar where clicking a command does *not* run it. Instead it opens a "Gesture Explorer" with an animated demonstration, detail tips, a replay button, a text description and a practice area.
  - **Metrics:** discovery rate = unique gestures attempted ÷ total; coverage = gestures performed successfully ÷ total.
  - **Results (between-participants, no training):**
    - Overall coverage was **87.6% vs 58.4% for a crib sheet**, 60.3% for an animation-only variant and 72.7% for an explorer variant.
    - Discovery rate was 90.9% vs 75.1% (crib) and 77.0% (animation).
    - A second study found GestureBar preferred to a basic crib sheet and two enhanced crib sheets.
  - (primary) — [GestureBar PDF](https://www.eecs.ucf.edu/~jjl/pubs/fp1310-bragdon.pdf)
- **Mouse flick gestures for browser Back/Forward (Moyle & Cockburn, AUIC 2003).** The authors built flick gestures for back and forward because the Back button suffers from Fitts'-law distance and targeting costs. Subjective ratings were significantly higher for the gesture than for the Back button, and participants found the flick easy to learn (abstract-level). — [CRPIT abstract](https://crpit.scem.westernsydney.edu.au/abstracts/CRPITV18Moyle.html)
- **Related revisitation work (Cockburn, Greenberg, Jones, McKenzie & Moyle 2003).** This paper on web page revisitation also evaluated a gesture-based shortcut similar to the Opera browser's scheme (abstract-level). — [Improving web page revisitation PDF](https://grouplab.cpsc.ucalgary.ca/grouplab/uploads/Publications/Publications/2003-ImprovingWebRevisitation.ITT.pdf)
- **Crib sheets scale poorly (Bau & Mackay 2008).** With 16 gestures, Kurtenbach et al.'s on-screen crib sheet was judged to occlude too much of the screen (primary). — [OctoPocus PDF](https://perso.lisn.upsaclay.fr/mbl/FundHCI/papers/Octopocus-UIST2008.pdf)

### Inferences
- **F14. "You could have used a gesture" nudges (Blur / Grossman audio analogue).**
  - When the extension can detect a slow-path action, show a calm, rate-limited toast with the equivalent gesture and a tiny direction glyph. Candidate slow paths: browser Back/Forward used without a gesture, a link opened in a new tab via the context menu, Ctrl+C after a selection.
  - Grossman's "audio" lesson is to deliver the shortcut *at the moment of the slow-path selection*.
  - **[EXT]**. It must not be in the study build: it would change discoverability between conditions.
  - The builder must check which slow paths a Chrome extension can actually observe (navigation history events probably yes; native context-menu clicks probably not).
- **F15. Skillometer in the extension popup.**
  - Per-week share of eligible actions done by gesture, average time per gesture vs estimated slow-path time, and the top 3 commands the user still does the slow way.
  - Follow the "minimize disruption" goal.
  - **[EXT]**.
- **F16. GestureBar-style "Gesture Explorer" for onboarding and options.**
  - Each command shows an animated demonstration of its direction(s) and context.
  - Clicking a command in the list does *not* run it. Instead it opens a practice area where the user performs the real right-drag and gets feedback, which also gives the rehearsal benefit.
  - This could replace or augment a static cheat sheet.
  - **[EXT]**.
  - For the study, any training or practice screen is protocol material. If a practice page is used before trials, it should be identical across conditions. **[PROTO]**.
- **F17. First-run discoverability for the dwell guide.**
  - The dwell guide is PRISM's built-in "ExposeHK" (reveal on hold).
  - A one-time hint on first install ("Hold right-click and wait to see gestures") makes it discoverable.
  - Henderson et al. 2020 suggest that showing the guide immediately for a user's first N gestures would not harm performance.
  - **[EXT]**.
- Moyle & Cockburn give direct precedent for PRISM's core "flick left = Back" mapping in browsers, and can anchor the report's related work.

### Gaps
- No quantitative results (speed or error) were retrieved for Moyle & Cockburn 2003. The CRPIT host failed DNS on the follow-up fetch, so only the abstract-level summary from search is available.
- The Blur details are abstract-level only (the ACM DL returned 403).
- No study was found on discoverability nudges for *mouse gestures* specifically. All the quantitative nudge evidence is from hotkeys, an intermodal analogue.

---

## 5. Vocabulary size, breadth vs depth, 8 vs 4 directions, 2 vs 3 levels

### Takeaway
With a mouse, marking menus stay under 10% error up to breadth 4 × depth 4 or breadth 8 × depth 2. Off-axis (diagonal) directions are the main error source, and mouse and pen performance diverge from breadth 8. PRISM's 4 × 2 is well inside the safe zone. Moving to 8 directions would add capacity PRISM does not need (16 commands over 4 contexts) and would introduce the most error-prone, off-axis marks. If capacity is ever needed, position-based (Zone/Polygon) or simple-mark variants scale better than more directions.

### Cited Findings
- **Breadth × depth limits (Kurtenbach & Buxton 1993).**
  - **Design:** 12 participants; Momenta pen and mouse; breadths 4, 8 and 12 × depths 1–4.
  - **Results:**
    - Error rates were "below 10% for either device" up to breadth 4 × depth 4 and breadth 8 × depth 2.
    - Mean response time was 1.69 s for the pen vs 2.07 s for the mouse.
    - Pen and mouse error rates diverge once breadth reaches 8. For small breadths and depths, mouse ≈ pen.
  - **Breadth vs depth:** they trade off evenly; 64 items as 4 × 3 is about as fast and accurate as 8 × 2, so "the semantics of menu items" can decide the structure.
  - (primary) — [Kurtenbach & Buxton 1993](https://www.billbuxton.com/MMExpert.html)
- **Restatement by later work.** Zhao & Balakrishnan restate the limit as breadth 4 → at most 4 levels and breadth 8 → at most 2 levels, for under 10% error (primary). — [Zhao & Balakrishnan 2004 PDF](https://www.dgp.toronto.edu/~ravin/papers/uist2004_simplemm.pdf)
- **Simple marks scale better.** Simple multi-stroke marks reached 93% vs 80% accuracy for compound marks, and were faster (2.92 vs 3.09 s), across 4-2, 4-3, 8-2 and 8-3 layouts (8-2 = 64 items) (primary). — [Zhao & Balakrishnan 2004 PDF](https://www.dgp.toronto.edu/~ravin/papers/uist2004_simplemm.pdf)
- **Zone and Polygon menus (Zhao, Agrawala & Hinckley, CHI 2006).** These use stroke *position* as well as orientation and can increase breadth "by a factor of 2 or more" (9 participants).
  - **Breadth-12 conditions:** accuracy was orientation-only 87.1% vs zone 97.7% vs polygon 98.2%. Orientation-only strokes were quicker to execute (675 ms vs 869 and 887 ms).
  - **16-item configurations:** accuracy was 97.4–99.8%. Reaction time was 935 ms for an orientation 4 × 4 menu vs 775 ms (zone-16) and 773 ms (polygon-16).
  - **Zone-32:** 96% accuracy, 1,179 ms total.
  - Novices still see a menu after a short pause.
  - (primary) — [Zone and Polygon Menus PDF](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/11/Zone-Polygon-Menus-CHI-2006.pdf)
- **Breadth preferred in general menu hierarchies.** The Zone/Polygon paper notes that breadth/depth studies of general menus "have concluded that in most cases breadth is preferable to depth" (primary). — [Zone and Polygon Menus PDF](https://www.microsoft.com/en-us/research/wp-content/uploads/2016/11/Zone-Polygon-Menus-CHI-2006.pdf)
- **Item count guideline.** Kurtenbach & Buxton 1994 recommend an even number of items per menu, up to twelve. — [Kurtenbach & Buxton 1994](https://billbuxton.com/MMUserLearn.html)

### Inferences
- **F18. Do not move PRISM to 8 directions.**
  - The 4 × 2 structure sits comfortably inside the mouse-safe region, and all its marks are on-axis (the reliable case).
  - 8 directions would halve the angular sector per direction (90° → 45°, simple geometry) and introduce off-axis marks, where the mouse degrades most. PRISM's input is mouse or trackpad.
  - Capacity is not a constraint: 16 commands over 4 contexts.
  - Changing it would also be **[APP]** and would break the frozen vocabulary.
- **F19. Use extra capacity for semantics, not breadth.** If the public extension grows beyond the current vocabulary, prefer:
  - more 2-token sequences with mnemonic structure, where the first token is a category, as in OctoPocus Exp 2's "food category → food" structure, which is easy to learn;
  - or context-specific vocabularies, as PRISM already does.
  - Avoid depth 3. **[EXT]**.
- **F20. Advanced mode only.** Zone-menu-style position (e.g. which side of the press point the stroke starts) or "simple-mark" pauses could raise capacity, but they add complexity to a browser gesture extension. **[EXT]**, low priority.
- For the report: PRISM's 4-direction, depth-2 choice can be justified directly with Kurtenbach & Buxton 1993's under-10% error region for the mouse.

### Gaps
- The per-cell error and time values (e.g. breadth 4 × depth 2, mouse) are only in Kurtenbach & Buxton 1993's Figure 3, which was not legible in the extracted text. No exact percentage for PRISM's exact configuration is available.
- No study was found that compares 4 vs 8 directions for *mouse-button-held web gestures* specifically.

---

## 6. Trackpads, pens and touch; recognizers; accessibility for motor-impaired and blind users

### Takeaway
Pens beat mice for marks, especially at larger breadths and off-axis. Mice are fine for small breadths with simple strokes. Template recognizers ($1 family) reach about 97% accuracy with one template and about 99% with three or more, enough for custom gestures. Holding a button while dragging is the hardest mouse action for many motor-impaired users. Ability-based design argues for configurable triggers and thresholds rather than one fixed gesture mode. Slide Rule shows gestures can be made fast for blind users, at some cost in errors.

### Cited Findings
- **Pen vs mouse for marks (Kurtenbach & Buxton 1993).** The pen was faster than the mouse (1.69 s vs 2.07 s, p < .001) and made fewer errors. The pen degraded less on off-axis targets. At small breadths and depths, mouse ≈ pen, so marking menus "remain compatible with the mouse" (primary). — [Kurtenbach & Buxton 1993](https://www.billbuxton.com/MMExpert.html)
- **Recognition errors by device (Appert & Zhai 2009).** First-attempt recognition errors were 7.4% with the mouse vs 3% with the pen. They were near zero for both once the 3 most complex strokes were removed (primary). — [Appert & Zhai 2009 PDF](https://www.lri.fr/~appert/website/papers/StrokeShortcuts.pdf)
- **$1 recognizer (Wobbrock, Wilson & Li, UIST 2007).** A simple template-matching unistroke recognizer reached about 97% accuracy with 1 loaded template per gesture and about 99% with 3 or more templates. It compared favourably to Dynamic Time Warping and Rubine (abstract and project page). The family also includes $N (multistroke), $P, $P+ and $Q. — [UW ACE Lab $-family page](https://depts.washington.edu/acelab/proj/dollar/index.html)
- **Motor impairments and mouse use (Trewin & Pain).** An empirical study of keyboard and mouse errors with 20 computer users with motor disabilities and 6 without (submitted 1996; published in IJHCS 1999 per catalogue records) (abstract-level). — [Edinburgh record](http://www.dai.ed.ac.uk/papers/documents/rp838.html)
  - Search-level summaries of the published abstract and Trewin's 1996 pilot report that difficulties were observed in all aspects of mouse use, "particularly pointing and dragging". In the pilot, dragging and hierarchical menu selection were the most difficult mouse tasks.
  - This detail was not verified in the primary text; the pilot sample was small. — [Trewin ASSETS pilot PDF (course copy)](https://courses.cs.washington.edu/courses/cse590w/06au/resources/p26-trewin.pdf)
- **Ability-based design (Wobbrock, Kane, Gajos, Harada & Froehlich, ACM TACCESS 2011).** The paper makes ability the central focus of design and offers seven principles. It notes that adaptation is not required, but it "can move the burden of responsibility toward systems" (abstract-level). A secondary source groups the principles as stance (Ability, Accountability), interface (Adaptation, Transparency) and system (Performance, Context, Commodity); this grouping is not verified against the primary text. — [TACCESS 2011 PDF](https://makeabilitylab.cs.washington.edu/media/publications/Wobbrock_AbilityBasedDesignConceptPrinciplesAndExamples_TACCESS2011.pdf); [Gajos page](https://www.eecs.harvard.edu/~kgajos/papers/2011/wobbrock11abd.shtml)
- **Slide Rule (Kane, Bigham & Wobbrock, ASSETS 2008).** An audio-based multi-touch gesture interface (including what became "split tap") let blind users use a touch screen. With 10 blind participants it was significantly faster than a button-based Pocket PC screen reader, and 7 of 10 preferred it. However, users made more errors with it. It won the 2019 ASSETS Paper Impact Award (abstract-level). — [Kane's Slide Rule page](https://userpages.umbc.edu/~skane/sliderule/); [UW AccessComputing award news](https://www.washington.edu/doit/accesscomputing-co-pi-and-partners-win-2019-sigaccess-assets-paper-impact-award-0)
- **Watch-scale gestures (Lafreniere et al. 2016).** Error rates rose with denser grids: one-step selection means were 0.9% (2×2), 1.4% (3×3) and 5% (4×4). Smaller targets and denser layouts cost accuracy (primary). — [Watch paper PDF](https://research.autodesk.com/app/uploads/2023/03/faster-command-selection-on.pdf_recE8suF8ilOFFlFL.pdf)

### Inferences
- **F21. Record custom gestures with at least 3 samples.** Given the $1 results (97% with 1 template vs 99% with 3 or more), ask users to draw each custom gesture 3 times. If PRISM's custom gestures are free-form rather than direction-tokenized, consider $1, $N or $P as the recognizer. **[EXT]**.
- **F22. Alternative triggers for trackpads and motor-impaired users.**
  - Right-button-held dragging is the "drag" action Trewin & Pain flag as hard. On trackpads it typically needs a two-finger click held while moving, which PRISM's authors should treat as an inference to verify, not a finding.
  - Offer alternatives: a modifier key plus movement with no button held, or a "sticky" mode where right-click starts the gesture and a second click ends it. This links to the unapproved FR-25 trigger picker.
  - **[EXT]**. It must not be in the study build, which should use one fixed trigger. **[PROTO]**: record each participant's pointing device, and exclude or report trackpad users separately.
- **F23. Adjustable thresholds (ability-based "adaptation").**
  - Expose arm (10 px), token length (34 px) and dwell (250 ms) as settings, or auto-calibrate token length from the user's typical stroke length.
  - Larger token lengths and longer dwell help users with tremor. Shorter values help fast experts.
  - **[EXT]**. Thresholds are frozen for the study.
- **F24. Accessible guide.** For screen-reader users, announce the guide's options and the executed command through an ARIA live region. Always keep a non-gesture route to every command (keyboard or toolbar), following Kurtenbach's principle that users can always fall back to the slower but accessible path. **[EXT]**.
- **Cross-cutting summary of what is safe for the frozen apparatus:**
  - **Safe now, extension only:** F3, F4, F5, F8, F11, F14–F17, F19–F24.
  - **Need the apparatus unfrozen, or a follow-up study:** F1, F2 if added to the study build, F6 if included in the study, F9 vocabulary semantics, F10.
  - **Protocol only:** F7 retention test; logging cancels and completions; identical practice pages across conditions; recording device type.
  - **Strongest evidence per unit effort:**
    - F14/F15 nudges and skillometer: Grossman, more than 100% increase; Skillometers, 50% vs 28%.
    - F16 Gesture Explorer: GestureBar, 87.6% vs 58.4% coverage.
    - F3 fading guide: Anderson & Bischof.
    - F7 retention test: Anderson & Bischof; OctoPocus post-tests.

### Gaps
- No published trackpad-specific study of right-button-drag mouse gestures was found. Trackpad ergonomics for PRISM remain an open question that the pilot could log.
- The Trewin & Pain dragging finding is supported only by abstract-level and search-level summaries in this pass.
- No study was found of mouse gestures, as opposed to touch gestures, for users with motor impairments. Likely relevant but unverified here: Wobbrock's EdgeWrite and Angle Mouse work, and Trewin, Keates & Moffatt's "Steady Clicks" (ASSETS 2006). Verify before citing.
- No study evaluated a screen-reader-accessible marking-menu guide on desktop.
