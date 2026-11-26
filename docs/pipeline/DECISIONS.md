# Lead decisions

## Phase 2

**P2-T6 OQ-1 — does the guide re-anchor per token? RULING: NO.** SRS §5.1 is binding and unambiguous: the
overlay is "rendered **at the stroke origin**" and shows "each reachable command's **remaining direction
path**." The anchor is the point where `pointerdown` fired — **not** the tokenizer's anchor, which advances
34 px at a time. Those are two different things and the lo-fi spec must not conflate them.

The geometry works because the drawn polyline *is* the path the user physically traces: a `D,R` command is
drawn from the origin as a down-then-right polyline, the user travels along it, and the remaining `R` segment
continues from where their pointer already is. Re-anchoring per token would redraw the guide under a moving
pointer mid-stroke, which is both a visual jolt and a contradiction of §5.1.

**Caveat for Phase 4, not Phase 2:** the tokenizer accepts any stroke within the 4-way snap tolerance, so a
sloppy real path drifts away from the ideal drawn polyline. Over a 2-token vocabulary (`D,R`, `U,R`) the
divergence is bounded and acceptable. If the vocabulary ever deepens, revisit — do not "fix" it now.

**Walkthrough cross-check (P2-T11) — rulings on all six findings + both human questions.**

- **Q-1 (student's call, answered): the experimenter demonstrates one stroke.** The script stays free of
  numbers. A demonstrated distance calibrates better than a stated one, and quoting "1 cm" risks anchoring
  participants to the minimum so every stroke sits marginal against the 34 px threshold.
- **Q-2 (student's call, answered): reword the abandonment line to neutral.** "That's not an error" is dropped.
  Telling a participant an action is cost-free while scoring it incorrect (DECISIONS Q4, NFR-03) both misleads
  them and hands them an escape hatch that depresses the very measure the main finding rests on. The new
  wording states they may release without committing and the study moves on — neither encouraging nor
  discouraging it. **Q4's scoring rule is unchanged.**
- **F-1 — correctness must never be visible, not merely "while a block runs".** LOFI §4's qualifier is struck.
  Participants sit at that screen through the in-testbed RTLX (§10.2 step 7); protocol §3.4 withholds
  correctness from them throughout, so a post-block reveal would contradict it.
- **F-2 — "Void current trial" is dropped.** No protocol path permits it: §9.3 forbids re-prompting ("the trial
  stands as the participant's response") and §9 forbids discarding ("never deleted"). If the operator ever
  needs it, it must mean *mark excluded*, which is a new FR-17 field and therefore an SRS change — it would
  come back here first, not into the design.
- **F-3 — LEAD RULING. Context is resolved identically in all four conditions, and FR-17 field 5 always records
  the DOM-resolved context.** In the fixed conditions (A/B) that recorded context is *not* used for matching —
  A-4's page vocabulary applies regardless — but it must still be recorded, because §8 field 5 is what verifies
  the fixed conditions carried the same target-context balance as the contextual ones. Without it the 2 × 2 is
  unbalanced and unverifiable. This is a protocol clarification, not an SRS change: FR-06 and FR-17 already say
  what they need to.
- **F-4 — the worked example uses a counterbalancing row that does not exist.** LOFI §4 prints "C A D B" for
  ordering index 3; the Williams square's rows are A B D C, B C A D, C D B A, D A C B, and protocol §5.1 gives
  index 3 as C → D → B → A. Fix by moving the example to **participant index 5 (ordering index 1 → A B D C)**,
  where block 3 genuinely is condition D, so the trial being walked survives unchanged. This is the finding
  that justified the cross-check: a fabricated ordering row would have been copied into the Phase 3 testbed.
- **F-5 — the experimenter panel is collapsed while a block runs.** It is docked on the participant's own
  screen (LOFI §1.1) and the session runs one machine, one tab, participant seated at it (§10.1–§10.2), so
  "operator-facing" is intent, not fact. As drawn it shows the trial counter §3 deliberately removed from the
  banner, plus the condition and the whole remaining block order that §6.1 discloses only block by block.
- **F-6 — practice count becomes a panel value defaulting to 4.** Protocol §4's only sanctioned slack absorber
  is cutting practice to 2 trials after block 1; the design hard-codes 4, leaving that lever with no control.
- **Out of checklist scope but real: LOFI §2.1 still re-anchors the guide per token**, which the OQ-1 ruling
  above overruled. The walkthrough's own steps 6 and 9 already match the ruling; the lo-fi spec does not.

**F-5 second ruling — the panel stays collapsed for the entire block, full stop.** The first fix contradicted
itself: "collapsed for the whole of every block" followed by "the operator expands it between trials to read
status". Between trials is inside a block, so the leak returned at every trial boundary.

The operator has **no required action inside a block** — FR-16 advances trials automatically on completion or
abandonment, and LOFI §4 already states there is no "next trial" button. Between-trial status therefore serves
the operator's curiosity, not the protocol. Ruling:

- The panel is collapsed from the first trial of a block to the last, with **no expansion between trials**.
- It is expanded **between blocks**, and when invoking a §9 recovery path — which re-runs the whole block
  anyway (§9.2), so the exposure cannot contaminate trials that still count.
- An **operator-only display remains the better setup** where the room allows it, and should be named as the
  preferred arrangement rather than an afterthought.

**F-4 second ruling — the fix must propagate to the walked trial itself.** `LOFI-LAYOUT.md`'s panel is now
correct (P=5 → ordering 1 → A B D C, block 3 = D, trial 58), but `WALKTHROUGH.md` §1.2, §2 step 0 and §11 still
walk P-07 at ordering index 3, where block 3 is **B**, not D. The walked trial must move to **P-05 / index 5 /
ordering index 1**, which keeps condition D, block 3 and trial 58 exactly as written.

**P2-T5 blocker — ES modules will not load over `file://`. RULING: serve over localhost. Zero install.**
Browsers give `file://` pages a `null` origin and CORS-block module imports, so `tools/engine-check` cannot
import the real `src/engine/` modules by double-click. The builder was right to escalate instead of copying
engine code into the page — a verification instrument that tests a *copy* of the engine verifies nothing.

The fix is a static server built from `node:http` alone: **no package, no install, NFR-09 intact.** This is
not a workaround of the SRS, it is what the SRS already anticipates — NFR-09's own verification procedure says
"serve testbed as bare static files and re-run the FR-08 checklist," and §2.3 lists static hosting as the
deployment target. `file://` was only ever a development convenience, and it survives for the Phase 1
trigger pilot, which is a classic script and still double-clickable.

**Consequence for Phase 3, record it now:** the testbed is ES modules too, so it will need the same server.
Do not rediscover this. `npm run serve` becomes the standard way to open anything under `tools/` or
`src/testbed/`. Fix task **P2-T9** adds it.

**P2-T8 follow-up — Q2/Q4 never back-annotated. Lead spec error, fold into P2-T7.** The P2-T8 assignment
claimed `STUDY-PROTOCOL.md` §11 Q2/Q4/Q10 were already marked RESOLVED; in fact only Q10 was. Q2 and Q4 are
genuinely resolved in this file but the protocol was never updated to say so, so a reader of the protocol alone
sees open questions that are actually closed. The builder was right to leave them rather than exceed its file
list. Back-annotate Q2 and Q4 during the Phase 2 integration pass.

**P2-T6 C-12 — the protocol still carries the trigger placeholder.** Phase 1 DECISIONS Q1 deliberately left
`STUDY-PROTOCOL.md` §6.1 saying "start the gesture trigger" until the pilot reported. It has reported:
**right-drag**. Fix task **P2-T8** fills the placeholder in. This is the last open item from the Phase 1 batch.

---

# Lead decisions — Phase 1

Rulings on the open questions raised by tasks. Lead-owned. Items marked **NEEDS USER APPROVAL** are
SRS changes and must not be applied until the user approves them.

---

## From T4 — `docs/protocol/STUDY-PROTOCOL.md` §11

**Q1 — Trigger wording in the familiarization script.** Deferred by design, not an error. The script keeps
the placeholder until T6 reports the pilot result; the protocol is frozen only after the trigger is chosen.
Study input device: the study runs on **one** device (the study machine's input), while NFR-08 separately
requires the acceptance suite to pass on both mouse and trackpad. These are different obligations; no conflict.
Final device choice rides on the T6 pilot outcome.

**Q2 — FR-17 field count. RESOLVED, no SRS change.** FR-17 enumerates 10 items, but the tenth ("timestamps
for capture start, guide onset, button release") expands to three values. That was **12 atomic values, of which
11 are always populated**, guide onset conditional. T4's reading was correct and the AC was self-consistent.

> **SUPERSEDED 2026-09-19 by the student-approved Q5 amendment.** Adding the trial-phase field makes it
> **13 atomic values, of which 12 are always populated**; guide onset remains the only conditional one.
> `docs/SRS.md` FR-17 and the VRM FR-17 row were amended to match (task P3-T8). Anything still quoting
> 12/11 — or 11 always-populated — is stale and should be corrected on sight.

**Q3 — Empty token sequence on an abandoned trial. RESOLVED as interpretation.** FR-17's "non-empty" means
*the field is present and carries a defined value*. An abandoned trial logs an explicit empty array `[]` for
the token sequence — a defined value, not a missing field. No sentinel invented, no requirement weakened.
If this reading is ever disputed, it becomes a one-line SRS clarification; it is not one today.

**Q4 — Abandoned trials in the denominators. RESOLVED, T4's assumption confirmed.** Abandoned trials count as
**incorrect** for NFR-03 (command accuracy — failing to select is a selection failure) and are **excluded**
from NFR-04 (mean selection time — an abandoned trial has no selection to time). Report the abandonment rate
separately so the exclusion is visible rather than silent.

**Q5 — Practice trials in the log. APPROVED BY THE STUDENT 2026-09-19 AND APPLIED (task P3-T8).** Ruling: practice trials are **logged
with a `phase` flag** (`practice` | `test`) rather than run in a non-logging mode. Logging everything keeps the
audit trail whole (NFR-10) and costs one field; a non-logging mode adds a second code path through FR-15/FR-16
that would itself need verifying. This adds one field to FR-17 — an SRS edit, so it waits for approval.

**Q6 — Fixed-condition prompt wording. RESOLVED, T4's operationalisation confirmed.** Prompts in the fixed
conditions must still name a target context ("Close tab — start on an image") even though A-4 makes the page
vocabulary apply everywhere. Dropping to page-only targets would leave the fixed and contextual conditions with
different target distributions, confounding the very comparison the 2 × 2 exists to make. The familiarization
script must state plainly that in these blocks the same vocabulary applies wherever you start, so participants
read the target as a location, not a trick.

**Q7 — Ordering index vs participant index. RESOLVED.** The experimenter enters the **ordering index 1–4**
(matching the VRM's FR-20 procedure, "Enter indices 1–4") and the **participant ID travels separately**.
`((P − 1) mod 4) + 1` stays in the protocol as the experimenter's lookup rule, not as system behavior.

**Q8 — Session length. RESOLVED.** "~35 minutes" is a **soft planning figure** in PLAN §Phase 5 and the VRM
narrative, not a numbered requirement; 33.8 min satisfies it. Schedule **45-minute slots** to absorb setup,
consent, and debrief. T5's recruiting grid should use 45 minutes.

**Q9 — Repeated-block RTLX. APPROVED BY THE STUDENT 2026-09-19 AND APPLIED (task P4-T8).** FR-18 tags responses by participant and
condition only, so a repeated block produces two indistinguishable records. Ruling: add a **run ordinal** to the
RTLX record and analyse the **first complete run** unless the data-quality log marks it invalid. Last-write-wins
is rejected — it silently discards the run that actually matched the protocol.

**Q10 — Between-participant contamination. RESOLVED.** Add a request not to discuss the study with
prospective participants to the **debrief**, and a single neutral line to the consent text. Not an SRS change —
both documents are Phase 1 deliverables. T5 was dispatched before this ruling; if its CONSENT.md omits the line,
a follow-up fix task adds it.

---

## From T5 — `docs/protocol/CONSENT.md` §7

**Withdrawal vs "delete nothing". RESOLVED — the two rules govern different things.** The consent promise of
deletion on withdrawal **stands and wins**; a participant who withdraws must be able to have their data removed,
and because data is local-only and keyed to an index, deleting one session is trivial. STUDY-PROTOCOL.md §9.4's
"delete nothing" is a **data-integrity rule about within-session trial data** — abandoned trials, repeated
blocks and error trials are never quietly dropped, because doing so would bias NFR-03/NFR-04. It was never meant
to override a withdrawal request. Fix task **T7** scopes both wordings. No requirement is weakened.

**No FR names a consent-record field (T5 Q3). Noted, not urgent.** NFR-07 requires the consent gate and the
VRM verifies it by attempting to start without consent, so the behaviour is covered. Whether the *fact* of
consent is stored as a logged field is a Phase 3 testbed decision (FR-17's record shape), not a Phase 1 gap.
Revisit when FR-17 is implemented; if a field is wanted, it joins the amendment batch then.

**Contact and room placeholders. BLOCKED ON USER.** CONSENT.md §2 needs a contact for questions and
RECRUITING.md needs a room. The lead will not invent either. Both documents are marked not-frozen until the
user supplies them.

---

## From the user — selectable trigger in the shipped product (2026-09-19)

User instruction: *"the final product should have all the options that you gave me like mouse, trackpad and
all trigger options for the user to choose from."*

**Ruling: accepted for the extension demonstrator, refused for the study testbed.** These are two different
artifacts and the handoff's §9 critical split already separates them.

- **Extension demonstrator (Phase 6):** a trigger picker — right-drag / Alt+drag / long-press-then-drag — is a
  good product feature and sits naturally beside FR-22's custom-gesture recording. It becomes a **new FR**.
- **Study testbed (Phases 3–5):** the trigger stays **fixed across all 16 participants**. If participants can
  pick their own trigger, trigger becomes an uncontrolled variable confounded with condition, and the 2 × 2's
  interaction effect — the entire finding — is no longer attributable to guidance. This is not a preference;
  a per-participant trigger would make NFR-03/NFR-04 uninterpretable. The pilot still has to choose **one**
  trigger for the study (SRS §2.4 constraint 2 stands).
- Device (mouse/trackpad) is not a product setting at all — it is whatever hardware the user has. What the
  product owes them is that every trigger *works* on both, which is already NFR-08's job.

**Not built now.** This is Phase 6 scope; Phase 1 builds no product code. Recorded here so it is not lost.

---

## SRS amendments — batch CLOSED 2026-09-20

**Nothing in this batch is still pending.** Every item is applied or cut.

1. **§1.4 ref 3** — add **pp. 37–46** to the OctoPocus citation and drop the "to be re-verified in Phase 1"
   note. **APPROVED; applied by X-T7b** (occurrences at SRS lines 58 and 114; A-9's future tense corrected).
2. **FR-17** (Q5) — a `phase` field (`practice` | `test`). **APPROVED; applied by P3-T8.**
3. **FR-18** (Q9) — a run ordinal on the RTLX record. **APPROVED; applied by P4-T8**, and made to actually
   increment rather than remain the constant the logger was already writing.
4. **FR-25** — extension trigger picker. **CUT — student decision, 2026-09-20.** Could priority, never built,
   and PLAN already lists the extension demonstrator as first-to-cut. A recorded cut is cleaner than a
   requirement left open on the VRM and undelivered. **It is not in the SRS and must not be added**; the VRM
   coverage line stays at **34 rows — FR-01…FR-24 and NFR-01…NFR-10**.
   *Not lost, only descoped:* the underlying want — that a user can pick their own trigger — is recorded in
   `PRISM-HANDOFF.md` and remains a natural first extension if the project is ever continued.

**Amendments applied outside this batch**, all student-approved: **FR-10** (dwell runs from the press),
**FR-24** (return-to-origin cancel, new requirement, VRM 33 → 34 rows), **NFR-08** (suite extended to cover
FR-24: 21 checks × 12 cells), and **FR-17 again** (bloom-source field — 14 atomic values, 12 always populated).

Items 2 and 3 also touch the VRM rows for FR-17 and FR-18 (field-list inspection and the tagging criterion).
Item 4 needs a new VRM row and updates the VRM's 33-row coverage check to 34.

---

## Phase 4 — student-approved design changes, 2026-09-19

The student proposed three guide behaviours after hitting the discoverability trap (`AUDIT-P4.md`). Two are
approved for build; one is recorded, not built. **All are FIXED for the study, and options only in the
extension demonstrator (FR-24's scope)** — a per-participant choice would add an uncontrolled variable to the
condition carrying the main finding, exactly the reasoning that kept the trigger picker out of the testbed.

### Approved 1 — press-and-hold bloom (the student's ideas 1 and 2, merged)

**The guide blooms after 250 ms of holding still, whether or not capture has armed.** Today FR-10 says "during
active capture", and capture needs > 10 px (FR-01), so press-and-wait — the natural instinct — arms nothing and
shows nothing. That is the trap: a participant in B/D who never discovers the guide is **functionally unguided
while counted as guided**, attenuating the interaction effect the study exists to measure.

**FR-02 is untouched, and this is the load-bearing part of the ruling.** A release with ≤ 10 px of movement
still opens the native context menu, *even if the guide bloomed during the hold*. The guide appearing says
"you may gesture from here"; releasing without moving still gives the menu the user expected. The alternative —
suppressing the menu once the guide has bloomed — was **rejected**: it would widen the 10–34 px dead band this
project has already measured (9 of 32 presses) into "any press held a quarter-second also loses its menu".
A brief guide flash before a context menu is a cosmetic oddity; silently eating right-clicks is a defect.

Quick right-click (< 250 ms) → menu, no guide. Held press (≥ 250 ms) → guide, and still the menu on a ≤ 10 px
release. The two are separated by duration, not by suppression.

### Approved 2 — return-to-origin cancel

**Returning the pointer within 10 px of the press origin resets the trie prefix to root**: emitted tokens are
discarded and the guide re-blooms the full reachable set for the context. In trie terms this is just walking
back to the root node, which is why it is coherent rather than a special case.

Note what already exists: moving back emits an *opposite* token (`D` then `U`), producing an unmatched sequence
that FR-05 discards on release. So cancelling half-works today — what is missing is the guide **re-blooming**
instead of pruning to empty, and the tokens actually being cleared rather than accumulating garbage.

The 10 px radius is deliberately the FR-01 gate, not a new constant: inside it the system already considers the
pointer not to have moved. Tokens need 34 px, so a legitimate stroke returning within 10 px of its own origin
is not a realistic accident.

### Recorded, not built — immediate-then-fade

The handoff §5 alternative (show instantly, fade after ~1 s). It would also solve discoverability, but it
discards the "help exactly when you hesitate" property that motivated dwell-triggering in the first place, and
it competes with Approved 1 rather than complementing it. Kept as a pilot fallback if press-and-hold proves
insufficient.

### Requirement impact

- **FR-10 amendment** — the dwell no longer requires active capture.
- **A new FR** for the cancel — there is no existing requirement it fits under.
- **FR-24** (still unapproved) should note these as extension-side options when it is eventually applied.


**Renumbering note, 2026-09-19.** The approved return-to-origin cancel took **FR-24** (it was the next free number in both SRS and VRM). The still-unapproved extension trigger picker is therefore **FR-25**, and its VRM coverage line would become 35 rows, not 34. Any earlier reference in this file to a "FR-24 trigger picker" means FR-25.

---

## Extension demonstrator — X-T1 blocker, 2026-09-19

**Chrome resolves extension resources only beneath the manifest's own folder; `..` is normalised away.** With
`manifest.json` at `src/extension/`, `src/engine/` is unreachable. Dynamic import from
`web_accessible_resources` works — the mechanism is fine, the path is not. The builder escalated rather than
copying the engine, which was the instruction.

**RULING: `src/` becomes the extension root.** `manifest.json` moves to `src/manifest.json`; extension code
stays in `src/extension/`; `web_accessible_resources` lists `engine/*.js`.

**Options considered and rejected:**

- **A junction or symlink** (the builder's stopgap). Needs elevation on Windows, is platform-specific, and does
  not survive `git clone`. Unacceptable for something that has to be demonstrated on request.
- **A copy step into `src/extension/engine/`.** Note this would have been *permitted*: SRS §2.4 constraint 5
  scopes "no build-step dependencies" to **the testbed**, and the extension is not the testbed. Rejected anyway,
  because a copied engine can drift from the real one — and then the demonstrator runs a different recogniser
  than the study validated. That is exactly the failure this phase's brief forbade, arriving by a side door.
- **Extension root at the project root.** Would place the whole repository inside the extension. Worse on every
  axis than `src/`.

**What the ruling costs:** cosmetically, the extension's root nominally contains `src/testbed/` as well. Only
files listed in `web_accessible_resources` are exposed, so nothing leaks, and an unpacked extension is read
from disk rather than packaged. The gain is that the demonstrator provably loads the **live** engine — no copy,
no build step, no possible divergence.

**Standing rule, unchanged:** nothing in this phase may modify `src/engine/` or `src/testbed/`.

---

# 2026-09-22 — Z-T2: two amendments after the M-4/M-5 human pass

Both authorised by the student in-session ("you can do every task from your end"), recorded here
because this project does not amend a read-only document without a written record.

## 1. `docs/VRM.md` — NFR-07 moved from *partial* to *passed*

**What changed.** The NFR-07 row and the status-count table (`passed` 10 → 11, `partial` 15 → 14;
total unchanged at **34**, arithmetic re-checked).

**Why.** The row was *partial* for exactly one reason: "the DevTools network capture the procedure
names has never been taken." It has now been taken. A **complete session** — load, practice block,
logged block, questionnaire, export; participant P-16, ordering index 4, block order [D] → A → C → B
— ran in a throwaway Chrome (`--disable-extensions`, fresh `--user-data-dir`) and produced **20
entries, every origin `http://localhost:8080`, every status 200, zero non-localhost**. The artefact
is `docs/pipeline/nfr07-capture-2026-09-22.har`; the lead **parsed and validated it** rather than
accepting a screenshot of the DevTools panel.

**What this deliberately does not claim.** Two environmental facts sit outside the requirement's own
procedure and can defeat it in practice, and both are recorded in the row rather than buried: whether
the **study machine is offline** during sessions, and whether the **Downloads folder is cloud-synced**
— exports land there, OneDrive is present on this machine, and the question is **unanswered**. NFR-07
is passed on the application's behaviour, which is what the requirement is about; the environment is a
protocol matter, now being handled (Z-T1).

**Why the first capture did not count.** An earlier capture in the everyday profile found **four
extensions active**, one of which was the tool performing the capture — the observer inside the
observation. It also caught `[jobright] helper runtime activation matched` on
`/src/testbed/index.html`: a third-party extension **executing a content script inside the testbed
page**, sharing the event stream that FR-01, FR-02 and FR-24 are measured on. That finding is why the
clean-profile rule is being written into the protocol, and why the pre-pass was recorded as a strong
pre-check and nothing more.

## 2. `COMPATIBILITY-P4.md` §3.5 — FR-17 checklist item corrected, 13 values → 14

**What changed.** The FR-17 row of the 21-item NFR-08 checklist. It said "every record has 13 values".
SRS FR-17 and the VRM row have required **14** since field 14, `guideTrigger`, was added under X-T6;
only §3.5 was left behind. The item now names 14 values, the **paired-null rule** for
`guideOnsetAt`/`guideTrigger`, and the two legal values (`press-hold`, `mid-stroke`).

**Why it could not wait.** An operator walking §3.5 as written would have inspected the wrong field
list **in all six cells** and left FR-17 *partial* after all 126 checks — the checks would have been
run correctly and still proved the wrong thing.

**What it is not.** Not a scope change. **21 checks per cell, 126 in all, unchanged.** No cell changed
status; **0 of 6 remain executed.** This corrects a check that had not yet been run.

**The reason it matters beyond bookkeeping:** **no `press-hold` value has ever appeared in any export**,
scripted or human (`AUDIT-P4.md` Addendum X-T11: 20 `mid-stroke`, 84 `null`). FR-17's 14th field is
where that would first surface, and until now nothing was asking the operator to look.

---

# 2026-09-22 — "Four strokes cover sixteen commands": STUDENT RULING — it stays **four**

**Ruling:** the headline claim in `PRISM-HANDOFF.md` §2 stands as written. **No change to the handoff
or to the proposal.** This **supersedes** the W-T1 incident finding of 2026-09-20, which recorded the
claim as false, and the M-3 / T10 task that followed from it. Both are closed as **ruled on, not
actioned**.

**Why the ruling is defensible, stated so the record is not just an assertion.** "Stroke" is being
used to mean a **directional primitive**, and there are exactly four: `D`, `U`, `L`, `R`. Every one of
the sixteen commands is reached using only those four directions — fourteen as a single token, and
two (`D,R` close tab, `U,R` new tab) as a pair of them. **No fifth direction and no non-directional
shape exists anywhere in the vocabulary.** The sentence's actual argument is about *learning load* —
you learn four directions, not sixteen shapes — and under that reading it is true. The report draft
already states the same fact in the same terms: *"Four directions across four contexts reach sixteen
commands."*

**The counter-reading, recorded rather than suppressed.** If "stroke" is read as *one continuous path
from press to release*, the vocabulary contains **six** distinct paths, because `D,R` and `U,R` are
single drags with a corner in them, not two separate strokes. A reviewer comparing the sentence
against the SRS §3.2 table may land on that reading.

**One-word mitigation available, not taken.** Changing "strokes" to **"directions"** — *"Four
directions cover sixteen commands"* — is true under both readings and costs nothing. **Offered and
left to the student**; the claim is not being changed without instruction.

**Consequence for the pipeline docs.** `NEXT.md` T10 and `MANUAL-STEPS.md` M-3 are withdrawn. The
W-T1 incident line in `TASKS.md` remains as the historical record of the finding, annotated with this
ruling. Nothing in the report drafts needs changing — `01-framing:36` already says "directions".

---

# 2026-09-22 — Z-T4: FR-21, FR-22, FR-23 moved to *passed* after the §4 operator run

**`docs/VRM.md` amended.** Three rows moved from **awaiting operator** to **passed**, counts updated
(`passed` 11 → 14, `awaiting operator` 3 → 0; total unchanged at **34**, arithmetic re-checked), and a
stale narrative paragraph rewritten.

**Why.** `VERIFICATION-EXT.md` §4's 22-step script was executed end to end on 2026-09-22 in Chrome
**153.0.8010.53** on Windows 11 **25H2 build 26200.9168**. §4.4 no longer reads "(not run)". These are
**Demonstration** rows, and §2.1 forbids closing them on unit tests; the prior evidence was 28 harness
cases against a DOM shim with a fake `chrome`. A human has now driven the real thing.

**What was actually demonstrated, not merely asserted:**

- **FR-21** — background-tab open with focus retained; guide bloomed with **exactly four** reachable
  link commands; prune without re-anchor; FR-24 cancel running nothing; **FR-02 surviving both a
  ≤ 10 px right-click and a dwell-bloom released without movement**; A-10 observed on `chrome://`.
- **FR-22** — binding survived **a real browser restart**, not a second constructor handed a fake
  `chrome.storage.local` (Appendix C's simulated boundary). Execution proved via the merged trie.
- **FR-23** — warning counts **1 / 2 / 0**, including **both collision kinds at once** (equal +
  prefix) on `D`/page/Back, and **both cancellations wrote nothing**.

**The step-18 control came out stronger than the script specifies.** §4 asks for a null result —
redraw `U,L` after deleting the binding, nothing happens. What was captured instead: **the guide lost
the `L` entry**, with the before/after rendered reachable set differing in exactly that one element.
Absence resting on a visible change beats absence inferred from inaction, and it rules out the
confound the control exists for (the study's own `U` firing on the way through).

**Recorded limitations, so the row is not read as more than it is:**

1. **The run used the everyday profile**, which carries six other extensions. Acceptable here —
   FR-21/22/23 are about this extension's behaviour on live pages, and a loaded profile is the more
   realistic condition. **Not** acceptable for study sessions (`STUDY-PROTOCOL.md` §10.1).
2. **Pointing device not yet recorded** in §4.4 — the one blank left on the sheet.
3. **Chrome drifted again**: `.52` in the `COMPATIBILITY-P4.md` §3.1 inventory, **`.53`** at run time.
   Second drift on this machine. Reinforces §4.1's rule to read the build per cell for NFR-08.
4. **Doc mismatch:** §4 step 15 says press "Confirm and save"; the button reads **"Save anyway — I
   understand what it shadows"**. Same action, stale wording.

**What this does not do.** It does not advance Phase 4's exit or unlock Phase 5. These three rows are
**`Could` priority and the study does not depend on them** (§5). Their real value now is that the
extension is verified before any Chrome Web Store submission.

---

# 2026-09-22 — W-T12/W-T14: the TENTH amendment. The Web Store release becomes a deliverable

**Student-authorised in-session**, choosing **option (a)** of
`docs/pipeline/AMENDMENT-PROPOSAL-WEBSTORE.md` after buying a Chrome Web Store developer account.

## What changed

- **`docs/PLAN.md` Phase 6** — a **Chrome Web Store submission** work item (2 h), scheduled **first in
  the phase, not last**, with the artefact checklist: icons (**done**), privacy policy at a public URL
  (**drafted**, needs hosting), per-permission justifications (**drafted**), screenshots (**still
  owed**), ZIP packed from **`src/`, not `src/extension/`**.
- **`docs/SRS.md` §3.5** — the extension is now described as the demonstrator for FR-21…FR-23 **and** a
  publicly distributed build, recording that **the published build differs from the verified build in
  metadata only** (icons, description, version 1.0.0) so the 2026-09-22 browser run still describes
  what ships.
- **FR-21, FR-22, FR-23 priority `Could` → `Should`.** They are already *passed*, so raising the
  priority closes nothing and opens nothing; it makes the priority honest.
- **`docs/VRM.md` untouched. Still 34 rows.**

## The decision inside the decision: no new requirement

The obvious way to "make it a deliverable" is a requirement reading *the extension shall be published
on the Chrome Web Store*. **That was rejected, deliberately.** Such a row can only be closed by
**Google**, whose review for broad host permissions runs to weeks and can return change requests or a
rejection.

**This project has already paid for that mistake.** NFR-08 was written as 3 browsers × 2 operating
systems; six of its twelve cells proved **permanently blocked** for want of a Mac, the requirement had
to be narrowed on 2026-09-21, and the write-up now carries a declared WebKit limitation. **A
requirement whose verification depends on something the project does not control becomes a row that
cannot close.** With 73 days to the 2026-12-04 deadline and the study not yet run, tying the schedule
to a third party's queue buys risk and no academic gain — the contribution is the interaction effect,
not the distribution channel.

**So PLAN carries it, and PLAN exits on a completed *submission*, not on approval.**

## The follow-up that was necessary, and why it is logged

W-T12 stayed strictly inside its brief and therefore left **the amended documents contradicting
themselves** — SRS §3.5's table said `Should` while §5.1 still said "(Could)", §1.2 still said
"demonstration only", PLAN's scope-cut list still offered FR-21/22/23 as the first things to cut, and
`src/extension/README.md` — **a file that ships inside the ZIP** — still told readers the extension is
"never submitted to the Chrome Web Store".

**The builder was right to stop and report rather than widen its own scope**, and the lead was wrong
to have scoped W-T12 so tightly that a correct execution left the document incoherent. W-T14 completes
it. **Recorded because the process lesson is the point: an amendment is not done when the target line
changes, it is done when nothing in the corpus contradicts it.**

**Scope-cut consequence, stated plainly:** cuts 1 and 2 of PLAN's scope-cut list were "drop
FR-21/22/23". Those are now built, browser-verified and being published, so **the project has two
fewer levers** if it falls behind. Whatever slack the plan had, it has less now.

---

# 2026-09-23 — W-T19/W-T20: every extension command made real; two permissions added

**Student's instruction:** "I want each and every functionality and shortcut to work." It applies to the
**extension only**. The study testbed keeps all its simulations: SRS A-3, and a participant must never download
files, close the study tab or navigate out mid-trial. The builders were barred from `src/testbed/` and
`src/engine/`, and `git diff` confirms nothing changed there.

- **Back/Forward** had inherited the testbed's session guard, which refuses to leave in-session history, so on
  live sites they were always simulated. It is now overridden extension-side to use real `history.go`.
- **Stale content script** after disable, reload or update: the old script is detected, shows one reload prompt,
  and tears down its listeners so native right-click (FR-02) returns. Web Store auto-updates would otherwise
  hit every user.
- **Save image** is now a real download: `chrome.downloads`, `saveAs: false`, and "Saved" is reported only after
  the download completes. **Adds the `downloads` permission.**
- **Copy image** now copies real PNG bytes. The worker re-fetches the image once, without cookies, and
  re-encodes it. It falls back to the address and says so. **Adds `host_permissions` for http/https.** This
  adds no new install warning, because the content-script match already triggers the all-sites warning. It is
  a new network request, disclosed in PRIVACY.md §5 and allowlisted in the audit only for that one call site.

**Consequence:** FR-21's 2026-09-22 browser evidence describes the earlier build. `EXT-RETEST.md` must pass
before submission.

---

## 2026-11-05 — Guide plate placement brought into line with LOFI §2.3 (W-T41)

**Reported by the student:** in the page-context guide, a single-stroke plate sits beside the sibling elbow
("U Scroll to top" next to the U,R branch; in the extension, "D Scroll to bottom" next to D,L), so it isn't
clear which label belongs to which path.

**Ruling:** a defect against the baselined design, not a new design. LOFI-LAYOUT §2.3's page-context diagram
already shows single-stroke plates centred beyond their stem and elbow plates beyond the elbow's end. The
implementation applied §2.2 rule 3's pinwheel offset everywhere. The rules are now:
- **(A)** an elbow plate continues in the elbow's direction, beyond its end;
- **(B)** a stem that carries elbows has its plate centred on the axis beyond the stem end;
- **(C)** a stem without elbows keeps the pinwheel offset.

**Why the study testbed may change:** the pilot hasn't run. The change is placement only (no colour, size,
timing or threshold), and it makes the code match its own baselined design, the same precedent as W-T31
(plate width). A guide that misleads about which label is which would depress the guide-on conditions for a
reason unrelated to the technique. No VRM row changes. FR-11 and FR-12 evidence is re-run by W-T41's tests.

---

## 2026-11-24 — The pilot runs without familiarisation; guide-off blocks may be skipped

**The student's rulings, for the pilot only:**
1. **No setup screen, no §5.1 familiarisation script and no demonstration.** The piloter gets the
   consent text and each block's §5.2 announcement, and block 1 follows consent.
2. **The guide-off blocks (A, C) stay, with a way to skip them.** The operator may skip either one before
   it starts, after its four practice trials, or after it ended early, or both up front before block 1.
   B and D always run.

**Raised before the ruling, and recorded so the write-up says it:**
- The §5.1 script names no stroke-to-command mapping. It is the only place a participant learns *how* to
  make a stroke (hold the right button, move, release), and the demonstration was the only place a
  mapping was shown. Without it, piloters start cold in every condition, guide on or off.
- So the pilot no longer tests the study's familiarisation. NFR-03 is defined "after a familiarization of
  at most 5 minutes", and the pilot evidence cannot speak to that script's wording or timing.
- A naive participant guessing in a guide-off block is the study's predicted result ("contextual + no
  guide fails", handoff §4), not a flaw. The 2×2 is unchanged for the study (handoff §10).
- The testbed asks its SUS only after four completed blocks, so a piloter with any skip has no SUS.
  §8.1 is held to the blocks that ran (`expectedSession` in `tools/pilot/analysis.mjs`).

**What changed:** the pilot console only (`tools/pilot/`), `PILOT-DAY.md` and this entry. Nothing under
`src/` changed. PILOT-GUIDE, SRS, VRM and PLAN are unchanged. If the study's own protocol is to drop the
script too, that is a separate ruling and touches NFR-03.

---

## 2026-11-26 — The five volunteer sessions are the project's user study (STUDENT RULING)

**Ruling:** the sessions P-01 to P-05 (2026-11-24/25) are the project's user study, and no further sessions are
planned. For these five sessions this supersedes PILOT-GUIDE §0 ("no pilot data is ever analysed").

**How they are reported** (report §4.3–§4.5, slide 3, script): as a five-participant within-subjects study, run
with the pilot-day procedure. No familiarisation script or demonstration; the unguided conditions A and C were
optional and only one participant ran them; descriptive statistics only, no significance tests. Definitions are
STUDY-PROTOCOL §1's: accuracy over logged trials with an abandoned trial wrong; selection time = release −
capture start on correct trials; RTLX unweighted; SUS standard scoring.

**Results (computed 2026-11-26 from the exports in `data/pilot/`):** D (context + guide) n = 5: accuracy 99.2%
(95.8–100), time 1.07 s, RTLX 16.8, guide on 77% of trials, 1 of 120 abandoned. B (fixed + guide) n = 5: 96.7%,
0.85 s, RTLX 23.0, guide 50%. C n = 1: 66.7%, 3 of 24 abandoned. A n = 1: 87.5%. Final-block guided time 0.97 s.
SUS n = 1: 77.5. 288 logged trials, none incomplete.

**What the report states as limits, so the ruling costs nothing hidden:** N = 5 against the protocol's 16; the
guide-off versus guide-on interaction rests on one participant (suggested, not established); block order not
fully balanced (B first ×3, D first ×2); prior exposure to PRISM not recorded; three practice blocks finished in
about a second; SUS from one participant; Chrome on Windows with a mouse only. NFR-03 was met without the
≤ 5-minute familiarisation its wording assumes (stricter, not looser).
