# Phase 2 browser verification — operator run 1

Operator run 2026-09-19T15:57Z. Chrome 153, Windows 11, **input device recorded as `mouse` for all six cases.**
Source: `prism-engine-check-2026-09-19T15-57-07-280Z.json`. Analysed by the lead against the raw `engineLog`.

## Headline

The page reported **7 pass / 4 fail**. On inspection **the engine passed every case it was actually asked.**
All four failures are instrument or procedure artifacts, not engine defects. Detail below — but the
consequence is that **FR-01 and FR-03 close, and FR-02's real open question was never tested.**

## FR-01 — PASS (closed)

| Case | Observed | Verdict |
|---|---|---|
| A — 30 px right-drag must arm | armed, 211.3 px, `pending>capturing>idle`, press-to-arm 212.2 ms | PASS |
| B — 5 px right-drag must not arm | not armed, 3.4 px, `pending>idle` | PASS |

## FR-03 — PASS (closed)

| Case | Logged | Browser-reported | Delta |
|---|---|---|---|
| F run 1 | 175 | 175 | **0** |
| F run 2 | 230 | 230 | **0** |

`getCoalescedEvents` available: **yes** (A-8 satisfied, no fallback path needed). 175 points came from 48
pointer events and 230 from 61 — a 3.6–3.8× amplification, which is precisely the sample loss FR-03 exists to
prevent. Without coalesced capture this engine would be discarding roughly three quarters of every fast stroke.

**Benign artifact to document, not fix:** every stroke logs exactly 2 `coalesced-fallback` entries with reason
`empty-list`, both on `pointerdown`. Chrome returns an empty coalesced list on the initial press; the engine
correctly falls back to the raw event. This is expected behaviour and must not be read as a defect later.

## FR-02 — engine logic PASS, operator question NOT ANSWERED

**The decisive evidence.** The engine logged 21 contextmenu decisions across the session. Every one obeys the
10 px gate with no exception:

| Distance at decision | Suppressed? |
|---|---|
| 0.00, 0.00, 3.40, 6.04, 8.11, 8.67 px | **false** — menu kept |
| 11.33, 11.33, 15.33, 18.68, 21.05, 22.09, 23.42, 36.67, 67.35, 83.30, 95.52, 122.30, 211.34, 424.67, 512.71 px | **true** — menu suppressed |

Cleanly separated at 10 px, 21/21 correct. There is no threshold bug.

### Why the four failures are not engine failures

1. **Case C, first attempt (8.7 px) — scored FAIL.** The engine logged `suppressed=false` at 8.67 px, i.e. it
   did *not* interfere, and the browser confirms `defaultPrevented=false`. The operator nonetheless reported no
   menu. Re-run at 8.1 px produced the menu and passed. Most likely an observation slip on the first attempt;
   the engine did nothing wrong in either.
2. **Case C retry evidence is mis-attributed — INSTRUMENT BUG.** That passing record carries
   `enginePreventedDefault: true`, `gateDistancePx: 6`, `contextMenuEvents: 3`. But the engine log shows the
   6.04 px decision was `suppressed=false`, and one case cannot legitimately own three contextmenu events. The
   page is not scoping its contextmenu counters per case, so evidence from earlier cases leaks into later
   records. Its own PASS message flags the contradiction. **Any FR-02 evidence this page exports is untrustworthy
   until this is fixed.**
3. **Case E, three FAILs — the case was not executed as designed.** Recorded drifts were **67.3, 122.3 and
   83.3 px**. Suppressing the menu at those distances is *correct* — that is a gesture by any definition, not a
   drift. The case scored them FAIL only because it expects a menu to survive. The instruction said "let your
   finger slide slightly" and the trials moved up to 122 px.
4. **Case E ran on a mouse.** `inputDevice` is `mouse` for all six cases. Case E exists to test *trackpad*
   drift-at-press, the inverse failure flagged in `PILOT-RESULTS.md`. On a mouse it tests nothing of the kind.

### What this leaves genuinely open

**The trackpad drift question is untested.** It remains the one real FR-02 risk: whether a user who means to
right-click, on a trackpad, drifts past 10 px and silently loses their menu.

The session does contain a hint worth keeping. Six presses armed at 11.3–23.4 px and produced **no token at
all** (below the 34 px token threshold) — they were too small to be gestures, yet every one suppressed the
menu. Nothing but distance separates a jittery click from a gesture: no dwell time, no token requirement.
A user who right-clicks and wobbles 11 px loses the menu and gets nothing in return.

**Not a change request.** SRS FR-01/FR-02 fix the 10 px threshold and A-1 makes it tunable in *pilot*, not by
lead fiat mid-phase. Recorded here for Phase 4 tuning with real participants.

---

# Operator run 2 — 2026-09-19T16:31Z (after P2-T10)

Payload v2.0.0. **6 scored, 6 pass, 0 fail, 0 hazard, 0 invalid.** Case E device: **trackpad** (per-case
device now recorded; the other five cases remain mouse).

