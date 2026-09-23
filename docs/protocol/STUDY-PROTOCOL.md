# Study Protocol — Prism 2 × 2 Within-Subjects Experiment

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Author** | Manush Patel |
| **Date** | September 19, 2026 |
| **Version** | Draft 0.1 (Phase 1 deliverable) |
| **Status** | Draft for lead review — not yet runnable-frozen |

**Verdict in one line:** a single ~34-minute session per participant runs four 24-trial condition blocks in Williams-balanced order, with RTLX after each block and SUS once at the end; every number below is derived, and every point of tension with the SRS is listed in §11 rather than resolved here.

**Scope note.** This document specifies *how the study is run*. It specifies no system behaviour. Where it describes system behaviour it restates `docs/SRS.md` and cites the requirement ID; it never adds to or overrides it.

---

## 1. Design summary

| Item | Value | Source |
|---|---|---|
| Design | 2 × 2 within-subjects (vocabulary × guidance) | PLAN §Phase 5, VRM §Usability NFRs |
| Participants | N = 16, campus recruitment, informed consent, no IRB assumed | A-5, PLAN §Phase 5 |
| Session length | One session per participant, ~34 min (budget ceiling 35 min) | §4 |
| Blocks | 4 (one per condition), 24 logged trials each | §3 |
| Counterbalancing | 4 × 4 Williams balanced Latin square, keyed to participant index | §5, FR-20 |
| Workload measure | NASA-RTLX, unweighted, 6 scales, after each block | A-6, FR-18 |
| Satisfaction measure | SUS, once, session end | A-6, NFR-05 |
| Apparatus | Study machine running Chrome (stable), testbed served as static files, desktop viewport ≥ 1280 × 720 | SRS §2.3/§2.4, NFR-08 |
| Data handling | Local only, opaque participant ID, consent gate before session start | NFR-07 |

**Independent variables**

- **Vocabulary** (2 levels): *fixed* vs. *contextual*.
- **Guidance** (2 levels): *guide absent* vs. *guide present*.

**Dependent variables** (all derived from the FR-17 trial log and the questionnaires)

| Measure | Definition used in analysis | Target |
|---|---|---|
| Command accuracy | proportion of logged trials in a block whose executed command equals the prompted command | NFR-03: ≥ 80% mean in contextual + guide |
| Selection time | release timestamp − capture-start timestamp, per correct trial | NFR-04: ≤ 4.0 s mean in guided conditions, final block |
| Perceived workload | unweighted mean of the 6 RTLX scales, per block | NFR-05: ≤ 50/100 in contextual + guide |
| Satisfaction | SUS score, per participant | NFR-05: ≥ 68 mean |

---

## 2. Conditions

All four cells are run by every participant. Condition letters A–D are used throughout this document, on the runsheet, and in the Latin square.

| Code | Vocabulary | Guidance | Operational definition (what the experimenter sets, and what the participant can observe) |
|---|---|---|---|
| **A** | Fixed | Absent | Testbed condition control set to *fixed vocabulary, guide off* (FR-15). The **page** column of the SRS §3.2 vocabulary is active at every stroke origin regardless of what is under the pointer (A-4): the same 6 strokes (D, U, L, R, DR, UR) mean *scroll to bottom, scroll to top, back, forward, close tab, new tab* whether the stroke starts on body text, a link, an image, or a selection. The feedforward guide never renders, no matter how long the participant dwells (FR-13). Capture, tokenisation, matching and execution remain fully functional. |
| **B** | Fixed | Present | As A for vocabulary (A-4: page column everywhere). The guide renders when the pointer moves less than 5 px for 250 ms during capture (FR-10) and shows every command reachable from the current trie node with its remaining path and label (FR-11), pruning on each emitted token (FR-12). Because the vocabulary is fixed, the guide shows the same 6 page commands at every stroke origin. |
| **C** | Contextual | Absent | Testbed condition control set to *contextual vocabulary, guide off*. Context is resolved once, at secondary-button press, from the DOM target, with precedence selection > image > link > page (FR-06, A-7); only that context's trie is consulted (FR-07). All 16 commands of SRS §3.2 are reachable across the block. The guide never renders (FR-13). |
| **D** | Contextual | Present | Contextual vocabulary exactly as C, **and** the guide exactly as in B. This is the flagship condition against which NFR-03 and the RTLX half of NFR-05 are verified. |

**Guided conditions** (the set NFR-04 refers to) = {B, D}. **Unguided conditions** = {A, C}.

Notes that bind the condition definitions:

