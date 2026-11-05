# PRISM — the task queue, one at a time

Live queue. **Updated 2026-09-22** after the M-4 / M-5 pass and the lead's Z-T1/Z-T2 close-out.

`TASKS.md` is the closed Phase-4 board and is out of date; **this file is the live one.**

---

## ✅ Done 2026-09-22

| | Task | Outcome |
|---|---|---|
| ✅ | **T1** — save the HAR | `docs/pipeline/nfr07-capture-2026-09-22.har`. Lead **parsed and validated** it: 20 entries, all `localhost:8080`, all 200, **zero non-localhost** |
| ✅ | **T2** — the spoken refusal | **PASS.** *Start session* with consent unticked announces the refusal (Narrator). Substitution from NVDA recorded, not glossed |
| ✅ | **T3** — three answers | Tab order **accepted as built**; guide legible in page and image contexts (rows 12, 13 pass). Row 11 held at *not run* — the RTLX sliders never rendered, so there was nothing to judge |
| ✅ | **T4** — audit + VRM | `AUDIT-P4.md` §3.3 addendum written. **`docs/VRM.md` NFR-07 moved *partial* → *passed*;** counts 10→11 passed, 15→14 partial, total still 34 |
| ✅ | **T5** — FR-17 amendment | `COMPATIBILITY-P4.md` §3.5 now says **14 values**, with the paired-null rule and the two legal `guideTrigger` values. 21 checks/cell and 126 total unchanged |
| ✅ | **T6** — protocol rule | Dispatched to a builder (Z-T1): clean Chrome profile, extensions disabled, recorded per session |

**M-4 / M-5 final: 24 of 31 rows pass, 0 fail.** **NFR-07 is closed.** NFR-06 remains *partly met*.

---

## ✅ T7 — The two consent contacts · **DONE 2026-09-22** (task Z-T3)

`CONSENT.md` line 48 now reads: *"…you can reach me at **Manush Patel, Department of Computer Science,
Stony Brook University — manushsachin.patel@stonybrook.edu**, or the course instructor at **Prof.
Xiaojun Bi — xiaojun@cs.stonybrook.edu**."*

Diff confined to that one line (1 insertion, 1 deletion). No `fill before freeze` markers remain
anywhere in the file. `npm run verify` still passes, 665 tests.

**The pilot's consent prerequisite (`PILOT-GUIDE.md:76`) is satisfied. The pilot is unblocked.**

> ### ⚠ T7b — two stale lines, and one decision that is not mine
> The builder correctly refused to touch these, and flagged them instead:
> - **`CONSENT.md` line 9** — *"Status: Draft for lead review — the two contact placeholders in §2
>   must be filled before the text is frozen"*
> - **`CONSENT.md` line 131** — §7 Q1: *"§2 carries two placeholders… The text is not frozen until
>   both are filled."*
>
> Both are now factually wrong — the placeholders are filled. But **correcting them shades into
> declaring the consent text FROZEN, and that is the student's call, not the lead's.** Freezing means
> every one of the sixteen participants signs this exact text; changing it mid-study would leave
> participants having consented to materially different documents, which cannot be fixed afterwards.
>
> There may also be an approval gate first: `RECRUITING.md` §220 asks whether **the instructor must
> approve the wording** before anything is announced. Worth settling in the same breath.

---

## ✅ T8 — Downloads cloud-sync check · **DONE 2026-09-22**

**Not synced at all**, despite OneDrive being present on the machine. Session exports land in
Downloads, so a synced folder would have sent study data off the machine regardless of how clean the
network capture was — and no test in this repository can detect that. **The exposure does not exist.**
Recorded in the VRM's NFR-07 row and in `M4-M5-RESULT-SHEET.md` row 31.

---

## ✅ T9 — M-7: the extension demonstrator · **DONE 2026-09-22** (task Z-T4)

All 22 steps executed in **Chrome 153.0.8010.53 / Windows 11 25H2 (26200.9168)**.
**FR-21, FR-22, FR-23 — all PASSED.** `VERIFICATION-EXT.md` §4.4 filled; profile left clean.

