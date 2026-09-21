# 2. Method

**Draft status.** This section is results-independent: everything in it is fixed by
`docs/protocol/STUDY-PROTOCOL.md` and by the system as built and verified. **No study has been run.**
Every gap that can only be filled by data is marked `[TODO: needs study data]`.

**Sourcing rule used throughout.** Every number below is quoted from a document in this repository and
carries its source in parentheses. Nothing is rounded, estimated or recalled. Spelling is UK throughout.

---

## 2.1 Design

A **2 × 2 within-subjects design** crossing **vocabulary** (fixed / contextual) with **guidance**
(absent / present), run in a **single session** per participant (protocol §1).

- **N = 16**, recruited from the campus population under informed consent; the course does not require
  formal IRB review for classroom studies (SRS A-5, protocol §1).
- Every participant runs **all four cells**, one per block, in a Williams-balanced order (§2.4).
- Session length is budgeted at **33.8 minutes** against a 35-minute planning ceiling, with participants
  scheduled in **45-minute slots** to absorb setup, debrief and a **10-minute** turnaround (protocol §4).

### The four conditions, operationally

Condition letters **A–D** are used throughout the report, the runsheet and the Latin square, exactly as in
protocol §2. Each is set by the experimenter on the testbed's condition control between blocks, without
reloading the page (FR-15).

| Code | Vocabulary | Guidance | What is true of the system in this cell |
|---|---|---|---|
| **A** | Fixed | Absent | The **page** column of the SRS §3.2 vocabulary is active at every stroke origin regardless of what is under the pointer (A-4): the same 6 strokes (D, U, L, R, D–R, U–R) mean *scroll to bottom, scroll to top, back, forward, close tab, new tab* whether the stroke starts on body text, a link, an image or a selection. The guide never renders, however long the participant dwells (FR-13). Capture, tokenisation, matching and execution remain fully functional. |
| **B** | Fixed | Present | Vocabulary as in A (A-4). The guide renders on the FR-10 dwell and shows every command reachable from the current trie node with its remaining path and label (FR-11), pruning on each emitted token (FR-12). Because the vocabulary is fixed, it shows the same 6 page commands at every stroke origin. |
| **C** | Contextual | Absent | Context is resolved once, at secondary-button press, from the DOM target, with precedence selection > image > link > page (FR-06, A-7); only that context's trie is consulted (FR-07). All **16** commands of SRS §3.2 are reachable across the block. The guide never renders (FR-13). |
| **D** | Contextual | Present | Contextual vocabulary exactly as in C, **and** the guide exactly as in B. This is the flagship cell against which NFR-03 and the RTLX half of NFR-05 are assessed. |

**Guided conditions** = {B, D}; **unguided conditions** = {A, C} (protocol §2).

**Resolved context is logged in all four conditions.** Context resolution runs identically everywhere and
field 6 of the trial record always stores the DOM-resolved category; in A and B that value is *not* used for
matching, because the page vocabulary applies wherever the stroke starts (A-4). It is recorded so that the
fixed blocks can be shown to have carried the same target-context balance as the contextual ones
(protocol §2, §3.2, §3.3).

**Predicted pattern.** The hypothesis is an **interaction**, not a main effect: guidance is expected to
matter far more for the contextual vocabulary than for the fixed one, because feedforward is what makes a
context-dependent vocabulary usable at all. `[TODO: needs study data]`

---

## 2.2 Participants

`[TODO: needs study data]` — realised N, demographics, handedness, prior experience with mouse gestures,
and any exclusions or replacements recorded on the data-quality log.

Recruitment, eligibility and the standby pool are specified in `docs/protocol/RECRUITING.md`; a withdrawn or
abandoned session is replaced by a standby run at the **same** participant index, so the Latin square stays
balanced (protocol §5.1, §9.4).

---

## 2.3 Apparatus

### 2.3.1 Recognition — a direction trie, not a template matcher

Gestures are **4-symbol direction sequences** over the alphabet **U, D, L, R**, matched in a trie. This is a
fixed design constraint rather than an implementation detail: template matchers such as $1 [5] require the
*complete* stroke — resampling, rotation by indicative angle, scaling, translation — and therefore cannot
drive guidance *during* the stroke (SRS §2.4 constraint 1).