- Commands a page cannot perform on itself (close tab, new tab, bookmark link, save image) are **simulated** in the testbed with an equivalent observable in-page effect (A-3). Simulation is identical across all four conditions, so it cannot bias the comparison; the measured behaviour is command *selection*, not command *effect*.
- The trigger is **right-drag**, selected by the Phase 1 trigger pilot (A-1, `docs/memos/trigger-pilot.md`): the secondary (right) pointer button is pressed and held, and the pointer then moves more than 10 px before release (FR-01). A press-and-release that moves 10 px or less is not a gesture and lets the native context menu open as usual (FR-02). The trigger is identical in all four conditions and for all 16 participants, so it cannot bias the comparison; §6.1 names it verbatim. The study's **input device** — mouse or trackpad — is a separate question and is still open (§11, Q1).
- **Resolved context is logged in all four conditions.** Context is resolved identically in every condition and FR-17 field 6 (§8 row 6) always records the **DOM-resolved** context — the category under the pointer at secondary-button press, by the FR-06 precedence selection > image > link > page (A-7) — but in the fixed conditions A and B that recorded context is **not** used for matching, because the page vocabulary applies wherever the stroke starts (A-4); it is recorded all the same, because §8 field 6 is what verifies that the fixed conditions carried the same target-context balance (§3.2) as the contextual ones (§3.3). Lead ruling, `docs/pipeline/DECISIONS.md` §Phase 2, F-3: a protocol clarification, not a change to FR-06 or FR-17.
- The condition is switched by the experimenter between blocks without reloading the page (FR-15).

---

## 3. Block and trial structure

### 3.1 Counts

| Level | Count | Note |
|---|---|---|
| Blocks per participant | 4 | one per condition, order from §5 |
| Practice trials per block | 4 | not analysed; run immediately before the block's logged trials |
| Logged trials per block | 24 | |
| Logged trials per participant | 96 | 4 × 24 |
| Logged trials across the study | 1 536 | 16 × 96 |

24 was chosen because it is the smallest count that is simultaneously (a) a whole multiple of the fixed-condition cell structure (6 commands × 4 target contexts), (b) evenly divisible into the four target contexts at 6 trials each, and (c) inside the 35-minute session ceiling when run four times (§4).

### 3.2 Trial content — fixed conditions (A, B)

Only the 6 page commands exist (A-4), but the participant must still start the stroke on a specified target. The block is therefore a complete 6 × 4 crossing, each cell exactly once:

| Prompted command (stroke) | start on page/body | start on a link | start on an image | start on a selection |
|---|---|---|---|---|
| Scroll to bottom (D) | 1 | 1 | 1 | 1 |
| Scroll to top (U) | 1 | 1 | 1 | 1 |
| Back (L) | 1 | 1 | 1 | 1 |
| Forward (R) | 1 | 1 | 1 | 1 |
| Close tab (D, R) | 1 | 1 | 1 | 1 |
| New tab (U, R) | 1 | 1 | 1 | 1 |

= 24 trials, 6 per target context.

### 3.3 Trial content — contextual conditions (C, D)

Balanced at 6 trials per target context, so target-context exposure is identical to §3.2:

| Target context | Commands available (SRS §3.2) | Trials | Composition |
|---|---|---|---|
| Page | 6 | 6 | each command once |
| Link | 4 | 6 | each command once, plus 2 repeats |
| Image | 3 | 6 | each command twice |
| Selection | 3 | 6 | each command twice |

= 24 trials. The 2 link repeats rotate with the participant index so that, across 16 participants, each link command is repeated 8 times in total: for participant *P*, repeat the link commands at positions `((P − 1) mod 4) + 1` and `(P mod 4) + 1` of the order (D, U, L, R).

### 3.4 Trial presentation and ordering

- One prompt at a time, showing the command name and the target context (FR-16). The participant locates a target of that context on the testbed page (FR-14 guarantees ≥ 5 of each type) and performs the gesture.
- A trial advances when the participant executes **any** complete gesture or abandons the stroke (FR-16). A wrong command is logged as incorrect and the block continues (UC-04 alt. 2a). The experimenter never says whether a trial was correct.
- Within-block order is pseudo-random under two constraints: no two consecutive trials prompt the same command, and the target context changes at least once every 3 trials. Orders are pre-generated per participant index and per condition and frozen before the first session, so every participant's sequence is reproducible from the exported log.
- Trial numbering is continuous across a participant's session and is never reset, so a repeated block stays distinguishable in the log (UC-05 alt. 2a).

---

## 4. Session time budget

**Per-trial time budget assumed: 8.0 s wall clock**, decomposed as 2.0 s to read the prompt and find a target, plus ≤ 4.0 s selection time (the NFR-04 ceiling, used here as a worst case), plus 2.0 s for execution feedback and advance to the next prompt.

| # | Segment | Arithmetic | Minutes |
|---|---|---|---|
| 1 | Greeting, consent screen, participant ID + ordering index entry (NFR-07, FR-20) | fixed | 3.0 |
| 2 | Familiarization script + demonstration (§6) | fixed, capped by NFR-03 | 5.0 |
| 3 | Per-block setup: condition switch + 4 practice trials | 4 blocks × 1.25 min | 5.0 |
| 4 | Logged trials | 96 trials × 8.0 s = 768 s | 12.8 |
| 5 | NASA-RTLX after each block | 4 × 1.0 min | 4.0 |
| 6 | SUS at session end | fixed | 2.0 |
| 7 | Export (FR-19) + debrief + thanks | fixed | 2.0 |
| | **Total** | **2 028 s** | **33.8** |

