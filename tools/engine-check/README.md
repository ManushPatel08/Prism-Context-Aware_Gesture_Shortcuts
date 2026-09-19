# Engine check — browser verification for FR-01, FR-02, FR-03

**Phase 2 verification instrument.** It drives the real `src/engine/` modules against real
pointer events so that the three requirements Node cannot close are evidenced by a human in a
browser.

- **FR-01** — right-drag over 10 px starts capture; a 5 px drag does not.
- **FR-02** — the native context menu survives a short right-click and is suppressed on a
  30 px right-drag. **Manual by definition:** `node:test` can only assert that
  `preventDefault()` was or was not called. Whether a menu actually *appears* is visible
  only here.
- **FR-03** — every `getCoalescedEvents()` sample is logged; the logged path-point count
  equals the browser-reported coalesced-event count (A-8 covered).

**What this is not.** It is not the testbed (Phase 3) and it is not a second engine. It
imports `src/engine/engine.js`, `tokenizer.js` and `trigger-controller.js` and injects this
page's pad element into them; no engine logic is reimplemented, copied or stubbed. Nothing
outside `tools/engine-check/` imports these files. Four files, zero dependencies, no network
requests.

---

## Status after operator run 1 — read this before running anything

`docs/pipeline/ENGINE-CHECK-P2.md` records the lead's analysis of operator run 1
(2026-09-19, Chrome 153 / Windows 11).

- **FR-01 is closed** (cases A and B passed) and **FR-03 is closed** (case F: 175 = 175 and
  230 = 230 logged vs browser-reported samples, `getCoalescedEvents` available). **Neither
  needs to be repeated.** Run A, B and F again only if the engine changes.
- **FR-02 is still open.** The engine's own logic passed — 21 of 21 contextmenu decisions
  obeyed the 10 px gate with no exception — but the page's FR-02 *evidence* was not
  trustworthy, and the one question that mattered was never asked.

Two defects were fixed in this page (task P2-T10); the engine was not touched.

1. **Context-menu evidence leaked between cases.** Run 1 produced a record claiming
   `enginePreventedDefault: true, gateDistancePx: 6, contextMenuEvents: 3` for a press the
   engine had logged as `suppressed=false` at 6.04 px. Evidence is now scoped to a single
   press, and a record that disagrees with the engine log is stamped `INVALID` instead of
   pass or fail.
2. **Case E tested nothing.** It ran on a **mouse**, and its three "failures" were drifts of
   67, 83 and 122 px — gestures, not drifts, which FR-02 is *supposed* to suppress. The case
   now refuses any device but the trackpad and classifies by the drift it measured.

**So the job now is FR-02, and mostly case E, on a trackpad.**

---

## Running the page

The page imports the real `src/engine/` ES modules, so it **must be served over http**. A
`file://` page has a `null` origin and every browser in scope blocks its module imports, so
double-clicking `index.html` cannot work (lead ruling: `docs/pipeline/DECISIONS.md` §Phase 2,
"P2-T5 blocker"). From the project root:

```
npm run serve
```

`tools/serve.mjs` is built from Node built-ins only — nothing is installed and nothing is added
to `package.json`'s dependencies, so NFR-09 stays intact. It serves the project root on
loopback and prints the exact URL to open:

```
serve: open      http://localhost:8080/tools/engine-check/index.html
```

Open that URL in the browser you are verifying. Leave the server running for the whole session,
stop it with <kbd>Ctrl</kbd>+<kbd>C</kbd> afterwards, and record in the run notes that the page
was served, not opened from `file://`.

If port 8080 is busy the server says so and suggests a free one instead of throwing a stack
trace. Choose the port yourself with `npm run serve -- 3000`, `npm run serve -- --port=3000` or
`PORT=3000 npm run serve`; `npm run serve -- 0` lets the operating system pick one and prints it.

### If a red banner says "Open this page over http://localhost"

The page was opened from `file://` and nothing on it has run — the console shows something like
*"Access to script at 'file:///…/check.js' from origin 'null' has been blocked by CORS policy"*.
This is a browser rule, not a bug in the page. Start the server as above and open the printed
URL instead. The banner is shown only on a `file://` origin; over http it never appears.

**Do not work around it by copying engine code into the page** — the whole point of this
instrument is that it exercises the real modules. Launching Chrome with
`--allow-file-access-from-files` is not the answer either: it weakens the browser's own security
model, and a served page is the deployment shape the SRS already names (§2.3).

The page still makes no network calls of its own: the server hands it three local files plus the
engine modules, and nothing else.

### Checking that the server only serves the project root