**VRM: `passed` 11 → 14, `awaiting operator` 3 → 0.** Every Demonstration row now rests on a human at
a real browser rather than a DOM shim.

**§4.4 is complete — pointing device: trackpad.** That is itself worth knowing: the whole run —
34 px drags, 250 ms dwells held under 5 px, a return to within 10 px of the press origin, multi-token
strokes without releasing — was performed **on a trackpad, and none of it failed**. `COMPATIBILITY-P4.md`
§3.5 had flagged the trackpad return-leg as the fiddly part. **But n = 1 and the operator wrote the
technique**: it shows the repertoire is *executable* on a trackpad, not that a naive participant can
perform it. **It does not settle protocol §11 Q1** — that still belongs to the pilot.

---

## ❌ T10 — WITHDRAWN, 2026-09-22 — "four strokes" stays as written

**Student ruling: it is four.** "Stroke" means a **directional primitive**, and there are exactly
four — `D`, `U`, `L`, `R`. Full reasoning and the counter-reading are in `DECISIONS.md` (2026-09-22).
This supersedes the W-T1 incident of 2026-09-20. **Nothing to change.**

---

# ⏸ THE PILOT IS DEFERRED — revised order, 2026-09-22

The student cannot run the pilot yet and will run it alongside the required user study. **Everything
below is ordered so that no work is wasted while the pilot waits**, and so that the one task the
pilot can invalidate stays parked.

> ### ⚠ The pilot still comes BEFORE the study, not with it
> `PLAN` Phase 5 opens only after every Must-priority FR/NFR from Phases 2–4 passes, and the pilot is
> what converts nine of the fourteen remaining *partial* rows. It also settles the **10–34 px dead
> band** (A-1), the **input device** (protocol §11 Q1), and **whether a session fits the ~35-minute
> budget**. A naive participant may run far longer — **finding that on participant 3 of 16 wastes the
> first two.** The pilot is the rehearsal that makes the study cheap; it is not a smaller version of it.
>
> **Lead time is the real constraint.** It needs 3–4 people who have never seen the prototype, and
> asking them is not instantaneous. **Pick a date now even if it is weeks out.**

---

## ✅ P1 — Finish NFR-06 · DONE 2026-10-10: all 29 rows pass; VRM NFR-06 → passed

Four rows, and they close a **Must-priority** requirement that currently reads *partly met*. Nothing
here depends on the pilot. Sheet: `M4-M5-RESULT-SHEET.md`.

- **Row 11** — turn on a Windows contrast theme, **complete a practice block**, and look at the RTLX
  **slider track and thumb**. They only render after a block, which is why this one is still open.
- **Rows 21, 23, 24** — one block with **Narrator** (Ctrl + Win + Enter): does the **consent gate**
  read sensibly, do the **six RTLX scales** announce label + current value + range, and is the
  **trial prompt** announced when it changes?

Row 22 already passed — the refusal *is* spoken. Record Narrator as a substitution for NVDA, which is
not installed.

## ✅ P2 — The Web Store track · DONE: published; 1.0.2 live 2026-09-29

The extension is **verified** (T9) but **not submittable**. Three blockers, in order:

1. ✅ **The docs now know about it.** Tenth student-approved amendment applied 2026-09-22 (W-T12/W-T14,
   `DECISIONS.md`): **PLAN Phase 6** carries a Web Store submission work item scheduled **first in the
   phase**, **SRS §3.5** describes the extension as demonstrator *and* distributed build, and
   **FR-21/22/23 moved `Could` → `Should`**. **VRM untouched at 34 rows** — deliberately, since a row
   only Google can close is the NFR-08 trap again.
2. ✅ **Icons done** — 16/32/48/128 px, generated with Node + zlib, zero dependencies.
3. ✅ **Description rewritten** and version bumped to 1.0.0. Manifest changed in three keys only, so
   the shipped build is still the one T9 verified.

Also needed for submission: a **privacy policy**, a **permissions justification** (the content script
matches `http://*/*`, which draws the slow broad-host review), and a **`chrome.storage.local` data
disclosure**. **Submit early** — that review is the long pole.

## ⬜ P3 — M-2: the citations · *you · ~1 hr*

