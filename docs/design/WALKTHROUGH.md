# Paper walkthrough — one full trial, end to end

**Phase 2 · task T6 · design only.** This is a procedure a human performs **on paper**, with the sketches in
`docs/design/LOFI-LAYOUT.md` printed out. It builds nothing. Its purpose is the Phase 2 exit criterion:
*"lo-fi walkthrough completed without protocol contradictions"*. The outcome is recorded in §5. That record is
now filled — but **not** with a performed walk: it records the documentary cross-check that stood in for one,
and says so in those words (§5, §5.2). The rule it was written under still holds: a desk reading may never be
recorded as a walk, and the §2 tick-boxes stay unticked until a human physically walks them.

---

## 1. Setup

### 1.1 Materials

| Item | Why |
|---|---|
| Printed sketches: LOFI-LAYOUT §1.1 (composite), §2.2 (pinwheel), §2.3 (page context), §2.4 (after D), §3 (banner), §4 (panel) | the surfaces being walked |
| A cut-out cursor marker | stands in for the pointer; moved by hand |
| A ruler marked at print scale for **10 px** and **34 px** | the two displacement gates |
| A stopwatch or phone timer for **250 ms** | the dwell gate; 250 ms is short — say "one-and" out loud instead if timing by hand |
| `docs/protocol/STUDY-PROTOCOL.md`, §2, §3, §6, §8 | the contradiction checklist in §4 reads against these |
| A blank trial-log row with FR-17's 12 fields (protocol §8) | filled in by hand at step 11 |

### 1.2 The trial being walked

Chosen because it is the flagship cell (contextual vocabulary **and** guide) and therefore exercises every
requirement in the chain at once.

| Setting | Value | Source |
|---|---|---|
| Participant | `P-05`, participant index 5 → ordering index **1**, order **A → B → D → C** | protocol §5.1 (`O = ((5 − 1) mod 4) + 1 = 1`; row 1 = 1, 5, 9, 13) |
| Condition | **D** — contextual vocabulary, guide present | protocol §2 |
| Block | 3 of 4, logged trials (not practice) — block 3 of order 1 **is** D | protocol §3.1, §5 |
| Trial number | 58 (continuous, never reset) | protocol §3.4 |
| Prompt | **"Open in background tab — start on a link"** | protocol §3.3 (link cell), SRS §3.2 vocabulary |
| Correct stroke | `D` on a link | SRS §3.2 vocabulary table |

Two people are better than one: one moves the cursor marker and speaks only as the participant would; the
other plays the system, announces each state change, and writes the log row. A single walker must switch roles
explicitly and out loud at each step, or the walkthrough silently skips the steps where system and participant
disagree.

---

## 2. The trial, step by step

Each step says who acts, what is observable, and which requirement governs it. Tick the box only when the
printed sketches actually support the step — if a sketch cannot show it, that is a finding, not a formality.

### Step 0 — Block is armed (before the trial)

- **Operator:** on the panel (LOFI-LAYOUT §4), sets Participant ID `P-05`, participant index `5`; the
  ordering index auto-fills to `1` and the four-block order **A B D C** is displayed with block 3 — the
  `D` — marked. Selects condition **D**. Reads the §6.2 per-block announcement aloud, runs the 4 practice trials (§6.3), then starts the
  logged block.
- **Requirements:** FR-15 (condition selection applies to subsequent trials, no reload) · FR-20 (ordering
  index 1–4 drives the block order) · protocol §5.1, §6.2, §6.3.
- [ ] The panel's condition wording matches the sentence the operator reads aloud.
- [ ] Practice trials are visibly distinct from logged trials, and the log row's phase is unambiguous.

### Step 1 — Prompt shown

- **System:** the banner displays `Open in background tab` with `start on: a link`. No trial counter, no
  correctness, nothing else changes on screen.
- **Requirements:** FR-16 (one prompted command at a time, command name and target context) · SRS §5.1
  (fixed-position banner) · protocol §3.3, §3.4.
- [ ] The prompt names both the command and the target context.
- [ ] Nothing on screen tells the participant how the previous trial went (protocol §3.4).

### Step 2 — Participant finds a target

- **Participant:** scans the content box and picks any link. The testbed guarantees at least five.
- **Requirements:** FR-14 (≥ 5 link targets, machine-readable context markers).
- [ ] At least five distinct link targets are visible without scrolling, or scrolling is acceptable and the
      banner stays fixed while scrolling.

### Step 3 — Secondary button pressed on the link

- **Participant:** presses and holds the secondary (right) button with the cursor marker over the link.
- **System:** resolves the active context **at press**, walking up from the event target with precedence
  selection > image > link > page. Result: `link`. Nothing is visible yet.
- **Requirements:** FR-06 (context resolved at press — *Phase 3*; in Phase 2 the context is supplied to the
  engine explicitly, per CONTEXT.md) · FR-07 (only the link trie will be consulted).
- [ ] Context is decided at press, not at release — otherwise the logged "resolved context" (protocol §8,
      field 5) could disagree with where the stroke actually started.

### Step 4 — Small movement, still under the gate

- **Participant:** moves the marker 4 px (ruler), button still held.
- **System:** not capturing. Had the button been released here, the native context menu would open.
- **Requirements:** FR-01 (capture needs > 10 px) · FR-02 (≤ 10 px leaves the native menu alone).
- [ ] The design shows no visual change at all below the gate — no shimmer, no highlight. A pre-capture cue
      would be feedforward the study did not intend to give.

### Step 5 — Past 10 px: capture starts

- **Participant:** keeps moving; passes the 10 px mark.
- **System:** enters capture. Records the **capture-start timestamp**. Suppresses the native context menu for
  this press. Begins appending every coalesced pointer sample to the raw path.
- **Requirements:** FR-01 · FR-02 (suppressed on a drag) · FR-03 (every `getCoalescedEvents()` sample logged)
  · FR-17 fields 9 (raw stroke path) and 10 (capture-start timestamp).
- [ ] The capture-start timestamp is the moment capture begins, and the walkers agree on which moment that is
      (press vs. crossing 10 px) — NFR-04's selection time is measured from it.

### Step 6 — Dwell: the guide blooms

- **Participant:** hesitates — holds the marker still (within 5 px) for 250 ms.
- **System:** renders the guide, centred on the stroke origin, and records the **guide-onset timestamp**.
- **Requirements:** FR-10 (dwell < 5 px for 250 ms, and not before) · FR-17 field 12 (conditional timestamp) ·
  LOFI-LAYOUT §2.1, §2.2.
- [ ] Had the participant completed the stroke in under 250 ms, no guide would have appeared and field 12
      would be empty — that is legal for an unguided stroke even in condition D.
- [ ] The dead zone (`R0` = 48 px) leaves the link under the cursor visible; no plate covers the target.

### Step 7 — What the guide shows

