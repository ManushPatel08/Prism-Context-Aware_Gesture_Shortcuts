# Stroke-replay harness

**Phase 2 instrument.** Replays scripted and recorded strokes through the *real* gesture engine,
headlessly, so recognition is regression-tested and provably deterministic. Each fixture stores a
named stroke — its sample list, the context it was drawn in, and the token sequence and command it
must produce — and the harness asserts the engine still produces exactly that.

`replay.mjs` imports `src/engine/engine.js`, `src/engine/trie.js` and `src/engine/tokenizer.js` and
drives them through a synthetic pointer-event source. It reimplements no tokenizer and no trie
logic, and touches no DOM: the engine takes its DOM surface by injection and its context as a value.

## Run it

```
node tools/replay/replay.mjs        # every fixture, pass/fail table, exit 1 on any mismatch
node tools/replay/replay.mjs --help
npm test                            # the same fixtures under node:test (tests/replay.test.js)
```

Output:

```
PRISM stroke replay - 9 fixtures - token threshold 34 px - arm gate 10 px - 2 passes each

RESULT  FIXTURE                      CONTEXT  TOKENS  COMMAND                 STATUS   REPLAY
PASS    armed-below-token-threshold  page     -       -                       prefix   2x same
PASS    context-link-down            link     D       open-in-background-tab  exact    2x same
...
replay: 9 fixtures - 9 passed - 0 failed - 0 diverged
replay: OK
```

A `FAIL` row is followed by a `FAILURES` block naming the fixture, its file, and one line per
mismatch (expected vs actual). The exit code is `0` only when every fixture matches and every pass
agrees; `1` on any mismatch, divergence or unreadable fixture; `2` on an unknown argument.

## Determinism (NFR-10)

Every fixture is replayed **twice** on a fresh engine and the canonical JSON of the two results must
be byte-identical — that is the `REPLAY` column. The clock the engine reads is an injected counter,
and the report prints no wall-clock time, no duration and no absolute path, so whole runs are
reproducible too:

```
node tools/replay/replay.mjs > a.txt
node tools/replay/replay.mjs > b.txt   # a.txt and b.txt are byte-identical
```

## Fixture format

One fixture per file, `tools/replay/fixtures/<name>.json`. The file name (without `.json`) must
equal `name`. Fixtures are loaded in file-name order. Validation is strict — a malformed fixture
fails the run rather than silently changing what is asserted.

Shape (samples abridged — the real `down-then-right.json` stores the whole path):

```json
{
  "name": "down-then-right",
  "description": "VRM FR-04 procedure: 100 px down then 100 px right.",
  "requirements": ["FR-04", "FR-09"],
  "context": "page",
  "samples": [
    { "x": 300, "y": 150 },
    { "x": 300, "y": 160 },
    { "x": 400, "y": 250 }
  ],
  "expect": {
    "tokens": ["D", "R"],
    "command": "close-tab",
    "status": "exact"
  }
}
```

| Field | Required | Meaning |
|---|---|---|
| `name` | yes | Fixture id; must match the file name. |
| `description` | no | Why the stroke exists; quote the VRM procedure where there is one. |
| `requirements` | no | Requirement ids this stroke exercises, e.g. `["FR-04"]`. Documentation only. |
| `context` | yes | The context the stroke was drawn in, passed to the engine as a value (`page`, `link`). |
| `samples` | yes | The stroke: ≥ 2 points in CSS pixels, capture order. `x` grows right, `y` grows **down**. |
| `expect.tokens` | yes | The exact token sequence the stroke must produce (FR-04). `[]` when none. |
| `expect.command` | yes | The command the active context's trie must resolve to, or `null` (FR-05, FR-07). |
| `expect.status` | yes | `exact`, `prefix`, `none` or `unarmed` (see below). Only `exact` may name a command. |
| `expect.executed` | no | Defaults to `status === "exact"`. Set it only to assert a deviation. |
| `expect.armed` | no | Defaults to `status !== "unarmed"`. Whether the 10 px arm gate was crossed (FR-01). |

Each sample is `{ "x": number, "y": number }` with an optional `"t"` (ms). `t` is carried through to
the synthetic event's `timeStamp` so recorded strokes keep their timing, but recognition ignores it —
it can never make a replay non-deterministic.

**How samples are replayed.** The first sample is dispatched as `pointerdown` with the secondary
button, every middle sample as a `pointermove` (reported through `getCoalescedEvents()`), and the
last sample as `pointerup`. One stored sample is therefore exactly one captured path point, which is
what lets the harness check FR-03's count equality.

**Statuses.**

| `status` | Meaning |
|---|---|
| `exact` | The sequence is a complete gesture in that context; the command executes on release. |
| `prefix` | The path exists in the trie but carries no command. Nothing executes (FR-05). |
| `none` | The sequence leaves the trie (or the context is unknown). Nothing executes (FR-05). |
| `unarmed` | The press never crossed the 10 px gate: a right-click, not a gesture (FR-01). |

**Checked on every fixture**, regardless of what it expects: no command runs before the button is
released (FR-09), at most one command runs per release, the engine ends in `idle` (FR-05), the
captured path-point count equals the replayed sample count (FR-03), and the `onToken` stream matches
the committed sequence.

## Fixtures

| Fixture | Context | Tokens | Outcome | Covers |
|---|---|---|---|---|
| `straight-down` | page | `D` | `scroll-to-bottom` | Clean 100 px drag, dense samples; duplicate suppression. |
| `down-then-right` | page | `D,R` | `close-tab` | VRM FR-04 procedure, first stroke. |
| `wavering-down` | page | `D` | `scroll-to-bottom` | VRM FR-04 procedure, second stroke: 200 px down with ±8 px wobble. |
| `sub-threshold-nudge` | page | — | nothing (`unarmed`) | 5 px nudge: below the arm gate, so no capture at all. |
| `armed-below-token-threshold` | page | — | nothing (`prefix`) | 20 px drag: armed but under the 34 px token threshold. |
| `unmatched-right-left` | page | `R,L` | nothing (`none`) | VRM FR-05 procedure: unmatched release executes nothing. |
| `context-page-down` | page | `D` | `scroll-to-bottom` | VRM FR-07: the same stroke under `page`… |
| `context-link-down` | link | `D` | `open-in-background-tab` | …and under `link`. Sample lists are identical by construction. |
| `fast-sparse-down-right` | page | `D,R` | `close-tab` | Fast flick: 270 px in four samples, one event carrying a 120 px jump. |

The vocabulary is `PHASE2_VOCABULARY` in `src/engine/trie.js` (page `D`, `D,R`, `U,R`; link `D`).
The full 16-command study vocabulary is FR-08, Phase 3 — do not extend the fixtures to it here.

## Adding a stroke

1. Drop a new `<name>.json` into `fixtures/` in the format above. Scripted coordinates are fine;
   a recorded stroke only needs its client-coordinate samples converted into `samples` (and, if the
   recording has timings, `t`).
2. Run `node tools/replay/replay.mjs`. A new fixture whose expectations are guesses will fail —
   read the `FAILURES` block, confirm the engine's behaviour is *correct*, then write that behaviour
   into `expect`. Never copy an actual result into a fixture without deciding it is right; that turns
   a regression test into a rubber stamp.
3. `npm test` picks the fixture up automatically — `tests/replay.test.js` generates one test per
   file — and `npm run verify` is the gate.
