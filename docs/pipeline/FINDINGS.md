# Phase 1 Research Findings — source material for T3

Compiled by the lead, 2026-09-19. This file is **evidence, not the memo**. T3 turns it into `docs/memos/prior-art.md`.
Every item is tagged VERIFIED (primary or vendor source seen) or UNVERIFIED. Do not add claims beyond this file.

---

## Part A — Does anything already switch gesture vocabularies by cursor context?

**Headline: YES, partially. The handoff §7.2 risk has materialised, but it does not kill the project.**
Three shipping browser extensions already vary commands by what is under the cursor. None combines that with
multi-token stroke vocabularies and live branching feedforward.

### A1. crxMouse "Super Drag" — Chrome extension — verdict: **ADJACENT, the closest hit**
VERIFIED from the vendor's own Chrome Web Store listing
(https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo).
The listing advertises "Super Drag" with **direction-to-command mappings that differ by content type**:

- On a **link**: `→` open link in a new tab · `←` open link in a new tab (background)
- On **text**: `→` search in a new tab · `←` search in new tab (background)

So a directional drag already means different things depending on whether the user grabbed a link or text.
Secondary sources (ghacks, trishtech, allthings.how — UNVERIFIED, blog-level) additionally report image drags
(drag image down = save image) and link-down = copy link text. Treat the link/text mappings as verified and the
image mappings as reported-but-unverified.

**What it is NOT:**
- Single direction only — one token per gesture. No multi-token sequences, no prefix state.
- Context comes from HTML5 drag-and-drop of the object itself, so there is **no page context** — you cannot
  "drag" plain body text that isn't selected. PRISM's four-context model (page/link/image/selection) is larger.
- **No feedforward.** Handoff §6 already VERIFIED that crxMouse shows only a trail plus the *currently matched*
  command name. The Web Store listing says nothing about displaying available commands during a gesture.
- Its ordinary right-drag **stroke** gestures are a single global vocabulary, not context-dependent.

### A2. easyGestures N — Firefox extension — verdict: **ADJACENT (menu, not strokes)**
VERIFIED via addons.mozilla.org listing text and the project repo (github.com/ngdeleito/easyGestures).
A **pie menu**, opened with the middle mouse button; the user drags onto a slice and releases.
It "has contextual menus for links, images, text selection and text boxes" — so the command set is
context-dependent, and because it is a pie menu **all options are visible before the user commits**.

### A3. Circle Mouse Gestures — Chrome + Firefox — verdict: **ADJACENT (menu, not strokes)**
VERIFIED from the repo README (github.com/emvaized/circle-mouse-gestures).
"Just hold down the right mouse button, highlight one of the actions and release the button." Explicitly
recreates the Opera 12 presentation. README states "Separate gestures for links, images, input fields etc."
and that the pie menu lets users "clearly see all available gestures, with no need to remember them all."
UNVERIFIED: whether the display updates live as the pointer moves (README does not say).