- **Tokenisation.** A direction token is emitted when pointer displacement from the last anchor exceeds
  **34 px**, snapped to the nearest of the four directions; a token identical to the immediately preceding
  one is never emitted, so sequences stay canonical (FR-04).
- **Per-context tries.** The gesture-to-command mapping for each context is stored in a **separate trie**,
  and a token sequence is matched only against the trie of the active context (FR-07). This is the mechanism
  that makes both the vocabulary swap and the branch display exact.
- **Context is resolved once, at press.** At secondary-button press the system walks up the DOM from the
  event target and classifies the origin as exactly one of selection, image, link or page, with precedence
  **selection > image > link > page** (FR-06, A-7).
- **Commit on release.** The matched command executes when the secondary button is released on a complete
  gesture (FR-09). A release on a sequence matching nothing executes no command, dismisses any visible guide
  and returns the engine to idle (FR-05). Commit-on-release is what lets a stroke be abandoned, and what
  makes the guide a *preview* rather than a reaction.
- **Return-to-origin cancel.** Returning the pointer within **10 px** of the press origin discards the tokens
  emitted so far and walks the match back to the root of the active trie, re-rendering the full reachable set
  wherever the condition permits the guide (FR-24).

### 2.3.2 Trigger — right-drag, with the 10 px context-menu gate

Capture begins when the **secondary (right) pointer button** is pressed and held and the pointer then moves
**more than 10 px** before release (FR-01). A press-and-release that moves **10 px or less** is not a gesture:
the native context menu opens as usual (FR-02). Real right-clicks must survive, so suppression is conditional
on actual movement (SRS §2.4 constraint 3).

Right-drag was selected by the Phase 1 trigger pilot (A-1; `docs/memos/trigger-pilot.md`). The trigger is
identical in all four conditions and for all participants, so it cannot bias the comparison (protocol §2).
The **input device** — mouse or trackpad — is a separate question that the protocol does not close: §10.1
step 4 holds the **mouse** as a provisional default only, and the protocol is "not frozen" until it is ruled
on (protocol §11 Q1). The report must state which device was actually used. `[TODO: needs study data]`

### 2.3.3 The feedforward guide — 250 ms dwell, live pruning

- **Onset.** The guide is displayed when, at any point **from the secondary-button press onward — whether or
  not capture has armed** — the pointer moves less than **5 px for 250 ms**, and not before (FR-10, as
  amended 2026-09-19). Dwell-triggering keeps expert strokes unencumbered while offering help exactly when a
  user hesitates. The 250 ms figure matches published precedent rather than being an arbitrary pick:
  OctoPocus reveals its novice-mode display after the same 250 ms delay [3]
  (`docs/memos/prior-art.md` §2.6).
- **Content.** Whenever the guide is visible it renders **every command reachable from the current trie node
  in the active context**, each with its remaining direction path and its command label (FR-11).
- **Pruning.** On every emitted token the visible guide is updated: commands no longer reachable are removed,
  and the remaining paths of those still reachable are shortened (FR-12). Live pruning is what makes it a
  mid-stroke preview rather than a static cheat sheet.
- **FR-02 is untouched by the guide.** A release with 10 px or less of movement still opens the native
  context menu *even if the guide bloomed during the hold*. Guide and menu are separated by duration, not by
  suppression (SRS §3.3 note, 2026-09-19).
- **Guidance-off mode.** In conditions A and C the guide never renders while capture, tokenisation, matching
  and execution stay fully functional (FR-13).

### 2.3.4 The study vocabulary — 16 commands over 4 contexts

Reproduced verbatim from SRS §3.2; every cell exists in the testbed (FR-08).

| Stroke | Page | Link | Image | Selection |
|---|---|---|---|---|
| D | Scroll to bottom | Open in background tab | Save image | Define |
| U | Scroll to top | Open in new window | Open image in tab | Search this |
| L | Back | Copy link | Copy image | Copy |
| R | Forward | Bookmark link | — | — |
| D, R | Close tab | — | — | — |
| U, R | New tab | — | — | — |

The testbed page guarantees at least **5 targets of each context type** (links, images, selectable text,
body text), verified at links 8, images 6, selectable 9, body text 9 (FR-14;
`docs/pipeline/VERIFICATION-P4.md` §8.1).

### 2.3.5 Simulated commands, and why validity survives