33.8 min against the "~35-minute session" figure in PLAN §Phase 5 and VRM §Usability NFRs, leaving ~1.2 min of in-session slack. Turnaround between participants (reset browser profile, clear testbed state, file the export) is **10 min** and sits outside the session budget; schedule at 45-minute slots.

If a participant runs slow, the segment that absorbs it is #3 (practice may be cut to 2 trials per block after block 1) — never #2, which is capped at 5 minutes by NFR-03, and never #4, which must stay at 24 logged trials per block or the design stops balancing.

---

## 5. Counterbalancing (design side of FR-20)

FR-20 requires the testbed to accept a condition-ordering index **1–4** and administer the four blocks in the Latin-square order for that index. The square below is the design that index selects. It is a **Williams balanced Latin square**: each condition appears exactly once in each ordinal position (column), and each ordered pair of conditions is adjacent exactly once across the four rows, so first-order carryover is balanced as well as position.

| Ordering index | Block 1 | Block 2 | Block 3 | Block 4 |
|---|---|---|---|---|
| **1** | A (fixed / no guide) | B (fixed / guide) | D (contextual / guide) | C (contextual / no guide) |
| **2** | B (fixed / guide) | C (contextual / no guide) | A (fixed / no guide) | D (contextual / guide) |
| **3** | C (contextual / no guide) | D (contextual / guide) | B (fixed / guide) | A (fixed / no guide) |
| **4** | D (contextual / guide) | A (fixed / no guide) | C (contextual / no guide) | B (fixed / guide) |

### 5.1 Participant index 1–16 → ordering index

Ordering index `O = ((P − 1) mod 4) + 1` for participant index *P*. Each row is used by exactly 4 participants, so all four orders are equally replicated at N = 16.

| Ordering index | Participants (P) | Order administered |
|---|---|---|
| 1 | 1, 5, 9, 13 | A → B → D → C |
| 2 | 2, 6, 10, 14 | B → C → A → D |
| 3 | 3, 7, 11, 15 | C → D → B → A |
| 4 | 4, 8, 12, 16 | D → A → C → B |

**Assignment rule.** *P* is assigned in the order participants are actually run, not in the order they were recruited. A no-show does not consume an index: the next participant to sit down takes the next unused *P*. A replacement for an abandoned session takes the **same** *P* as the session it replaces, so the square stays balanced.

The participant ID entered into the testbed is the opaque string `P-01 … P-16` only — no name, email, or other identifier (NFR-07).

---

## 6. Familiarization

Read aloud, verbatim, from this script. Reading plus demonstration must not exceed **5 minutes** (NFR-03). Do not improvise explanations of the conditions; if asked something the script does not cover, say *"I can answer that fully at the end of the session."*

### 6.1 Verbatim script

