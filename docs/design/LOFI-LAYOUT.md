# Lo-fi layout — feedforward guide, prompt banner, experimenter panel

**Phase 2 · task T6 · design only.** This document specifies *what goes where and why*. It contains no CSS,
no HTML and no renderer code: the guide renderer is Phase 4 work and the testbed page is Phase 3 work. Every
pixel figure below is a **lo-fi placeholder** to be confirmed in the Phase 4 pilot; the only numbers already
frozen are the Phase 1 thresholds — context-menu gate **10 px**, token displacement **34 px**, guide dwell
**250 ms**, dwell jitter allowance **5 px**.

Requirements covered: FR-10…FR-13 (guide), FR-14…FR-16 plus FR-19/FR-20 (testbed and experimenter panel),
SRS §5.1 (user interfaces), NFR-06 (accessibility — *noted only*, verified in Phase 4).

**Revision 2026-09-19 (task P2-T12).** Amended to carry the lead's rulings in `docs/pipeline/DECISIONS.md`
§Phase 2: the **OQ-1 anchoring ruling** (§2.1, §2.3, §2.4, §6) and walkthrough findings **F-1** (correctness
never shown), **F-2** (no per-trial void control), **F-4** (the worked ordering example), **F-5** (panel
collapsed while a block runs) and **F-6** (practice count is a panel value) in §1.1, §3 and §4. Each amended
passage names the ruling it carries. No other document was changed by that task.

**Revision 2026-09-19 (task P2-T16).** §1.1, §3 and §4 re-amended to carry the lead's **F-5 second ruling**
(`DECISIONS.md` §Phase 2): the panel is collapsed from a block's **first trial to its last**, with **no
expansion between trials**; expansion is permitted **between blocks** and when invoking a protocol §9 recovery
path; and a **second, operator-only display** is named as the preferred arrangement. The earlier "the operator
expands it between trials to read status" bullet is **removed**, not softened, because between trials is inside
a block. Nothing else in this document was changed by that task.

---

## 1. Screen composition

### 1.1 Desktop (1440 px)

```
+--------------------------------------------------------------+------------------+
| PROMPT BANNER - fixed top band, 56 px, full content width    | EXPERIMENTER     |
| (FR-16, SRS 5.1)                                             | PANEL  (320 px)  |
+--------------------------------------------------------------+ docked right     |
|                                                              | (FR-15, FR-19,   |
|  CONTENT BOX - the testbed page (FR-14):                     |  FR-20, SRS 5.1) |
|  >= 5 links · >= 5 images · >= 5 selectable passages · body  |  operator-facing;|
|  text. This box is the only region carrying context markers, |  never follows   |
|  so a stroke origin can only ever fall inside it.            |  the cursor;     |
|                                                              |  operator-only   |
|              + stroke origin --> guide blooms here           |  2nd screen is   |
|                (guide is anchored to this point, sec. 2)     |  preferred; else |
|                                                              |  collapsed for   |
|                                                              |  the whole block |
|                                                              |  (sec. 4, F-5)   |
+--------------------------------------------------------------+------------------+
```

### 1.2 Narrow (375 px)

```
+------------------------------+
| PROMPT                       |  banner stacks to 3 lines,
| Open in background tab       |  72 px band
| start on: a link   PRACT 2/4 |
+------------------------------+
|                              |
|  CONTENT BOX (full width)    |
|            +                 |  guide arms clamp to the content
|                              |  box; plates mirror inward (2.5)
|                              |
+------------------------------+
| [ ^ Experimenter panel ]     |  collapsed bottom sheet; the toggle
+------------------------------+  is a real button, keyboard-operable
```

The study itself runs on the desktop layout (one study machine). The 375 px layout exists so the testbed is
inspectable on a narrow viewport; it changes no threshold and no guide geometry, only where the panel docks.

### 1.3 Z-order, bottom to top

1. Testbed content · 2. Feedforward guide layer · 3. Prompt banner · 4. Experimenter panel.

