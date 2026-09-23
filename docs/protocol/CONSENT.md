# Informed Consent — Screen Copy and Consent Gate

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Author** | Manush Patel |
| **Date** | September 19, 2026 |
| **Version** | Draft 0.1 (Phase 1 deliverable) |
| **Status** | Draft for lead review — the two contact placeholders in §2 must be filled before the text is frozen |

**Verdict in one line:** §2 is the complete, word-for-word consent screen the testbed renders before any trial can start; everything around it is the identifier scheme, the gate behaviour NFR-07 requires, and the note on what changes if formal review is ever imposed (A-5).

**Scope note.** This document specifies *what the participant reads and what the gate does*. It adds no system requirement: the gate is NFR-07, the screen is SRS §5.1's concern, and where this document describes behaviour it restates them and cites the ID. Anything it would otherwise have to invent is parked in §7 instead.

---

## 1. How to use this document

- **§2 is the screen.** It is copy, not a summary — the testbed renders those words, in that order, on one screen, before the participant-ID field is reachable.
- **§2 is also the printout.** The runsheet (protocol §10.1, step 6) calls for printed consent text. The printout is §2 verbatim, on one side of paper, for the participant to read and keep. **It has no signature line and no blank to write in** — there is nothing for the participant to sign and nothing to fill in, by design (§3).
- The experimenter does **not** read §2 aloud and does not paraphrase it. The only spoken line is the runsheet's *"Please read this and confirm if you agree; the session can't start otherwise."*
- §§3–6 are for the experimenter and the Phase 3 implementer. They are never shown to the participant.

---

## 2. Consent screen — verbatim copy

> # Before we start
>
> **What this is.** You are about to try a research prototype called Prism. It is a browser demo that lets you run commands — going back a page, opening a link, and so on — by drawing short strokes with the pointer instead of using a menu. I am a student researcher, and I am testing two things: whether the strokes are easier to use when the prototype shows you which ones are available, and what happens when a stroke means different things depending on what you point at.
>
> **What you will do.** You will work through four short blocks. In each one the screen names a command, you draw the stroke you think runs it, and the next prompt appears. After each block there are six quick rating questions, and at the very end there is one ten-item questionnaire about the prototype overall. **The whole session takes about 35 minutes.** There is nothing to prepare and nothing you need to know beforehand.
>
> **One request for afterwards.** Please don't describe the strokes to anyone who might still take part — it would change what they experience.
>
> **Taking part is your choice.** You do not have to do this. Nothing depends on it — not a grade, not course credit, not anyone's opinion of you. **You can stop at any moment, for any reason or for no reason**, by saying so, by closing the window, or by getting up and leaving. You do not have to explain, and I will not ask why.
>
> **What is recorded.** While you draw a stroke, the prototype records the path the pointer traces on the page and the times the stroke starts and ends. For each trial it records which command was asked for, which one ran, and whether the two matched. It stores your answers to the six rating questions after each block, and your answers to the final questionnaire. That is the entire list.
>
> **What is not recorded.** No name. No email address, no student number, no date of birth, no course, no department — **nothing that identifies you is collected at any point, on screen or on paper.** There is no screen recording, no camera, no microphone, no keystroke logging, no browsing history, and nothing at all from any other tab, window, or application. Your session is stored under a code number only — P-01, P-02, and so on, typed in by me after this screen, in the order people sit down. No list exists, here or anywhere else, that connects a code number to a person, so once you leave the room even I cannot tell which session was yours.
>
> **Where the data goes.** Nowhere. **It stays on this computer.** It sits in this browser during the session, and at the end I save it as a file on this machine's own drive. It is not uploaded, not sent to a server, not synced to any cloud account, and no analytics service or other third party is involved. The files are used for a course project write-up. Anything that appears there is either an average across all participants or the results of one anonymous code number.
>
> **If you stop part-way.** What you have already done stays in the file under your code number. If you would rather it did not, **tell me before you leave and I will delete that file while you watch.** After you leave I cannot find it for you, because nothing in it points back to you.
>
> **Risks and benefits.** There are no anticipated risks beyond the ordinary tiredness of using a computer for half an hour. You can pause between trials whenever you like — just say so. There is no payment and no course credit for taking part.
>
> **Questions.** Ask me anything before we start. During the session I may answer with *"I can answer that fully at the end"* — that is only so the task stays identical for everyone, and I will answer at the end. Afterwards, or if you think of something later, you can reach me at **Manush Patel, Department of Computer Science, Stony Brook University — manushsachin.patel@stonybrook.edu**, or the course instructor at **Prof. Xiaojun Bi — xiaojun@cs.stonybrook.edu**.
>
> ---
>
> **This session cannot start until you tick the box below.** Ticking it is how you give consent; there is nothing to sign.
>
> ☐ &nbsp;**I have read all of the above. I am taking part voluntarily, I know I can stop at any time, and I agree to my session being recorded in the way described here.**
>
> [ **Start session** ] &nbsp;&nbsp; [ **I do not want to take part** ]

