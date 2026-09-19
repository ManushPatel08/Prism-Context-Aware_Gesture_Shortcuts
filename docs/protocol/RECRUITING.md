# Recruiting Plan — N = 16 (plus backup pool)

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Author** | Manush Patel |
| **Date** | September 19, 2026 |
| **Version** | Draft 0.1 (Phase 1 deliverable) |
| **Status** | Draft for lead review — room and contact placeholders in §2 and §5 must be filled before anything is announced |

**Verdict in one line:** 24 campus sign-ups are booked into 45-minute slots across five running days inside the Phase 5 window, screened at the door on three verbal questions, and run to 16 completed sessions with eight reserve slots behind them — and the whole pipeline works without ever recording a name, an email, or a student ID.

**Scope note.** This document covers everything *around* a session: channels, eligibility, scheduling, and logistics. Everything *inside* a session is `docs/protocol/STUDY-PROTOCOL.md` §10, and the consent step is `docs/protocol/CONSENT.md`. Neither is repeated here.

---

## 1. Targets and arithmetic

| Quantity | Value | Basis |
|---|---|---|
| Completed sessions required | **16** | PLAN §Phase 5; one per participant index P-01…P-16 |
| Slot length | **45 min** | protocol §4: 33.8 min session + 10 min turnaround |
| Max sessions per running day | **4** | experimenter fatigue is the main threat to script fidelity (protocol §6.1 is read verbatim, §10.3 rules are absolute) |
| Primary slots booked | **18** | 16 needed + 2 absorbed by no-shows at an assumed ~10% |
| Reserve slots held | **8** | covers withdrawal (§9.4), crash-abandoned sessions (§9.1), and post-hoc block exclusion (§9.2) |
| Sign-ups to secure before the Phase 5 gate | **24** | 18 primary + 6 standby; the remaining 2 reserve slots stay open for same-week walk-ups |
| Running days used | **5 primary + 2 reserve** | §4 |
| Spare days left untouched | **4** (Fri Nov 20, Mon Nov 23, Tue Nov 24, Wed Nov 25) | PLAN §Phase 5 risk 1 mitigation |

Assumed no-show rate is 10%, which is optimistic for a no-compensation campus study; §7 says what happens if it is worse. Recruiting 24 rather than exactly 16 is the difference between a shortfall being an inconvenience and a shortfall costing the phase.

---

## 2. Channels

All channels are campus-internal (A-5). Each carries the same announcement text (§2.1) and points at the same sign-up sheet (§2.2).

| # | Channel | How it works | Expected yield | Cost |
|---|---|---|---|---|
| 1 | **End-of-lecture announcement** in the HCI course and one adjacent course | 30-second spoken script (§2.1) plus one slide showing the slot list, the room, and the sign-up sheet's location; needs the instructor's permission first | 10–14 | 10 min per announcement |
| 2 | **Printed sheet by the study room door** and on the department noticeboard | The sign-up sheet itself (§2.2) with tear-off slot slips | 4–6 | printing only |
| 3 | **Department / course chat channel** (Discord or Teams, whichever the cohort actually uses) | One post with the §2.1 text; a person claims a slot by replying with its code, e.g. *"taking S07"* | 4–8 | one post, one follow-up |
| 4 | **Word of mouth from participants already run** | Allowed only with the non-disclosure request attached (§8, Q1) — a participant who describes the strokes contaminates the next one | 0–4 | none |
| 5 | **Library / study-space flyer** with tear-off slot slips | Fallback, deployed only if §7's shortfall trigger fires | 0–4 | printing only |

**Channels deliberately not used:** anything off-campus; paid participant panels; public social media; and mass email to a student list — the last one because it would require obtaining and holding a list of addresses, which this study has no reason to touch.

### 2.1 Announcement script (verbatim, ~30 seconds)

> I am running a short study for my HCI project, and I need sixteen people. It takes about thirty-five minutes, it is one session, and there is nothing to prepare. You try a browser prototype that runs commands when you draw short strokes with the mouse, and you answer a couple of quick questionnaires. It is completely voluntary, it is not graded, and it has nothing to do with anyone's marks. **No personal information is collected — no names, no emails, no student numbers.** Your data is stored under a code number and stays on one local machine. Two things rule you out: if you already use a mouse-gesture browser extension, or if you have already seen this prototype. Slots are on the sheet by [ROOM — fill before announcing]; pick a slot code and take the slip. There is no payment, but there will be snacks.

