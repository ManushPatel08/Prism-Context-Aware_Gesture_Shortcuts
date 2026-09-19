# Trigger pilot — recorded results

Source: transcribed by the lead from the harness's on-screen results, 2026-09-19 (the JSON export was not
supplied; these are the displayed values, not the export file). **2 of 6 planned cells were run.**

## Coverage

| Mode | Mouse | Trackpad |
|---|---|---|
| right-drag | **run** | **run** |
| alt-drag | not piloted | not piloted |
| long-press-drag | not piloted | not piloted |

**No comfort notes were collected** — the user declined to write them. T6 must record this as "not collected"
and must not substitute impressions for them.

## Block 1 — right-drag, mouse, 10 trials

| Summary measure | Value |
|---|---|
| Arm rate | **100% (10/10)** |
| False arms | **0** |
| Accidental native menus | **0** |
| Median press-to-arm | **256 ms** |
| Strokes completed | **10/10** |

| # | Prompt | Armed | Press→arm (ms) | Native menu | Stroke | Duration (ms) |
|---|---|---|---|---|---|---|
| 1 | left | yes | 313 | no | yes | 920 |
| 2 | up | yes | 287 | no | yes | 824 |
| 3 | down | yes | 315 | no | yes | 1037 |
| 4 | up | yes | 233 | no | yes | 824 |
| 5 | up | yes | 276 | no | yes | 820 |
| 6 | right | yes | 319 | no | yes | 675 |
| 7 | down | yes | 236 | no | yes | 678 |
| 8 | down | yes | 93 | no | yes | 554 |
| 9 | right | yes | 152 | no | yes | 438 |
| 10 | left | yes | 96 | no | yes | 389 |

Derived by the lead (state as lead-computed, not as harness output): mean gesture duration **716 ms**;
press-to-arm range 93–319 ms.

## Block 2 — right-drag, trackpad, 10 trials

| Summary measure | Value |
|---|---|
| Arm rate | **100% (10/10)** |
| False arms | **0** |
| Accidental native menus | **0** |
| Median press-to-arm | **274 ms** |
| Strokes completed | **10/10** |

| # | Prompt | Armed | Press→arm (ms) | Native menu | Stroke | Duration (ms) |
|---|---|---|---|---|---|---|
| 1 | right | yes | 241 | no | yes | 717 |
| 2 | right | yes | 433 | no | yes | 874 |
| 3 | down | yes | 261 | no | yes | 662 |
| 4 | up | yes | 275 | no | yes | 649 |
| 5 | down | yes | 273 | no | yes | 717 |
| 6 | left | yes | **7** | no | yes | 406 |
| 7 | up | yes | 305 | no | yes | 752 |
| 8 | down | yes | 260 | no | yes | 636 |
| 9 | left | yes | 331 | no | yes | 731 |
| 10 | up | yes | 296 | no | yes | 690 |

Lead-computed: mean gesture duration **683 ms**; press-to-arm range 7–433 ms; median 274 ms.

## Mouse vs trackpad — the comparison that mattered

| | Mouse (block 1) | Trackpad (block 2) |
|---|---|---|
| Arm rate | 100% | 100% |
| False arms | 0 | 0 |
| Accidental menus | 0 | 0 |
| Median press-to-arm | 256 ms | 274 ms |
| Mean duration | 716 ms | 683 ms |

**Right-drag works on a trackpad.** An 18 ms difference in median press-to-arm is negligible, and the trackpad
block matched the mouse block on every categorical measure. Handoff §8's joint-highest risk — "right-drag is a
mouse idiom, and this is a trackpad project" — and PLAN §Phase 1 risk 2 are **retired for Windows 11 / Chrome
on this hardware**.

Note the trackpad block is flat (~270 ms throughout) where the mouse block fell steeply. That is consistent
with the learning effect having been spent in block 1 rather than with any device advantage; the two blocks
are not independent and must not be read as a matched comparison of novice performance.

## Observations the memo should carry

1. **Right-drag on a mouse is clean.** Perfect arm rate, no false arms, and — the finding that matters for
   SRS §2.4 constraint 3 — **zero accidental context menus across 10 trials**. The 10 px gate held on
   Windows 11 / Chrome. This retires the "context menu suppression annoys users" risk for this platform only.
2. **A within-block learning effect is visible.** Press-to-arm falls from 313/287/315 ms in trials 1–3 to
   93/152/96 ms in trials 8–10, and duration from 920 ms to 389 ms. Ten trials is enough to leave the
   novice regime, which is a useful signal for the study's practice-trial count (protocol §6.3) — but it also
   means the 256 ms median is inflated by early trials and is **not** a steady-state figure.
3. **The 256 ms median coincidentally sits on the 250 ms dwell threshold (FR-10).** These measure different
   things — press-to-arm is trigger latency, the dwell threshold gates the guide — but if trigger latency and
   guide-dwell are comparable, the guide may bloom while the user is still arming. Flag for Phase 4 tuning;
   do not change FR-10 on this evidence.

4. **Trackpad trial 6 armed in 7 ms.** That is not a plausible human press-then-move; it means the pointer had
   already travelled ≥ 10 px by the time the button state registered — the finger was moving as it pressed,
   which is ordinary trackpad behaviour. It armed on a prompted trial so it is not a false arm, and no menu
   escaped. But it shows the 10 px gate can be crossed *at press time* on a trackpad, which bears on FR-02 in
   the direction the harness did not measure (see below).

## Measurement gap — carry into Phase 2, do not resolve here

The harness counts **accidental menus** (a menu appeared when it should have been suppressed). It does not
count the inverse: a **deliberate right-click whose menu was wrongly suppressed** because the pointer drifted
past 10 px during the press. Trackpad trial 6 shows that drift-at-press is real on this hardware. FR-02 is
exactly the requirement at risk — "real right-clicks must survive" (SRS §2.4 constraint 3) — and its VRM row
tests the click case manually. Phase 2's FR-02 verification must include deliberate trackpad right-clicks,
not only mouse ones. No threshold change is justified on this evidence.

## Remaining gaps

Alt+drag and long-press-then-drag were **not piloted on either device**. Right-drag was not compared against
them by measurement, so any rejection of those two rests on grounds other than data. The two right-drag blocks
are also not independent — block 2 followed block 1 on the same person, warmed up.
