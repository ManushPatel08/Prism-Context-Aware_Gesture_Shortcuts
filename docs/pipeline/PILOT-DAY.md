# PRISM pilot: the run order for the day (2026-11-23)

`docs/protocol/PILOT-GUIDE.md` is still the authority for **what** to say, watch and record. This page
replaces only its **mechanics**, which the one-command launcher (`npm run session:pilot`, W-T35) has
made simpler since the guide was written. Where the two differ, this page wins on mechanics and the
guide wins on everything else.

**Print:** open `docs/pipeline/pilot-packet.html` in Chrome → choose the piloter → **Print**. Each
piloter gets 1 consent page (theirs to keep, no signature, nothing to fill in) and about 12 operator
pages: run order, scripts, sheets 6.1–6.3, the probes and the debrief. All of it is copied verbatim
from the guide and `CONSENT.md`.

## What you need

- **3–4 people** who have never seen PRISM and **will never be study participants**. Friends or
  classmates are fine. About **75 minutes** each.
- **A mouse and the laptop's trackpad**, both working. Sessions run on the mouse; the trackpad is
  used in one 5-minute probe afterwards.
- The laptop on mains power, **Do not disturb on**, other apps closed.
- The printed packet and a pen.

## What changed from the guide

| Guide says | Now |
|---|---|
| §3 steps 1, 3, 6: start the server, open the testbed, fresh Chrome profile | `npm run session:pilot` does all three, maximised (the F-13 fix) |
| §3 step 2: expect `pass 567` | Expect **983** tests. Claude ran it on 2026-11-23: 983/983, replay 200/0, privacy clean |
| §3 step 5: the bench check, with index 16 | Same checks, but launched with `npm run session:smoke` so the files go to `data\smoke\` |
| §5 steps 8 and 13: rename exports to `PILOT-n_…` and move them to `pilot-exports\` | Just press **Export session JSON**. On closing Chrome, the launcher names the files `P-0n_after-block-k.json` / `P-0n_final.json` in **`data\pilot\`**, checks them, and logs them |
| §5 step 17: discard the profile, relaunch | Close the Chrome window (the launcher deletes the profile); run `npm run session:pilot` again for the next piloter |
| §5.5 withdrawal: delete `PILOT-n_*.json` | Delete **`data\pilot\P-0n_*.json`** (and, for piloter 1, `PILOT-1_network.har`) while they watch |
| §8 checks after each piloter | Tell Claude **"piloter n done"**. Claude runs §8.1 and §8.2 on `data\pilot\P-0n_final.json` and records the numbers |

Pilot files can't mix with study files: the pilot writes to `data\pilot\`, the study to
`data\study\`, and `data\` is never committed.

## The day

1. **Bench check, before anyone arrives (15 min).** `npm run session:smoke`. Tick consent, Start
   session, **participant index 16**, **ordering index 4**, condition **D**. Then:
   - Right-press on body text, move about 60 px **down**, then **hold still**. After about a quarter
     of a second the guide appears **at the press point**, with two plates: *release now — Scroll to
     bottom* and *R — Close tab*.
   - Still holding, move **right**. *Scroll to bottom* disappears; *Close tab* becomes *release now*.
   - Release. The SIMULATED banner appears and **the tab does not close**.
   - Condition **C**, then **A**: press, move down, hold still for 10 s. **Nothing may be drawn.**
   - F12 → Console: **zero errors**.

   Any failure → **stop and tell Claude; run no piloter.** Otherwise close the Chrome window and
   delete the files the terminal lists in `data\smoke\`.
2. **Each piloter (75 min):** follow the packet's *run order* page. Use index **1** for the first
   piloter, **2** for the second, and so on (that gives each a different block order).
   **Piloter 1 only:** open F12 → Network → *Preserve log* before consent, and save the HAR at the end.
3. **After each piloter:** close Chrome, read the terminal summary, and tell Claude "piloter n done".
   If the summary reports a failure, stop before the next person.
4. **After the last piloter:** Claude writes the §10 summary (the four questions Q-A to Q-D, the
   two-token strokes, timing, completeness, defects). **The threshold ruling is the student's, and it
   comes after the evidence.** If it changes code, every pilot session is void and the pilot re-runs.

## Stop rules (guide §12, unchanged)

The guide appears in A or C · it never appears in B or D after clear pauses · plates don't prune ·
the guide follows the pointer · a real tab closes or opens or a real file downloads · any console
error · any non-localhost network request · the audit reports an incomplete record · a trial can't
be advanced past. **Never adjust a step to make it pass.**