`tools/serve.mjs` refuses any request path containing a `..` segment, raw or percent-encoded.
The check is textual and runs before any file is opened, so the file is never read. With the
server running, in a second terminal:

```
curl -i --path-as-is "http://localhost:8080/../package.json"      # expect 403
curl -i "http://localhost:8080/..%2f..%2fpackage.json"            # expect 403
curl -i "http://localhost:8080/tools/engine-check/index.html"     # expect 200, text/html
curl -i "http://localhost:8080/src/engine/engine.js"              # expect 200, text/javascript
```

Observed on Windows 11, Node v24.15.0, curl 8.18.0: `403`, `403`, `200 text/html; charset=utf-8`,
`200 text/javascript; charset=utf-8`. Directory listings are off, and the server binds to
loopback only, so nothing is exposed on the network.

---

## The procedure (about 5 minutes)

Run the six cases **in order** on a first run. **After run 1, FR-01 (cases A and B) and
FR-03 (case F) are closed and need not be repeated** — go straight to C, D and E, and give
case E the trackpad repetitions it never got.

Each case is a single gesture. If you perform a gesture that does not match its own
instruction, the page says so and **discards the attempt** — that is a retry, not a failure,
so just press the Start button again.

**Four verdicts, not two.** `PASS` and `FAIL` are scores. `HAZARD` (case E's 10–30 px zone)
and `INVALID` (bad trial, or evidence the engine log contradicts) are findings: they are
counted on their own lines in section 6 and are never added to the pass/fail totals, so a run
of hazards cannot read as a clean pass.

1. **Serve the page.** ES modules do not load over `file://`, so this page has to be opened
   over http. From the project root run:

   ```
   npm run serve
   ```

   Then open the `http://localhost:…` URL the server prints for this page — by default
   `http://localhost:8080/tools/engine-check/index.html`. Leave the server running for the
   whole session. If a red banner tells you to do exactly this, you are still on `file://`.

2. **Set the environment** (section 1). Choose the **browser** and the **operating system**;
   the Start buttons stay locked until both are set. Optionally add your initials.
   **The input device is chosen on each case, not here.** Every case has its own *Input
   device for this case* selector and its Start button stays disabled until you set it, so a
   verdict can only ever be stamped with the device you named for that case. One global
   choice is what labelled all six of run 1's cases `mouse`. Change device mid-attempt and
   the record is marked `INVALID`.

3. **Case A — FR-01, a 30 px right-drag must arm.** Press *Start case A*. In the pad, hold the
   **right** button down, move at least **30 px**, release.
   **PASS = the engine reached the `capturing` state.** Watch the live state readout: it
   should go `idle → pending → capturing → idle`, and the pad turns green while capturing.

4. **Case B — FR-01, a 5 px right-drag must not arm.** Press *Start case B*. Right-press in
   the pad, move **no more than 5 px**, release. Dismiss the native menu with <kbd>Esc</kbd>.
   **PASS = the engine never entered `capturing`.**

5. **Case C — FR-02, a short right-click keeps its menu.** Press *Start case C*. Right-click
   in the pad, keeping the pointer within **10 px**. **Look at the screen.** Dismiss the menu,
   then press the button that matches what you saw.
   **PASS = the native context menu appeared.**

6. **Case D — FR-02, a 30 px right-drag suppresses its menu.** Press *Start case D*. Right-drag
   at least **30 px** in the pad and release. **Look at the screen**, then answer.
   **PASS = no native context menu appeared.**

7. **Case E — FR-02, trackpad right-click drift. This is the open question.** Set this
   case's device to **trackpad** and use the trackpad; on any other device the case
   **refuses to record** and says why, because on a mouse it measures nothing. Press
   *Start case E*. Then, in the pad:

   > **Right-click exactly as you normally would, and let the finger drift only as much as
   > happens naturally. Do not drag.**

   Do not try to hold the finger still either — the drift *is* the measurement. **Look at the
   screen**, dismiss anything that opened, then answer. The page classifies the trial by the
   drift it measured, not by an opinion about it:

   | Measured drift | Verdict |
   |---|---|
   | **under 10 px** | menu expected: it appeared = **PASS**; it did not = a genuine **FAIL** worth investigating |
   | **10–30 px** | **HAZARD** — recorded with the drift and whether a wanted menu was lost. This is the finding the case exists to produce. Not a pass, not a fail. |
   | **over 30 px** | **INVALID — that is a gesture, not a drift.** Suppressing the menu there is correct, so the trial says nothing about drift. Redo it; it is excluded from the counts. |

   Run the case **at least three times**. Report the drift numbers and the hazard count. A
   threshold is tuned in the pilot with participants (SRS A-1) — never from one trial, and
   never by this page.

8. **Case F — FR-03, counts must match.** *Closed in run 1 — skip unless the engine changed.*
   Press *Start case F*. Right-drag **one** stroke of at least **100 px**, **moving quickly**
   so the browser has something to coalesce, then release.
   **PASS = the logged path-point count equals the browser-reported total** — the panel shows
   both numbers and prints `none — counts are equal` under *Discrepancy*. Any other value is
   the exact discrepancy and is a FAIL.

9. **Read section 6 before exporting.** Pass/fail, hazard and invalid are on separate lines.
   Any `INVALID` trial must be re-run: an `INVALID — instrument disagreement` means the page's
   own evidence did not match the engine log for that press, and an `INVALID` case E means the
   trial was a gesture, not a drift. Neither counts for anything.

10. **Export.** In section 6, press **Export JSON**. If the browser blocks the download, open
    *Copy the JSON instead* and copy the payload out of the textarea. Attach it to the Phase 2
    VRM evidence.

**Controls.** *Cancel current attempt* (next to the pad) abandons an attempt without recording
anything; <kbd>Esc</kbd> does the same while the page is waiting for a gesture (it is
deliberately ignored while the page is waiting for your menu answer, because <kbd>Esc</kbd> is
also how you dismiss the menu). *Clear results* empties the results table.

---

## Why case E exists, and why it measures instead of judging

`docs/pipeline/PILOT-RESULTS.md` records that the Phase 1 harness counted **accidental menus**
(a menu appeared when it should have been suppressed) but never the inverse: **a deliberate
right-click whose menu was wrongly suppressed** because the pointer drifted past 10 px during
the press. Trackpad trial 6 armed in 7 ms, which means the 10 px gate can be crossed *at press
time* on a trackpad. FR-02 is exactly the requirement at risk — SRS §2.4 constraint 3 says real
right-clicks must survive. Case E measures that direction, on a trackpad, with the operator's
intent recorded. **No threshold change is justified from this page alone**; report the numbers.

Run 1 showed why "did your menu appear?" is not enough on its own. Three case E trials drifted
67, 83 and 122 px and were scored FAIL — but at those distances suppression is the requirement
working, not failing. So the case now brackets the drift it actually measured:

- **under 10 px** is below the gate, so the menu must survive; anything else is a real defect;
- **10–30 px** is the hazard zone and is reported as a hazard rather than scored. Run 1's own
  log shows why it matters: six presses armed at 11.3–23.4 px and produced **no token at all**
  (below the 34 px token threshold), so the user lost the menu and got nothing in return;
- **over 30 px** is a deliberate gesture — invalid as drift data, and excluded.

The case also refuses to record on anything but a trackpad, because mouse drift is not the
phenomenon under test and run 1 spent all three trials on a mouse.

---

## What the page records

Two independent readings are taken for every attempt, and neither is allowed to stand in for
the other:

| Source | What it gives |
|---|---|
| The engine's own structured log (`getLog`, `getLogByType`) | state transitions, arm distance and press-to-arm, path-point count, whether the gate called `preventDefault` |
| A witness listener on `document`, capture phase | the browser's own coalesced-event counts, and `event.defaultPrevented` read **after** the engine's gate has run |
| You | whether a native menu actually appeared on screen |

The witness filters events by exactly the controller's rules (secondary button, same pointer
id, same button-lost bail-out) so the two counts cover the same events, but it calls
`getCoalescedEvents()` itself and classifies every event as *coalesced*, *empty-list* or
*raw fallback*. The engine's harvesting is never trusted for the number it is being checked
against.

