# Prior-Art and Citation Memo — Contextual Gesture Vocabularies and the OctoPocus Reference

**Date:** 2026-09-19
**Phase:** 1 — Requirements & User Research · **Closes:** SRS §2.5 A-9 (both halves)
**Source material:** `docs/pipeline/FINDINGS.md` (lead-compiled, 2026-09-19). No claim in this memo goes beyond that file.

**Verdict:** The novelty claim survives, but only in its narrowed form — context-dependent directional commands already ship in at least one browser extension, so PRISM's contribution is the *pairing* of multi-token contextual stroke vocabularies with live branching feedforward, not contextual switching on its own.

**Evidence tags.** Every claim below is marked **VERIFIED** (primary or vendor source seen by the lead, source named) or **UNVERIFIED**. Claims labelled *lead assessment* are judgements recorded in `docs/pipeline/FINDINGS.md`, not observations; they are restated here in this memo's own words and are not independent findings.

**Scope note.** Per this task's working rules, `PRISM-HANDOFF.md` was not opened while writing this memo. All statements about handoff §3, §6, §7.1 and §7.2 below are relayed from `docs/pipeline/FINDINGS.md`, which cites them. Line-level amendments to the handoff are therefore proposed by content, not by line number — see §3.

---

## 1. Contextual vocabulary switching

**Question (SRS §2.5 A-9, second half; handoff §7.2):** does any existing browser extension or tool already swap its gesture vocabulary according to what is under the cursor?

**Direct answer: YES — partially, and in one case squarely.** At least one shipping Chrome extension (crxMouse "Super Drag") maps the *same* drag direction to *different* commands depending on whether the grabbed object is a link or text. Two further extensions vary their command set by context but present it as a radial menu rather than a stroke vocabulary. **No system was found that switches a multi-token directional stroke vocabulary by cursor context, and none of the systems found combines context-dependence with live branching feedforward.**

### Systems checked

| # | System | Platform | What it does | Verdict |
|---|---|---|---|---|
| A1 | crxMouse "Super Drag" | Chrome extension | Direction-to-command mappings that differ by content type | **Adjacent — closest hit** |
| A2 | easyGestures N | Firefox extension | Middle-button pie menu with contextual menus per target type | **Adjacent** (menu, not strokes) |
| A3 | Circle Mouse Gestures | Chrome + Firefox | Right-button-hold pie menu, separate gestures per target type | **Adjacent** (menu, not strokes) |
| A4 | Gesturefy | Firefox extension | Blind-execution stroke gestures, no branching preview | **Unrelated** to the contextual claim |
| A5 | StrokeIt / StrokesPlus (native desktop) | Windows | Not re-checked this pass | **Untested** — see §4 |

### A1 — crxMouse "Super Drag" — verdict: **adjacent, the closest hit**

**VERIFIED** from the vendor's own Chrome Web Store listing
(`https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo`).
The listing advertises direction-to-command mappings that differ by content type:

- On a **link**: `→` open link in a new tab · `←` open link in a new tab (background)
- On **text**: `→` search in a new tab · `←` search in a new tab (background)

A directional drag therefore already means different things depending on whether the user grabbed a link or text. This is the claim-breaking finding.

Additional image-drag and link-down mappings are reported by secondary blog sources (ghacks, trishtech, allthings.how) — **UNVERIFIED**, blog-level only; see §4 item 1.

What A1 is **not**:

- **Single direction only** — one token per gesture. No multi-token sequences, no prefix state. (VERIFIED, same listing.)
- **No page context.** Context is derived from HTML5 drag-and-drop of the object itself, so unselected body text cannot be dragged at all. PRISM's four-context model (page / link / image / selection) is strictly larger. (VERIFIED.)
- **No feedforward.** Handoff §6 VERIFIED that crxMouse shows only a trail plus the *currently matched* command name; the Web Store listing says nothing about displaying available commands during a gesture. (VERIFIED via `docs/pipeline/FINDINGS.md` A1, relaying handoff §6.)
- Its ordinary right-drag **stroke** gestures use a single global vocabulary and are not context-dependent. (VERIFIED.)

### A2 — easyGestures N — verdict: **adjacent (menu, not strokes)**

**VERIFIED** via the addons.mozilla.org listing text and the project repository (`github.com/ngdeleito/easyGestures`). A pie menu opened with the middle mouse button; the user drags onto a slice and releases. The listing states it "has contextual menus for links, images, text selection and text boxes" — so the command set is context-dependent, and because it is a pie menu **all options are visible before the user commits**. There is no stroke vocabulary and nothing to prune as a stroke advances.

### A3 — Circle Mouse Gestures — verdict: **adjacent (menu, not strokes)**

**VERIFIED** from the repository README (`github.com/emvaized/circle-mouse-gestures`): "Just hold down the right mouse button, highlight one of the actions and release the button." It explicitly recreates the Opera 12 presentation. The README states "Separate gestures for links, images, input fields etc." and that the pie menu lets users "clearly see all available gestures, with no need to remember them all." Single-level radial menu; context-dependent command set, full up-front visibility.
**UNVERIFIED:** whether the display updates live as the pointer moves — the README does not say. See §4 item 2.