The guide sits **below** the banner and the panel so the prompt always stays legible, and it **clamps** rather
than overflowing into them (§2.5).

---

## 2. Feedforward guide (FR-10 … FR-13)

### 2.1 Anchor: where it sits relative to the cursor

- The guide is a **radial pinwheel centred on the stroke origin** — the point at which `pointerdown` fired.
  That is SRS §5.1's anchor ("rendered at the stroke origin"), and it is **not** the tokenizer's anchor, which
  advances 34 px at a time as tokens are emitted. Those are two different points and this document must not
  conflate them (DECISIONS §Phase 2, "P2-T6 OQ-1 — does the guide re-anchor per token? **RULING: NO**").
- The guide **anchors once, at bloom, and does not move again** for the rest of the stroke — not per token,
  not at all. Because FR-10's dwell means the pointer moved < 5 px for 250 ms, the cursor is within 5 px of
  that centre when the guide appears, so the participant never has to look away from the cursor to read it.
- **Why an origin-locked pinwheel still points the right way.** Each entry is drawn as the polyline the
  participant physically traces: `D,R` is drawn from the origin as down-then-right, turning at the elbow on
  the end of the `D` stem (§2.3). The participant travels *along that drawn line*, so once `D` is consumed the
  remaining `R` segment already continues from where their pointer is. The remaining path is read off the line
  the pointer is on — no redrawn centre is needed to make it point correctly.
- A faint **trail** runs from the origin down the drawn polyline to the pointer's current position, carrying
  the consumed-token chip (§2.4). It is a marker of what the system heard, **not** a second anchor: no arm,
  stem, elbow or plate is ever repositioned onto it.
- The guide **never** follows the live cursor, and **never re-anchors on a token**. Either would redraw the
  guide under a moving pointer mid-stroke — a visual jolt, unreadable at stroke speed, and a contradiction of
  SRS §5.1. Only the guide's *contents* change when a token fires (§2.4); its centre never does.
- **Phase 4 caveat, recorded not acted on** (same ruling): the tokenizer accepts any stroke inside the 4-way
  snap tolerance, so a sloppy real path drifts away from the ideal drawn polyline. Over this two-token
  vocabulary (`D,R`, `U,R`) the divergence is bounded and acceptable. If the vocabulary ever deepens, revisit
  — do not "fix" it now.

### 2.2 Geometry, and how it avoids occluding the stroke target

```
                            +----------------------+
                            | U > Open in new      |   plate offset one quarter-turn
                            |     window           |   CLOCKWISE from its own arm
                            +----------------------+
                                      ^
                                      |   arm stem, drawn ON the axis,
                                      |   from R0 out to R1
   +----------------------+           |
   | L > Copy link        |           |
   +----------------------+           |       corridor: +/- C px either side of
          <-----------------------(+)-----------------------> each axis, no ink
                                   origin                  +----------------------+
                                      |   dead zone:       | R > Bookmark link    |
                                      |   radius R0,       +----------------------+
                                      |   no ink at all
                                      v
   +----------------------+
   | D > Open in          |
   |     background tab   |
   +----------------------+
```

Lo-fi values (tunable in Phase 4):

| Symbol | Value | Why that value |
|---|---|---|
| `R0` dead-zone radius | **48 px** | Strictly greater than the 34 px token threshold, so the **first token fires before the cursor ever reaches painted pixels**. Pruning (§2.4) therefore happens while the pointer is still in clear space. |
| `C` corridor half-width | **24 px** | A four-way snap tolerates wide angular error, but participants still aim roughly along the axis. Keeping ±24 px of each axis ink-free means the stroke is drawn over clear pixels, not over its own labels. |
| `R1` arm length | **120 px** | Long enough to separate four labels at a glance, short enough that the whole pinwheel fits a 375 px content box after clamping. |
| plate perpendicular offset | **≥ C + 8 = 32 px** | Pushes every label clear of its own corridor. |
| plate max width | **200 px**, label wraps to 2 lines | Longest label in the vocabulary is "Open in background tab". |