Four sources, one conditional: **NASA-TLX** (original **plus** a source sanctioning the unweighted
RTLX), **SUS** (Brooke 1996 — and note NFR-05's **≥ 68** threshold comes from *later* benchmarking
work), **Opera ~2001**, and the **marking-menu refs** *only if* the rewrite makes a numeric claim from
them. **No model-supplied citations.**

## ⬜ P4 — Three small open questions · *you · 5 min total*

- **Is the study machine offline during sessions?** Last open NFR-07 caveat.
- **Freeze the consent text?** `CONSENT.md` lines 9 and 131 still call the contacts unfilled. They are
  filled. Freezing is the student's call, and `RECRUITING.md` §220 asks whether the **instructor must
  approve the wording** first.
- **Book the room** (not the slot times — those wait for the pilot's timing data).

## ⬜ P5 — THE PILOT · *1 day* ⬅ still the gate · run with `npm run session:pilot` (SESSION-QUICKSTART.md)

`docs/protocol/PILOT-GUIDE.md`. 3–4 people who have not seen the prototype. **Nothing blocks it —
consent contacts are filled.** Converts nine *partial* rows plus NFR-10's log half.

## 🅿 PARKED — NFR-08's 126 checks · *~3–4 hrs* · **do NOT start before the pilot**

6 cells × 21 checks, currently **0 of 126**. The checklist is now correct (FR-17 fixed, 14 fields).

**Parked deliberately.** Three of its 21 checks are threshold checks (FR-01, FR-02, FR-24), and FR-24
alone is nine sub-steps built on the **10 px** return and the **34 px** token. **If the pilot moves
either value, all six cells are re-run.** That is half a day thrown away for no gain — nothing else
depends on NFR-08 landing sooner.

---

### Where this leaves the project

**Everything the lead can do is done.** `npm run verify` exit 0 · 665 tests · replay 200 / 0 diverged ·
privacy 0 violations.

**VRM: 14 passed · 2 passed (harness) · 14 partial · 0 awaiting operator · 3 awaiting study data ·
1 not met.**

**P1 through P4 are roughly 2½ hours and none of them needs a participant.** After that, the project
is genuinely waiting on one thing: **four people and a day.**

---

# 2026-09-23 — current state and the student's manual steps

**Lead-side work finished today:** the privacy audit now covers `src/extension/`. It uses a named
allowlist of four disclosed navigations and a built-in negative control, so finding F-10 is closed.
`npm run pack` builds `dist/prism-extension-1.0.0.zip`: 22 files, `manifest.json` at the root,
deterministic, and every CRC re-checked. The stale step-15 button label and the walkthrough's
pre-flight notes are corrected.

**Manual steps, in order:**

1. **Smoke-test the packaged ZIP (~2 min).** Unzip `dist/prism-extension-1.0.0.zip` into a new
   folder. Go to `chrome://extensions`, remove the unpacked PRISM, then use **Load unpacked** on the
   unzipped folder. You should see no Errors button, and a right-drag down on a Wikipedia link should
   open a background tab. **This is needed because the ZIP has 11 fewer files than the `src/` folder
   you verified**, and nobody has loaded the packaged build yet.
2. **Web Store submission (~1 hr).** Host `docs/extension/PRIVACY.md` at a public URL (GitHub Pages
   works). Take at least one 1280×800 screenshot. Paste the copy from `docs/extension/STORE-LISTING.md`,
   upload the ZIP, and submit. **Submit early**, because broad-host review takes weeks.
3. **Tell the lead the P1 results.** Row 11 is the RTLX sliders in high contrast; rows 21, 23 and 24
   are the Narrator reading of the consent gate, the RTLX scales and the trial prompts. These close NFR-06.
4. **Decide on the consent freeze.** Lines 9 and 131 of `CONSENT.md`, pending the instructor-approval
   question in `RECRUITING.md` §220.
5. **Is the study machine offline during sessions?** This is the last open NFR-07 caveat.
6. **Pick a pilot date and recruit 3–4 people who have never seen the prototype.**
7. **Citations (~1 hr), whenever you have time.**
8. **After the pilot:** NFR-08's 126 checks, and the 16-slot timetable.