**FR-02 evidence is scoped to one press.** A press scope opens when the witness sees the
press — before the engine has logged anything for it — and closes at the next pointerdown, at
the start of another case, or at the verdict, whichever comes first. Each `contextmenu` event
is paired, at the instant it fires, with the engine's own log entry for that same event, and
filed in the open scope or nowhere. Counters are never derived from "everything logged since
the press", which is how run 1 attributed three contextmenu events and a `preventDefault` that
belonged to other presses to a 6 px right-click. The exported record carries the window
(`windowStartSeq`, `windowEndSeq`, `windowClosedBy`), the per-event pairing, and
`engineLogSlice` — the engine's own entries for that press and no other.

**A record may never contradict the engine log.** Before a verdict is stamped, the scoped
evidence is re-derived a second way from the engine log slice and the two are compared. If the
counts differ, if a browser event has no matching engine decision, if `suppressed` and
`defaultPrevented` disagree for the same event, if the device changed mid-attempt, or if you
report a menu for a press whose only contextmenu events were suppressed and confirmed
`defaultPrevented` — then the record is stamped **`INVALID — instrument disagreement`**,
reported separately, and excluded from pass/fail. The engine log is the authority; a
disagreement is a fault in this page, and it says so rather than publishing a verdict.

**FR-03 arithmetic.** `browser total = coalesced samples + empty-list events + raw-fallback
events`. The empty-list and raw-fallback terms are there because `pointerdown` and `pointerup`
normally report an empty coalesced list, and the controller falls back to the raw event for
one sample in that case (A-8). The panel prints all four numbers plus the delta, so a
discrepancy is always attributable.

