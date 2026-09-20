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