### 2.2 Sign-up mechanism (collects nothing)

The sign-up sheet has exactly four columns, and **no name column**:

| Slot code | Day and time | Room | Taken |
|---|---|---|---|
| S07 | Fri Nov 13, 10:45 | [ROOM] | ☐ |

- A person claims a slot by ticking **Taken** and removing the matching **tear-off slip** — a small paper carrying only the slot code, date, time, and room. The slip is their reminder; the researcher keeps no copy of who took it.
- Chat-channel claims are made by slot code in the channel. The message is never transcribed into any study file, and the researcher deletes the direct-message thread once the slot has been run or released.
- If a scheduling tool is used instead of paper, it must be one where a participant picks a slot **without** the researcher exporting or transcribing any contact field. Any contact detail stays inside that tool and inside the participant's own calendar; nothing from it enters the study folder, the paper log, or an export (NFR-07).
- **Cancellations and reserve-slot notices** are posted back to the same channel and written on the sheet, keyed to the slot code — which is why no contact details are needed to cancel a slot. Reserve slots are announced as cancellable, with at least 12 hours' notice.

---

## 3. Eligibility

### 3.1 Include (all must be true)

| ID | Criterion | Why |
|---|---|---|
| **E1** | 18 years old or over | Consent is given by the participant alone; no guardian-consent path exists (CONSENT.md §6) |
| **E2** | Uses a laptop or desktop computer regularly, with a mouse or a precision trackpad | SRS §2.3 — mobile and touch devices are out of scope, so a touch-only user is outside the product's stated environment |
| **E3** | Can operate a pointer with a sustained button press and short drags, using their preferred hand | The gesture trigger is a press-and-drag (SRS A-1); a participant who cannot hold the button through a drag cannot perform the task |
| **E4** | Can read on-screen English at a 1280 × 720 desktop viewport, with normal or corrected-to-normal vision | All prompts, the guide labels, the RTLX and the SUS are English-only on-screen text |
| **E5** | Available for one 45-minute slot in the study window | Single-session design; there is no second visit to recover |

### 3.2 Exclude (any one is disqualifying)

| ID | Criterion | Why |
|---|---|---|
| **X1** | **Currently uses, or has used within the last six months, a mouse-gesture browser extension** — any product that runs browser commands from drawn pointer strokes | **Gesture-extension power users are excluded.** Such a participant arrives with an already-learned, *fixed* stroke-to-command mapping. That prior mapping *helps* them in the fixed-vocabulary blocks (A, B), *interferes* in the contextual blocks (C, D), and lowers their need for the feedforward guide — so it distorts the vocabulary main effect, the guidance main effect, and the interaction the study exists to measure, all at once and in different directions. It is a **between-participant** trait, so the within-participant Latin square (protocol §5) cannot balance it away. At N = 16 each participant is 6.25% of every cell, so even two such people can move a condition mean past the NFR-03/NFR-04 thresholds. They are excluded rather than modelled as a covariate because N = 16 has no power to model anything. |
| **X2** | Has already seen Prism — Phase 4 pilot participants, anyone who watched a session, anyone shown the prototype informally | Familiarization is capped at 5 minutes and assumes no prior exposure (NFR-03, protocol §6) |
| **X3** | Has been told by a previous participant what the strokes do | Same reason as X2; this is the contamination path word-of-mouth recruiting opens (§2, channel 4) |

### 3.3 Explicitly *not* grounds for exclusion