**A-8.** The panel states whether `getCoalescedEvents` was available. If it is absent, the
engine logs raw pointer events instead, the fallback count is non-zero, and both facts appear
in the panel and in the export. The limitation is recorded, never silently absorbed.

---

## Export payload

`prism-engine-check-<timestamp>.json`, downloaded locally. **Payload version 2.0.0** (run 1
exported 1.0.0; the shapes are not interchangeable):

```
{ tool, version, exportedAt, requirements, thresholds,
  operatorEnvironment: { browser, os, operator, inputDevicesUsed: [...],
                         inputDeviceByCase: { caseId: device } },
  detectedEnvironment: { userAgent, language, devicePixelRatio, screen…, pointerFine,
                         getCoalescedEventsSupported },
  summary: { "FR-01": {passed, failed, hazard, invalid, scored, covered, total},
             "FR-02": …, "FR-03": …,
             total, passed, failed, hazard, invalid, scored, note,
             unattributedContextMenuEvents },
  verdicts: [ { index, requirement, caseId, caseLetter, caseLabel, expected,
                verdict, verdictReason, scored, observed, message,
                operatorAnswerMenuAppeared, browser, os,
                inputDevice, inputDeviceAtRecord, requiredDevice,
                operator, recordedAt, evidence } ],
  engineLog: [ … ] }
```

- There is **no session-wide `inputDevice`**. Each verdict carries the device chosen on its own
  case (`inputDevice`), the device selected when it was stamped (`inputDeviceAtRecord`) and the
  device the case demands (`requiredDevice`, `trackpad` for case E, otherwise `null`). A
  mouse-only run can no longer present itself as having covered the trackpad case.
- `verdict` is `pass`, `fail`, `hazard` or `invalid`; `scored` is true only for the first two,
  and `verdictReason` names why a record is a hazard (`drift-in-hazard-zone`) or invalid
  (`gesture-not-drift`, `instrument-disagreement`).
- `evidence.contextMenu` holds the press-scoped menu evidence: the window
  (`windowStartSeq`, `windowEndSeq`, `windowClosedBy`), the per-event `decisions` pairing
  engine and browser, `engineLoggedInWindow`, and `agreement: {consistent, problems}`.
- `evidence.engineLogSlice` is the engine's own log entries for that one press, so any verdict
  can be re-derived from the log it was drawn from without trusting this page's arithmetic.
- `engineLog` is still the whole session's log with per-event `samples` entries dropped and
  capped at the last 400 entries. No personal data is collected beyond the optional initials
  you type.

---

## Known platform caveats

- **`contextmenu` timing.** Windows and macOS fire `contextmenu` *after* `pointerup`; the
  controller latches the suppression across the release to cover that. Where a platform fires
  `contextmenu` on button-*down* instead, later movement cannot gate it, so case D will fail
  on that platform. That is a real finding about the platform — record it, do not retune the
  gate.
- **Pointer type.** Windows reports `pointerType: "mouse"` for a trackpad too, which is why
  the input device is an operator choice per case rather than something detected. The page
  cannot tell whether you really used the trackpad for case E — it can only record what you
  declared, refuse anything but `trackpad`, and stamp the declaration on the record.
- **Benign `coalesced-fallback` entries.** Every stroke logs exactly two `coalesced-fallback`
  entries with reason `empty-list`, both on `pointerdown`: Chrome returns an empty coalesced
  list on the initial press and the engine correctly falls back to the raw event. Expected
  behaviour, documented in `ENGINE-CHECK-P2.md` — do not read it as a defect.
- **Keyboard.** Every control on the page is keyboard-operable and shows a focus ring. The
  gesture pad itself cannot be: FR-01/02/03 are pointer-device requirements. The pad is
  focusable so a keyboard user can reach and read its state.

## Scope

Phase 2 only. This page verifies FR-01, FR-02 and FR-03 and nothing else — FR-04, FR-05,
FR-07 and FR-09 are covered by `tests/` under Node, and FR-06 (DOM context resolution) is
Phase 3. Delete or archive this instrument only when the lead says the Phase 2 VRM rows are
closed.
