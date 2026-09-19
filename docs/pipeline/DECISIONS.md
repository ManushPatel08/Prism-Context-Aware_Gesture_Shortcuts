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
for capture start, guide onset, button release") expands to three values. That is **12 atomic values, of which
11 are always populated** and guide onset is conditional. T4's reading is correct and the AC is self-consistent.

**Q3 — Empty token sequence on an abandoned trial. RESOLVED as interpretation.** FR-17's "non-empty" means
*the field is present and carries a defined value*. An abandoned trial logs an explicit empty array `[]` for
the token sequence — a defined value, not a missing field. No sentinel invented, no requirement weakened.
If this reading is ever disputed, it becomes a one-line SRS clarification; it is not one today.

**Q4 — Abandoned trials in the denominators. RESOLVED, T4's assumption confirmed.** Abandoned trials count as
**incorrect** for NFR-03 (command accuracy — failing to select is a selection failure) and are **excluded**
from NFR-04 (mean selection time — an abandoned trial has no selection to time). Report the abandonment rate
separately so the exclusion is visible rather than silent.

**Q5 — Practice trials in the log. NEEDS USER APPROVAL (SRS change).** Ruling: practice trials are **logged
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

**Q9 — Repeated-block RTLX. NEEDS USER APPROVAL (SRS change).** FR-18 tags responses by participant and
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

## Pending SRS amendments — batched for user approval

None of these have been applied. `docs/SRS.md` is untouched.

1. **§1.4 ref 3** (from T3) — add page range **pp. 37–46** to the OctoPocus citation and drop the
   "to be re-verified in Phase 1" note, now discharged. T3 located the occurrences at SRS lines 58 and 114.
2. **FR-17** (Q5) — add a `phase` field (`practice` | `test`) to the logged trial record.
3. **FR-18** (Q9) — add a run ordinal to the RTLX record so repeated blocks are distinguishable.
4. **New FR-24** (user request) — *"The extension demonstrator shall let the user select the gesture trigger
   from right-drag, Alt+drag, and long-press-then-drag, persisting the choice across browser restarts."*
   Priority Should, verified in Phase 6 by Demonstration, alongside FR-21/FR-22. Scoped to §3.5 (extension
   demonstrator) so it cannot leak into the study testbed.

Items 2 and 3 also touch the VRM rows for FR-17 and FR-18 (field-list inspection and the tagging criterion).
Item 4 needs a new VRM row and updates the VRM's 33-row coverage check to 34.