### 2.1 The three other states of this screen

| State | Trigger | Exact copy |
|---|---|---|
| **Error** | *Start session* activated while the box is unticked | Inline, beside the box: **"Tick the box above to start the session."** Focus moves to the checkbox. Nothing else changes; no data is written. |
| **Success** | Box ticked, *Start session* activated | The screen is replaced by: **"Thank you — consent recorded. Please hand the machine back to the experimenter."** The participant-ID field (FR-20) becomes reachable at this point and not before. |
| **Declined** | *I do not want to take part* activated | The screen is replaced by: **"That is completely fine. Nothing has been recorded. Thank you for your time."** plus a single **[ Back ]** control returning to the consent screen, in case it was hit by mistake. No participant index is consumed (protocol §5.1). |

### 2.2 Copy rules that survive any redesign

- The checkbox ships **unticked** and is never pre-ticked, pre-filled, or restored as ticked on reload. Ticking it is the affirmative action; nothing else on the screen counts as consent.
- *Start session* is never the default-activated control, and no timer ever activates it.
- The two buttons carry equal visual weight. Declining is not made quieter than agreeing.
- The screen has **no** text input of any kind. There is no field a participant could type a name, an email, or a student number into, by habit or by accident — acceptance of "no PII" is enforced structurally, not by instruction.
- Nothing scrolls out of reach: the checkbox and both buttons sit after the text, not in a fixed bar that could cover it.

---

## 3. Participant identifier scheme

| Item | Rule | Source |
|---|---|---|
| Identifier form | `P-01` … `P-16`, an index only — no name, no initials, no email, no student ID, no birth date, no demographic field | NFR-07 |
| Assignment | The next unused index goes to whoever actually sits down, not to whoever signed up first; a no-show consumes no index | protocol §5.1 |
| Replacements | A replacement for a withdrawn or abandoned session reuses the **same** index, so the Latin square stays balanced | protocol §5.1, §9.1, §9.4 |
| Reserved | `P-00` is the daily smoke-test identifier; its export is deleted the same morning | protocol §10.1, step 5 |
| Linkage | Nothing maps an index to a person. The paper log carries the index and the slot code only, holds no names, stays with the researcher, and is destroyed at the end of Phase 6 | NFR-07 |
| Consent record | A consent flag plus the timestamp it was given — no identifier, no signature, no typed name. Where it is stored is §7, Q3 | NFR-07 |

Because the index is the only key, **deleting a participant's data after they have left is impossible** — there is nothing to look them up by. The screen copy says so plainly rather than promising a right this design cannot deliver.

---

## 4. The consent gate (NFR-07)

1. **Before consent, nothing runs.** No condition can be selected, no participant ID can be entered, no practice or logged trial can start, and no trial record is written. The consent screen is the first thing the testbed shows on a fresh load.
2. **Only the affirmative action opens the gate:** ticking the box and activating *Start session*. Not a URL parameter, not a keyboard shortcut, not a developer flag, not a setting remembered from a previous session.
3. **The gate is unconditional and does not persist.** Every fresh load starts closed — including the relaunch after a crash, where the participant re-gives consent before the interrupted block resumes (protocol §9.1, step 2). Re-consent is not a formality for the experimenter to click through: the participant does it.
4. **The gate is testable.** VRM NFR-07 verifies it by attempting to start a session without consent and expecting the start to be blocked, alongside a DevTools network capture showing zero study data leaving the machine and a schema review showing zero PII fields.
5. **Withdrawal does not need the gate.** A participant who stops mid-session stops by saying so or closing the window; the experimenter then follows protocol §9.4 and the §10.4 runsheet step — stop, offer deletion, and delete the whole session record on request, before the participant leaves. Nothing in the UI may require a participant to find and operate a control in order to quit.

---

## 5. Rendering requirements (non-normative guidance for Phase 3)

These bind the implementation of existing requirements (NFR-07's gate, SRS §5.1's screen). They add no new one.

- One scrollable column, readable without horizontal scrolling at the SRS §2.3 minimum viewport of 1280 × 720, and still readable at 200% browser zoom.
- Body text at least 16 px, line length capped for readability, text contrast meeting WCAG 2.2 AA (≥ 4.5:1 body, ≥ 3:1 for the large heading).
- The checkbox has a real, clickable `<label>` bound by `for`/`id` — the whole consent sentence is the label, not a bare box with text beside it.
- Checkbox and both buttons are keyboard-reachable in reading order, each with a visible focus ring meeting AA non-text contrast. `Space` toggles the box; `Enter` activates the focused button.
- The error message is tied to the checkbox programmatically (`aria-describedby`) and announced (`role="alert"`), so it is not a visual-only cue.
- No modal, no timeout, no auto-advance, and no animation that moves the text while it is being read.

