# Trigger Decision Memo — Right-Drag

**Date:** 2026-09-19
**Phase:** 1 — Requirements & User Research · **Closes:** PLAN §Phase 1 exit criterion *"trigger chosen with
written rationale"*; SRS §2.4 constraint 2; SRS §2.5 A-1 (thresholds confirmed as starting values)

**Decision:** The PRISM gesture trigger is **right-drag** — secondary button held, pointer then moves more
than 10 px before release — fixed for the study testbed on both mouse and trackpad.

---

## 0. Provenance and working rules

- **Every number in this memo comes from `docs/pipeline/PILOT-RESULTS.md` and nowhere else.** That file is
  itself a lead transcription of the harness's *on-screen* block summaries, 2026-09-19; **the JSON export was
  not supplied**, so nothing here has been recomputed from raw trials. Figures labelled *lead-computed* in the
  source (mean durations, ranges) are relayed as such.
- **2 of 6 planned cells were run.** Four cells are written **"not piloted"** throughout. No cell has been
  filled by inference, analogy, or expectation.
- Per this task's working rules, `PRISM-HANDOFF.md` was **not opened**. Handoff §8 is addressed in §4 below
  through the quotation that `docs/pipeline/PILOT-RESULTS.md` carries of it, and is flagged there as relayed
  rather than read.
- Mechanism statements about the harness itself (arming rules, the context-menu gate, platform caveats) are
  cited to `tools/trigger-pilot/README.md`; those are design facts about the instrument, not pilot results.

---

## 1. What was measured

**Coverage: 2 of 6 cells.** 10 trials per cell, 20 trials total, one operator, one session.

| Trigger candidate | Device | Arm rate | False arms | Accidental context menus | Median press-to-arm |
|---|---|---|---|---|---|
| **right-drag** | **mouse** | **100% (10/10)** | **0** | **0** | **256 ms** |
| **right-drag** | **trackpad** | **100% (10/10)** | **0** | **0** | **274 ms** |
| alt-drag | mouse | not piloted | not piloted | not piloted | not piloted |
| alt-drag | trackpad | not piloted | not piloted | not piloted | not piloted |
| long-press-drag | mouse | not piloted | not piloted | not piloted | not piloted |
| long-press-drag | trackpad | not piloted | not piloted | not piloted | not piloted |

Supporting figures for the two cells that ran (same source): strokes completed 10/10 and 10/10;
*lead-computed* mean gesture duration 716 ms (mouse) and 683 ms (trackpad); press-to-arm range 93–319 ms
(mouse) and 7–433 ms (trackpad).

**Read the table as it is.** Right-drag is not reported here as the *best* candidate. It is reported as the
only candidate with measurements, and those measurements are clean on both devices.

---

## 2. Comfort notes: NOT COLLECTED

**No comfort notes were collected for any cell.** The operator declined to write them, so the harness's
comfort-note step (`tools/trigger-pilot/README.md`, procedure step 4) produced nothing for either block. There
is consequently **no evidence of any kind about hand strain, awkwardness, or subjective preference** for
right-drag, and none about the two unpiloted candidates.

No impression, recollection, or plausibility argument is substituted for that missing data anywhere in this
memo. Subjective load on the trigger is an **open question carried into the study**, where RTLX per block
(SRS §2.5 A-6) is the instrument that will speak to it.

---

## 3. Rationale for choosing right-drag

**What the measurements support.** On the two cells that ran, right-drag was *sufficient*: it armed on every
trial on both devices, produced no false arms, and let no native context menu escape. The decision rule this
phase actually applied was **"keep the SRS default unless it fails"** — right-drag is the default named in SRS
§2.4 constraint 2 and already written into FR-01/FR-02. It did not fail, on either device, so the default
stands.

**What the measurements do not support.** Right-drag was **not compared against Alt+drag or
long-press-then-drag by measurement**. No cell of either exists. Nothing in this memo may be read as
right-drag having won a comparison, because no comparison was run.

**Grounds for setting the other two candidates aside — explicitly *not* measurement.** Each ground below is
definitional, procedural, or a design judgement, and is labelled as such:

| Candidate | Ground | Kind of ground |
|---|---|---|
| alt-drag | Requires a modifier key, i.e. the keyboard hand, for what is otherwise a one-handed pointer technique (harness definition: "Alt held + left button"). | Definitional / design judgement — not measured |
| alt-drag | Adopting it would amend FR-01 and FR-02 under SRS §2.4 constraint 2 mid-baseline, at requirement-churn cost, with no data showing a benefit. | Procedural — not measured |
| long-press-drag | By construction it cannot arm faster than its own hold: the harness arms it only after the button is held still for ≥ 400 ms *before* movement, which exceeds both observed right-drag medians (256 / 274 ms) as a matter of the mode's definition, not as a measured result. | Definitional — not measured |
| long-press-drag | Same requirement-churn cost as above. | Procedural — not measured |
| both | Four remaining cells cost harness time inside a 2.0-week phase whose exit gate needed only *a* workable trigger (PLAN §Phase 1 exit criteria; SRS §2.5 A-1). They became worth running only if right-drag had failed. | Procedural / scheduling — not measured |