> Thanks for coming in. This session takes about thirty-five minutes, and you can stop at any point, for any reason.
>
> You'll be using a research prototype that lets you run browser commands by drawing short strokes with the pointer instead of using a menu. Here's how a stroke works: you put the pointer on whatever you want to act on, and you press and hold down the **right** button — the secondary one, the one that normally opens the little pop-up menu. Keep it held down, and while it's down, move the pointer in a straight direction — up, down, left, or right. Then let go of the right button, and the command runs. The button has to stay down the whole time — moving the pointer while it is held is what makes it a stroke. A stroke can be one direction, like down, or two directions, like down-then-right. Only those four directions matter; the prototype doesn't care how neat your line is, only which way you moved.
>
> A normal right-click still works the way you expect. If you press the right button and let go again without really moving, you'll get the browser's usual menu — that's not a mistake, and nothing breaks. Just close it with Escape or by clicking somewhere else, and carry on. It only becomes a stroke if you move while the button is held down.
>
> [Experimenter note, not read aloud: if the session is run on the trackpad rather than the mouse, say "the right-click side of the trackpad" in place of "the right button" throughout. The device is set in §10.1 step 4 and is the same for every participant; the choice itself is still open — §11, Q1.]
>
> [Demonstrate one single-direction stroke and one two-direction stroke on the testbed. Do not demonstrate any command that will be prompted in the participant's first block.]
>
> [Experimenter note, not read aloud: demonstrate the distance, never state it. Perform each demonstration stroke in full and slowly enough for the participant to watch the pointer travel — press and hold, move far enough that the stroke registers, release — so that how far a stroke has to move is seen rather than described. Say nothing about the distance: no measurement, no figure in pixels, centimetres or fractions of the screen, and no "far enough is about this much". A quoted figure anchors the participant to the minimum and leaves every stroke of theirs sitting marginal. If a participant's practice strokes do not register, demonstrate again rather than naming a distance.]
>
> If you change your mind in the middle of a stroke, you can move somewhere that doesn't mean anything and let go without committing. No command runs, and we move on to the next prompt.
>
> Some of these commands are things a web page isn't allowed to really do, like closing a tab. When you run one of those, the page will show you that it happened instead of actually doing it. That's intentional. What I'm measuring is which command you chose, not what it did to the browser.
>
> The session has four blocks. In each block, the screen shows you one command at a time, along with the kind of thing to start the stroke on — the page itself, a link, an image, or some text you've selected. Find something of that kind on the page, start the stroke there, and draw what you think runs that command. Then the next prompt appears.
>
> Two things change between blocks. Sometimes the strokes mean the same command everywhere on the page, and sometimes what a stroke means depends on what you started it on. And sometimes, if you hold still for a moment in the middle of a stroke, the prototype will show you which strokes are available from where you are; other times it won't. I'll tell you before each block which kind it is, and you'll get a few practice trials to feel it out.
>
> Please work at a comfortable pace — I'm recording both what you choose and how long it takes, so don't rush, but don't linger either. I won't tell you whether a trial was right or wrong, and that's not a hint that you're doing badly. If a command doesn't seem to exist for what you're looking at, make your best guess, or let go without committing, and we'll move on.
>
> After each block I'll ask you six short rating questions about how that block felt, and at the very end there's one short questionnaire about the prototype overall. Nothing you do here is recorded under your name — the data is stored under a code number only.
>
> Do you have any questions before we start?

### 6.2 Per-block announcement (read before each block's practice trials)

> This block is: strokes mean **[the same command everywhere on the page / something different depending on what you start on]**, and the prototype **[will / will not]** show you the available strokes if you pause mid-stroke. You'll do **four practice trials** first; those aren't part of the results. Ready?

### 6.3 Practice trials

- **4 practice trials before every block**, including the first — one per target context (page, link, image, selection), in that order.
- Practice prompts are drawn from the active condition's vocabulary and are **excluded** from the 24 logged trials of §3.
- During practice only, the experimenter may answer procedural questions ("where do I start the stroke?") but not vocabulary questions ("what stroke is *back*?").
- Practice ends after 4 practice trials regardless of correctness. Do not extend practice to get a participant to succeed: that would break both the 5-minute familiarization cap (NFR-03) and the equality of exposure across conditions.

---

## 7. Questionnaires

| Instrument | When | Form | Recorded by |
|---|---|---|---|
| **NASA-RTLX** | Immediately after **each** completed condition block, before the next block's announcement — 4 administrations per participant | **Unweighted** RTLX (A-6): all **6** scales (mental demand, physical demand, temporal demand, performance, effort, frustration); no pairwise weighting step | In-testbed; 6 values stored tagged with participant ID and condition (FR-18) |
| **SUS** | **Once**, at session end, after the fourth block's RTLX (A-6) | Standard 10-item SUS | Stored with the session data and exported with it (FR-19, NFR-05) |

Script for RTLX: *"Six quick ratings about the block you just finished — not the session overall, just that block. There's no right answer."*

Script for SUS: *"Last thing: ten statements about the prototype as a whole. Answer for the whole session, not one block."*

The experimenter does not read the items aloud and does not interpret them; the participant reads and responds on screen.

---

## 8. Logged trial fields this protocol depends on (cross-reference: FR-17)

Every analysis in §1 reads only these fields. **FR-17 is the requirement; this table is the protocol's dependency list, not a redefinition.** FR-17 records **14 atomic values, of which 12 are always populated**; its acceptance criterion requires those 12 to be non-empty on every logged trial, with guide onset (row 13) and guide trigger (row 14) the **only** conditional values, allowed empty in guide-absent conditions or on unguided strokes — and empty **together**, because both are conditional on the same guide having appeared.

| # | Field (FR-17 wording) | What this protocol uses it for |
|---|---|---|
| 1 | Participant ID | joining trials to the §5 ordering row; opaque code only (NFR-07) |
| 2 | Condition | the 2 × 2 cell each trial belongs to (§2) |
| 3 | Trial number | block boundaries, final-block selection for NFR-04, repeated-block disambiguation (§9.2) |
| 4 | Trial phase (practice / test) | **the reason this field exists:** the 4 practice trials of §6.3 are logged like any other trial but are **excluded from analysis**, so every §1 analysis filters to phase = test; it also confirms that practice ran at all |
| 5 | Prompted command | the correctness comparison, and the §3.2/§3.3 balance check |
| 6 | Resolved context | verifying the target-context balance of §3.2/§3.3 actually occurred |
| 7 | Emitted token sequence | error analysis (wrong-vocabulary vs. wrong-direction errors) |
| 8 | Executed command (or none) | correctness; "none" marks an abandoned or unmatched trial (§9.3) |
| 9 | Correctness | NFR-03 accuracy |
| 10 | Raw stroke path | data-quality check and post-hoc inspection of disputed trials |
| 11 | Timestamp — capture start | NFR-04 selection time (start) |
| 12 | Timestamp — button release | NFR-04 selection time (end) |
| 13 | Timestamp — guide onset *(conditional)* | how often the guide was actually invoked in B and D; expected empty throughout A and C |
| 14 | Guide trigger — `press-hold` or `mid-stroke` *(conditional)* | which dwell raised the guide: `press-hold` is a press held still **before** capture armed (the participant asked before attempting anything), `mid-stroke` a hesitation **during** capture (they started, then got stuck). The split between the two is what the "feedforward is enabling, not a training wheel" reading rests on; populated exactly where row 13 is, expected empty throughout A and C |

The six values stored per RTLX administration and their participant/condition tags come from FR-18; the single-file JSON export comes from FR-19.

---

## 9. Failure handling

### 9.1 Browser or machine crash

Because no study data leaves the browser until export (NFR-07), an un-exported session is lost on a crash. Mitigation and recovery:

1. **Export after every block** (FR-19), not only at session end. Each export is a cumulative snapshot; file it as `P-nn_after-block-k.json`.
2. On a crash: apologise, offer a 2-minute break, relaunch Chrome, reopen the testbed, re-give consent (the consent gate is unconditional — NFR-07), and re-enter the **same** participant ID and the **same** ordering index (FR-20).
3. Resume at the **start of the interrupted block** and run that block in full. Never resume mid-block; a partial block cannot be balanced.
4. Both the partial pre-crash block and the full re-run stay in the data (UC-05 alt. 2a). Record on the paper data-quality log which run is analysed (the complete re-run) and mark the partial run excluded.
5. If the crash leaves less time than the session needs to finish, end the session, record it as abandoned, and schedule a replacement at the same participant index *P* from the backup pool.

### 9.2 Wrong condition selected / mis-clicked condition

- **Noticed before the block's first logged trial:** reselect the correct condition (FR-15), rerun the 4 practice trials, start the block. Note the correction on the data-quality log. No data discarded.
- **Noticed during the block's logged trials:** stop the block immediately. Say only *"One moment — I need to reset something."* Do not explain the condition. Reselect the correct condition (FR-15), rerun the practice trials, and run the **entire** block again from its first trial. Trial numbering continues rather than resetting, so the log holds both runs distinguishably (UC-05 alt. 2a).
- **Noticed after the block but before export:** re-run the whole block after the RTLX for the mistakenly-run block, then administer RTLX again for the corrected block. Both RTLX records are stored; the data-quality log records which is analysed (see §11, Q9).
- **Noticed only after the session:** do not recall the participant. Mark the affected block excluded on the data-quality log, and recruit a replacement only if the exclusion drops a cell below 16 complete observations. Flag to the lead (§11, Q5) before doing so.

### 9.3 Abandoned trial

An abandoned trial is one where the participant releases on a token sequence matching nothing, or releases without emitting a token. FR-05 defines the system behaviour (no command executes, engine returns to idle); FR-16 advances the trial.

Protocol handling:

- **Do not re-prompt, do not repeat, do not comment.** The trial stands as the participant's response.
- It is logged like any other trial, with executed command `none` and correctness false (fields 8 and 9 of §8).
- **Analysis rule (confirmed — §11, Q4):** abandoned trials count as incorrect in the NFR-03 accuracy denominator, and are excluded from NFR-04 selection-time means, which are computed over correct trials only. The §6.1 script therefore describes backing out neutrally and never as cost-free.
- If a participant abandons more than 8 of the 24 trials in a block, note it on the data-quality log; do not intervene mid-block.

### 9.4 Participant withdrawal

A participant may stop at any moment, for any reason or for none, and is never asked why (consent text, `docs/protocol/CONSENT.md` §2). Withdrawal is a right that text grants, not a failure to be managed, and it outranks every other rule in this section.

1. **Stop immediately**, mid-trial if need be. No further trials, no RTLX, no SUS, no "let's just finish this block".
2. **Offer deletion once, neutrally**, while the participant is still in the room: *"Would you like me to delete your session now? Either answer is fine."* It has to be asked before they leave — afterwards nothing can be found for them, because nothing in the data points back to a person (`CONSENT.md` §3). If no clear answer is given — the participant has already walked out, or says only that they are done — **treat it as a request to delete**. The unclear case resolves in the participant's favour, never the study's.
3. **If deletion is asked for, delete it — before the participant leaves and while they watch.** That means the whole session record for that participant: every export already filed under the index (`P-nn_after-block-k.json` and any final export), plus the in-browser session state, by closing and discarding the Chrome profile. Nothing is exported first, nothing is copied first, nothing is kept back. If the participant has already walked out, delete it at once anyway. This is the promise `CONSENT.md` §2 makes to the participant; it is not a judgement call.
4. **If deletion is not asked for**, export whatever exists (FR-19), file it as `P-nn_withdrawn.json`, and mark it excluded on the data-quality log, so it is never confused with the replacement session later run at the same index.
5. **Log the minimum.** The paper data-quality log records the participant index and the fact of withdrawal. No reason, no account of what was said, nothing else.
6. **Replace.** Promote a standby (`docs/protocol/RECRUITING.md` §4.3) and run them at the **same** participant index *P*, so the Latin square stays balanced (§5.1).

The runsheet form of these six steps is §10.4.

**Scope of the "delete nothing" rule.** §§9.1–9.3 deliberately keep data that looks like noise: the partial block before a crash, both runs of a repeated block, abandoned trials, wrong-command trials. That retention rule is about **within-session trial data** — no trial is quietly dropped from a session that is being kept, because selectively removing inconvenient trials would bias the NFR-03 accuracy and NFR-04 selection-time denominators and break the audit trail. Trials that must leave the analysis are marked excluded on the data-quality log, never deleted. The rule governs what may be discarded *from* a retained session; it says nothing about whether a session is retained at all, and it **does not override a participant's withdrawal request** — a withdrawing participant's session record is deleted outright when they ask for it, per step 3 above.

---

## 10. Experimenter runsheet

### 10.1 Setup — once per study day (10 min, before the first participant)

1. Study machine on mains power; notifications and auto-update prompts off; no other applications running.
2. Chrome (current stable) launched in a fresh profile at a viewport ≥ 1280 × 720; only the testbed tab open.
3. Testbed loaded from local static files; confirm it loads with zero console errors.
4. Confirm both a mouse and the precision trackpad are attached. The trigger is right-drag on either device (`docs/memos/trigger-pilot.md` §1), but **which device the study runs on is not yet decided** (§11, Q1). Until the lead rules, the participant uses the **mouse**, and the same device is used for every participant and every block.
5. Smoke test under participant ID `P-00`: one gesture per condition (4 gestures), confirm the guide appears in B and D and never in A or C, then export and **delete** the `P-00` file.
6. Have ready: printed consent text, paper data-quality log, the §5.1 index table, this runsheet, and a timer.

**Clean-profile rule (mandatory, applies to the fresh profile of step 2).** Every session runs in a **clean Chrome profile with all extensions disabled** — the `P-00` smoke test, each participant session, and each relaunch after turnaround (§10.2 step 16) alike. Launch it as `chrome.exe --disable-extensions --no-first-run --user-data-dir=<fresh dir>`, where `<fresh dir>` is a directory created for that launch and not reused. **The operator records on the paper data-quality log, for every session, that the clean profile was used**, so it is a logged fact rather than an intention; a session with no such entry is treated like any other data-quality exception and flagged to the lead (§11, Q5). Rationale: on **2026-09-22** a third-party extension was found activating a content script inside the testbed page on the operator's machine — the console recorded `[jobright] helper runtime activation matched` with `{host:'localhost', pathname:'/src/testbed/index.html', reason:'jobright_domain'}`, one of four extensions active in that profile — and an injected content script shares the page's event stream, which is the path FR-01, FR-02 and FR-24 are measured on, so a contending extension could present as a Prism defect. **No study data is affected: no study session has been run.** Evidence and the full finding: `docs/pipeline/AUDIT-P4.md` §3.3 (finding F-8). This rule covers the **operator's** machine; its participant-side counterpart is eligibility criterion X1 in `docs/protocol/RECRUITING.md`, which excludes mouse-gesture-extension users.

### 10.2 Per participant (~34 min + 10 min turnaround)

| # | Step | Say / do | Approx. |
|---|---|---|---|
| 1 | Seat the participant; adjust chair and pointer | — | 0:30 |
| 2 | Assign the next unused index *P*; look up the ordering index in §5.1; write both on the paper log | — | 0:30 |
| 3 | Consent: present the consent text; participant gives explicit affirmative action on the consent screen | *"Please read this and confirm if you agree; the session can't start otherwise."* (NFR-07) | 1:30 |
| 4 | Enter participant ID `P-nn` and the ordering index into the testbed (FR-20) | verify both on screen before continuing | 0:30 |
| 5 | Read the familiarization script §6.1 verbatim, including the two demonstration strokes | do not exceed 5:00 (NFR-03) | 5:00 |
| 6 | **Block 1**: set the condition per §5 (FR-15) → read the §6.2 announcement → 4 practice trials → 24 logged trials | never comment on correctness | 4:40 |
| 7 | RTLX for block 1 (6 unweighted scales, FR-18) | §7 script | 1:00 |
| 8 | Export (FR-19); file as `P-nn_after-block-1.json` | | 0:15 |
| 9 | **Block 2**: repeat steps 6–8 with the next condition in the row | | 5:55 |
| 10 | **Block 3**: repeat steps 6–8 | | 5:55 |
| 11 | **Block 4**: repeat steps 6–8 | | 5:55 |
| 12 | SUS, once (A-6, NFR-05) | §7 script | 2:00 |
| 13 | Final export (FR-19); file as `P-nn_final.json`; confirm it parses and holds ≥ 96 trials, 4 RTLX records, 1 SUS record | | 1:00 |
| 14 | Debrief: explain the two manipulations, answer the questions deferred during the session, make the non-disclosure request, thank the participant | *"One last thing — please don't describe the strokes to anyone who might still take part; it would change what they experience."* | 1:00 |
| 15 | Data-quality check (PLAN §Phase 5): all 4 conditions present, 24 logged trials per condition, each record carrying all **14** §8 values with the **12** always-populated ones non-empty (guide onset, row 13, and guide trigger, row 14, the only ones that may be empty, and empty together) and trial phase reading practice or test, 4 RTLX + 1 SUS | record result on the paper log | in turnaround |
| 16 | Turnaround: close and discard the Chrome profile, relaunch fresh, repeat the §10.1 step 5 smoke test if anything changed | | 10:00 |

### 10.3 Standing rules during a session

- Never state whether a trial was correct.
- Never name a stroke-to-command mapping, in any condition, at any point before the debrief.
- Answer condition questions with *"I can answer that fully at the end of the session."*
- If the participant asks to pause, pause **between** trials where possible, and not inside a block's 24 logged trials unless the participant asks to stop; record any pause and its length on the paper log.
- Do not touch the participant's pointer during logged trials.

### 10.4 Withdrawal (interrupts §10.2 at any point)

If the participant stops the session — by saying so, by closing the window, or by getting up — leave the §10.2 runsheet and run these six steps instead. Rationale and full wording in §9.4.

| # | Step | Say / do |
|---|---|---|
| W1 | Stop everything at once; do not finish the trial, the block, or any questionnaire | *"Of course — we'll stop there. You don't need to explain."* |
| W2 | Offer deletion, once, while the participant is still in the room; no clear answer counts as yes | *"Would you like me to delete your session now? Either answer is fine."* |
| W3 | **If yes:** delete every file filed under that index (`P-nn_*.json`) while the participant watches — or at once, if they have already left — then close and discard the Chrome profile. **If no:** export (FR-19), file as `P-nn_withdrawn.json`, mark it excluded | nothing is exported or copied before deleting |
| W4 | Short debrief if they want one, including the §10.2 step 14 non-disclosure request; thank them | *"One last thing — please don't describe the strokes to anyone who might still take part; it would change what they experience."* |
| W5 | Data-quality log: the participant index and the fact of withdrawal — nothing else | no reason is recorded |
| W6 | Promote a standby (`docs/protocol/RECRUITING.md` §4.3) and run them at the **same** index *P* (§5.1) | outside the session |

---

## 11. Open questions for the lead

Points where this protocol would otherwise have to settle something `docs/SRS.md` does not, or where sources pull in different directions. **None is resolved here**; items the lead has since ruled on are marked RESOLVED and point at `docs/pipeline/DECISIONS.md`, and are kept in place for traceability.

1. **Trigger wording. RESOLVED** (`docs/memos/trigger-pilot.md`; `docs/pipeline/DECISIONS.md` §Phase 2, C-12) — the Phase 1 pilot selected **right-drag**, so FR-01/FR-02 stand unamended and the placeholder is gone: §6.1 now names the trigger verbatim (right button pressed and held, pointer moved while it is held, command on release), and says that a short right-click still opens the native menu (FR-02). §2 and §10.1 step 4 match. **Still open — the input-device half.** Mouse vs. trackpad as *the* study input device has **not** been decided: NFR-08 requires both to pass and the pilot ran right-drag on both without choosing between them (`docs/memos/trigger-pilot.md` §1, §4), but the study itself runs on one. §10.1 step 4 holds the mouse as a provisional default only. The protocol is not frozen until the lead rules on this.
2. **FR-17 field count. RESOLVED, then superseded twice** (`docs/pipeline/DECISIONS.md` § "From T4", Q2, carrying its SUPERSEDED note) — the original ruling read FR-17's last enumerated item ("timestamps for capture start, guide onset, button release") as three values and gave 12 atomic values, 11 always populated. The student-approved Q5 amendment then added trial phase (13 and 12), and the student-approved guide-trigger amendment added which dwell raised the guide, so the current count is **14 atomic values, of which 12 are always populated**, guide onset and guide trigger being the two conditional ones and conditional on the same thing. §8's table and the §10.2 step 15 data-quality check were updated to match; `docs/SRS.md` FR-17 and the VRM FR-17 row already carry the amended wording. Nothing outstanding.
3. **Empty token sequence vs. "non-empty" fields. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q3) — as an interpretation, no SRS change and no sentinel invented. FR-17's "non-empty" means *the field is present and carries a defined value*: a trial abandoned before any token is emitted logs an **explicit empty token array `[]`**, which is a defined value and not a missing field, so field 7 of §8 satisfies the criterion on such a trial and §9.3's handling stands as written. Nothing outstanding.
4. **Abandoned trials in the denominators. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q4) — §9.3's assumption is confirmed and unchanged: abandoned trials count as **incorrect** for NFR-03 (failing to select is a selection failure) and are **excluded** from NFR-04 selection-time means (an abandoned trial has no selection to time), with the abandonment rate reported separately so the exclusion is visible rather than silent. The rule was re-affirmed when the §6.1 abandonment wording was made neutral (`docs/pipeline/DECISIONS.md` §Phase 2, Q-2): the wording changed, the scoring did not. Nothing outstanding.
5. **Practice trials in the log. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q5; student-approved, applied to `docs/SRS.md` FR-17 and the VRM FR-17 row) — practice trials are **logged with a phase flag** (`practice` | `test`) rather than run in a non-logging mode, which keeps the audit trail whole (NFR-10) at the cost of one field instead of a second code path through FR-15/FR-16. §6.3 is unchanged: the 4 practice trials still run before every block and are still **excluded from analysis**; §8 row 4 is the field that makes the exclusion possible. Nothing outstanding.
6. **Fixed-condition prompt wording. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q6) — §3.2's operationalisation is confirmed and unchanged: prompts in A and B still name a target context (e.g. "Close tab — start on an image"), because prompting page targets only would leave the fixed and contextual conditions with different target-context distributions and confound the very comparison the 2 × 2 exists to make. It is not read as a trick because the script says plainly that in these blocks the same strokes mean the same command everywhere on the page (§6.1, §6.2). Nothing outstanding.
7. **Ordering index vs. participant index. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q7) — confirmed as §5.1 and §10.2 step 4 already have it: the experimenter enters the **ordering index 1–4** (matching the VRM's FR-20 procedure, "Enter indices 1–4"), and the **participant ID *P* travels separately** as the opaque `P-01 … P-16` string. `((P − 1) mod 4) + 1` stays in §5.1 as the experimenter's lookup rule, **not** as system behaviour the testbed has to implement. Nothing outstanding.
8. **Session-length reconciliation. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q8) — "~35 minutes" is a **soft planning figure** in PLAN §Phase 5 and the VRM narrative, not a numbered requirement, so §4's 33.8 min satisfies it and no total changes. Sessions are scheduled in **45-minute slots** to absorb setup, consent, debrief and the 10-minute turnaround, as §4 and the recruiting grid already do (`docs/protocol/RECRUITING.md` §1 slot length, §4). Nothing outstanding.
9. **Repeated-block RTLX.** §9.2 can produce two RTLX records for one condition. FR-18 tags responses by participant and condition only, which does not distinguish them. Confirm how analysis selects between them (last-write-wins vs. data-quality-log selection).
10. **Between-participant contamination. RESOLVED** (`docs/pipeline/DECISIONS.md` § "From T4", Q10) — the request goes in both places, and is not an SRS change. It is now in the debrief (§10.2 step 14, and §10.4 W4 for a withdrawn session) and as one neutral line in the consent text (`docs/protocol/CONSENT.md` §2). Nothing outstanding.