### A4 — Gesturefy — verdict: **unrelated to the contextual claim**

Handoff §6 **VERIFIED** a blind execution model: directional letters plus the matched command name, no branching preview. A GitHub issue thread (#200, "Drag gesture support") exists; **UNVERIFIED** whether it ever shipped. See §4 item 3.

### A5 — Native desktop tools — **untested this pass**

No native-desktop tool (StrokeIt, StrokesPlus) was re-checked in this pass. The handoff §6 claim about them stands unretested. See §4 item 4.

### What survives

- **Dead as stated (VERIFIED false):** "no browser extension varies commands by cursor context." A1 falsifies it. This sentence must not appear in the write-up in any form.
- **Still standing (lead assessment):** no browser extension pairs a *multi-token directional stroke vocabulary that swaps by cursor context* with *live branching feedforward that prunes as the stroke advances*. A1 has context but no guidance at all; A2 and A3 have context and full visibility but are single-level radial menus with no stroke vocabulary and therefore nothing to prune.
- **The finding arguably helps (lead assessment).** crxMouse is an existence proof that context-dependent directional commands ship to real users with zero guidance — precisely the unguided-contextual cell that PRISM predicts will fail. The interaction-effect framing gains a real-world referent instead of losing its premise.
- **This outcome was anticipated.** `docs/PLAN.md` §Phase 1 risk 1 states: "if found, reframe the contribution around the feedforward interaction effect and re-baseline within this phase." That is the path taken here. (VERIFIED, quoted via `docs/pipeline/FINDINGS.md`.)

---

## 2. OctoPocus citation

**Question (SRS §2.5 A-9, first half; handoff §7.1):** verify the OctoPocus citation, and establish what its results section already answers.

### 2.1 Citation — **VERIFIED**

> Bau, O. & Mackay, W. E. *OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets.* In Proceedings of the 21st Annual ACM Symposium on User Interface Software and Technology (UIST '08), Monterey, CA, USA, 2008, **pp. 37–46**.

Author affiliation confirmed from the paper's own title block as In|Situ|, INRIA / LRI, Univ. Paris-Sud. (VERIFIED.)

The SRS entry is **incomplete**: it omits the page range and still carries a "to be re-verified" note. Proposed fix in §3.

### 2.2 What the experiments were — **VERIFIED from the paper's text**

- **Experiment 1** — N = **16** (14 men, 2 women), mouse, 15" display. OctoPocus versus a static Help menu on arbitrary, non-mnemonic gestures. 16 gestures/commands taught, performance tested on 8. Three blocks of 24 trials per training condition, counterbalanced, followed by a post-test.
- **Experiment 2** — N = **12** (9 men, 3 women), Wacom tablet, 23" display. OctoPocus versus a **Hierarchical Marking menu** on a **16-item, two-level, four-items-per-level mark set**.

### 2.3 Reported results — **VERIFIED**

| Measure | OctoPocus | Comparison | Statistic |
|---|---|---|---|
| Exp 1 novice-mode input time | 5.7 s | Help menu 5.9 s | F(1,79) = 5.27, p = 0.024 |
| Exp 1 guide access time | 1.1 s | Help menu 1.3 s | F(1,13) = 10.03, p = 0.007 |
| Exp 1 novice-mode error rate | 5% | Help menu 7% | no significant difference |
| Exp 1 overall error (incl. unaided expert-mode trials) | 4% | Help menu 8% | F(1,79) = 7.30, p = 0.008 |
| Exp 1 final expertise error rate | 27% | Help menu 43% | F(1,15) = 7.97, p = 0.012 |
| Guide uptake (share of trials guide was chosen) | 40% | Help menu 32% | F(1,15) = 14.40, p = 0.002 |
| Exp 2 novice-mode input time | 2.6 s | Hierarchical Marking menu (slower) | significant |

Several Exp 1 participants described OctoPocus as "less risky." (VERIFIED.) On the 16-item two-level mark set the paper concludes OctoPocus "incurs no additional learning cost, nor does it result in additional errors," while still improving novice input time. (VERIFIED.)

### 2.4 Is the guidance-vs-dependence question already answered there? — **LARGELY YES**

**VERIFIED.** The paper measures **expert mode (no guide) and novice mode (guide) within the same sessions**, with participants choosing freely per trial, and explicitly sets out to test "whether participants learn commands for which there was no guide at all." Gestures trained with OctoPocus produced significantly **fewer** errors in unaided trials (4% vs 8%) and a lower final-expertise error rate (27% vs 43%). That is evidence of **transfer and learning, not dependence**.

**Consequence for PRISM (lead assessment).** "Does feedforward create dependence on the guide?" is **not an open question** and must not be posed as PRISM's contribution — it would fail the handoff §7 filter that already eliminated 9 of 25 prior candidates. PRISM's question is the *enabling* one: whether a **contextual** vocabulary is usable at all without a guide. That is a different question and is not answered by this paper.

### 2.5 What OctoPocus does not cover — **VERIFIED; this is PRISM's gap**

- It assumes **one fixed command set**. Nothing in the paper varies the vocabulary by context, mode, or target.
- Its stated future work is a **hierarchical** OctoPocus — "combine different instances of OctoPocus to create different types of gestures and thus invoke commands within a hierarchy." Hierarchy is not context-dependence: the branch is chosen by the user's own previous stroke, not by what sits under the cursor.
- Its feedforward is **approximate by the authors' own admission**: "Our algorithm for completing the user's gesture with the template is not always optimal, since early parts of the gesture may introduce error." This supports handoff §5's claim that a direction trie yields **exact** branching where template completion cannot. (Handoff §5 relayed via `docs/pipeline/FINDINGS.md`.)
- Experiment 2 already covers a 16-command, two-level mark set, so **PRISM cannot claim novelty from vocabulary size or from two-token strokes.** The context dimension is the only novel axis.

### 2.6 Grounding fact worth one line in the write-up — **VERIFIED**

OctoPocus reveals its novice-mode display after a **250 ms** delay. PRISM's SRS FR-10 dwell threshold of 250 ms is therefore a match to published precedent rather than an arbitrary pick.

---

## 3. Impact on framing

This memo proposes amendments; **it edits nothing**. `PRISM-HANDOFF.md`, `docs/SRS.md`, `docs/VRM.md` and `docs/PLAN.md` are untouched by this task. All edits below require the lead's action.

### 3.1 `PRISM-HANDOFF.md` §3 — framing

**No amendment required to the interaction-effect framing itself.** Per the lead assessment in `docs/pipeline/FINDINGS.md`, handoff §3's interaction-effect framing survives intact and gains a real-world referent in crxMouse (an unguided contextual system shipping to real users — exactly the cell PRISM predicts fails).

**One amendment is required wherever it appears.** Any sentence asserting, in §3 or elsewhere, that *"no browser extension varies commands by cursor context"* is now **VERIFIED false** and must be replaced with the narrowed claim:

> No browser extension pairs a multi-token directional stroke vocabulary that swaps by cursor context with live branching feedforward that prunes as the stroke advances.

**UNVERIFIED / needs the lead:** the exact line numbers carrying that sentence in `PRISM-HANDOFF.md`. This task's scope forbade opening the handoff, so the replacement is specified by content and the lead must locate the occurrences (handoff §3 framing and the §7.2 risk statement are the expected sites).

### 3.2 `docs/SRS.md` — two exact line edits

Both are citation/bookkeeping fixes. **Neither changes any requirement**, consistent with A-9's own wording ("Neither affects the requirements below").

1. **Line 58** (§1.4, reference 3). Currently:
   > `3. Bau, O. & Mackay, W. *OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets.* UIST 2008. (Citation to be re-verified in the ACM DL during Phase 1, per handoff §7.)`

   Replace with the verified form — add the middle initial and page range, drop the now-discharged re-verification note:
   > `3. Bau, O. & Mackay, W. E. *OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets.* UIST 2008, pp. 37–46.`

2. **Line 114** (§2.5, A-9). The assumption is now discharged; the re-verification and prior-art search are both complete. Proposed replacement:
   > `- **A-9.** Discharged in Phase 1 (docs/memos/prior-art.md, 2026-09-19): the OctoPocus citation is verified (UIST 2008, pp. 37–46) and the contextual-vocabulary prior-art search is complete. Contextual command switching was found to exist in shipping extensions; the novelty claim is narrowed to the pairing of contextual multi-token stroke vocabularies with live branching feedforward. Requirements below are unaffected.`

**Lines 59–60** (§1.4, references 4 and 5 — Kurtenbach & Buxton 1993; Wobbrock et al. 2007) were inspected and **need no amendment**: both already carry venue, year and page range, and nothing in `docs/pipeline/FINDINGS.md` contradicts them. Note that they were **not independently re-verified** this pass — A-9 scoped Phase 1 verification to the OctoPocus citation only.

### 3.3 Requirements impact

**None.** No functional or non-functional requirement changes as a result of this memo. FR-10's 250 ms dwell value is unchanged and now carries published precedent (§2.6).

---

## 4. Still open

Not resolved by `docs/pipeline/FINDINGS.md` and therefore not claimed anywhere above:

1. Whether crxMouse's **image-drag mappings** exist as the blogs describe (drag image down = save image; link-down = copy link text). The vendor listing shows link and text mappings only.
2. Whether **Circle Mouse Gestures** updates its pie display **live** during the drag. If it does, it moves closer to feedforward — though still without a multi-token stroke vocabulary to prune.
3. Whether **Gesturefy** ever shipped drag-gesture support (issue #200).
4. **Native-desktop tools** (StrokeIt, StrokesPlus) were not re-checked this pass; handoff §6's claim about them stands unretested.
5. The exact `PRISM-HANDOFF.md` line numbers carrying the now-false "no browser extension varies commands by cursor context" claim (§3.1 above).

Items 1–3 would each narrow or strengthen a verdict in §1 but none can overturn the headline finding, since A1's link/text mappings are already VERIFIED. Item 4 is the only one that could surface a genuinely undercutting system and should be scheduled before the write-up.