**Therefore:** Alt+drag and long-press-then-drag are **set aside, not beaten.** If right-drag later fails at a
scale the pilot could not see (macOS, Firefox, other hardware — see §4), both remain live candidates and the
four missing cells are the first thing to run. The lead ruling of 2026-09-19 separately keeps all three modes
alive as a *product* option in the extension demonstrator; that is unrelated to this study-testbed choice,
which is fixed across all 16 participants.

---

## 4. The trackpad question (handoff §8) — answered directly

**The risk, as relayed.** `docs/pipeline/PILOT-RESULTS.md` records handoff §8's joint-highest risk in these
words: *"right-drag is a mouse idiom, and this is a trackpad project"*, and pairs it with PLAN §Phase 1 risk 2,
*"No trigger works acceptably on a trackpad"* (High). `PRISM-HANDOFF.md` was not opened; this quotation is
relayed from the pilot-results file, which cites it.

**The answer: right-drag works on a trackpad.** The trackpad block matched the mouse block on every
categorical measure — 100% arm rate, 0 false arms, 0 accidental native menus, 10/10 strokes completed — and
the median press-to-arm differed by 18 ms (274 ms vs 256 ms), which the source calls negligible and which §5
below shows is confounded with order in any case.

**Risk status: RETIRED — and only inside this scope.**

| Scope dimension | Extent of the evidence |
|---|---|
| OS | **Windows 11 only.** macOS untested. |
| Browser | **Chrome only.** Edge and Firefox untested. |
| Hardware | **One machine** — its trackpad and one mouse. No second trackpad, no other pointing device. |
| Operator | **Single operator, n = 1**, one session, self-run. Not a participant sample. |
| Volume | **10 trials per device, 20 in total.** |
| Trigger mode | **right-drag only.** Trackpad viability of the other two modes is unknown. |
| Subjective | **Nothing** — no comfort notes (§2). Viability here means *mechanical* viability only. |

**What is expressly not retired.** The harness's own documentation warns that where a browser fires
`contextmenu` on button-*down* — it names **macOS, and Firefox on some platforms** — later movement cannot
gate the menu at all (`tools/trigger-pilot/README.md`, "Context-menu gate"). That is precisely the failure the
Windows/Chrome cells could not have exposed. **NFR-08 (3 browsers × 2 OS × mouse and trackpad, Phase 4) is
therefore untouched by this pilot** and remains the real discharge of cross-platform trigger viability. The
n = 1 retirement here licenses writing recognition code against right-drag; it does not license a claim that
right-drag works everywhere.

The companion finding for SRS §2.4 constraint 3 — **zero accidental context menus in 20 trials**, i.e. the
10 px gate held — is retired under exactly the same scope line: Windows 11 / Chrome / this hardware / n = 1.

---

## 5. Learning effect — why 256 ms is not a steady-state figure

**A within-block learning effect is visible in block 1 (mouse).** Press-to-arm falls from **313 / 287 / 315 ms**
in trials 1–3 to **93 / 152 / 96 ms** in trials 8–10, and gesture duration falls from **920 ms** (trial 1) to
**389 ms** (trial 10).

**Consequences, stated plainly:**

1. **The 256 ms median is inflated by the early trials and is *not* a steady-state figure.** Neither median in
   §1 may be quoted as "how long arming takes" for an experienced user. Both are *ten-trial medians spanning a
   novice-to-warmed transition*, and the mouse one spans most of it.
2. **Blocks 1 and 2 are not independent.** Block 2 (trackpad) followed block 1 (mouse) on the same person,
   already warmed up. **Order and device are confounded**, so neither the 18 ms median gap nor the trackpad
   block's flatness (~270 ms throughout, where the mouse block fell steeply) can be attributed to the device.
   The source reads that flatness as the learning effect having been spent in block 1 rather than as a device
   advantage, and warns the pair must not be read as a matched comparison of novice performance. This memo
   adopts that reading and adds no other.
3. **Useful signal for the protocol.** Ten trials was enough to leave the novice regime, which informs the
   study's practice-trial count (protocol §6.3).
4. **One flag forward, no action now.** The 256 ms median coincidentally sits on the 250 ms dwell threshold of
   FR-10. The two measure different things — press-to-arm is trigger latency, dwell gates the guide — but if
   they are comparable in size the guide may bloom while the user is still arming. **Flagged for Phase 4
   tuning; FR-10 is not changed on this evidence.**
5. **One anomaly, recorded rather than explained away.** Trackpad trial 6 armed in **7 ms**, which is not a
   plausible press-then-move: the pointer had already travelled ≥ 10 px by the time the button state
   registered — the finger was moving as it pressed, which is ordinary trackpad behaviour. It armed on a
   prompted trial (so it is not a false arm) and no menu escaped, but it shows the 10 px gate can be crossed
   *at press time* on a trackpad. This is the seed of §6.