---

## 6. Contingency note — A-5 (if formal review is later required)

A-5 assumes campus recruiting under course rules: informed consent, **no IRB review assumed**, and if review turns out to be required, "the consent flow of NFR-07 is extended accordingly." Concretely, if the course or the institution imposes formal review:

1. **Recruiting and sessions stop** until approval is granted. Sessions already run under this text are not analysed further until the review body says whether they are usable, need re-consent, or must be excluded. That call is not made here.
2. **This text becomes a submitted document rather than a drafted one.** Expect required additions: the approving body's name and protocol number; an explicit risks-and-benefits section (§2 has a short one already); a data-retention period and destruction date; the right to complain to the review body *independently of the researcher*; and a documented consent record rather than a tick.
3. **A documented record must not reintroduce identity into the data.** If signatures are required, they stay on paper, in a folder physically separate from the exports, are never photographed, and never enter any file the testbed writes. Exports keep carrying the index only, so NFR-07 survives the change intact.
4. **The change is an extension, not a rewrite.** Purpose, duration, voluntariness, the recorded-data list, the no-PII statement, the local-only statement, and the affirmative-action gate all stay exactly as they are. Only material is added.
5. **Eligibility already anticipates the common blocker.** Recruiting is restricted to participants aged 18 or over (`docs/protocol/RECRUITING.md` §3), so review would not have to add guardian consent.
6. **Cost, if it happens:** the delay is measured against the Phase 5 window (Wed Nov 11 – Wed Nov 25) and its ~4 spare days. Anything longer is a schedule escalation to the lead, not something the protocol absorbs.

---

## 7. Open questions for the lead

Points this document would otherwise have to settle on its own. **None is resolved here**; items the lead has since ruled on are marked RESOLVED and point at `docs/pipeline/DECISIONS.md`, and are kept in place for traceability.

1. **Contact lines.** §2 carries two placeholders. Which address goes on participant-facing text — a campus or course address rather than a personal one — and does the instructor agree to be named as the second contact? The text is not frozen until both are filled.
2. **Non-disclosure request. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q10) — it goes in both places, and is not an SRS change. One neutral line now sits in §2 after the "What you will do" paragraph, and the matching request is in the debrief (protocol §10.2 step 14, §10.4 W4). It is a request, not a condition of taking part: nothing in the gate or the runsheet depends on the answer.
3. **Where the consent record lives.** NFR-07 requires the gate, but FR-17 (trial fields) and FR-19 (export) name no consent field. Is the consent flag plus timestamp part of the exported session record — which makes it inspectable at verification time — or session-memory only, which leaves the VRM's "attempt to start without consent" as the sole evidence?
4. **Deletion-on-request vs. protocol §9.4. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T5") — **the §2 promise stands, unchanged, and wins.** The two rules were never about the same thing. §2 governs whether a withdrawing participant's session record is kept at all; protocol §9.4's "delete nothing" governs only *within-session trial data* — abandoned trials, repeated blocks and error trials are retained for the audit trail, because dropping them selectively would bias the NFR-03 and NFR-04 denominators. Protocol §9.4 now says exactly that and carries the deletion step (§10.4). No requirement is weakened and nothing is outstanding.
5. **Printed copy to keep.** §1 assumes the participant may take the printout away. Confirm — it costs one sheet per session and is the only thing that leaves the room.

---

## 8. References

- `docs/SRS.md` v1.0 — §2.3 (desktop, ≥ 1280 × 720, Chrome for the study); §2.5 A-5 (campus recruiting, informed consent, no IRB assumed, extend if required), A-6; §5.1; FR-17, FR-19, FR-20; NFR-07.
- `docs/VRM.md` v1.0 — NFR-07 row (inspection; 0 network requests carrying study data, 0 PII fields, start blocked before consent; verified in Phase 4).
- `docs/PLAN.md` v1.0 — §Phase 1 (consent screen text as a Phase 1 deliverable), §Phase 5 (study window, 16 sessions, ~35 min each).
- `docs/protocol/STUDY-PROTOCOL.md` Draft 0.1 — §4 (time budget, 33.8 min), §5.1 (index scheme), §9.1, §9.4 (withdrawal, deletion on request, scope of the retention rule), §10.1, §10.2 (step 14 debrief), §10.4 (withdrawal step), §11 Q10.
- `docs/pipeline/DECISIONS.md` — § "From T5" (withdrawal vs. "delete nothing"), § "From T4" Q10 (non-disclosure request).
- `docs/protocol/RECRUITING.md` Draft 0.1 — §3 (eligibility, including the 18-or-over rule §6 above relies on).