Occlusion rules, in force at all times:

1. **Nothing is painted inside `R0`.** The stroke target under the press point stays visible.
2. **No ink inside any corridor** out to `R1` — not stems, not plates, not the trail.
3. **Plates pinwheel clockwise** (U → right, R → below, D → left, L → above). One consistent rotation means
   the participant learns one rule, not four exceptions.
4. The guide layer is **non-interactive**: it must never receive the pointer, never take the pointer capture,
   and never interrupt coalesced-sample logging (FR-03). A stroke drawn straight through a plate is unaffected.
5. Plates are **opaque**, not translucent. Over an image target a translucent plate cannot guarantee text
   contrast (§5) and cannot be read at stroke speed.

### 2.3 What the guide shows (FR-11)

One entry per command **reachable from the current trie node in the active context** — nothing more, nothing
less. The entry set is exactly `reachableFrom(context, prefix)` from `src/engine/trie.js`, rendered verbatim:
each entry carries its remaining token `path` and its `command` label. No scrolling, no truncation, no
"more…" affordance: if the list cannot be shown in full, the layout is wrong, not the list.

Depth-2 branches (page context only: `D,R` and `U,R`) are drawn as an **elbow off the end of the parent stem**,
so a two-token command reads as "go this way, then that way":

```
   page context, prefix = [ ]  -- all 6 commands (FR-11)

                      +--------------------+
                      | U > Scroll to top  |
                      +--------------------+
                                ^                     +----------------------+
                                |     +--- R ---> - - | U,R > New tab        |
                                |     |               +----------------------+
   +-------------+              | ----+   elbow at the stem end
   | L > Back    |              |
   +-------------+              |
             <------------------(+)------------------>    +--------------------+
                                |                         | R > Forward        |
                                | ----+                   +--------------------+
                                |     |               +----------------------+
                                |     +--- R ---> - - | D,R > Close tab      |
                                v                     +----------------------+
                      +------------------------+
                      | D > Scroll to bottom   |
                      +------------------------+
```

A command bound to the current node itself (`path: []` — releasing now fires it) is shown on a plate placed
**at the origin, offset up-and-right, clear of every corridor**, reading `release now > <label>`. It sits at
the origin because that is where the guide is anchored (§2.1) — it does not move to the pointer.

### 2.4 How pruning reads (FR-12)

On every emitted token the guide's **contents** are rebuilt from the new prefix. Its centre is not touched:
the pinwheel stays anchored at the stroke origin for the whole stroke (§2.1).

- Commands no longer reachable are **removed outright** — no greying, no strikethrough, no fade-out residue.
  A greyed entry still reads as an option and keeps the perceived branch count high, which is the opposite of
  what FR-12 exists to do.
- Surviving entries keep their labels and **lose the consumed token from their displayed path**
  (`D,R > Close tab` becomes `R > Close tab`). What is left on screen is the *rest of the same polyline*,
  still in place: the surviving segment is not redrawn from a new centre, it is what was already there minus
  the part the participant has walked.
- The consumed prefix is shown once, as a small **trail chip** on the trail (`D`). This is SRS §5.1's
  "visually distinguishes the active (partially matched) path": the participant can see what the system heard.
  The chip marks the trail; it never becomes a new anchor (§2.1).
- The rebuild is a **swap, not an animation**. Any transition longer than a frame would still be running while
  the pointer travels the next 34 px.

```
   page context, after the token D is emitted -- exactly two entries remain (FR-12 AC)

                              +--------------------------+
                              | release now > Scroll to  |   plate sits at the ORIGIN,
                              |               bottom     |   offset up-and-right (2.3)
     (+) origin               +--------------------------+
      |  still the centre - the guide did NOT re-anchor on the token (2.1)
      |
      |  the D stem, unmoved, with the trail lying along it and carrying the
      |  chip (D) = the token already heard. The pointer is somewhere on this
      |  line; the centre is not.
      |
     (o) elbow at the end of the D stem, R1 from the origin - unmoved since bloom
      |
      +------ R ------>  +------------------+
                         | R > Close tab    |
                         +------------------+

   Scroll to top / Back / Forward / New tab: gone, not greyed.
   Same stem, same elbow, same centre the participant has been reading since bloom;
   only the three unreachable arms are gone.
```