---

## 6. Carried-forward measurement gap — FR-02 (Phase 2 obligation)

**The gap.** The harness counts **accidental menus** (a menu appeared when it should have been suppressed) and
scored 0 on both devices. It does **not** count the inverse: a **deliberate right-click whose menu was wrongly
suppressed** because the pointer drifted past 10 px during the press. **That quantity was never measured, on
either device.** Trackpad trial 6 (§5.5) shows drift-at-press is real on this hardware, so the untested
direction is the live one.

**Why it matters.** FR-02 is exactly the requirement at risk — *"real right-clicks must survive"* (SRS §2.4
constraint 3) — and the pilot's clean sheet says nothing about it.

**Phase 2 verification requirement (carried forward, not resolved here).** FR-02's VRM row verifies by Test:
*"Manually right-click (≤ 10 px) and right-drag (30 px) on the testbed; observe native menu"*, expecting
*"Menu opens for the click; suppressed for the drag"*, scheduled P2. That row does not name an input device,
so no VRM edit is needed to make the following binding — but Phase 2 must execute it accordingly:

1. **Run FR-02's manual verification on the trackpad as well as the mouse**, not mouse-only.
2. **Instrument and report the inverse count** — deliberate right-clicks whose menu was wrongly suppressed —
   alongside the accidental-menu count, so the gap closes with a number rather than an absence.
3. **No threshold change is justified on this evidence** (see §7). The 10 px gate is verified in Phase 2, not
   re-tuned in Phase 1.

---

## 7. Thresholds (SRS §2.5 A-1)

A-1 makes 10 px / 34 px / 250 ms **starting values, tunable during the pilot without changing requirement
structure**. Final values after the pilot:

| Threshold | Requirement | Final value | Moved by the pilot? | Evidence status |
|---|---|---|---|---|
| Context-menu / capture threshold | FR-01, FR-02 | **10 px** | **No** | Exercised in both cells: 0 accidental menus in 20 trials, arm rate 100%. The wrongly-suppressed direction is unmeasured (§6). |
| Token displacement | FR-04 tokenizer anchor | **34 px** | **No** | In force during both blocks (prompted strokes ≥ 34 px); 20/20 strokes completed. It was **never varied**, so there is no tuning evidence either way. |
| Dwell before guide | FR-10 | **250 ms** | **No** | **Not exercised** — the harness is a trigger rig and renders no guide. Untested, carried into Phase 4 with the §5.4 flag. |

**No threshold was moved by the pilot.** A-1's licence to tune was not used, and is not spent — tuning remains
available in later phases on better evidence.

---

## 8. Requirement amendment verdict (SRS §2.4 constraint 2)

**One line: FR-01 and FR-02 require NO amendment — the pilot selected right-drag, which is the trigger both
requirements already name, and no threshold moved.**

Constraint 2's amendment clause is conditional and its condition was not met: *"Requirements below name
right-drag; **if the pilot selects a different trigger**, FR-01/FR-02 are amended by the same thresholds."*
The pilot did not select a different trigger, so the clause never fires.

For the record, the wording that stands unchanged:

> **FR-01** — "The system shall begin gesture capture when the secondary (right) pointer button is pressed and
> the pointer then moves more than 10 px before release."

> **FR-02** — "The system shall allow the native context menu to open when the pointer moves 10 px or less
> between secondary-button press and release, and shall suppress it otherwise."

**`docs/SRS.md` is untouched by this memo, and this memo proposes no edit to it.** Nothing here joins the
pending-amendment batch held for user approval. The only requirement-side outputs of the pilot are the Phase 2
execution obligation in §6 and the Phase 4 flag in §5.4 — both are scheduling matters put to the lead as
proposals, not applied changes.

---

## 9. Carry-forward summary

| # | Item | Owner phase | Kind |
|---|---|---|---|
| 1 | FR-02 verification must include **deliberate trackpad right-clicks** and must report **wrongly-suppressed menus** (§6) | Phase 2 | Verification obligation |
| 2 | Cross-platform trigger viability — macOS, Edge, Firefox, other hardware — rides on **NFR-08**, not on this pilot (§4) | Phase 4 | Open risk |
| 3 | Guide dwell (250 ms) vs trigger latency (~256 ms) possible collision (§5.4) | Phase 4 | Tuning flag |
| 4 | **No comfort data exists** for any trigger; subjective load is first measured by RTLX in the study (§2) | Phase 5 | Open question |
| 5 | Alt+drag and long-press-then-drag are **unpiloted, not rejected on data**; four cells remain runnable (§3) | Any | Reserve |
| 6 | Practice-trial count in protocol §6.3 can lean on the ten-trial warm-up observation (§5.3) | Phase 3 | Design input |

*End of memo. Decision: right-drag. Scope of the evidence behind it: Windows 11, Chrome, one machine, one
operator, n = 1, 20 trials, mechanical measures only.*