## The instrument fix is verified

Every record reports `agreement.consistent: true` with an empty `problems` list, `engineLoggedInWindow: 1`,
disjoint `windowStartSeq`/`windowEndSeq` ranges, and `unattributedContextMenuEvents: 0`. The exact defect from
run 1 is gone: the 6.0 px click now reads `enginePreventedDefault: false, gateDistancePx: 6`, matching engine
log seq 186 (`suppressed=false`). FR-02 evidence is trustworthy from this run onward.

## FR-02 — PASS against its VRM row

The VRM pass criterion is "Menu opens for the click; suppressed for the drag." Both halves are now evidenced
by a human in a real browser:

| Case | Distance | Engine | Operator saw | Verdict |
|---|---|---|---|---|
| C — short right-click | 6.0 px | not suppressed | menu appeared | PASS |
| D — 30 px right-drag | 62.1 px | suppressed, latched | no menu | PASS |
| E — trackpad right-click | 0.0 px | not suppressed | menu appeared | PASS |

**FR-02 closes.** FR-01, FR-02 and FR-03 are all now verified in-browser.

## The dead band — a real finding, beyond the VRM row

Case E ran **one trial**, at 0.0 px drift. That is a pass but not a characterisation; n=1 cannot tell us how
often a natural trackpad right-click drifts past the gate. However, pooling **every** press the engine logged
across both sessions gives a usable picture:

| Press distance at the contextmenu decision | Count (of 32) |
|---|---|
| under 10 px — menu kept | 12 |
| **10–30 px — menu suppressed, no gesture possible** | **9 (28%)** |
| over 30 px — a real gesture | 11 |

Hazard-band distances observed: 10.7, 11.3, 11.3, 11.6, 15.3, 18.7, 21.1, 22.1, 23.4 px.

**Zero of those nine could ever have produced a command.** A token needs >34 px (FR-04); every one of these
died below that. So each armed capture, suppressed the user's context menu, and delivered nothing — a dead
band between 10 px and 34 px where the user loses the menu and gains no gesture.

**Interpretation, stated honestly.** These 32 presses were deliberate test gestures, not natural clicking, so
28% is *not* an incidence rate for real use. What it does establish is that the band is easy to land in and
that its failure is silent. Two independent operator sessions hit it repeatedly without trying to.

**Why nothing changes now.** FR-01/FR-02 fix the 10 px gate and A-1 makes thresholds tunable **in the pilot**,
not by lead decision mid-phase. The Phase 4 pilot (3–4 people) is the correct instrument for this and is
explicitly designed for threshold tuning. Carried forward as a Phase 4 input with the evidence above.

**Options for Phase 4 to weigh — do not pre-judge:** raise the arm gate toward the token threshold; require a
token before suppressing rather than mere distance; or restore the menu on a release that produced no token.
The third preserves both behaviours and costs nothing at stroke time, but it is a design change and needs
piloting, not assertion.

## Operator's subjective report — "at speed" exit criterion

Verbatim: *"medium stroke feels reliable and I am not sure about others but mouse seems more comfortable to me."*

**Exit criterion "a stroke reliably fires commands at speed, on a trackpad" is PARTIALLY met.**
Medium-speed strokes are reported reliable. Fast and slow extremes are **not confirmed** — the operator did
not feel able to judge them, and no case was designed to isolate speed. Do not record this criterion as fully
satisfied.

**Objective evidence does support speed within the range actually exercised.** Case A covered 145.6 px in
530.7 ms, case F 220.7 px in 628.7 ms, case D 62.1 px in 811.5 ms — all armed, tokenised and returned to idle
correctly, and FR-03 showed **216 logged = 216 browser-reported** samples on the fastest of them. No sample
loss at the speeds tested. What is missing is the deliberate fast-stroke extreme, not evidence of a problem.

**Device preference — record, do not act on.** The operator finds the **mouse** more comfortable than the
trackpad. This is n=1 and the operator is the developer, not a participant, so it is weak evidence for the
study-device decision — but it bears directly on an open question and on the project's framing:

- `DECISIONS.md` Phase 1 Q1's device half is **still open**: the study runs on one device, undecided.
- `PRISM-HANDOFF.md` §8 frames PRISM as "a trackpad project" and ranks the trackpad trigger as a top risk.
  If the developer prefers the mouse and the study runs on a mouse, that framing weakens — the trackpad
  constraint was part of the project's motivation, not an incidental detail.
- NFR-08 is unaffected either way: the suite must pass on **both** mouse and trackpad regardless.

**This is the student's call, not the lead's.** Flagged for decision before Phase 4's pilot, which is where
device and thresholds are settled together.

## Actions

- **P2-T10** — fix the per-case evidence scoping and redesign case E (below). Blocks FR-02 closure.
- Re-run case E on a **trackpad** after the fix. FR-01 and FR-03 need no re-run.