Commands a web page cannot perform on itself — **close tab, new tab, bookmark link, save image without a
dialog** — are **simulated** in the testbed with an equivalent, observable in-page effect, and performed
natively only in the extension demonstrator (**A-3**).

This does not weaken the comparison, for two reasons stated in A-3 and protocol §2:

1. **The measured behaviour is command *selection*, not command *effect*.** Every dependent variable in §2.5
   is computed from which command the participant chose and how long they took to choose it; none depends on
   what the browser then did.
2. **Simulation is identical across all four conditions**, so it is constant with respect to both
   manipulations and cannot bias the within-subjects contrast.

Participants are told this plainly in the familiarisation script: *"Some of these commands are things a web
page isn't allowed to really do, like closing a tab. When you run one of those, the page will show you that it
happened instead of actually doing it. That's intentional. What I'm measuring is which command you chose, not
what it did to the browser."* (protocol §6.1).

### 2.3.6 Environment

The study machine runs **Chrome (current stable)** in a fresh profile, with the testbed served as **local
static files** at a viewport of at least **1280 × 720** CSS pixels; notifications and auto-update prompts are
off and no other application runs (SRS §2.3, protocol §1, §10.1). `[TODO: needs study data]` — the exact
Chrome build, OS build and input device used, recorded per session on the paper log.

---

## 2.4 Procedure

One session per participant, run from the experimenter runsheet at protocol §10.2. Counts below are quoted
exactly from protocol §3.1, §5, §6 and §7.

1. **Consent and identifiers (3.0 min).** The participant reads the consent text and gives an explicit
   affirmative action on the consent screen; nothing can start before it (NFR-07). The experimenter enters
   the opaque participant ID `P-01 … P-16` and the ordering index 1–4 (FR-20, protocol §10.2 steps 3–4).
2. **Familiarisation (5.0 min, capped).** A **verbatim** script (protocol §6.1) explains the trigger, that a
   short right-click still gives the native menu, that a stroke may be one or two directions, that a stroke
   can be abandoned, that some commands are simulated, and that correctness is never reported. The
   experimenter demonstrates **one single-direction stroke and one two-direction stroke** and never states a
   distance in any unit. Reading plus demonstration must not exceed **5 minutes** (NFR-03).
3. **Four blocks, one per condition.** Before each block the experimenter announces which vocabulary and
   which guidance setting is active (protocol §6.2), then runs:
   - **4 practice trials**, one per target context in the order page, link, image, selection — before
     **every** block, including the first. Practice is logged with a `practice` phase flag and **excluded
     from all analysis** (protocol §6.3; DECISIONS Q5). Practice ends after 4 trials regardless of
     correctness.
   - **24 logged trials.** That is **96 logged trials per participant** and **1 536 across the study**
     (protocol §3.1). The count 24 is the smallest that is simultaneously a whole multiple of the
     fixed-condition 6 commands × 4 target contexts structure, divisible into the four target contexts at 6
     trials each, and inside the 35-minute ceiling when run four times.
   - **Trial content.** In the fixed conditions the block is a complete 6 × 4 crossing, each cell exactly
     once (protocol §3.2). In the contextual conditions it is balanced at **6 trials per target context** —
     page 6 (each command once), link 6 (each command once plus 2 repeats), image 6 (each command twice),
     selection 6 (each command twice) — so target-context exposure is identical to the fixed blocks
     (protocol §3.3). The 2 link repeats rotate with the participant index so that each link command is
     repeated 8 times across 16 participants.
   - **Presentation.** One prompt at a time, naming the command and the target context (FR-16). A trial
     advances when the participant executes **any** complete gesture or abandons the stroke; a wrong command
     is logged as incorrect and the block continues, and the experimenter never says whether a trial was
     correct (protocol §3.4, UC-04). Within-block order is pseudo-random under two constraints — no two
     consecutive trials prompt the same command, and the target context changes at least once every 3
     trials — and orders are pre-generated per participant index and per condition and **frozen before the
     first session**, so every sequence is reproducible from the exported log.
4. **RTLX after each block (4 administrations, 1.0 min each).** Administered in the testbed immediately after
   each completed block, before the next block's announcement (A-6, FR-18, protocol §7).
5. **Export after every block (FR-19).** Each export is a cumulative snapshot filed as
   `P-nn_after-block-k.json`, so a crash costs at most one block (protocol §9.1).