- **System:** exactly the four link commands, each with its remaining path and label —
  `D > Open in background tab`, `U > Open in new window`, `L > Copy link`, `R > Bookmark link`. No page,
  image or selection commands appear.
- **Requirements:** FR-11 (every reachable command from the current node, with remaining path and label) ·
  FR-07 (link trie only) · protocol §2 condition D (guide present).
- [ ] Four entries, not six: the page vocabulary is absent because this is a contextual condition.
- [ ] Every corridor is ink-free, so all four directions are drawable without crossing a label
      (LOFI-LAYOUT §2.2).

### Step 8 — Token emitted

- **Participant:** moves downward; displacement from the anchor passes 34 px (ruler).
- **System:** snaps the movement to the nearest of `U D L R` → **`D`**; appends it to the token sequence;
  does not emit a duplicate of the immediately preceding token.
- **Requirements:** FR-04 (34 px, 4-way snap, duplicate suppression) · FR-17 field 6 (emitted token sequence).
- [ ] The token fires at 34 px, which is inside the 48 px dead zone — the pointer has not yet reached any ink
      when the guide changes under step 9.

### Step 9 — Guide prunes

- **System:** rebuilds from prefix `[D]` in the link trie. `D` is terminal with no children, so one entry
  remains: `release now > Open in background tab`. `U`, `L`, `R` are **removed**, not greyed. A trail chip
  reading `D` marks the consumed path.
- **Requirements:** FR-12 (remove unreachable commands, shorten remaining paths) · SRS §5.1 (the partially
  matched path is visually distinguished) · LOFI-LAYOUT §2.4.
- [ ] Removal is total — a walker looking at the pruned sketch cannot mistake a removed command for a dimmed
      but still-available one.
- [ ] **Cross-check against the other worked example:** in *page* context after `D`, exactly two entries
      remain (`release now > Scroll to bottom` and `R > Close tab`) — FR-12's own acceptance criterion.

### Step 10 — Release: the command fires

- **Participant:** releases the secondary button.
- **System:** records the **release timestamp**; matches `[D]` exactly in the link trie; executes
  *Open in background tab*, simulated in-page (A-3); dismisses the guide.