Trackpad-primary users (NFR-08 requires both devices to work; the study itself runs on the one device the trigger-pilot memo names — protocol §11, Q1) · left-handedness (the mouse is placed on the participant's preferred side, OS button mapping left at default, and handedness is recorded nowhere) · keyboard-shortcut power users · non-native English speakers who meet E4 · glasses or contact lenses · prior participation in *other* studies.

### 3.4 Screening procedure

Verbal, at the door, **before** consent, about 30 seconds, asked exactly as written:

> 1. Are you eighteen or over?
> 2. Do you currently use, or have you used in the last six months, a browser extension that runs commands when you draw with the mouse — anything like mouse gestures?
> 3. Have you seen this prototype before, or has anyone who has already done it told you what the strokes do?

- **Answers are not written down.** The only mark made is a tick in the paper log's *eligible: Y/N* box against the slot code.
- **If ineligible:** *"Thanks for coming — it turns out this one needs people who haven't used gesture extensions before, because they would already know the strokes. I appreciate it."* Release the slot to the standby list, and **do not consume a participant index** (protocol §5.1).
- Screening happens before consent because it decides whether there is a session to consent to; it asks nothing that identifies the person.

---

## 4. Scheduling grid

Study window: **Wed Nov 11 – Wed Nov 25, 2026** (PLAN §Phase 5). Slots are 45 minutes: ~34 minutes of session plus 10 minutes of turnaround (protocol §4). Daily bands are 10:00–12:00 and 13:30–15:30, so no session straddles lunch and no day runs more than four.

### 4.1 Primary slots — 18 booked for 16 needed

| Day | Date | Slots | Codes | Note |
|---|---|---|---|---|
| D1 | **Wed Nov 11** | 13:30, 14:15, 15:00 | S01, S02, S03 | Morning is the §10.1 setup plus a full readiness re-check; only three sessions on day one |
| D2 | **Thu Nov 12** | 10:00, 10:45, 13:30, 14:15 | S04–S07 | |
| D3 | **Fri Nov 13** | 10:00, 10:45, 13:30, 14:15 | S08–S11 | |
| D4 | **Mon Nov 16** | 10:00, 10:45, 13:30, 14:15 | S12–S15 | |
| D5 | **Tue Nov 17** | 10:00, 10:45, 13:30 | S16, S17, S18 | 16 completed sessions are expected to land on or before here |

### 4.2 Reserve slots — 8 held, run only if needed

| Day | Date | Slots | Codes | Used for |
|---|---|---|---|---|
| R1 | **Wed Nov 18** | 10:00, 10:45, 13:30, 14:15 | R01–R04 | No-shows and same-index replacements (protocol §9.1, §9.4) |
| R2 | **Thu Nov 19** | 10:00, 10:45, 13:30, 14:15 | R05–R08 | Last-resort replacements; **Nov 19 is the shortfall decision point** (§7) |

**Left deliberately empty:** Fri Nov 20, Mon Nov 23, Tue Nov 24, Wed Nov 25 — the ~4 spare days PLAN §Phase 5 counts on, reserved for the per-session data-quality backlog, analysis-script work, and any session that slips.

### 4.3 Backup pool

- **6 standby sign-ups** beyond the 18 primary bookings, each holding a reserve-day slot code, told at sign-up that their slot runs only if needed and that a cancellation is posted to the same channel at least 12 hours ahead.
- A standby is promoted the moment a primary slot is lost — a no-show, a withdrawal (§9.4), or a crash-abandoned session (§9.1). The promoted session takes the **same participant index** as the one it replaces, so the Latin square stays balanced (protocol §5.1).
- The pool is topped back up to 6 whenever it drops to 3, using channel 2 and channel 3 (a repost costs minutes).

---

## 5. Per-session logistics checklist

Everything inside the session is protocol §10.2 and is **not** repeated here. This is the wrapper around it.

**T − 1 day**
- [ ] Room booking for tomorrow confirmed: [ROOM — fill before announcing].
- [ ] Printed: consent text (CONSENT.md §2) one copy per booked slot plus two spares; paper data-quality logs; the §5.1 index table; the runsheet.
- [ ] Sign-up sheet checked for new claims; any cancellation posted to the channel by slot code.
- [ ] Study machine charged and on mains; the exports folder confirmed to be a **local, non-synced** folder — not OneDrive, Google Drive, Dropbox, or any folder a sync client watches (NFR-07).

**T − 30 min (first slot of the day only)**
- [ ] Protocol §10.1 day setup, all six steps, including the `P-00` smoke test and the deletion of its export.

**T − 5 min (every slot)**
- [ ] Room tidy; one chair at the machine, one for the experimenter, off to the side and not behind the participant.
- [ ] Mouse on the side the participant prefers — ask, then place; do not change OS button mapping.
- [ ] Door sign up: *"Study in progress — please knock and wait."* Phone silent, notifications off.
- [ ] Consent printout, paper log line (slot code written in), and timer ready.

**At the door**
- [ ] Greet; three screening questions verbatim (§3.4); tick *eligible: Y/N*.
- [ ] If ineligible: thank, release the slot, stop here — no index consumed, no data, no record beyond the tick.
- [ ] If eligible: seat them, hand over the consent printout, and start protocol §10.2 at step 1. **Assign the next unused index P only after consent is recorded.**

**After the session (inside the 10-minute turnaround)**
- [ ] Final export filed in the local exports folder as `P-nn_final.json`; the per-block exports kept alongside it.
- [ ] Data-quality check run and recorded (protocol §10.2, step 15).
- [ ] Paper log line completed: slot code, index P, ordering index, eligible tick, any pause or incident, data-quality result. **No name anywhere on the line.**
- [ ] Slot ticked complete on the sign-up sheet.
- [ ] Chrome profile discarded and relaunched fresh (protocol §10.2, step 16).

**No-show**
- [ ] Wait 10 minutes past the slot start, then mark the slot *no-show*.
- [ ] **Do not consume an index** — the next person to sit down takes the next unused P (protocol §5.1).
- [ ] Promote a standby into the next available reserve slot and post the change to the channel by slot code.

**End of running day**
- [ ] Copy the day's exports to a second local location — an encrypted USB stick kept with the researcher. **No cloud copy, ever** (NFR-07).
- [ ] Count completed sessions against the §1 target; if behind, apply §7 today rather than tomorrow.
- [ ] Paper logs filed with the researcher, not left in the room.

---

## 6. Recruiting timeline

| When | Action | Gate |
|---|---|---|
| Phase 1 (now) | This plan written; channels identified; instructor asked, in principle, about a lecture announcement. **Nothing is published** — the dates are not fixed until the Phase 4 readiness gate | — |
| Phase 3 → Phase 4 | Room booked for all seven running days; announcement text and sign-up sheet shown to the instructor for permission | Room confirmed before any announcement |
| Phase 4, as soon as the dates are fixed | Channels 1–3 go live; sign-up sheet posted; claims start | — |
| **Mon Nov 9** | Count claims. Target: **18 primary slots claimed and 6 standby**. Short of it, fire §7's early trigger immediately — two days of Phase 4 remain | **Phase 5 entry criterion: ≥ 16 participants scheduled with backups** (PLAN §Phase 5) |
| **Tue Nov 10** | Final sheet check; reserve-day slots confirmed as standby | Gate re-checked before the window opens |
| Wed Nov 11 → Tue Nov 17 | Primary running days; pool topped up daily (§4.3) | 16 completed sessions |
| Wed Nov 18 → Thu Nov 19 | Reserve days used only as needed | **Nov 19: shortfall decision point** |

---

## 7. Contingencies

1. **Fewer than 18 claims by Mon Nov 9.** Add channel 5 (flyers), repost to channel 3, and ask the instructor for a second announcement. If still short on Nov 10, open the 10:00 and 10:45 bands on Wed Nov 18 and Thu Nov 19 as primary rather than reserve — capacity, not window length, is the first thing to spend.
2. **Fewer than 12 completed sessions by end of Mon Nov 16.** Raise the daily cap from 4 to 5 by adding a 15:00 slot (never a sixth — protocol fidelity degrades before the experimenter notices), and convert both reserve days to primary.
3. **Fewer than 16 completed by end of Thu Nov 19.** This is the escalation point, not a thing to absorb quietly. Spend the spare days (Nov 20, 23, 24) and tell the lead the same day, with the count and the cause. The analysis-script work moves to Phase 6's slack.
4. **Sessions lost after the fact** (crash-abandoned §9.1, withdrawal §9.4, block excluded §9.2). Each one costs a reserve slot at the **same index**. Three or more such losses exhausts the reserve days; escalate at the second.
5. **No-show rate worse than assumed.** Two consecutive no-shows in one day triggers a repost to channel 3 that evening rather than a wait-and-see.
6. **Over-recruitment.** Extra claims stay on the sheet as standby; nobody is turned away at sign-up time, and surplus reserve slots are cancelled by slot code with 12 hours' notice. Sessions beyond P-16 are **not** run — the design is balanced at exactly 16 (protocol §5.1).
7. **Ineligible walk-up.** Thanked and released at the door (§3.4). The slot is offered to a standby, or, if none is reachable in time, used for an unrecorded smoke test.

---

## 8. What this plan deliberately does not collect

- **No name, no email address, no student ID, no phone number** — at sign-up, at screening, in the paper log, or in any export. The sign-up sheet has no name column and the consent screen has no text input at all (CONSENT.md §2.2).
- **No demographic form.** Age is a yes/no threshold question (E1), asked aloud, and the answer is never written down.
- **No compensation list.** Payment or gift cards would require a receipt or signature trail, which reintroduces identity and reopens both NFR-07 and A-5. Snacks and water are put out on the day and taken without any record — see §9, Q2.
- **No attendance record beyond a slot code and an index.** The paper log pairs the slot code with the participant index and is destroyed at the end of Phase 6; it is the only object in the study that even implies who was in the room, and it never leaves the researcher.

---

## 9. Open questions for the lead

**None is resolved here**; items the lead has since ruled on are marked RESOLVED and point at `docs/pipeline/DECISIONS.md`, and are kept in place for traceability.

1. **Word-of-mouth recruiting.** Channel 4 is the cheapest source and the likeliest contamination path (X3). Allowed with the non-disclosure request attached, banned outright, or allowed only after the final participant in a given cohort has run? This is the same decision as CONSENT.md §7, Q2 and protocol §11, Q10.
2. **Compensation.** This plan assumes none, because paying participants introduces an identity trail (§8). Confirm that no course credit or payment is offered, and that snacks-on-the-day are acceptable.
3. **Room and announcement permission.** Who books [ROOM], and does the instructor need to approve the §2.1 wording before it is spoken in a lecture? Nothing is announced until both are settled.
4. **The six-month window in X1.** Chosen as "long enough that the mapping has faded, short enough to be answerable from memory". Confirm or set another figure — it is a judgement call, not a derived one.
5. **Slot code paired with participant index on the paper log.** It is the one linkage this plan keeps, and it is what makes a same-index replacement traceable. Confirm it is acceptable, or require the log to carry the index alone.
6. **Session length quoted to participants. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q8; protocol §11, Q8) — the question this item asked is answered and nothing here changes. "~35 minutes" is a **soft planning figure** in PLAN §Phase 5 and the VRM narrative, not a numbered requirement, so protocol §4's 33.8 min satisfies it and participants are told "about thirty-five minutes" as §2.1 and the consent text already do; the **45-minute slot is scheduling** — session plus the 10-minute turnaround — exactly as §1 (slot length) and the §4 grid already book it. Nothing outstanding.

---

## 10. References

- `docs/SRS.md` v1.0 — §2.3 (laptop/desktop with mouse or precision trackpad; mobile and touch out of scope; Chrome for the study; ≥ 1280 × 720); §2.5 A-1, A-5, A-6.
- `docs/VRM.md` v1.0 — NFR-07 row (local-only data, no PII, consent gate).
- `docs/PLAN.md` v1.0 — §Phase 1 (recruiting plan: channels, scheduling grid, backup pool); §Phase 5 (Wed Nov 11 – Wed Nov 25, 16 sessions at ~35 min plus turnaround, entry criterion "≥ 16 participants scheduled with backups", ~4 spare days).
- `docs/protocol/STUDY-PROTOCOL.md` Draft 0.1 — §4 (33.8 min plus 10 min turnaround, 45-minute slots), §5.1 (index assignment and replacement), §9.1, §9.2, §9.4, §10.1, §10.2, §11 Q1/Q8/Q10.
- `docs/protocol/CONSENT.md` Draft 0.1 — §2 (screen copy read at the door), §3 (identifier scheme), §4 (consent gate), §6 (A-5 contingency).