### 2.5 Edges, clamping and collisions

- If a plate would cross the content-box edge, the prompt banner or the panel, **that arm's plate mirrors to
  the counter-clockwise side of its stem**. Corridors and the dead zone are never sacrificed to fit a plate:
  the plate moves, the geometry does not.
- If both sides collide, the plate is pulled inward along its own stem (down to `R0 + 8 px`), still outside
  every corridor.
- The stroke itself may travel under the banner or the panel; those layers are display-only and do not stop
  capture (FR-01, FR-03). Only the *guide's painting* is clamped, never the participant's movement.

### 2.6 Guidance-off mode (FR-13)

In conditions A and C the guide layer is **never created**. Banner, panel, content box, thresholds and
execution are otherwise identical to B and D, so a participant cannot infer the condition from layout
differences — only from the guide's absence, which is the manipulation itself. Nothing in the layout reserves
space for the guide, because reserved space would itself be a visible cue.

---

## 3. Trial prompt banner (FR-16, SRS §5.1)

```
+--------------------------------------------------------------+
| PROMPT      Open in background tab                           |  <- command name, largest text
| start on:   a link                            PRACTICE 2 / 4 |  <- target context · practice flag
+--------------------------------------------------------------+
```

- **Position:** fixed band at the top of the viewport, spanning the content box. It is **cursor-independent**
  — it never follows the pointer and never moves between trials, so the participant's eyes return to one
  place. It sits outside the content box, so a stroke origin can never land in it.
- **Content:** exactly what FR-16 requires — one prompted command at a time, naming the command and the target
  context. Target-context wording is present in **all four conditions**, including the fixed ones (DECISIONS
  Q6), so target distributions stay comparable across the 2 × 2.
- **Practice flag:** shown during the practice trials of protocol §6.3 (`PRACTICE 2 / 4`, drawn here at the
  default count) and **absent** during logged trials. The participant has already been told which trials are
  practice (§6.2), so this leaks nothing new, and it stops a practice trial being mistaken for a logged one.
- **The practice denominator follows the panel (F-6).** In `PRACTICE n / N`, `N` is the panel's
  practice-trial count (§4), which defaults to 4 — it is **not** the constant 4. When protocol §4's one
  sanctioned slack absorber is used and practice is cut to 2 trials per block after block 1, the operator
  changes that panel value and the banner reads `PRACTICE 1 / 2`, with nothing else in the layout affected.
  `n` counts practice trials within the current block only.
- **No trial counter for the participant.** Logged trials show no "10 / 24". A visible countdown invites
  pacing and would move the speed–accuracy trade-off between blocks. The counter lives in the experimenter
  panel (§4) instead — and that panel is collapsed from a block's first trial to its last (§4, F-5), so the
  counter is off-screen for the whole time the participant is working, not merely absent from the banner.
- **No correctness, ever.** No tick, cross, colour change or score. Protocol §3.4 requires that the
  experimenter never tells the participant whether a trial was correct; the UI must not leak what the script
  withholds. At trial end the next prompt simply replaces the old one.
- **States:** *prompt shown* (normal) · *between trials* (prompt swaps, with no intermediate
  correct/incorrect frame) · *block finished* (banner says the block is over and the rating questions follow,
  FR-18) · *no block running* ("waiting for the experimenter").

---

## 4. Experimenter panel (FR-15, FR-19, FR-20, SRS §5.1)