- **Requirements:** FR-09 (execute on release, not while held) · FR-07 (matched in the active context's trie)
  · FR-17 field 11 (release timestamp).
- [ ] Nothing executed while the button was held — walk backwards through steps 8–9 and confirm no step fires
      a command early.
- **Counterfactual to walk aloud:** had the sequence been `R, L` (matching nothing), release would execute
  nothing, dismiss the guide and return the engine to idle — **FR-05** — and the trial would still advance
  (FR-16), logging executed command "none" and correctness false.

### Step 11 — Trial logged

- **System:** writes one record with FR-17's fields. Filled by hand on the blank row:

| # | Field | This trial |
|---|---|---|
| 1 | Participant ID | `P-05` |
| 2 | Condition | `D` |
| 3 | Trial number | `58` (continuous; not reset by the block) |
| 4 | Prompted command | `Open in background tab` |
| 5 | Resolved context | `link` |
| 6 | Emitted token sequence | `[D]` |
| 7 | Executed command | `Open in background tab` |
| 8 | Correctness | `true` |
| 9 | Raw stroke path | every coalesced sample from step 5 onward |
| 10 | Timestamp — capture start | step 5 |
| 11 | Timestamp — button release | step 10 |
| 12 | Timestamp — guide onset *(conditional)* | step 6 |

- **Requirements:** FR-17 · protocol §8 (what each field is used for) · protocol §3.4 (continuous numbering).
- [ ] All 11 always-populated fields have a defined value; field 12 is populated because the guide fired.
- [ ] An abandoned trial would log `[]` for field 6 and `none` for field 7 — defined values, not blanks
      (DECISIONS Q3).

### Step 12 — Next prompt

- **System:** advances and shows the next prompt. No feedback frame in between.
- **Requirements:** FR-16 (advance on any complete gesture or on abandonment) · protocol §3.4.
- [ ] The advance rule fires for a **wrong** command too: it is logged incorrect and the block continues.
- [ ] After the 24th logged trial the block ends and the six RTLX scales appear (FR-18); export stays
      available on the panel throughout (FR-19).

---

## 3. Optional branches (walk if time allows)

These are not required for the one-trial criterion, but each takes a minute and covers a requirement the happy
path cannot.

- **Abandonment.** Repeat steps 1–8, then move `R` and release on `[D, R]` in link context — unmatched.
  Nothing executes; the engine returns to idle; the trial advances and is logged incorrect. **FR-05**, FR-16.
- **Guide-off condition.** Repeat the whole trial with condition **C** selected. The dwell at step 6 renders
  nothing, no guide-onset timestamp is recorded, and steps 8, 10, 11 are unchanged. **FR-13**.
- **Fixed condition on a link.** Repeat with condition **A**: the prompt still names a target context
  ("Close tab — start on a link"), the page vocabulary applies at the link origin, and `D` means *scroll to
  bottom*. Protocol §2 (A-4), DECISIONS Q6.

---

## 4. Contradiction checklist against `docs/protocol/STUDY-PROTOCOL.md`

Answer every line with one of four verdicts:

- **YES** — no contradiction, with the specific evidence (which section, and what it says).
- **NO** — a real contradiction, with both sides quoted.
- **UNCLEAR** — the documents are silent or ambiguous; the cell says which document is silent about what.
- **NEEDS HUMAN** — the design and the protocol agree on paper, but the check turns on how participants
  actually behave, which no document can settle. Each becomes a question in §5.1.

Any "NO" or "UNCLEAR" is a finding for §5.1 and must be resolved (or escalated to the lead) before Phase 2 is
declared exited; each "NEEDS HUMAN" is escalated as a question instead.

**Answered documentarily on 2026-09-19 (task P2-T11)** by reading `LOFI-LAYOUT.md`, this walkthrough and
`STUDY-PROTOCOL.md` against each other. That is a desk cross-check, not the walkthrough: the §2 tick-boxes
still belong to the human who performs it, and §5's outcome record — filled by P2-T18 — records this
cross-check as what happened instead of a walk, rather than claiming one. Section numbers in the Result column are
protocol sections unless prefixed `LOFI` (= `docs/design/LOFI-LAYOUT.md`), `FR-`/`SRS` (= `docs/SRS.md`) or
`DECISIONS` (= `docs/pipeline/DECISIONS.md`).

**Re-checked on 2026-09-19 (task P2-T15)** against the *current* `LOFI-LAYOUT.md` (rev. P2-T12) and
`STUDY-PROTOCOL.md`, after fix tasks P2-T12 / P2-T13 / P2-T14. Only the rows that were not `YES` were
re-opened — **C-1, C-2, C-10, C-11, C-14, C-16, C-18** — and every verdict below is rewritten from the text
actually found and quoted, not from the fix that was supposed to land. Six of the seven now read `YES`;
**C-18 stays `UNCLEAR`**, because the applied fix contradicts itself (see the row). `C-15` and `C-17` were
re-verified against the amended LOFI §4 and are undisturbed by the F-4 example change. `C-13`'s trailing note
had gone stale — the back-annotation it asked for has since been made — and that one clause is corrected in
place; no other `YES` row was touched.

**C-16 completed on 2026-09-19 (task P2-T17).** P2-T15 marked C-16 `YES` for the panel but carried an open
half: this walkthrough still walked `P-07`. That half is now applied — the walked trial is `P-05` /
participant index 5 / ordering index 1 — and C-16's row records the re-derivation from protocol §5 / §5.1.
No other row was re-opened or edited by that task.

**C-18 closed on 2026-09-19 (task P2-T18).** `LOFI-LAYOUT.md` gained the lead's **F-5 second ruling** in task
**P2-T16**, which landed *after* P2-T17 had written its status — so the record below still said `UNCLEAR`
although the fix was already in the file. Only C-18 was re-opened, and only against the **current**
`LOFI-LAYOUT.md` (rev. P2-T16), quoting it rather than P2-T16's report. It now reads `YES`. No other row was
re-opened or edited; §4 contains no `NO`, `UNCLEAR` or `NEEDS HUMAN` verdict.

| # | Check | Protocol source | Result |
|---|---|---|---|
| C-1 | Does the UI stay silent about whether a trial was correct — banner, panel and between-trial frame alike? | §3.4 | **YES** *(re-checked P2-T15; was UNCLEAR)* — the panel qualifier is gone. LOFI §4's status bullet now reads "**Correctness is never displayed (F-1)** — in any form, on any surface, at any point: not during a block, not between trials, not after a block ends, not at session end", and states the fix explicitly: "The old qualifier 'while a block runs' is struck: the participant stays at this screen through the in-testbed RTLX (protocol §7, §10.2 step 7) and §3.4 withholds correctness from them for the whole session, so there is no moment at which a reveal would be safe." The panel sketch carries the same line (`- no correctness, ever -` annotated "on no surface, at no point (F-1)"), and the banner is unchanged: LOFI §3 "**No correctness, ever.** No tick, cross, colour change or score", between-trials state "prompt swaps, with no intermediate correct/incorrect frame". Protocol side unchanged: §3.4 "The experimenter never says whether a trial was correct." Still true and still not a design choice: correctness stays *inferable* from the simulated command effect (A-3), which §6.1 discloses — "the page will show you that it happened". |
| C-2 | Does a trial advance on **either** a complete gesture or an abandonment, with no operator action in between? | §3.4, FR-16 | **YES** *(re-checked P2-T15; was NO)* — the control is gone. "Void current trial" no longer occurs anywhere in `LOFI-LAYOUT.md` except in the revision note describing its removal ("**F-2** (no per-trial void control)"); the panel's BLOCK group is now `[ Start practice (n) ]` · `[ Start logged block (24) ]` · `[ End block ]`, annotated "no per-trial control exists (F-2)". LOFI §4's prose states the rule positively — "**There is no per-trial control of any kind (F-2):** no void, no discard, no re-prompt, no skip" — and derives it from the protocol itself (§9.3 "Do not re-prompt, do not repeat, do not comment"; §9's scope note "marked excluded on the data-quality log, **never deleted**"), routing exclusion to "the paper log, not in this UI" and noting that a UI action would need an "excluded" field FR-17 does not have, i.e. an SRS change. The advance rule is untouched on both sides: LOFI §4 "trials advance by themselves on execution or abandonment (FR-16) — there is deliberately no 'next trial' button, so the operator cannot influence trial timing"; §3.4 "A trial advances when the participant executes **any** complete gesture or abandons the stroke". |
| C-3 | Is a wrong command logged as incorrect while the block simply continues? | §3.4 | **YES** — §3.4 "A wrong command is logged as incorrect and the block continues (UC-04 alt. 2a)"; the design provides no error state and no operator step to clear one: LOFI §3 "At trial end the next prompt simply replaces the old one", LOFI §4 "no 'next trial' button". Correctness is FR-17 field 8, written to the log and to nothing else. |
| C-4 | Is trial numbering continuous across the session and never reset at a block boundary? | §3.4 | **YES** — §3.4 "Trial numbering is continuous across a participant's session and is never reset"; LOFI §4 STATUS shows "trial 58 · 10 of 24 in block", annotated "continuous numbering, never reset", and its own bullet cites §3.4. The two figures agree at 24 trials/block (58 = the 10th trial of block 3). |
| C-5 | Does the prompt always name a target context, in the fixed conditions as well as the contextual ones? | §3.2, §3.3, DECISIONS Q6 | **YES** — LOFI §3 "Target-context wording is present in **all four conditions**, including the fixed ones (DECISIONS Q6)"; §3.2 crosses each of the 6 page commands with all 4 start targets ("Close tab — start on an image"), §3.3 balances the same 4 contexts at 6 trials each. Consistent with DECISIONS Q6 ("RESOLVED, T4's operationalisation confirmed … must still name a target context"), whose second half is also met: §6.1 states plainly that "Sometimes the strokes mean the same command everywhere on the page". |
| C-6 | Are the 4 practice trials per block visibly distinct from the 24 logged trials, and excluded from them? | §6.3, §3.1 | **YES** — distinct: LOFI §3 shows "PRACTICE 2 / 4" during practice and it is "**absent** during logged trials"; LOFI §4 gives two separate controls, "[ Start practice (4) ]" and "[ Start logged block (24) ]". Excluded: §6.3 "Practice prompts … are **excluded** from the 24 logged trials of §3", §3.1 "not analysed". The log-side `phase` flag is still DECISIONS Q5 (NEEDS USER APPROVAL, an SRS change), which both documents already point at (LOFI OQ-2) — a queued amendment, not a disagreement. See finding F-6 for the practice *count*. |
| C-7 | Does the panel's condition wording match the §6.2 announcement the operator reads aloud, so the two cannot drift? | §2, §6.2 | **YES** — the same two manipulations in two registers, with no disagreement in meaning. Panel (LOFI §4): "A fixed · guide off / B fixed · guide on / C contextual · guide off / D contextual · guide on", which restates §2's Vocabulary × Guidance table verbatim. §6.2 aloud: "strokes mean [the same command everywhere on the page / something different depending on what you start on], and the prototype [will / will not] show you the available strokes if you pause mid-stroke". Noted, not a contradiction: neither document prints the mapping between the two wordings, so LOFI §4's claim that an operator "cannot mis-set the block" rests on the operator making it. |
| C-8 | In conditions A and C, is there no guide and no reserved space where a guide would be? | §2, FR-13 | **YES** — LOFI §2.6 "In conditions A and C the guide layer is **never created** … Nothing in the layout reserves space for the guide, because reserved space would itself be a visible cue"; §2 row A "The feedforward guide never renders, no matter how long the participant dwells (FR-13)", row C "The guide never renders (FR-13)". Matches FR-13's AC (a 10 s dwell renders no guide, the gesture still executes). |
| C-9 | Does the design add nothing the §6.1 script does not mention (no scores, streaks, timers, progress bars)? | §6.1 | **YES** on every participant-facing surface — banner: LOFI §3 "No trial counter for the participant … No correctness, ever"; guide: disclosed by §6.1 "if you hold still for a moment in the middle of a stroke, the prototype will show you which strokes are available"; practice flag: disclosed by §6.2 "You'll do **four practice trials** first"; simulated effects: disclosed by §6.1 "the page will show you that it happened". No score, streak, timer or progress bar exists in LOFI §2 or §3. The single progress counter in the design sits on the panel — which is where C-18 finds the problem. |
| C-10 | Does the §6.1 script's description of a stroke — start, move in straight directions, command runs on release — match steps 3–10 exactly? | §6.1, FR-09 | **YES** *(re-checked P2-T15; was NEEDS HUMAN — Q-1 answered and applied)* — *documentary half:* nothing in the script contradicts steps 3–10. "you press and hold down the **right** button" = step 3; "while it's down, move the pointer in a straight direction — up, down, left, or right" = steps 5 and 8 (4-way snap, FR-04); "Then let go of the right button, and the command runs" = step 10 (FR-09, commit-on-release); "one direction, like down, or two directions, like down-then-right" = the `D,R` / `U,R` vocabulary; "doesn't care how neat your line is" = the snap tolerance. *Previously-unsettleable half — now answered; see **Q-1** in §5.1.* Every line quoted above is still present verbatim in the current §6.1. The distance question is closed by the student's answer recorded in DECISIONS §Phase 2 Q-1 ("the experimenter demonstrates one stroke. The script stays free of numbers"), and the answer is **applied**: §6.1 now carries a new experimenter note — "demonstrate the distance, never state it. Perform each demonstration stroke in full and slowly enough for the participant to watch the pointer travel — press and hold, move far enough that the stroke registers, release … no measurement, no figure in pixels, centimetres or fractions of the screen … If a participant's practice strokes do not register, demonstrate again rather than naming a distance." So the 34 px threshold is calibrated by demonstration rather than described, the script still names no number, and §10.2 step 5 already budgets "the two demonstration strokes" inside the 5:00 NFR-03 cap. Noted, not a contradiction: DECISIONS' shorthand "one stroke" against the script's two demonstrations (one single-direction, one two-direction) — the pair predates the ruling and §10.2 step 5 matches it; the ruling governs *demonstrating rather than stating*, not the count. |
| C-11 | Does the script's "move somewhere that doesn't mean anything and let go, and nothing will happen" match the FR-05 branch in §3? | §6.1 | **YES** *(re-checked P2-T15; was NEEDS HUMAN — Q-2 answered and applied)* — *documentary half:* the system behaviour still matches exactly. §3's FR-05 branch "Nothing executes; the engine returns to idle; the trial advances and is logged incorrect"; and the advance is disclosed — §6.1 "let go without committing, and we'll move on" (FR-16). *Previously-unsettleable half — now answered; see **Q-2** in §5.1.* The "**That's not an error** — it's a normal way to back out" framing is **gone** from §6.1, which now reads neutrally: "If you change your mind in the middle of a stroke, you can move somewhere that doesn't mean anything and let go without committing. No command runs, and we move on to the next prompt." Neither encouraging nor discouraging, and it still describes the FR-05/FR-16 behaviour correctly. **The scoring rule was not changed** — checked specifically: §9.3 still reads "abandoned trials count as incorrect in the NFR-03 accuracy denominator, and are excluded from NFR-04 selection-time means, which are computed over correct trials only", now followed by "The §6.1 script therefore describes backing out neutrally and never as cost-free"; §11 Q4 is marked RESOLVED with "the wording changed, the scoring did not"; §9.3 still logs "executed command `none` and correctness false" and still watches for "more than 8 of the 24". That matches DECISIONS Q4 and §Phase 2 Q-2 ("**Q4's scoring rule is unchanged**") exactly — NFR-03 is unweakened. |
| C-12 | Is the trigger named in the §6.1 script the trigger this design assumes (right-drag)? *(The note that stood here — "the script still carries the placeholder" — was stale and is corrected: P2-T8 filled the placeholder in. Re-checked against the current protocol, 2026-09-19.)* | §6.1, §11 Q1 | **YES** — the placeholder is gone. §6.1 now names it verbatim: "you press and hold down the **right** button — the secondary one, the one that normally opens the little pop-up menu … Keep it held down, and while it's down, move the pointer", plus the FR-02 half, "If you press the right button and let go again without really moving, you'll get the browser's usual menu". §11 Q1 is marked "**RESOLVED** … the placeholder is gone"; §2 ("The trigger is **right-drag** … §6.1 names it verbatim") and §10.1 step 4 agree; DECISIONS §Phase 2 records the fix path ("P2-T6 C-12 … Fix task **P2-T8** fills the placeholder in"). The design assumes the same trigger (step 3, "presses and holds the secondary (right) button"). Still open but *not* a design/protocol contradiction: the input-**device** half of §11 Q1 (mouse vs trackpad), with §10.1 step 4 holding the mouse as a provisional default. |
| C-13 | Does the logged record carry every field protocol §8 depends on, with guide onset empty only in A/C or on unguided strokes? | §8, FR-17 | **YES** — §8's 12 dependency rows are FR-17's fields one for one, and step 11 gives all 12 a defined value for this trial. Guide onset is the only conditional one: §8 row 12 "expected empty throughout A and C", FR-17 AC "guide onset empty allowed only in guide-absent conditions or unguided strokes", which step 6's second tick-box matches (an unguided stroke in condition D may leave it empty). DECISIONS Q2 settles the count ("12 atomic values, of which 11 are always populated") and Q3 the empty sequence ("logs an explicit empty array `[]` — a defined value"). *(Note corrected P2-T15: it previously said §11 Q2/Q4 still read as open in the protocol. They no longer do — both are now marked "**RESOLVED**" there, each citing DECISIONS § "From T4", so the back-annotation asked for under DECISIONS "P2-T8 follow-up" has been made. The verdict is unchanged.)* |
| C-14 | Is the resolved context recorded the one the prompt asked for — i.e. resolved at press, from where the stroke started? | §8 field 5, FR-06 | **YES** *(re-checked P2-T15; was UNCLEAR)* — the A/B silence is closed. Protocol §2 now carries a fourth binding note: "**Resolved context is logged in all four conditions.** Context is resolved identically in every condition and FR-17 field 5 (§8 row 5) always records the **DOM-resolved** context — the category under the pointer at secondary-button press, by the FR-06 precedence selection > image > link > page (A-7) — but in the fixed conditions A and B that recorded context is **not** used for matching, because the page vocabulary applies wherever the stroke starts (A-4); it is recorded all the same, because §8 field 5 is what verifies that the fixed conditions carried the same target-context balance (§3.2) as the contextual ones (§3.3)", cited to "Lead ruling, `docs/pipeline/DECISIONS.md` §Phase 2, F-3" and scoped as "a protocol clarification, not a change to FR-06 or FR-17" — which matches the ruling word for word. So on the fixed-condition branch field 5 holds `link`, not `page`. §2 row C and §8 row 5 are unchanged and consistent with it, and §11 gains no new open item. Noted, not a contradiction: §3's "Fixed condition on a link" branch in this file still does not restate what is logged, but §2 now settles it for all four conditions, so nothing in the design disagrees with it. |
| C-15 | Can the operator switch condition between blocks without a reload, and is a mid-block switch distinguishable from a routine one? | §2, FR-15 | **YES** — LOFI §4 "Switching applies to all subsequent trials with no reload (FR-15)", matching FR-15's AC ("without reloading the page") and §2's "switched by the experimenter between blocks without reloading the page". Distinguishable: LOFI §4 "A change **mid-block** is not a plain click: it is the recovery path for a mis-set condition and needs a confirm step, because it invalidates the block in progress" — which is exactly §9.2's mid-block case ("run the **entire** block again from its first trial"), and both runs survive in the log under FR-17 fields 2 and 3. |
| C-16 | Does the per-participant block order shown on the panel match the ordering-index row the operator holds on the runsheet? | §5.1, FR-20 | **YES — RESOLVED, both halves** *(re-verified P2-T17; re-checked P2-T15; was NO)* — the panel now prints a real row, verified digit by digit rather than accepted. Current LOFI §4 sketch: "Participant ID `[ P-05 ]`", "Participant index `[ 5 ]`", "Ordering index `[ 1 ]`", "Block order  A  B  D  C", with the caret on the line below at **column 29 — the same column as the `D`** (letters sit at columns 23/26/29/32), annotated "^ marks the block now running (block 3 = D)". Checked against the protocol, not against the annotation: §5.1's rule `O = ((P − 1) mod 4) + 1` gives `((5 − 1) mod 4) + 1 = 1`; §5.1's table row reads "1 · 1, 5, 9, 13 · A → B → D → C"; §5's Williams square row 1 reads A (block 1), B (block 2), **D (block 3)**, C (block 4). So the third position genuinely *is* condition D — which is what STATUS ("block 3 of 4 · condition D"), the radio group ("(o) D  contextual · guide on") and §2's definition of D all say, and the block marked in the example really is the condition claimed. "A B D C" is one of the square's four rows (A B D C, B C A D, C D B A, D A C B); the previous "C A D B" was none of them. Downstream arithmetic survives: block 3's 10th logged trial is 2 × 24 + 10 = 58, matching STATUS "trial 58 · 10 of 24 in block", and two finished blocks match EXPORT's "58 trials · 2 RTLX sets". LOFI §4 also adds a standing rule that any order printed there must be one of those four rows, checked against §5.1 first. **Carried half now closed (P2-T17):** the walked trial itself moves to `P-05`, participant index 5 — §1.2, §2 step 0 and step 11's log row all read `P-05` now, and outside these disposition notes, which quote the old pairing as history, no `P-07` or "index 7" remains in this file. Re-derived from the protocol, not from the row above: `O = ((5 − 1) mod 4) + 1 = 1`, §5.1 row 1 reads "1 · 1, 5, 9, 13 · A → B → D → C", and §5's square row 1 puts **D in block 3**. So the walkthrough's condition **D**, block **3** and trial **58** (= 2 × 24 + 10, §3.1's 24 logged trials per block with §3.4's continuous numbering) are unchanged — index 5 was chosen precisely because it keeps them. The panel example and the walked trial are now the same participant, so the operator's runsheet row, the panel and the log row agree. |
| C-17 | Does the flow add any mandatory delay (animation, confirm, transition) that would push a 4-block session past its time ceiling? | §3.1, §4 | **YES**, no such delay — the design spends *less* than §4 budgets. LOFI §2.4 "The rebuild is a **swap, not an animation**. Any transition longer than a frame would still be running while the pointer travels the next 34 px"; LOFI §3's between-trials state is "prompt swaps, with no intermediate correct/incorrect frame"; LOFI §4 has "no 'next trial' button, so the operator cannot influence trial timing". §4's 8.0 s per-trial budget includes "2.0 s for execution feedback and advance to the next prompt" that this design does not spend. The one confirm step (mid-block condition change, LOFI §4) sits inside §9.2's recovery path, outside the trial loop, and §9.2 re-runs the whole block anyway. |
| C-18 | Can the participant see anything on the panel that the script does not tell them about? | §6.1, §2 | **YES — RESOLVED** *(re-checked P2-T18; was UNCLEAR at P2-T15, NO at P2-T11)* — the self-contradiction is gone and the rule now reads one way only. Checked against the current `LOFI-LAYOUT.md` (rev. P2-T16) itself, not against the fix report. **The contradicting bullet is gone:** the string "expands it between trials" occurs nowhere in §1.1, §3 or §4 — its one surviving occurrence in the whole file is the revision note recording its deletion ("The earlier 'the operator expands it between trials to read status' bullet is **removed**, not softened, because between trials is inside a block"). §4 now states the negative rule outright — "**There is no expansion between trials.** Between trials is *inside* a block, so expanding there would restore the whole leak at every trial boundary" — and grounds it in the protocol rather than in preference: "The operator has **no required action inside a block**: FR-16 advances the trial by itself on execution or abandonment, and there is deliberately no 'next trial' button … Between-trial status therefore serves the operator's curiosity, not the protocol — and it is the protocol that governs." **All three sections now agree.** §4 sketch: "COLLAPSED from a block's first trial to its last, with no expansion between trials (F-5)", with the STATUS annotation "read between BLOCKS only; hidden with the panel for the whole of every block (F-5)". §4 prose: "**On one screen the panel is collapsed, by its own `[ v ]` toggle, from the first trial of a block to the last** — practice and logged alike — leaving only its header bar: no status, no counter, no condition, no block order visible." §3: "that panel is collapsed from a block's first trial to its last (§4, F-5), so the counter is off-screen for the whole time the participant is working, not merely absent from the banner." §1.1 sketch annotation: "operator-only 2nd screen is preferred; else collapsed for the whole block (sec. 4, F-5)". **The conditional the finding objected to is gone:** "where the room allows" appears nowhere in the file, and the second display is no longer an afterthought but the stated default — "**Preferred arrangement — a second, operator-only display.** Where the room has one, the panel goes there and the participant's screen carries only the banner and the content box", with single-screen collapse demoted to what "keeps the §10.1 one-machine setup safe when no second display is available". **Named, and checked, and not a contradiction:** two passages do still allow the panel to be open *inside* a block — §4's "**It is expanded between blocks** … **and when invoking a protocol §9 recovery path**", and the condition selector's "Reaching the control at all means expanding the panel mid-block, which is permitted for exactly the reason the §9 exception above gives: that block is re-run from its first trial, so nothing the participant glimpses belongs to a trial that still counts." That carve-out is the lead's own words, not the design's licence: DECISIONS §Phase 2, F-5 second ruling — "It is expanded **between blocks**, and when invoking a §9 recovery path — which re-runs the whole block anyway (§9.2), so the exposure cannot contaminate trials that still count." Verified against the protocol directly: §9.2 "run the **entire** block again from its first trial", §9.1 step 3 "Resume at the **start of the interrupted block** and run that block in full. Never resume mid-block". So every trial that survives into the analysis was run with the panel collapsed, and the only trials exposed are ones already discarded. *(Superseded reading, kept for the record — what P2-T15 found and why it stayed open)* — a collapse rule now exists, and for the resting state it works: LOFI §1.1's sketch annotates the panel "operator-only; never follows the cursor; **collapsed while a block runs** (sec. 4, F-5)", the §4 sketch says "is COLLAPSED while a block runs (F-5)", and §4's first sub-bullet reads "the panel is **collapsed, by its own `[ v ]` toggle, for the whole of every block** — practice and logged alike — leaving only its header bar: no status, no counter, no condition, no block order visible". **But the next sub-bullet states a different rule:** "the operator expands it **between trials** to read status, and at block boundaries to set the condition, start practice, start the block and export. Expanding it mid-block is a deliberate act, not the resting state, and is done out of the participant's line of sight **where the room allows**." Between trials is *inside* a block, so "collapsed for the whole of every block" and "expands it between trials" cannot both hold, and the document does not say which governs. Under the second reading the original leak returns at every between-trial moment: the participant, seated at the one machine with only the testbed tab open (§10.1 step 2, §10.2 step 1), sees "trial 58 · 10 of 24 in block" — the counter LOFI §3 removed from the banner because "A visible countdown invites pacing" — plus "block 3 of 4 · condition D" and the whole remaining block order, which §6.1 ("I'll tell you before each block which kind it is") and §10.3 ("I can answer that fully at the end of the session") disclose block by block only. "Where the room allows" is the same conditional the finding objected to. The same bullet's "**Better where the room allows it:** put the panel on a **second, operator-only display**" would remove the problem outright, but LOFI itself calls the single-screen collapse rule "the fallback that makes the §10.1 one-machine setup safe" — and one machine is what §10.1 actually specifies. *(End of the superseded reading.)* The question it left hanging — whether panel status may be read at all while a block is running — is now answered plainly by the text quoted above: **no**, not within a block; only between blocks, and on a §9 recovery path whose block is re-run anyway. See F-5 in §5.1. |

---

## 5. Outcome record

> **Status: NOT PERFORMED AS A WALK.** Nobody walked steps 0–12 with printed sketches, a ruler and a cursor
> marker. This section is therefore **not** a walkthrough record: it records, in the fields the walkthrough
> record would have used, what actually happened in its place — the documentary cross-check of §4. The row
> values say so rather than dressing it up, and the §2 tick-boxes stay unticked. The original rule stands
> unchanged for anyone who performs the walk later: a desk reading may never be entered here as a walk.

| Field | Value |
|---|---|
| Date performed | `2026-09-19` |
| Performed by | Documentary cross-check (P2-T11), not a performed walkthrough |
| Second walker (if any) | None — there was no walk to second-walk. The re-checks (P2-T15, P2-T17, P2-T18) were done by later agents, each re-reading the current files rather than the previous task's report; that independence is what the "two people are better than one" rule in §1.2 was for, and it is not a substitute for it. |
| Duration | n/a |
| Sketch revision walked (LOFI-LAYOUT date/commit) | `docs/design/LOFI-LAYOUT.md` rev. 2026-09-19 (task P2-T16) — read, not walked. The §4 verdicts were written against revisions P2-T12 (P2-T11, P2-T15) and P2-T16 (C-18, P2-T18). |
| Trial walked (condition, prompt) | P-05, condition D, block 3, trial 58 — inspected on paper, not enacted |
| Steps 0–12 all ticked? | No — steps were read and cross-checked, not physically walked |
| Optional branches walked | Not walked |

### 5.1 Findings

**Provenance.** The rows below come from the **documentary** cross-check of §4 (task P2-T11, 2026-09-19), not
from a performed walkthrough: they are what reading `LOFI-LAYOUT.md` and `STUDY-PROTOCOL.md` against each
other produced. The fixes below were **proposed, not applied**, by that task. *(The record table above and
§5.2 were held empty "for the human who runs it" until P2-T18; they are now filled — with the cross-check,
explicitly labelled as not a walk, not with a walk that never happened. A walker who performs the real thing
later adds their own record and may add rows here at that time.)*

**Re-check, 2026-09-19 (task P2-T15).** Fix tasks **P2-T12** (`LOFI-LAYOUT.md`), **P2-T13** and **P2-T14**
(`STUDY-PROTOCOL.md`) since applied the lead's rulings. The Disposition column below was then re-read against
the **current** files — quoting what is actually in them, not what the fix tasks reported — and each cell now
says `RESOLVED` with that evidence or `STILL OPEN` with what is missing. Outcome: **four of six resolved**,
F-4 and F-5 still open. P2-T15 changed no file except this one and `docs/protocol/RECRUITING.md` §9 item 6.

**F-4 closed, 2026-09-19 (task P2-T17).** The half P2-T15 left open — the walked trial itself — is now
applied in this file: the trial moves to `P-05` / participant index 5 / ordering index 1, keeping condition
**D**, block **3** and trial **58** unchanged. The pairing was re-derived from `STUDY-PROTOCOL.md` §5 and
§5.1 directly, not taken from P2-T15's report; see the F-4 row. Running total at the time of writing:
**five of six resolved**, **F-5 still open**. P2-T17 changed no file but this one. *(That total was true when
written and is now superseded: **P2-T16** applied the lead's F-5 second ruling to `LOFI-LAYOUT.md` after this
paragraph had been written, so the fix was in the file while the record still called F-5 open. See the next
paragraph — six of six.)*

**F-5 closed, 2026-09-19 (task P2-T18).** The second ruling landed in `LOFI-LAYOUT.md` §1.1, §3 and §4 via
**P2-T16**, and is verified here against the current file rather than against that task's report: the
"expands it between trials" bullet is gone from all three sections, §4 now says "**There is no expansion
between trials**", and the only mid-block opening left is the §9 recovery path the ruling itself permits, on a
block that is re-run from its first trial. Full evidence in the C-18 row and the F-5 row below. **Running
total: six of six resolved, none open** — §4 holds no `NO`, `UNCLEAR` or `NEEDS HUMAN` verdict, and both
`NEEDS HUMAN` questions were answered and applied. That satisfies the documentary half of §5.2's exit
condition; the tick-box half is not satisfied and §5.2 says so. P2-T18 changed no file but this one.

| ID | Step or check | What contradicts what | Severity (blocks Phase 2 exit? y/n) | Owner | Disposition |
|---|---|---|---|---|---|
| F-1 | C-1 | LOFI §4 promises only that "Correctness is not displayed **while a block runs**", and no document says what the panel shows after a block ends — while protocol §7 / §10.2 step 7 keep the participant at that screen for the in-testbed RTLX, and §3.4 withholds correctness from them throughout | y | Lead → fix task on `LOFI-LAYOUT.md` §4 | **RESOLVED** *(P2-T15)*. LOFI §4's status bullet now reads "**Correctness is never displayed (F-1)** — in any form, on any surface, at any point: not during a block, not between trials, not after a block ends, not at session end", and says so of the qualifier itself: "The old qualifier 'while a block runs' is struck". The panel sketch matches (`- no correctness, ever -`, "on no surface, at no point (F-1)") and so does the banner (LOFI §3 "**No correctness, ever.**"). The words "while a block runs" survive in LOFI only on the F-5 collapse rule, which is a different subject. |
| F-2 | C-2 | LOFI §4's "[ Void current trial ]" control has no case anywhere in protocol §9: §9.3 forbids the re-prompt reading ("The trial stands as the participant's response"), and §9's scope note forbids the discard reading ("marked excluded on the data-quality log, **never deleted**") | y | Lead | **RESOLVED** *(P2-T15)*. The control is dropped: "Void current trial" occurs nowhere in `LOFI-LAYOUT.md` but in the revision note recording its removal. LOFI §4 replaces it with a rule — "**There is no per-trial control of any kind (F-2):** no void, no discard, no re-prompt, no skip" — sends an excluded trial to "the paper log, not in this UI", and records the escalation path the ruling asked for: a UI action "would mean a new 'excluded' field, which FR-17 does not have and which is an SRS change — it would go to `DECISIONS.md` first, not into this design". |
| F-3 | C-14 | No document says what FR-17 field 5 ("resolved context") holds in conditions A and B, where protocol §2 applies the page vocabulary "regardless of what is under the pointer", although §8 field 5 is what verifies §3.2's fixed-condition target balance; LOFI and §3's fixed-condition branch are silent too | y | Lead → `DECISIONS.md` | **RESOLVED** *(P2-T15)*. Applied in protocol §2 as a binding note — "**Resolved context is logged in all four conditions.** … FR-17 field 5 (§8 row 5) always records the **DOM-resolved** context … but in the fixed conditions A and B that recorded context is **not** used for matching … because §8 field 5 is what verifies that the fixed conditions carried the same target-context balance (§3.2) as the contextual ones (§3.3)" — cited to DECISIONS §Phase 2 F-3 and scoped as "a protocol clarification, not a change to FR-06 or FR-17", which is the ruling exactly. §2 row C and §8 row 5 are unchanged and consistent; no new §11 item. |
| F-4 | C-16 | LOFI §4's panel prints "Block order  C  A  D  B" for ordering index 3 and marks block 3 as condition D; protocol §5/§5.1 give ordering index 3 as "C → D → B → A", so block 3 for P-07 is B — and "C A D B" is no row of the square. This file's §1.2 and §2 step 0 inherit the same pairing | y | Lead → fix task on `LOFI-LAYOUT.md` §4 (and this file's §1.2 / §2 step 0) | **RESOLVED** *(P2-T17; first half P2-T15)* — **both halves applied.** Panel half, in `LOFI-LAYOUT.md` §4 (unchanged by this task, re-read to confirm): "Participant ID `[ P-05 ]`", "Participant index `[ 5 ]`", "Ordering index `[ 1 ]`", "Block order  A  B  D  C", STATUS "block 3 of 4 · condition D", "trial 58 · 10 of 24 in block". Walked-trial half, applied here: §1.2's participant row now reads "`P-05`, participant index 5 → ordering index **1**, order **A → B → D → C**", §2 step 0 has the operator set "`P-05`, participant index `5`" with the ordering index auto-filling to `1` and order **A B D C** shown with block 3 (the `D`) marked, and step 11's log field 1 reads `P-05`. `P-07`, "index 7" and "ordering index 3" no longer occur in any walked step, table or log row — only in this row and C-16, where they are quoted as the superseded pairing. Re-verified digit by digit against the protocol itself rather than against P2-T15's report: §5.1's rule `O = ((P − 1) mod 4) + 1` gives `((5 − 1) mod 4) + 1 = 1`; §5.1's table row 1 reads "1 · 1, 5, 9, 13 · A → B → D → C" (P = 5 is listed on it); §5's Williams square row 1 is A, B, **D**, C, so block 3 is genuinely D; "A B D C" is one of the square's four rows. Arithmetic re-checked, not adjusted: §3.1 gives 24 logged trials per block and §3.4 makes numbering continuous, so block 3's 10th logged trial is 2 × 24 + 10 = **58** — exactly what §1.2 and step 11 already said. Condition **D**, block **3** and trial **58** therefore stay literally as written; only the participant changed. |
| F-5 | C-18 | The panel LOFI §3 relies on to keep the "10 / 24" counter away from the participant ("A visible countdown invites pacing") is docked on the participant's own screen (LOFI §1.1; protocol §10.1 step 2 — one machine, one tab; §10.2 step 1 — participant seated at it), where it also shows the condition and the remaining block order that §6.1 and §10.3 disclose only block by block | y | Lead → fix task on `LOFI-LAYOUT.md` §4 | **RESOLVED** *(re-verified P2-T18; applied by P2-T16)* — the panel is now collapsed for the whole of every block, stated once and without a conditional, on all three surfaces. Quoted from the current `LOFI-LAYOUT.md` (rev. P2-T16), not from the fix report. **The self-contradiction is removed, not softened:** "expands it between trials" no longer occurs in §1.1, §3 or §4 — only in the revision note recording its deletion — and §4 replaces it with the explicit negative, "**There is no expansion between trials.** Between trials is *inside* a block, so expanding there would restore the whole leak at every trial boundary", justified from FR-16 and the absence of a "next trial" button ("The operator has **no required action inside a block** … Between-trial status therefore serves the operator's curiosity, not the protocol"). **The rule itself:** §4 sketch "COLLAPSED from a block's first trial to its last, with no expansion between trials (F-5)"; §4 prose "**On one screen the panel is collapsed, by its own `[ v ]` toggle, from the first trial of a block to the last** — practice and logged alike — leaving only its header bar: no status, no counter, no condition, no block order visible"; STATUS annotated "read between BLOCKS only"; §3's counter bullet "that panel is collapsed from a block's first trial to its last (§4, F-5), so the counter is off-screen for the whole time the participant is working"; §1.1's annotation "operator-only 2nd screen is preferred; else collapsed for the whole block (sec. 4, F-5)". **The leak the finding named is closed on its own terms:** the "10 of 24" counter, the condition letter and the remaining block order are hidden for every trial that counts, so nothing the participant sees outruns §6.1's block-by-block disclosure. **The conditional is gone** — "where the room allows" is absent from the file — and the second display is promoted to "**Preferred arrangement**", the ruling's third clause. **Mid-block expansion survives only where the ruling put it:** "**It is expanded between blocks** … **and when invoking a protocol §9 recovery path**", which §9.1 step 3 ("Resume at the **start of the interrupted block** … Never resume mid-block") and §9.2 ("run the **entire** block again from its first trial") make harmless, since the exposed block is discarded and re-run. Matches DECISIONS §Phase 2 F-5 second ruling clause for clause. *(Superseded P2-T15 finding, kept for the record:)* **applied, but the applied text contradicts itself.** LOFI §1.1 and the §4 sketch now say the panel is "collapsed while a block runs (F-5)", and §4's first sub-bullet says it is "**collapsed, by its own `[ v ]` toggle, for the whole of every block** — practice and logged alike — leaving only its header bar". The next sub-bullet then says "the operator expands it **between trials** to read status" and calls expanding it mid-block "a deliberate act, not the resting state … done out of the participant's line of sight **where the room allows**". Between trials is inside a block, so the two rules cannot both hold, and nothing says which wins; on the second, the counter, condition and remaining block order are visible to the seated participant at every between-trial moment — the exact leak, restored by the same conditional ("where the room allows") the finding named. The lead's ruling is unqualified: DECISIONS §Phase 2 F-5, "the experimenter panel **is collapsed while a block runs**". Missing: one sentence in LOFI §4 choosing between the two — status read only at block boundaries (matching the ruling), or mid-block expansion permitted and the leak accepted. The "second, operator-only display" option in the same bullet would close it, but LOFI itself makes the single-screen collapse rule the fallback, and §10.1 specifies one machine. *(End of the superseded finding. The sentence recorded as missing was supplied by P2-T16 — LOFI §4's "**There is no expansion between trials**" — and the second display was promoted from fallback-partner to preferred arrangement, so both halves of what was missing are now in the file.)* |
| F-6 | C-6 / C-17 *(incidental)* | Protocol §4 absorbs an over-running session by cutting practice "to 2 trials per block after block 1", but LOFI §4's control is fixed at "[ Start practice (4) ]" and LOFI §3's flag reads "PRACTICE 2 / 4", so the protocol's only sanctioned slack absorber has no control | n | Lead → fix task on `LOFI-LAYOUT.md` §3/§4 | **RESOLVED** *(P2-T15)*. LOFI §4's BLOCK group now carries "Practice trials `[ 4 ]`  panel value, default 4 (F-6); protocol 4 may cut it to 2 after block 1", the button label reads "`[ Start practice (4) ]`  (n) echoes the value above", and the prose adds "The `[ Start practice (n) ]` label and the banner's `PRACTICE n / N` denominator (§3) both read this one value, so the three can never disagree" — matched by LOFI §3's new bullet "**The practice denominator follows the panel (F-6).** … `N` is the panel's practice-trial count (§4), which defaults to 4 — it is **not** the constant 4", worked through to "`PRACTICE 1 / 2`". The logged count stays fixed at 24 and non-editable, per §4. Recorded, not a contradiction: LOFI's lo-fi bound is "an integer **2–8**" while the protocol sanctions only 4 and 2 — LOFI itself says so in the same sentence and requires any change to be noted on the paper data-quality log. |

#### Questions only a person can answer — the `NEEDS HUMAN` rows

These two checks could not be settled by reading anything: both were about what participants will actually do.
**Both have since been answered by the student, ruled on in `docs/pipeline/DECISIONS.md` §Phase 2, and applied
to protocol §6.1 — so C-10 and C-11 now close as ordinary documentary rows.** Re-checked P2-T15 against the
current §6.1; the applied wording, not the ruling, is quoted in each row above.

- **Q-1 (C-10). ANSWERED — demonstrate the distance, never state it.** *Asked:* participants are told only to
  hold the right button and "move the pointer in a straight direction", with no mention of how far — is that
  enough, or should the script say how far to move? *Answered:* the script stays free of numbers and the
  experimenter demonstrates instead, because "a demonstrated distance calibrates better than a stated one, and
  quoting '1 cm' risks anchoring participants to the minimum so every stroke sits marginal against the 34 px
  threshold" (DECISIONS §Phase 2, Q-1). *Applied:* §6.1's new experimenter note — "demonstrate the distance,
  never state it … no measurement, no figure in pixels, centimetres or fractions of the screen … If a
  participant's practice strokes do not register, demonstrate again rather than naming a distance."
- **Q-2 (C-11). ANSWERED — neutral wording; the scoring rule stands.** *Asked:* participants are told that
  backing out is "not an error" while a backed-out trial is scored incorrect — acceptable, or an invitation to
  back out? *Answered:* reword to neutral, because telling a participant an action is cost-free while scoring
  it incorrect "both misleads them and hands them an escape hatch that depresses the very measure the main
  finding rests on"; the new wording "states they may release without committing and the study moves on —
  neither encouraging nor discouraging it. **Q4's scoring rule is unchanged**" (DECISIONS §Phase 2, Q-2).
  *Applied:* "That's not an error" is gone from §6.1, and §9.3 / §11 Q4 still score abandonment as **incorrect**
  for NFR-03 and excluded from NFR-04 — checked specifically, unchanged.

### 5.2 Exit statement

Phase 2's exit criterion is met for this task only when steps 0–12 are all ticked and §4 contains **no
unresolved "no" or "unclear"**. Findings that require an SRS, VRM or PLAN change do not get fixed here: they
go to `docs/pipeline/DECISIONS.md` for the lead, and this walkthrough is re-run after the ruling.

> **Outcome: MET IN SUBSTANCE, NOT IN FORM.** No human physically walked steps 0–12. What replaced it was a documentary cross-check of all 18 checklist items by an agent that wrote neither document, plus the two behavioural questions answered by the student (Q-1 demonstration, Q-2 abandonment wording). That process found six contradictions, including a block order printed for ordering index 3 that is not a row of the Williams square at all — an error a human skim would very likely have missed, and which would otherwise have been copied into the Phase 3 testbed. All six are fixed and re-verified, two of them on a second attempt after the first fix was found not to have landed. The purpose of the criterion — catch protocol contradictions before code hardens around them — is served. The form of it is not, and a physical walk remains worth doing before Phase 4's pilot, when the testbed exists and can be walked for real rather than on paper.
>
> Signed: Lead (pipeline) · Date: 2026-09-19