6. **SUS once, at session end (2.0 min).** After the fourth block's RTLX (A-6, NFR-05, protocol §7).
7. **Final export, data-quality check and debrief (approx. 3.0 min).** The final file is confirmed to parse
   and to hold **≥ 96 trials, 4 RTLX records and 1 SUS record**; the debrief explains the two manipulations
   and makes the non-disclosure request (protocol §10.2 steps 13–15).

### Counterbalancing

Block order comes from a **4 × 4 Williams balanced Latin square**: each condition appears exactly once in
each ordinal position, and each **ordered pair** of conditions is adjacent exactly once across the four rows,
so first-order carryover is balanced as well as position (protocol §5).

| Ordering index | Block 1 | Block 2 | Block 3 | Block 4 | Participants |
|---|---|---|---|---|---|
| 1 | A | B | D | C | 1, 5, 9, 13 |
| 2 | B | C | A | D | 2, 6, 10, 14 |
| 3 | C | D | B | A | 3, 7, 11, 15 |
| 4 | D | A | C | B | 4, 8, 12, 16 |

The ordering index is `O = ((P − 1) mod 4) + 1` for participant index *P*, so each row is used by exactly 4
participants and all four orders are equally replicated at N = 16 (protocol §5.1). *P* is assigned in the
order participants are actually run; a no-show does not consume an index, and a replacement takes the **same**
*P* as the session it replaces. The testbed's implementation of the square was verified digit-for-digit
against the protocol table (FR-20, **PASS**; `docs/pipeline/VERIFICATION-P4.md` §0).

---

## 2.5 Measures

### 2.5.1 Dependent variables

| Measure | Definition used in analysis | Pre-registered target |
|---|---|---|
| **Command accuracy** | proportion of logged trials in a block whose executed command equals the prompted command | NFR-03: ≥ 80 % mean in contextual + guide |
| **Selection time** | release timestamp − capture-start timestamp, **per correct trial** | NFR-04: ≤ 4.0 s mean in guided conditions, final block |
| **Error rate** | complement of accuracy within a block, decomposed using the emitted token sequence into wrong-vocabulary and wrong-direction errors (protocol §8 field 7) | — |
| **Perceived workload** | unweighted mean of the **6** RTLX scales, per block | NFR-05: ≤ 50/100 in contextual + guide |
| **Satisfaction** | SUS score, per participant | NFR-05: ≥ 68 mean |

**Workload instrument.** NASA-TLX is administered in its **unweighted RTLX** form inside the testbed: all 6
scales (mental demand, physical demand, temporal demand, performance, effort, frustration), with **no
pairwise weighting step**, four times per participant (A-6, FR-18, protocol §7).
`[CITATION NEEDED — not verified in this project]` for the NASA-TLX source.

**Satisfaction instrument.** The standard 10-item SUS, administered once at session end and stored with the
session data (A-6, NFR-05, protocol §7). `[CITATION NEEDED — not verified in this project]` for the SUS
source and for the 68 benchmark.

### 2.5.2 How abandonment is scored

An **abandoned trial** is one where the participant releases on a token sequence matching nothing, or
releases without emitting a token (protocol §9.3; FR-05 defines the system behaviour). It is not re-prompted,
not repeated and not commented on, and it is logged like any other trial with executed command `none` and
correctness false.

- **Counted as incorrect** in the NFR-03 accuracy denominator — failing to select *is* a selection failure.
- **Excluded from NFR-04 selection-time means**, which are computed over correct trials only — an abandoned
  trial has no selection to time.
- **The abandonment rate is reported separately**, so the exclusion is visible rather than silent
  (protocol §9.3, §11 Q4). `[TODO: needs study data]`

### 2.5.3 The logged trial record

Every measure above is derived from the FR-17 trial record, which stores **14 atomic values, of which 12 are
always populated** (protocol §8):

1 participant ID · 2 condition · 3 trial number · 4 trial phase (`practice` / `test`) · 5 prompted command ·
6 resolved context · 7 emitted token sequence · 8 executed command (or `none`) · 9 correctness · 10 raw
stroke path · 11 timestamp, capture start · 12 timestamp, button release · 13 timestamp, guide onset
*(conditional)* · 14 guide trigger, `press-hold` or `mid-stroke` *(conditional)*.

