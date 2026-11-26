# PRISM talk: the script

CSE 518 class talk, **Tuesday 2026-12-01 on Zoom**: 3 minutes for 3 slides, then 1 minute of questions.
The deck is `presentation/PRISM-talk.pptx` and the same words are in each slide's speaker notes. Rebuild it
with `cd presentation/build && node build-deck.js`.

About 405 words in total, which takes about 2 min 50 s at a calm 145 words a minute. That leaves 10 s to
spare. **Bold** marks what to point at with the cursor while you say it.

---

## Slide 1: Research problem (45 s, about 95 words)

> Every time you right-click a link, you aim into a menu and read down a list to find, say, *Copy link
> address* (**point at the highlighted row**). The Keystroke-Level Model puts that at almost three seconds
> per command (**the 2.85 s**).
>
> Mouse gestures skip all of that: one quick flick, no aiming, no menu (**the green arrow**). But they have
> two problems. They're invisible, so you have to already know the stroke (**the question mark**). And
> they're one fixed set: the same stroke does the same thing on a link, an image or plain text.
>
> So my question is: can a gesture be fast *and* findable, and fit what's under the pointer?

*If asked about the 2.85 s:* it's a model prediction, not a measurement. It is Card, Moran and Newell's KLM
with Kieras's operator times, for an expert making no errors. It leaves out searching the menu, so it
flatters the menu. With one extra mental step for the search, the menu path is 4.20 s
(`docs/pipeline/KLM-ESTIMATE.md`).

---

## Slide 2: Research approach (75 s, about 170 words)

> PRISM works like this. You press and hold the right button, and what's under the pointer — the page, a
> link, or selected text — decides which commands you can run.
>
> If you pause for a quarter of a second, a guide blooms around the pointer: every command sits at the end
> of the path you'd draw to run it. So the same stroke, down (**sweep across the three green rings**),
> scrolls to the bottom on a page, opens a link in a background tab, and looks up a selected word.
>
> As you move, the guide drops the commands you've ruled out. Experts never wait for it: they just flick.
> And a short right-click still opens the normal menu, so nothing is taken away. Four strokes cover sixteen
> commands.
>
> I built it twice: as a research testbed, where commands like *Close tab* are simulated so the study is
> safe and repeatable, and as a real Chrome extension that is public on the Chrome Web Store and collects
> no data.

---

## Slide 3: Contribution and evaluation (60 s, about 140 words)

> What's new is the combination: commands that follow what you're pointing at, and a guide that appears
> only when you pause, so it can teach a novice without slowing an expert (**the first two chips**). And
> it isn't a mock-up: it's public on the Chrome Web Store.
>
> The open question is which half does the work, so the study tests them apart: a two-by-two of fixed
> versus contextual commands, and guide off versus on (**the grid; land on D**). Sixteen people will do all
> four conditions in a balanced order, twenty-four trials each, and I'll measure selection time, accuracy,
> workload and usability.
>
> I set the bar in advance (**the four numbers**): at least eighty percent accuracy with PRISM in the first
> session, at most four seconds per command when guided, a usability score of at least sixty-eight, and
> workload of fifty or less. Thank you.

---

## Likely questions (1 minute)

| They ask | A short answer |
|---|---|
| Why not just learn keyboard shortcuts? | For a hand already on the keyboard, Ctrl+W is just as fast. PRISM is for when your hand is on the mouse and the pointer is already on the target: it saves the aim and the hand move. |
| How is this different from marking menus / OctoPocus? | Those show a fixed menu. In PRISM the commands depend on what's under the pointer, and the same guide works on any web page. |
| What does the guide cost an expert? | Nothing if they don't pause: it only appears after 250 ms of holding still. |
| Does it break the normal right-click? | No. A right-click that moves less than 10 px still opens Chrome's own menu. |
| Do you have results yet? | The pilot checked the procedure and tooling. The study results go in the report (Dec 9). |

## Where every number comes from

| On the slide | Source |
|---|---|
| ≈ 2.85 s (KLM prediction) | `docs/pipeline/KLM-ESTIMATE.md` |
| 250 ms pause, 10 px short right-click | `docs/SRS.md` A-1; the engine's thresholds |
| 16 people, within-subjects | `docs/SRS.md` §6 |
| ≥ 80%, ≤ 4 s, ≥ 68, ≤ 50 | `docs/SRS.md` NFR-03, NFR-04, NFR-05 |
| Four strokes, sixteen commands | Student's ruling, `docs/pipeline/DECISIONS.md` |
| 24 trials each, balanced order | `src/testbed` (4 practice + 24 logged per block; orders form a Williams square) |

The screenshots are `store-assets/new/1-page-guide.png`, `2-link-guide.png` and `3-selection-guide.png`.
They are real captures of the extension's guide on Wikipedia's *Fitts's law* article.