### A4. Gesturefy — verdict: **unrelated to the contextual claim**
Handoff §6 VERIFIED: blind execution model, directional letters plus the matched command name, no branching
preview. A GitHub issue thread (#200, "Drag gesture support") exists — UNVERIFIED whether it shipped.

### What this does and does not cost the project

- **Dead as stated:** "no browser extension varies commands by cursor context." That claim is false. Do not use it.
- **Still standing (lead assessment, T3 should state it in its own words):** no browser extension pairs
  *multi-token directional stroke* vocabularies that swap by context with *live branching feedforward that
  prunes as the stroke advances*. A1 has context without any guidance; A2/A3 have context and full visibility
  but are single-level radial menus with no stroke vocabulary and nothing to prune.
- **The finding arguably helps.** crxMouse is an existence proof that context-dependent directional commands
  ship to real users with no guidance at all — which is precisely the unguided-contextual cell PRISM predicts
  fails. Handoff §3's interaction-effect framing survives intact and gains a real-world referent.
- PLAN §Phase 1 risk 1 anticipated exactly this: "if found, reframe the contribution around the feedforward
  interaction effect and re-baseline within this phase."

---

## Part B — OctoPocus citation (handoff §7.1, SRS A-9)

### B1. Citation — **VERIFIED, and the SRS entry is incomplete**
Bau, O. & Mackay, W. E. *OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets.*
UIST '08, Proc. 21st Annual ACM Symposium on User Interface Software and Technology, Monterey, CA, USA,
**pp. 37–46**. Authors confirmed as In|Situ|, INRIA / LRI, Univ. Paris-Sud from the paper's own title block.
`docs/SRS.md` §1.4 ref 3 currently omits the page range and carries a "to be re-verified" note — T3 should
propose both fixes; T3 must not edit the SRS.

### B2. What the experiments were — VERIFIED from the paper's text
- **Experiment 1**, N = **16** (14 men, 2 women), mouse, 15" display. OctoPocus vs. a static Help menu on
  arbitrary non-mnemonic gestures. 16 gestures/commands taught, performance tested on 8. Three blocks of
  24 trials per training condition, counterbalanced, followed by a post-test.
- **Experiment 2**, N = **12** (9 men, 3 women), Wacom tablet, 23" display. OctoPocus vs. a **Hierarchical
  Marking menu** on a **16-item, two-level, four-items-per-level mark set**.

### B3. Reported results — VERIFIED
- Exp 1 novice-mode input time: OctoPocus **5.7 s** vs Help menu **5.9 s**, F(1,79) = 5.27, p = 0.024.
- Exp 1 guide access time: OctoPocus **1.1 s** vs Help menu **1.3 s**, F(1,13) = 10.03, p = 0.007.
- Exp 1 novice-mode error rates: OctoPocus 5% vs Help menu 7% — **no significant difference**.
- Exp 1 **overall** error across training including unaided expert-mode trials: OctoPocus **4%** vs Help menu
  **8%**, F(1,79) = 7.30, p = 0.008.
- Exp 1 final expertise error rate: OctoPocus **27%** vs Help menu **43%**, F(1,15) = 7.97, p = 0.012.
- Guide uptake: participants chose OctoPocus 40% of trials vs Help menu 32%, F(1,15) = 14.40, p = 0.002;
  several called it "less risky."
- Exp 2 novice-mode input time: OctoPocus **2.6 s**, significantly faster than the Hierarchical Marking menu.
  The paper concludes OctoPocus "incurs no additional learning cost, nor does it result in additional errors"
  on a 16-item two-level mark set, but does improve novice input time.

### B4. Is the learning-vs-dependence question already answered? — **LARGELY YES. This matters.**
The paper measures **expert mode (no guide) and novice mode (guide) within the same sessions**, participants
choosing freely per trial, and explicitly set out to test "whether participants learn commands for which there
was no guide at all." Gestures trained with OctoPocus produced **significantly fewer errors in unaided trials**
(4% vs 8%) and lower final-expertise error (27% vs 43%). That is evidence of **transfer and learning, not
dependence**.

**Consequence for PRISM (lead assessment):** "does feedforward create dependence on the guide?" is **not an open
question** and must not be posed as PRISM's contribution — it would fail the handoff §7 filter that already
killed 9 of 25 prior candidates. PRISM's question is the *enabling* one: whether a contextual vocabulary is
usable at all without a guide. Different question, and not answered by this paper.

### B5. What OctoPocus does NOT cover — VERIFIED, and this is PRISM's gap
- It assumes **one fixed command set**. Nothing in the paper varies the vocabulary by context, mode, or target.
- Its stated future work is a **hierarchical** OctoPocus — "combine different instances of OctoPocus to create
  different types of gestures and thus invoke commands within a hierarchy." Hierarchy ≠ context-dependence;
  the branch is chosen by the user's own previous stroke, not by what sits under the cursor.
- Its feedforward is **approximate by admission**: "Our algorithm for completing the user's gesture with the
  template is not always optimal, since early parts of the gesture may introduce error." This directly supports
  handoff §5's claim that a direction trie gives **exact** branching where template completion cannot.
- Exp 2 already covers a 16-command, two-level mark set — so PRISM cannot claim novelty from vocabulary size
  or from two-token strokes. The context dimension is the only novel axis.

### B6. Useful grounding fact — VERIFIED
OctoPocus displays in novice mode after a **250 ms** delay. PRISM's SRS FR-10 dwell threshold of 250 ms is
therefore a match to published precedent rather than an arbitrary pick — worth one line in the write-up.

---

## Still open (NOT resolved here — T3 must list these as open)
1. Whether crxMouse's image-drag mappings exist as the blogs describe (vendor listing shows link and text only).
2. Whether Circle Mouse Gestures updates its pie display live during the drag.
3. Whether Gesturefy ever shipped drag-gesture support (issue #200).
4. No native-desktop tool was re-checked this pass; handoff §6's StrokeIt / StrokesPlus claim stands unretested.