Fields 13 and 14 are the **only** conditional values and are empty **together**, because both depend on the
same guide having appeared; they are expected empty throughout conditions A and C. A trial abandoned before
any token is emitted logs an explicit empty token array `[]`, which is a defined value and not a missing
field (protocol §11 Q3).

Field 14 matters to the argument as well as to the data: `press-hold` means the participant asked for help
**before** attempting anything, `mid-stroke` that they started and then got stuck. The split between the two
is what the "feedforward is enabling, not a training wheel" reading rests on (protocol §8).
`[TODO: needs study data]`

Trial numbering is continuous across a session and is never reset, so a repeated block stays distinguishable
in the log (protocol §3.4, UC-05). Sessions are exported as a **single JSON file** (FR-19).

### 2.5.4 Analysis plan

`[TODO: needs study data]` — the planned analysis is a 2 × 2 repeated-measures ANOVA on each dependent
variable, with the **vocabulary × guidance interaction** as the effect of interest rather than either main
effect. Assumption checks, any transformation of selection time, the treatment of the two RTLX records a
repeated block can produce (protocol §11 Q9, still open), and all effect sizes and test statistics are
withheld until data exist.

---

## 2.6 Ethics and data handling

The study takes informed consent from campus participants; the course does not require formal IRB review for
classroom studies, and if review turns out to be required the consent flow is extended accordingly (A-5).

- **Consent gate.** The gate is unconditional and covers the viewport on a fresh load: no block, no practice
  trial, no logged trial and no questionnaire can start before consent is recorded, and consent does not
  persist across a reload — after a crash it is taken again (NFR-07; protocol §9.1, §10.2 step 3).
- **Index-only identifiers.** The only identity stored is the opaque string `P-01 … P-16`; no name, email or
  other identifier is entered anywhere (NFR-07, protocol §5.1). Structurally, **the interface has no
  free-text input at all** — the consent screen has none by design, the panel's only text-ish inputs are
  bounded number fields, and both questionnaires are sliders and radios — so a participant cannot type a
  name because there is nowhere to type one (`docs/pipeline/AUDIT-P4.md` §2.2).
- **Local only.** No study data leaves the browser. The only path data takes out of the page is a local file
  download (FR-19).
- **Withdrawal.** A participant may stop at any moment, for any reason or none, and is never asked why. The
  session stops immediately, deletion is offered once and neutrally while the participant is still present,
  an unclear answer is treated as a request to delete, and deletion means every file filed under that index
  plus the in-browser state — nothing exported or copied first (protocol §9.4, `docs/protocol/CONSENT.md` §2).

### What was verified, and what is still owed

The privacy audit (`docs/pipeline/AUDIT-P4.md`, 2026-09-19) drove a **whole scripted session** through the
real testbed — **104 strokes, 104 trial records (96 logged + 8 practice), 4 RTLX + 1 SUS, 4 exports** — with
nine egress APIs (`fetch`, `XMLHttpRequest.open/send`, `WebSocket`, `EventSource`, `Worker`, `importScripts`,
`sendBeacon`, `window.open`, `form.submit`) replaced by traps that throw and record their stack. Its recorded
result:

> **NFR-07 — PASS on every clause testable without a browser.** **0 network requests attempted** (no trap
> fired at any point). **0 PII fields across 61 reviewed fields**, with no free-text field anywhere in the
> export. **9 of 9** attempts to start without consent were blocked. A static scan of 20 source files found
> **0 hits** for network calls, remote URLs, `localStorage` / `sessionStorage` / `indexedDB` /
> `document.cookie`, analytics or telemetry names, and extension messaging.

The audit is explicit about its own limit, and so is this report: **a DevTools network capture on the study
machine is still owed.** The traps prove that *the application* issues no request; a browser can still emit
traffic the process never sees, and the VRM procedure names a capture (`docs/pipeline/AUDIT-P4.md` §3.2;
`docs/pipeline/VERIFICATION-P4.md` §0, which records NFR-07 as **awaiting operator** for that reason).
`[TODO: needs study data]` — the capture is taken during the first real session.

---

## 2.7 A note on what this section does not report

No study has been run. Three single-operator system-check sessions exist and are described in
§3 (Limitations) **as a system check only**; they are not results, they contain no participants, and no
number from them appears in this section.
