# The replay corpus — 200 recognitions (NFR-10)

`tools/replay/README.md` documents the fixture **format** and how to run the harness. This file
documents **what the corpus is made of**, so a reader can tell at a glance how much of it is human
data and how much is scripted.

```
node tools/replay/replay.mjs            # 200-row table
node tools/replay/replay.mjs --summary  # totals only
node tools/replay/replay.mjs --audit    # the session exports in sessions/
```

## Composition

| Provenance | Fixtures | What it is |
|---|---:|---|
| `real` | **28** | Operator strokes, **verbatim** — every sample of every trial of the two P-05 sessions in `sessions/`, replayed in the context it was drawn in. 4 969 recorded path points. |
| `real-recontextualised` | **84** | The same 28 human sample lists, each replayed under the **other three** contexts (FR-07). They carry `samplesFrom`, so the sample list is identical to the `real` fixture *by construction*, not by copying. |
| `synthetic` | **88** | Scripted coordinates: the 9 Phase 2 fixtures plus 79 added for Phase 4 to cover what 28 human strokes do not reach. |
| **Total** | **200** | Each replayed twice per run (`DEFAULT_PASSES`), so a run performs 400 recognitions. |

**Split, stated plainly: 112 of the 200 recognitions (56%) come from recorded human strokes; 88 (44%)
are synthetic.** No synthetic fixture is described as recorded, and `provenance` defaults to
`synthetic`, so an unlabelled fixture can only understate the human share.

Coverage: page 72, link 44, image 42, selection 42 · outcomes 142 `exact`, 40 `none`, 11 `prefix`,
7 `unarmed` · all **16** commands of the SRS §3.2 table are executed by at least one fixture, and both
absent `R` cells (image, selection) are asserted as absences.

## Where the human strokes come from

`sessions/P-05_session.json` (4 practice trials, condition A) and `sessions/P-05_session_1.json`
(24 test trials, condition C) — exported by the operator from the testbed on 2026-09-19 and copied
here unmodified. They are also what `--audit` reads.

**26 of the 28** verbatim fixtures expect exactly the tokens and command the *browser* logged at
capture time; the expectation is the operator's log line, never a replay result written back. The
other two need a note:

| Fixture | Why it is different |
|---|---|
| `real-s2-t10-page-none` | The log records an abandoned trial with no command. The path never leaves a 12.8 px neighbourhood of the press point, so it arms but can emit no token — the replay and the log agree that nothing runs. |
| `real-s2-t11-page-d` | The log records an abandoned trial with no command **and tokens `[]`**, because an abandoned record logs `[]` by rule (DECISIONS Q3) whatever was emitted. The stroke was written by `main.js` `reconcile()`, i.e. it never reached a release. The harness releases every path it replays, so this fixture asserts what the same samples do **on release**, derived by hand from the geometry: 46.2 px down crosses the 34 px threshold once (D, anchor re-set), and the return leg reaches only ~15 px from that anchor, so no second token. **Its outcome is not comparable with the log line**, and it is not counted as agreement anywhere. |

A session export records the path but **not how the press ended** — release, `pointercancel`, lost
button or lost focus all look the same afterwards. That is why an abandoned trial cannot be replayed
faithfully, and why `replayFixture` says so in its docstring.

## Naming

```
real-s2-t14-selection-u          real   session 2, trial 14, selection context, tokens U
swap-s2-t14-page-u               swap   the same samples, replayed under page
synth-cell-image-r               synth  one stroke per SRS §3.2 cell (this one is an absence)
synth-seq-page-d-r                      the two-token gestures, per context
synth-offtrie-page-d-l                  sequences that leave the trie (FR-05)
synth-gate-page-11px                    arm gate / token threshold, both strict (FR-01, FR-04)
synth-wobble|neardiag|flick|pause|return-<ctx>-...   stroke shapes, per context
synth-diag45|neartie|longdiag|dense|box|jitter|retrace|turn-...   the rest
```

`s1` is `P-05_session.json`, `s2` is `P-05_session_1.json`; `t<nn>` is that session's trial number.

## Two fields this directory uses that the format README does not yet list

| Field | Meaning |
|---|---|
| `provenance` | `real`, `real-recontextualised` or `synthetic` (default). Anything but `synthetic` must also carry `source`. |
| `source` | The session export and trial the samples were copied from, as text. |
| `samplesFrom` | Use the sample list of the named fixture instead of storing one. A fixture declares `samples` **or** `samplesFrom`, never both. |

## Adding to the corpus

The rule from `tools/replay/README.md` still holds and matters more at this size: **decide what the
stroke should do, write that into `expect`, then run the harness.** When a fixture fails, the
question is whether the *stroke* is what you meant to draw. Three of the Phase 4 fixtures failed on
first run because a "45-degree diagonal" generated at 2.86 px per sample is not an exact tie in
floating point; the geometry was fixed to whole pixels and the fractional case was kept deliberately
as `synth-neartie-link-down`, which expects the `D,R,D` it really produces. No expectation was
changed to match a result.
