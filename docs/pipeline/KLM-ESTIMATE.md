# PRISM: predicted efficiency (Keystroke-Level Model)

**This is a model prediction, not a measurement.** Label it that way on any slide. Measured numbers come only
from the pilot and the study. One input here (the flick time) is deliberately left blank until the pilot
measures it.

## Method

The Keystroke-Level Model (Card, Moran & Newell, *Communications of the ACM* 23(7), 1980) predicts an expert's
error-free execution time by adding standard operator times. Values as tabulated by Kieras, *Using the
Keystroke-Level Model to Estimate Execution Times* (University of Michigan, 2001):

| Operator | Meaning | Time |
|---|---|---|
| **M** | Mental preparation (deciding what to do next) | 1.35 s |
| **P** | Point the mouse at a target | 1.10 s |
| **B** | Press *or* release a mouse button (a click, BB, = 0.20 s) | 0.10 s |
| **K** | Press a key (average non-secretarial typist) | 0.28 s |
| **H** | Move a hand between mouse and keyboard | 0.40 s |
| **F** | **PRISM flick:** press-to-release time of an expert stroke, no guide | **measured in pilot** |

Scenario: the pointer is already on the target (a link, or anywhere on the page) and the right hand is on the
mouse. That's the situation a gesture is designed for.

## Predictions

| Command | Usual way | Usual-way prediction | PRISM gesture (expert) |
|---|---|---|---|
| Open link in background tab | Right-click → "Open link in new tab" | M + BB + P + BB = **2.85 s** | M + B + F + B = **1.55 s + F** |
| Copy link | Right-click → "Copy link address" | M + BB + P + BB = **2.85 s** | 1.55 s + F |
| Close tab | Move hand to keyboard, Ctrl+W, hand back to mouse | M + H + K + K + H = **2.71 s** | 1.55 s + F |
| Reopen closed tab (1.1.0) | Ctrl+Shift+T with hand moves | M + H + 3K + H = **2.99 s** | 1.55 s + F |
| Back | Toolbar ← button | M + P + BB = **2.65 s** | 1.55 s + F |

**How to read it:**
- PRISM saves time when **F is under about 1.1–1.4 s**. A flick of about 60 px is short and isn't aimed at a
  target, so it's expected to be well under P (1.10 s, an *aimed* movement). Pilot logs give the real F, and the
  table is filled in only then.
- **The savings come from removing the aimed pointing step (P) and the hand moves (H).** That's the mechanism
  to state on the slide.
- **Where PRISM doesn't win:** a user whose hand is already on the keyboard pays nothing for H, and Ctrl+W
  (M + 2K = 1.91 s) is then competitive. Say so if asked.

## Caveats (state them in the report)

1. KLM models **expert, error-free** performance. Novices use the guide (250 ms dwell plus reading), and those
   times come from the study, not from this table.
2. The right-click menu prediction ignores visual search in the menu. With an extra M for finding the item,
   the menu path is 4.20 s, so the table's figure is the **generous** case for the menu.
3. The study itself compares PRISM conditions with each other (fixed vs contextual vocabulary, guide on vs
   off), not PRISM vs menus. This table is supporting context for the "why gestures" argument; it isn't a study
   result.

## To fill after the pilot

- [ ] F = median press-to-release time over correct, guide-off trials in the final block (from the exports).
- [ ] Recompute the PRISM column, and the predicted saving per command = usual-way time − (1.55 s + F).