```
+--------------------------------+
| EXPERIMENTER PANEL       [ v ] |  collapse toggle - a real button; the panel is
+--------------------------------+  COLLAPSED from a block's first trial to its
| SESSION                        |  last, with no expansion between trials (F-5)
|  Participant ID    [ P-05    ] |  opaque code only (NFR-07)
|  Participant index [ 5       ] |  1-16 (protocol 5.1)
|  Ordering index    [ 1     v ] |  1-4 (FR-20); auto-filled from the
|                                |  participant index, operator may override
|  Block order        A  B  D  C |  read-only; protocol 5.1 row for index 1
|                           ^    |  ^ marks the block now running (block 3 = D)
+--------------------------------+
| CONDITION  (FR-15)             |  radio group - exactly one active,
|  ( ) A  fixed · guide off      |  applies to every later trial,
|  ( ) B  fixed · guide on       |  no page reload
|  ( ) C  contextual · guide off |
|  (o) D  contextual · guide on  |
+--------------------------------+
| BLOCK                          |
|  Practice trials   [ 4       ] |  panel value, default 4 (F-6); protocol 4
|                                |  may cut it to 2 after block 1
|  [ Start practice (4) ]        |  (n) echoes the value above; protocol 6.3
|  [ Start logged block (24) ]   |  protocol 3.1 - fixed at 24, not editable
|  [ End block ]                 |  no per-trial control exists (F-2)
+--------------------------------+
| STATUS  (read-only)            |  read between BLOCKS only; hidden with the
|  block 3 of 4 · condition D    |  panel for the whole of every block (F-5)
|  trial 58 · 10 of 24 in block  |  continuous numbering, never reset
|  guide on · engine idle        |
|  - no correctness, ever -      |  on no surface, at no point (F-1)
+--------------------------------+
| EXPORT  (FR-19)                |
|  [ Export session JSON ]       |  idle -> working -> saved / error
|  58 trials · 2 RTLX sets       |  counts of what would be written
+--------------------------------+
```

- **Position:** docked right of the content box at 1440 px; a collapsed bottom sheet at 375 px. It is
  **cursor-independent** and lies outside the content box, so a stroke origin can never fall inside it and
  the panel can never become a gesture target.