---

## 12. References

- `docs/SRS.md` v1.0 — A-1, A-3, A-4, A-5, A-6, A-7; FR-05, FR-06, FR-07, FR-10…FR-20; NFR-03, NFR-04, NFR-05, NFR-07, NFR-08; UC-04, UC-05.
- `docs/VRM.md` v1.0 — FR-16, FR-18, FR-20, NFR-03, NFR-04, NFR-05 rows; "Usability NFRs and the user study".
- `docs/PLAN.md` v1.0 — §Phase 1 (study-protocol task), §Phase 5.
- `docs/protocol/CONSENT.md` Draft 0.1 — §2 (voluntariness, the deletion promise on withdrawal, the non-disclosure line), §3 (index-only identifier scheme), §7 Q4.
- `docs/protocol/RECRUITING.md` Draft 0.1 — §4.3 (standby pool, promoted at the same participant index).
- `docs/memos/trigger-pilot.md` — the trigger decision (right-drag) and the scope of the evidence behind it; §1, §4, §8.
- `docs/pipeline/DECISIONS.md` — § "From T5" (withdrawal vs. "delete nothing"), § "From T4" Q2 (FR-17 field count, superseded by Q5), Q3 (empty token array on an abandoned trial), Q4 (abandoned trials in the denominators), Q5 (practice trials logged with a phase flag), Q6 (fixed-condition prompt wording), Q7 (ordering index vs. participant ID), Q8 (session length and the 45-minute slot), Q10 (non-disclosure request), §Phase 2 C-12 (trigger placeholder filled in) and the walkthrough cross-check rulings Q-1 (demonstrated distance, §6.1), Q-2 (neutral abandonment wording, §6.1) and F-3 (resolved context logged in all four conditions, §2).
