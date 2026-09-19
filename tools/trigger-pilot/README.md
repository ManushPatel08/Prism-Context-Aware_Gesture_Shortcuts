# Trigger pilot harness

**Date:** 2026-09-19 · **Phase 1 instrument.** Throwaway pilot rig for choosing the PRISM
gesture trigger (SRS §2.4 constraint 2, assumption A-1). It is **not** the gesture engine
and nothing outside `tools/trigger-pilot/` imports it — Phase 2 rewrites this logic properly
under `src/engine/`.

## Run it

Double-click `index.html`, or open it in the browser with `file:///.../tools/trigger-pilot/index.html`.
No server, no build step, no network requests: three local files (`index.html`, `pilot.css`,
`pilot.js`), zero dependencies. `pilot.js` is a classic script on purpose — `type="module"`
is blocked over `file://`.

## Procedure

Run one block per cell of *3 trigger modes × 2 input devices* (6 blocks, ~10 minutes):

1. Pick the input device you are actually holding (**mouse** or **trackpad**) and one trigger mode.
2. Press **Start 10-trial block**.
3. For each of the 10 trials the page prompts a direction. Perform the trigger inside the
   gesture area, stroke ≥ 34 px in the prompted direction, release.
4. After 10 trials the block summary appears. Write the **comfort note** for that mode while
   the feel is fresh.
5. Repeat for the next cell, then press **Export JSON** once at the end — the export contains
   every block of the session.

Supporting controls: **Skip this trial** (records a not-armed trial; also the keyboard-only
path through a block), **Redo last trial** (moves the last trial to `discardedTrials` and
re-prompts it — use it when a native menu ate the click), **Abort block** (discards the whole
block), and <kbd>Esc</kbd> to cancel an attempt in progress.

## Trigger modes

| Mode | Arms when |
|---|---|
| `right-drag` | Right button held, pointer then moves ≥ 10 px |
| `alt-drag` | Alt held + left button, pointer then moves ≥ 10 px |
| `long-press-drag` | Left button held still for ≥ 400 ms, *then* the pointer moves ≥ 10 px |

Only the selected mode arms. A press that is not the selected trigger (for example a plain
left drag in `alt-drag`) is logged under `strayPresses` and does not consume a trial.

## Context-menu gate (right-drag)

The native context menu is suppressed **only** once the pointer has moved ≥ 10 px during the
right-button press; a right-click under 10 px still opens the menu (SRS §2.4 constraint 3,
FR-02). Where the browser fires `contextmenu` on button-*down* (macOS, and Firefox on some
platforms) the menu cannot be gated by later movement — that block will show a high
`accidentalMenuCount`, which is exactly the finding the pilot exists to produce.

## Measures

Per trial: `block`, `trial`, `mode`, `device`, `prompt`, `armed`, `pressToArmMs`,
`nativeMenu`, `strokeCompleted`, `gestureDurationMs`, plus `observedDirection`,
`strokeDistancePx`, `maxDistancePx`, `menuSuppressed`, `holdSatisfied`, `movedBeforeHold`,
`button`, `altKey`, `skipped`, `recordedAt`.

Definitions:

- **armed** — capture started under the selected trigger's rules.
- **pressToArmMs** — `pointerdown` to the moment of arming (`null` when the trial never armed).
- **nativeMenu** — the OS context menu appeared during the attempt (accidental menu).
- **strokeCompleted** — armed *and* the release point is ≥ 34 px from the arm point in the
  prompted direction.
- **gestureDurationMs** — `pointerdown` to `pointerup`.
- **false arm** — capture armed while no trial was awaiting input (for example during the
  250 ms settle window between trials). Counted per block in `falseArms`.

Per block the page shows arm rate, false-arm count, accidental-menu count and median
press-to-arm ms; the export adds median gesture duration and the per-mode comfort notes.

## Export

`prism-trigger-pilot-<timestamp>.json`, downloaded locally:

```
{ tool, version, exportedAt, thresholds, environment, comfortNotes,
  blocks: [{ block, mode, device, startedAt, endedAt, aborted, summary }],
  trials: [...], discardedTrials: [...], falseArms: [...], strayPresses: [...] }
```

If the browser blocks the `file://` download, the same JSON is available under
**Copy the JSON instead**. No personal data is collected; `environment` holds only user agent,
language, screen size, device pixel ratio and the `(pointer: fine)` media-query result.

## Output of this task

The exported JSON feeds the Phase 1 trigger-pilot memo (`docs/memos/`) with the chosen trigger
and its rationale. Thresholds (10 px / 34 px / 400 ms) are the tunable starting values from
A-1; if the pilot changes them, the memo records the new values and FR-01/FR-02 are amended.
