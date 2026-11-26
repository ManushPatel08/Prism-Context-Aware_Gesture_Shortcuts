# PRISM talk: the script

CSE 518 class talk, **Tuesday 2026-12-01 on Zoom**: 3 minutes for 3 slides, then 1 minute of questions.

**The deck is `presentation/deck/index.html`** (rebuilt 2026-11-25). Open it in Chrome and press **F** for
full screen. Advance with → / Space / click; go back with ←. Share the Chrome window in Zoom. For the
submitted "revised slides", press Ctrl+P → *Save as PDF*: you get three 16:9 pages, one per slide.
`presentation/PRISM-talk.pptx` is the earlier dark version and is no longer the talk deck.

**How the slides are built:** assertion–evidence (Michael Alley, Penn State). Each headline is the slide's
single claim, written as a sentence, and the body is the evidence: a chart, the real screenshots, the
study grid. There are no bullet lists. Alley's experiments found that audiences recalled a slide's main
claim better this way than with phrase headlines and bullets, though not every replication found the same.

About 395 words in total, which takes about 2 min 45 s at 145 words a minute. **Bold** marks what to point
at with the cursor.

---

## Slide 1: Research problem, with background (45 s, about 110 words)

> Gestures are fast. The Keystroke-Level Model predicts almost three seconds to copy a link through the
> right-click menu, and over a second of that is aiming (**the red bar**). A keyboard shortcut costs you
> moving your hand. A gesture skips both.
>
> The idea is old (**the timeline**). Marking menus, in 1993, showed the menu if you waited a third of a
> second, so novices could learn the marks. Opera shipped gestures in 2001. OctoPocus drew a live guide,
> but for one fixed set. And people recall strokes better than hotkeys. Today's add-ons change gestures
> with the target, but show nothing.
>
> So my question is (**the blue line**): can gestures that change with the target stay learnable, if a
> guide shows them?

---

## Slide 2: Research approach (75 s, about 145 words)

> In PRISM, what's under the pointer picks the commands. You press the right button on a page, a link or
> selected text, and hold still for a quarter of a second: a guide appears, with each command at the end
> of the path that runs it.
>
> So the same stroke, down (**the three red rings**), scrolls to the bottom on a page, opens a link in a
> background tab, and looks up a selected word. As you stroke, the guide drops what you've ruled out, and
> releasing runs the command.
>
> An expert doesn't pause, so the guide is never drawn (**the Expert line**). And a right-click that
> barely moves still opens Chrome's own menu. Four strokes cover sixteen commands.
>
> I built it twice: a study testbed where commands like *Close tab* are simulated, and a real Chrome
> extension that's live on the Web Store and collects no data.

---

## Slide 3: Contribution and evaluation (60 s, about 140 words)

> The study is a two-by-two, and every cell matches something that already exists (**the grid**): fixed
> gestures without a guide, like Opera's; with a guide, like OctoPocus; gestures that change with the
> target but have no guide, like crxMouse; and PRISM.
>
> The prediction is an interaction: the guide matters most when commands change with the target, from C
> to D. Sixteen people will do all four conditions in a Williams-square order, twenty-four trials each,
> and I'll measure time, accuracy, workload and usability.
>
> I set success in advance (**the four numbers**): at least eighty percent accuracy with PRISM in the
> first session, at most four seconds per command with the guide, usability of at least sixty-eight, and
> workload of fifty or less.
>
> The contribution is the working system, public on the Chrome Web Store, and a controlled test of whether
> the guide is what makes context usable. Thank you.

---

## Likely questions (1 minute)

| They ask | A short answer |
|---|---|
| Why not learn keyboard shortcuts? | With your hand already on the keyboard, Ctrl+W is just as fast. PRISM is for when your hand is on the mouse and the pointer is on the target. It saves the aim and the hand move. |
| How is this different from OctoPocus or marking menus? | Both show one fixed set. In PRISM the set depends on what's under the pointer, and the guide works on any web page. |
| What does the guide cost an expert? | Nothing if they don't pause: it appears only after 250 ms of holding still. |
| Does it break the normal right-click? | No. A right-click that moves less than 10 px opens Chrome's own menu. |
| Do you have results yet? | The pilot checked the procedure and the tools. The study results go in the report, due Dec 9. |
| Why is the flick time a question mark? | The model needs a measured flick time, and the study measures it. Until then the gesture's prediction is 1.55 s plus the flick. |

## Where every number and claim comes from

| On the slide | Source |
|---|---|
| 2.85 s, 2.71 s, 1.55 s + flick (KLM predictions) | `docs/pipeline/KLM-ESTIMATE.md`: Card, Moran & Newell (1980), operator times from Kieras (2001) |
| 250 ms pause, 10 px short right-click | `docs/SRS.md` A-1; `src/engine` thresholds |
| 16 people, within-subjects | `docs/SRS.md` §2.4 |
| ≥ 80%, ≤ 4 s, ≥ 68, ≤ 50 | `docs/SRS.md` NFR-03, NFR-04, NFR-05 |
| Four strokes, sixteen commands | Student's ruling, `docs/pipeline/DECISIONS.md` |
| Williams-square order, 4 practice + 24 trials | `src/testbed`: the four block orders each put every condition before every other condition exactly once |
| Prediction: the guide matters most for contextual commands | `docs/report/01-framing-and-related-work.md` §4.3 |
| crxMouse: gestures that change with the target, no guide | `docs/memos/prior-art.md` §1 (A1); `docs/report/01-framing-and-related-work.md` §4.2 |
| "Nothing we found combines…" | The project's prior-art table, `docs/report/01-framing-and-related-work.md` §4.2. Desktop tools (StrokeIt, StrokesPlus) were not checked, hence "we found". |

**Background, checked online on 2026-11-25:**
- Marking menus: Kurtenbach & Buxton, *The Limits of Expert Performance Using Hierarchic Marking Menus*,
  INTERCHI '93. Press and wait about ⅓ s and the menu appears
  ([Autodesk Research PDF](https://research.autodesk.com/app/uploads/2023/03/the-limits-of-expert.pdf_recyw5wL6ekPqcE4Q.pdf);
  see also [User Learning and Performance with Marking Menus, CHI '94](https://billbuxton.com/MMUserLearn.html)).
- Opera 5.10 (April 2001) was the first Opera version to recognise mouse gestures, off by default
  ([history of the Opera browser](https://handwiki.org/wiki/Software:History_of_the_Opera_web_browser)).
  This rests on one secondary source; say "around 2001" if pressed.
- OctoPocus: Bau & Mackay, UIST '08, pp. 37–46 (verified in Phase 1, `docs/memos/prior-art.md` §2.1).
- Stroke shortcuts: Appert & Zhai, *Using strokes as command shortcuts: cognitive benefits and toolkit
  support*, CHI '09, pp. 2289–2298. With the same practice, people recalled more stroke shortcuts than
  keyboard shortcuts ([author's PDF](https://www.lri.fr/~appert/website/papers/StrokeShortcuts.pdf)).
- Assertion–evidence slides: [Penn State, Scientific Presentations](https://writing.engr.psu.edu/research.html);
  [study (ASEE)](https://peer.asee.org/assertion-evidence-slides-appear-to-lead-to-better-comprehension-and-recall-of-more-complex-concepts.pdf).

The screenshots are real captures of the extension's guide on Wikipedia's *Fitts's law* article
(`store-assets/new/`), cropped by `presentation/build/deck-images.js`.