- **Collapsed for the whole block (F-5, second ruling).** The panel is docked on the **participant's own**
  screen (§1.1), and the session runs one machine, one tab, with the participant seated at it (protocol §10.1
  step 2, §10.2 step 1) — so "operator-facing" is a statement of intent, not of fact. As drawn, the panel shows
  the trial counter §3 deliberately keeps out of the banner ("10 of 24 in block"), the condition letter, and
  the whole remaining block order, which §6.1 and §10.3 disclose only block by block. Therefore:
  - **Preferred arrangement — a second, operator-only display.** Where the room has one, the panel goes there
    and the participant's screen carries only the banner and the content box. Nothing then has to be hidden
    and the operator reads status continuously. This is the arrangement to set up for; the single-screen rule
    below is what keeps the §10.1 one-machine setup safe when no second display is available.
  - **On one screen the panel is collapsed, by its own `[ v ]` toggle, from the first trial of a block to the
    last** — practice and logged alike — leaving only its header bar: no status, no counter, no condition, no
    block order visible.
  - **There is no expansion between trials.** Between trials is *inside* a block, so expanding there would
    restore the whole leak at every trial boundary. The operator has **no required action inside a block**:
    FR-16 advances the trial by itself on execution or abandonment, and there is deliberately no "next trial"
    button (*Trial controls* below), so nothing within a block waits on this panel. Between-trial status
    therefore serves the operator's curiosity, not the protocol — and it is the protocol that governs. An
    operator who wants to watch status continuously uses the second display above.
  - **It is expanded between blocks** — to read status, set the condition, set the practice count, start
    practice, start the block, and export — **and when invoking a protocol §9 recovery path.** Every §9 path
    that needs a panel control re-runs the affected block from its first trial (§9.2: reselect the condition,
    rerun the practice trials and "run the **entire** block again from its first trial"; §9.1 step 3: "resume
    at the **start of the interrupted block**"), so whatever is exposed while the panel is open cannot
    contaminate a trial that still counts. §9.3 needs no control at all — an abandoned trial "stands as the
    participant's response" and FR-16 has already advanced it — so it is not an occasion to open the panel.
  - Collapsing changes nothing about the study: trials still advance by themselves (FR-16), the engine is
    unaffected, and no control is removed — only hidden.
- **Condition selector:** one radio group of four, labelled with the vocabulary/guidance pair as well as the
  letter, so an operator reading protocol §6.2 aloud cannot mis-set the block. Switching applies to all
  subsequent trials with no reload (FR-15). A change **mid-block** is not a plain click: it is the recovery
  path for a mis-set condition (protocol §9.2) and needs a confirm step, because it invalidates the block in
  progress. Reaching the control at all means expanding the panel mid-block, which is permitted for exactly
  the reason the §9 exception above gives: that block is re-run from its first trial, so nothing the
  participant glimpses belongs to a trial that still counts.
- **Participant ID / index / ordering index:** the ID is an opaque code (NFR-07). Entering the participant
  index 1–16 auto-fills the ordering index 1–4 via protocol §5.1; the operator may override, because FR-20 is
  specified on the ordering index itself. The resulting four-block order is displayed read-only with the
  current block marked, so runsheet and screen can be compared at a glance.
- **The worked example is a real square row (F-4).** The panel above shows participant index **5** →
  ordering index **1** → **A → B → D → C**, which is protocol §5.1's row for index 1 ("1 · 1, 5, 9, 13 ·
  A → B → D → C") and protocol §5's Williams square row 1. Block 3 of that row is therefore genuinely
  condition **D**, which is what STATUS shows. *Rule for anyone editing this file or building the Phase 3
  panel:* any order printed here must be one of the square's four rows — **A B D C, B C A D, C D B A,
  D A C B** — checked against §5.1 before it is written. The previous example ("C A D B" for ordering index
  3) was not a row of the square at all, and a fabricated row copied into the testbed would have silently
  unbalanced the counterbalancing.
- **Practice-trial count (F-6):** a panel value, **default 4**, applying to the next practice run. It exists
  because protocol §4's only sanctioned way to absorb an over-running session is to cut practice "to 2 trials
  per block after block 1", and a hard-coded 4 leaves that lever with no control. Lo-fi bounds: an integer
  **2–8**; the only two values the protocol sanctions are **4** (normal) and **2** (after block 1), and any
  change is noted on the paper data-quality log. The *logged* count stays fixed at 24 and is **not** editable
  — protocol §4 forbids absorbing time there. The `[ Start practice (n) ]` label and the banner's
  `PRACTICE n / N` denominator (§3) both read this one value, so the three can never disagree.
- **Trial controls:** trials advance by themselves on execution or abandonment (FR-16) — there is deliberately
  no "next trial" button, so the operator cannot influence trial timing. **There is no per-trial control of
  any kind (F-2):** no void, no discard, no re-prompt, no skip. Protocol §9.3 settles an unwanted trial as the
  participant's response ("Do not re-prompt, do not repeat, do not comment"), and §9's scope note keeps it in
  the data ("marked excluded on the data-quality log, **never deleted**") — so no protocol path exists for
  such a button to sit on. A trial that must leave the analysis is marked excluded **on the paper log**, not
  in this UI; making that a UI action would mean a new "excluded" field, which FR-17 does not have and which
  is an SRS change — it would go to `DECISIONS.md` first, not into this design. The operator owns block
  boundaries, the condition selector and Export, and nothing inside a trial.
- **Status block:** the continuous trial number lives here (protocol §3.4: numbering is never reset, so a
  repeated block stays distinguishable in the log). **Correctness is never displayed (F-1)** — in any form, on
  any surface, at any point: not during a block, not between trials, not after a block ends, not at session
  end. The old qualifier "while a block runs" is struck: the participant stays at this screen through the
  in-testbed RTLX (protocol §7, §10.2 step 7) and §3.4 withholds correctness from them for the whole session,
  so there is no moment at which a reveal would be safe. Same reason as §3; the two surfaces now say the same
  thing without exception.
- **Export (FR-19):** one button, one JSON file, four visible states — *idle* (showing the counts that would
  be written), *working*, *saved* (file name echoed), *error* (reason plus "nothing was lost, retry"). Export
  is never disabled and never waits for session end, so an interrupted session can still be saved (protocol
  §9.1 step 1 files one after every block). Like every other panel control it is reached by opening the panel,
  so in practice it is pressed at a block boundary or inside a §9 recovery, never between trials.

---

## 5. Accessibility constraints this design must satisfy later (NFR-06)

Recorded here, **implemented in Phase 4**, and verified there by the VRM NFR-06 procedure (axe-core or
equivalent scan, plus a manual keyboard-operability pass over all experimenter controls; target: 0 AA
contrast/focus violations, 100 % of controls keyboard-operable). None of this is built in Phase 2.

1. **Contrast, WCAG 2.2 AA.** Banner text, panel labels, panel values and guide labels ≥ 4.5:1 against their
   own background; large prompt text ≥ 3:1; arm stems, plate borders, focus rings and the trail ≥ 3:1 against
   whatever they sit on. This is why guide plates are **opaque** (§2.2 rule 5): over a photographic image
   target, contrast is otherwise uncontrollable.
2. **Every experimenter control keyboard-operable.** All panel controls reachable in a sensible tab order; the
   condition selector behaves as a radio group under arrow keys; Export is a real button (Enter/Space); the
   collapse toggle is a button, not a decorative chevron; the collapsed 375 px sheet must not trap focus. The
   collapse toggle is now used at every block boundary (§4, F-5), so it is a primary control, not a nicety:
   it keeps a visible label, a visible focus ring and an accurate expanded/collapsed state.
3. **Visible focus state on every focusable element**, not clipped by the panel edge or the sheet's corner.
4. **Every control has an accessible label**, visible and programmatically associated — including the number
   inputs (participant index, ordering index and the practice-trial count of §4), where a placeholder must not
   stand in for a label.
5. **Guide and banner are display surfaces:** not focusable, not in the tab order, no interactive semantics.
6. **Scope note.** The VRM scopes the keyboard half of NFR-06 to the **testbed/experimenter UI**. The gesture
   task itself is pointer-only by design (a stroke is a pointer path); this design does not, and is not
   required to, provide a keyboard route to firing a gesture. That must not later be re-read as a gap.
7. **Layout integrity at 375 px and 1440 px** (§1): no clipped labels, no horizontal scrolling of the panel,
   guide clamping per §2.5 rather than overflow.

---

## 6. Open questions for the lead

- **OQ-1 — Guide anchor after the first token. RESOLVED 2026-09-19 — the guide does *not* re-anchor.**
  Lead ruling in `DECISIONS.md` §Phase 2 ("P2-T6 OQ-1 … **RULING: NO**"): SRS §5.1 is binding — the overlay is
  "rendered **at the stroke origin**", the point where `pointerdown` fired, which is **not** the tokenizer's
  anchor advancing 34 px at a time. The guide anchors once, at the origin, and remaining paths continue from
  the origin-anchored polyline the pointer is already travelling along. §2.1 (with §2.3 and §2.4) is rewritten
  to match; `WALKTHROUGH.md` steps 6 and 9 already described it this way. The bounded-divergence caveat is
  recorded in §2.1 as Phase 4 work, not a Phase 2 change.
- **OQ-2 — Practice flag in the banner.** §3 shows `PRACTICE n / N`, with `N` the panel's practice-trial count
  (§4, default 4, F-6), consistent with protocol §6.2 (the
  participant is told anyway). It interacts with DECISIONS Q5 (`phase` flag on logged practice trials), which
  is still awaiting user approval. If Q5 is rejected the banner flag still stands: it is a participant-facing
  cue, not a log field.
- **OQ-3 — Guide behaviour at the viewport edge.** §2.5 clamps rather than suppresses. If the Phase 4 pilot
  finds clamped pinwheels are misread at edges, the fix is to bias stroke origins away from edges through
  testbed target placement (FR-14), not to change the guide's geometry.
