# PRISM talk: the script

CSE 518 class talk, **Tuesday 2026-12-01 on Zoom**: 3 minutes for 3 slides, then 1 minute of questions.

**The slides:**
- `presentation/deck/index.html` is the deck to present. Open it in Chrome and press **F** for full screen.
  Advance with → / Space / click; go back with ←. Share the Chrome window in Zoom.
- `presentation/PRISM-slides.pdf` is the same three slides as a PDF, for handing in.
- `presentation/PRISM-slides.pptx` is the same three slides in PowerPoint, with this script in the speaker
  notes. The slides are pictures of the deck, so edit `index.html`, not the PowerPoint file. Rebuild them with
  `cd presentation/build && node build-slides-pptx.js` after a new screenshot (see the end of this file).
- `presentation/PRISM-talk.pptx` is the earlier dark version. Don't present it.

**The required format (Prof. Bi, announcement of 2026-11-02):** 3 minutes, at most 3 slides:

| Slide | Part | Time | The question it must answer | On the slide |
|---|---|---|---|---|
| 1 | Research problem | 45 s | What HCI problem, and why does it matter? | "The problem" (the hidden strokes), "Why it matters" (the time chart), background, research question |
| 2 | Research approach | 75 s | Your method, system, experiment or model? | The system: the same stroke on three targets, and the press, pause, guide, stroke flow |
| 3 | Contribution and evaluation | 60 s | What is novel, and how will you evaluate success? | "What's new" (the 2×2), "How I'll evaluate it" (study, success targets), the contribution |

Each slide's top-left corner names its part, in the professor's words.

**How the slides are built:** few words, and every slide is mostly pictures: a chart, a drawing, real
screenshots, icons and a grid. Each headline is the slide's one claim as a sentence (Michael Alley's
assertion–evidence style). The explanations are spoken, not written.

About 380 words in total, which takes about 2 min 40 s at 145 words a minute. **Bold** marks what to point at
with the cursor.

---

## Slide 1: Research problem (45 s, about 95 words)

> Mouse gestures are fast, but invisible.
>
> Why it matters (**the bars**): the Keystroke-Level Model predicts almost three seconds to copy a link through
> the right-click menu, and over a second of that is aiming, in red. A keyboard shortcut costs a hand move. A
> gesture skips both.
>
> The problem (**the question marks**): nothing shows which stroke does what, and today's add-ons change that
> with the target. Marking menus and OctoPocus did show a guide (**the timeline**), but only for one fixed set.
>
> So my question (**the blue line**): can gestures that change with the target stay learnable, if a guide
> shows them?

---

## Slide 2: Research approach (75 s, about 150 words)

> My approach is a system, PRISM, and what's under the pointer picks the commands (**the three screenshots**).
> Press the right button on a page, a link or selected text, and the same stroke, down, does three different
> things: scroll to the bottom, open the link in a background tab, define the word.
>
> The guide comes only when you need it (**the row of icons**). Press, hold still for a quarter of a second,
> and the guide appears, with each command at the end of the stroke that runs it. As you stroke, it drops what
> you've ruled out; release, and it runs.
>
> An expert doesn't pause (**the dashed arc**), so the guide is never drawn. And a right-click that barely
> moves still opens Chrome's own menu.
>
> I built it twice: a study testbed where commands like *Close tab* are simulated, and a real Chrome extension
> that's live on the Web Store and collects no data.

---

## Slide 3: Contribution and evaluation (60 s, about 135 words)

> What's new (**the grid**). Three of these four already exist: fixed gestures without a guide, like Opera's;
> with a guide, like OctoPocus; gestures that change with the target but have no guide, like crxMouse. The
> fourth cell, both, is PRISM.
>
> How I'll evaluate it: sixteen people do all four conditions, twenty-four trials each, in a Williams-square
> order. I predict the guide helps most in the bottom row (**the thick arrow**).
>
> Success is set in advance (**the four numbers**): at least eighty percent accuracy with PRISM in the first
> session, at most four seconds per command with the guide, usability of at least sixty-eight, and workload
> of fifty or less.
>
> So the contribution (**the bottom line**): a working system, public on the Chrome Web Store, and a test of
> whether the guide is what makes context learnable. Thank you.

---

## Likely questions (1 minute)

| They ask | A short answer |
|---|---|
| Why not learn keyboard shortcuts? | With your hand already on the keyboard, Ctrl+W is just as fast. PRISM is for when your hand is on the mouse and the pointer is on the target. It saves the aim and the hand move. |
| How is this different from OctoPocus or marking menus? | Both show one fixed set. In PRISM the set depends on what's under the pointer, and the guide works on any web page. |
| Is the fourth cell really empty? | Among the systems I found, yes. I didn't check desktop gesture tools such as StrokeIt or StrokesPlus. |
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
| ≥ 80%, ≤ 4 s, ≥ 68, ≤ 50 | `docs/SRS.md` NFR-03, NFR-04, NFR-05 (the 80% is for D in the first session; the 4 s is the last block with the guide) |
| Williams-square order, 24 trials per condition | `src/testbed`: the four block orders each put every condition before every other condition exactly once; 4 practice trials come first |
| Prediction: the guide matters most for contextual commands | `docs/report/01-framing-and-related-work.md` §4.3 |
| crxMouse: gestures that change with the target, no guide | `docs/memos/prior-art.md` §1 (A1); `docs/report/01-framing-and-related-work.md` §4.2 |
| "PRISM fills the empty cell" | The project's prior-art table, `docs/report/01-framing-and-related-work.md` §4.2. Desktop tools (StrokeIt, StrokesPlus) were not checked, hence the answer above. |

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
(`store-assets/new/`), cropped by `presentation/build/deck-images.js`. The icons are Lucide (ISC licence),
inlined by `presentation/build/deck-icons.js`.

## Rebuilding the PDF and PowerPoint after an edit

1. Edit `presentation/deck/index.html`.
2. Serve the project (`node tools/serve.mjs --port=8093`), open
   `http://localhost:8093/presentation/deck/index.html` at 1920 × 1080, and save each slide as
   `presentation/preview/slide-1.png` … `slide-3.png`. Ctrl+P → *Save as PDF* gives `PRISM-slides.pdf`.
3. `cd presentation/build && node build-slides-pptx.js` puts those three pictures and this script's words
   into `PRISM-slides.pptx`.
