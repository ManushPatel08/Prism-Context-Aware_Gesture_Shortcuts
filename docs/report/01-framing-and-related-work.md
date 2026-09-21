# PRISM — Introduction, Framing and Related Work

**Draft, Phase 6 (write-up groundwork) · 2026-09-20**

> **Status note for the author.** This is a structural draft to be rewritten in your own voice. The argument,
> the citations and the prior-art position are the parts that are meant to be correct; the prose is not.
>
> **No study has run.** Nothing in this document reports a result, and nothing in it may be edited into
> reporting one. Every place where a finding will eventually go is marked `[TODO: needs study data]`.
>
> **Citations.** Every reference below is drawn from `docs/SRS.md` §1.4 or verified in
> `docs/memos/prior-art.md`. Where the argument would be helped by a source this project has not verified,
> the text says `[CITATION NEEDED — not verified in this project]` rather than supplying one. Spelling is US
> throughout.

---

## 1. Introduction

### 1.1 The problem

A mouse gesture is a stroke: press a button, drag a short path, release, and a command runs. The appeal is
that the stroke is fast and the hand never leaves the pointing device. The cost is that the stroke is
invisible — nothing on screen says what strokes exist or what they will do.

A *contextual* gesture vocabulary makes that cost sharply worse, and deliberately so. In PRISM the meaning of
a stroke is resolved from what sits under the cursor at the moment the stroke begins. The same downward drag
means *scroll to bottom* on ordinary page body, *open in background tab* on a link, *save image* on an image,
and *define* on a text selection (SRS §3.2). The context is fixed at stroke start and never changes mid-stroke
(SRS FR-06), and each context has its own independent mapping (SRS FR-07). One physical movement, four
meanings, chosen by a piece of state the user must have noticed and must still hold while drawing.

This is what buys the vocabulary its size. Four directions across four contexts reach sixteen distinct
commands (SRS FR-08) out of a stroke set small enough to be drawn reliably: fourteen of the sixteen are a
single directional token, and only two — *close tab* and *new tab* in the page context — need a second token.
A non-contextual vocabulary covering sixteen commands from the same four directions is not possible; it would
need longer strokes, more directions, or both, and each of those degrades recognition and recall.

The same arithmetic is why the vocabulary cannot be used from memory. The user must hold sixteen
stroke-to-command bindings, and must hold them *indexed by context* — not "what does down do" but "what does
down do **here**". Worse, the index is a judgment the system makes, not one the user states: a linked image,
or selected text inside a link, belongs to exactly one context under a precedence rule (selection > image >
link > page; SRS §2.5 A-7, FR-06) that the user has no particular reason to know. So even a user with perfect
recall of all sixteen bindings can be wrong about which four of them are live, and will find out only after
the command has run. Recall load and ambiguity about the active context compound, and they compound at exactly
the moment the stroke is committed.

### 1.2 The response

PRISM's response is live feedforward: from the moment the guide appears, it displays *every command still
reachable from the stroke drawn so far, in the resolved context*, with the remaining path to each (SRS FR-11),
and it prunes that set on every token emitted (SRS FR-12). Because matching is a per-context direction trie
rather than a whole-stroke template match, the reachable set is not estimated — it is read off the current
trie node exactly. The guide appears on a 250 ms dwell (SRS FR-10) and can be switched off entirely while
recognition continues to work (SRS FR-13), which is what makes the unguided study conditions possible.

### 1.3 Contribution

The contribution claimed here is empirical, not a system claim: a 2 × 2 within-subjects test of
{fixed, contextual} vocabulary × {guide absent, guide present}, run on a purpose-built testbed implementing
the sixteen-command vocabulary above. The prediction under test is stated in §2 and is an interaction, not a
main effect.

`[TODO: needs study data]` — the one-paragraph statement of what was found, and whether the predicted
interaction was observed, goes here once the study has run.

---

## 2. Framing: feedforward as the enabling mechanism

This section states the claim precisely, because a weaker and more natural-sounding version of it is available
and is wrong. Naming the weak version is not throat-clearing; the distinction between the two is the reason
the study has four cells instead of two.

### 2.1 The weak framing, and why it is rejected

**Weak framing (rejected):** *feedforward guidance helps people learn gesture-based commands.*

Two objections, either of which is fatal.

First, it is circular as a research question. Showing a person the available commands, and then measuring
whether they know the available commands, tests very little. The interesting form of the question — whether
guidance produces *dependence* on the guide rather than learning — is the one that would rescue it, and that
question is **already answered in the literature**. Bau and Mackay's OctoPocus measured expert mode (no guide)
and novice mode (guide) within the same sessions, with participants free to choose per trial, and explicitly
set out to test whether participants learn commands for which no guide was given [3]. Gestures trained with
OctoPocus produced *fewer* errors in unaided trials than the comparison condition, and a lower final-expertise
error rate. That is evidence of transfer, not dependence. Posing it again as PRISM's contribution would be
re-running a settled question.

Second, the weak framing predicts a **main effect of guidance** — guidance helps, everywhere, more or less
uniformly. That prediction is uninteresting because it is close to certainly true and already demonstrated,
and it is also the wrong shape for what PRISM is actually arguing.

### 2.2 The framing used

**Strong framing (used):** *feedforward guidance is what makes context-dependent vocabularies possible at
all.* It is not a training wheel bolted onto a vocabulary that would otherwise work; it is the enabling
mechanism, without which the vocabulary is not usable in the first place.

The difference is testable, and testing it is the reason for the 2 × 2. A fixed vocabulary is memorizable:
one stroke, one meaning, everywhere. Guidance should help a user of a fixed vocabulary somewhat, and then
matter less as they learn it. A contextual vocabulary is not memorizable in the same way, for the reasons in
§1.1 — the binding set changes underfoot and the user cannot reliably tell which set is active. Guidance there
is not an accelerator but a precondition: it is what tells the user which vocabulary they are currently in,
before they commit.

**The prediction is therefore an interaction effect, not a main effect.** The cost of removing the guide is
expected to be *much larger* in the contextual condition than in the fixed condition. Stated as cells: the
fixed/guided, fixed/unguided and contextual/guided cells are all expected to be workable, and the
**contextual/unguided** cell is the one predicted to fail. A main effect of guidance, uniform across
vocabulary type, would *not* support this claim — it would support the weak framing instead, and the report
must say so rather than reading any significant guidance effect as a win.

This also fixes what counts as disconfirmation, which is worth stating before any data exists:

- Interaction significant, driven by a disproportionate collapse of the contextual/unguided cell → the claim
  is supported.
- Main effect of guidance with no interaction → the claim is **not** supported; feedforward is a helper, as
  the weak framing says.
- No effect of vocabulary type → the contextual vocabulary was not actually harder, and the premise of the
  study fails.

`[TODO: needs study data]` — which of these obtained.

One design consequence is worth recording here, because it is downstream of this framing rather than of
convenience. The log distinguishes *which* dwell raised the guide: a press-held dwell before the stroke ever
armed, versus a dwell part-way through an active stroke (SRS FR-17). Those mean opposite things about the
user — asking before attempting anything, versus getting stuck mid-stroke — and the
enabling-versus-training-wheel distinction is read off that difference. It is unrecoverable once sessions have
run, which is why it is captured from the first session.

---

## 3. Related work

Three lines of prior work bound this project: dynamic guides (OctoPocus), self-revealing gesture menus
(marking menus), and template-based stroke recognition ($1). Each is summarized only as far as this project
has verified it.

### 3.1 OctoPocus — the direct predecessor

OctoPocus [3] is a dynamic guide for gesture command sets: as the user draws, it displays the possible
completions, which thin and disappear as they cease to be reachable. It is the closest predecessor to PRISM's
guide and the source of one of its parameters — PRISM's 250 ms dwell before the guide appears (SRS FR-10)
matches OctoPocus's own 250 ms novice-mode reveal delay, which makes it a match to published precedent rather
than an arbitrary pick.

**What its two experiments actually found** (all figures verified from the paper in
`docs/memos/prior-art.md` §2.3):

*Experiment 1* — N = 16 (14 men, 2 women), mouse, 15" display. OctoPocus versus a static Help menu on
arbitrary, non-mnemonic gestures; 16 gestures taught, 8 tested; three blocks of 24 trials per training
condition, counterbalanced, then a post-test.

| Measure | OctoPocus | Comparison | Statistic |
|---|---|---|---|
| Novice-mode input time | 5.7 s | Help menu 5.9 s | F(1,79) = 5.27, p = 0.024 |
| Guide access time | 1.1 s | Help menu 1.3 s | F(1,13) = 10.03, p = 0.007 |
| Novice-mode error rate | 5% | Help menu 7% | no significant difference |
| Overall error (incl. unaided expert-mode trials) | 4% | Help menu 8% | F(1,79) = 7.30, p = 0.008 |
| Final expertise error rate | 27% | Help menu 43% | F(1,15) = 7.97, p = 0.012 |
| Guide uptake (share of trials guide chosen) | 40% | Help menu 32% | F(1,15) = 14.40, p = 0.002 |

Several Experiment 1 participants described OctoPocus as "less risky."

*Experiment 2* — N = 12 (9 men, 3 women), Wacom tablet, 23" display. OctoPocus versus a Hierarchical Marking
menu on a 16-item, two-level, four-items-per-level mark set. OctoPocus's novice-mode input time was 2.6 s,
significantly faster than the marking menu. On that mark set the paper concludes OctoPocus "incurs no
additional learning cost, nor does it result in additional errors," while still improving novice input time.

**What it does not cover, and this is where PRISM's gap is.** OctoPocus assumes **one fixed command set**.
Nothing in either experiment varies the vocabulary by context, mode, or target. Its stated future work is a
*hierarchical* OctoPocus — combining instances to invoke commands within a hierarchy — and hierarchy is not
context-dependence: in a hierarchy the branch is chosen by the user's own previous stroke, whereas in PRISM
the branch is chosen by what sits under the cursor before the user has drawn anything. The user authors the
hierarchy; the user does not author the context.

Two further consequences for what PRISM may claim. Experiment 2 already covers a 16-command, two-level mark
set, so **PRISM cannot claim novelty from vocabulary size or from two-token strokes** — the context dimension
is the only novel axis. And, per §2.1, the learning-versus-dependence question is answered there and is not
available as a contribution.

### 3.2 Marking menus — re-measurement, never discovery

Marking menus [4] are the canonical self-revealing gesture technique: hesitate and a radial menu appears; draw
the mark directly and the same selection happens without it. The novice and expert paths select from **one and
the same command set**, and the menu is a rehearsal of the mark the expert would have drawn unaided.
Hierarchic marking menus extend this by depth, so a two-level, four-items-per-level menu addresses sixteen
commands — the configuration OctoPocus's Experiment 2 used as its comparison [3].

The structural point for this report is that the menu **re-measures what the user is already in; it never
discovers which vocabulary is active**. There is exactly one vocabulary, known in advance, and revealing it is
a matter of displaying a fixed structure. Depth is the only axis along which the displayed set changes, and
the user chose that depth themselves, with the previous segment of their own mark. Nothing about a marking
menu tells a user *which set of bindings is currently live*, because that question does not arise: the answer
is always "the same one." PRISM's guide has to answer precisely that question, and has to answer it before the
user commits.

> Note on scope: the specific empirical limits reported in [4] are not restated here. `docs/memos/prior-art.md`
> §3.2 records that references [4] and [5] carry correct venue, year and page range but were **not**
> independently re-verified in this project's Phase 1 verification pass, which was scoped to the OctoPocus
> citation only. Any numeric claim from the marking-menu literature added during rewriting needs the paper in
> hand: `[CITATION NEEDED — not verified in this project]`.

### 3.3 $1 and why template matching cannot drive live guidance

The $1 recognizer [5] is the standard lightweight stroke recognizer for prototypes: it matches a drawn stroke
against stored templates by resampling the stroke to a fixed number of points, rotating it by its indicative
angle, and scaling and translating it before comparison.

Every one of those steps requires the **complete** stroke. Resampling needs the whole path to know its length;
the indicative angle needs the finished stroke's start and centroid; scale and translation need its bounding
box. A partial stroke does not have those quantities, and a partial stroke's values for them are not the
finished stroke's. A recognizer that cannot say anything until the button is released cannot drive a guide
that must be correct *while the stroke is still being drawn*. This is recorded in SRS §2.4 constraint 1 as a
fixed design decision, not an open trade: PRISM matches four-symbol direction sequences in a per-context trie,
where the set of reachable commands at any moment is just the set of leaves below the current node — exact, by
construction, at every prefix.

The contrast with OctoPocus is worth being precise about, since OctoPocus does display live guidance over
template-matched gestures. It does so approximately, and says so: its authors note that "our algorithm for
completing the user's gesture with the template is not always optimal, since early parts of the gesture may
introduce error" (verified in `docs/memos/prior-art.md` §2.5). A direction trie yields exact branching where
template completion yields an estimate. This is a claim about the *guidance* being exact, not a claim that
trie matching recognizes better, recognizes more, or is more expressive than template matching — it is
strictly less expressive, since it admits only strokes that decompose into direction tokens.

---

## 4. The prior-art position, stated honestly

A prior-art search was run in Phase 1 and is recorded in full in `docs/memos/prior-art.md`. It partly
**falsified** the project's original novelty claim, and this report states that plainly rather than around it.

### 4.1 The claim that died

The original claim was that **no browser extension varies commands by cursor context**. That claim is
**false** and must not appear in this report in any form.

The crxMouse extension's "Super Drag" feature maps the same drag direction to different commands depending on
what was grabbed — on a link, `→` opens the link in a new tab and `←` opens it in a background tab; on text,
`→` searches in a new tab and `←` searches in a background tab. This is verified from the vendor's own Chrome
Web Store listing [6]. A directional drag in a shipping browser extension therefore already means different
things depending on context. Two further extensions — easyGestures N [7] and Circle Mouse Gestures [8] — also
vary their command set by target type, presenting it as a radial pie menu rather than a stroke vocabulary.

### 4.2 The claim that survives

What the search did not find, and what PRISM therefore claims:

> **No browser extension pairs a multi-token directional stroke vocabulary that swaps by cursor context with
> live branching feedforward that prunes as the stroke advances.**

Each adjacent system misses on a different axis, and the axes are independent:

| System | Contextual? | Stroke vocabulary? | Live pruning feedforward? |
|---|---|---|---|
| crxMouse "Super Drag" [6] | Yes — link vs. text | Single direction only; no prefix state | None |
| easyGestures N [7] | Yes — links, images, selections, text boxes | No — pie menu | Full up-front visibility; nothing to prune |
| Circle Mouse Gestures [8] | Yes — links, images, input fields | No — single-level pie menu | Full up-front visibility; live update unverified |
| OctoPocus [3] | No — one fixed set | Yes | Yes, but approximate (template completion) |
| PRISM | Yes — four contexts | Yes — multi-token, per-context tries | Yes, exact |

Two qualifications belong in the report rather than in a footnote. crxMouse's contexts derive from HTML5
drag-and-drop of the object itself, so unselected body text cannot be dragged at all; PRISM's four-context
model is strictly larger, but that is a difference of coverage, not of kind. And crxMouse's ordinary
right-drag **stroke** gestures use a single global vocabulary and are not context-dependent — it is only the
drag feature that is contextual.

Native-desktop gesture tools (StrokeIt, StrokesPlus) were **not** re-checked in the Phase 1 pass
(`docs/memos/prior-art.md` §4, item 4). They are the one remaining place a genuinely undercutting system could
surface, and the report should not claim they have been cleared.

### 4.3 Why the falsification helps

The narrowed position is stronger than the one it replaced, for a reason specific to this study's prediction.

crxMouse is an **existence proof that context-dependent directional commands ship to real users with no
guidance at all** — the extension shows a stroke trail and the name of the currently matched command, and
nothing about which commands are available (verified, `docs/memos/prior-art.md` §1, A1). That is precisely the
**contextual/unguided** cell of the 2 × 2, deployed in the field. The cell this study predicts will fail is
not a strawman invented for contrast; it is what the closest shipping system actually does.

So the interaction framing gains a real-world referent instead of losing its premise. The question PRISM asks
is not "could someone build a contextual gesture vocabulary" — someone has — but "is the version without
feedforward usable, and is feedforward what makes the difference." `[TODO: needs study data]`

This outcome was anticipated and planned for rather than salvaged after the fact: `docs/PLAN.md` §Phase 1
risk 1 specifies that if prior contextual switching were found, the contribution should be reframed "around
the feedforward interaction effect and re-baseline[d] within this phase," which is what happened.

---

## 5. Limitations of the contribution

These are limitations of the *contribution itself*, distinct from the study's methodological limitations,
which belong with the method section. They are stated here, before any results exist, so that they cannot be
read as retrofitted excuses.

**The gap is narrow.** What survives the prior-art search is a conjunction of three properties — multi-token
stroke vocabulary, context-dependent switching, live pruning feedforward — each of which exists separately in
shipping or published systems. The contribution is the pairing, and the empirical test of whether that pairing
matters. A reader who considers the conjunction obvious once stated would not be wrong; the defense is that
nobody has measured it, not that nobody could have thought of it.

**The theory is lineage, not mechanism.** This work sits downstream of OctoPocus and marking menus and borrows
their vocabulary of novice and expert modes and of self-revelation. It does not propose a cognitive model of
why contextual vocabularies are hard, and it does not derive its prediction from one. The prediction in §2.2
is an engineering argument about recall load and ambiguity of the active context, not a theoretical
derivation, and the report should not dress it as one.

**Mouse gesture extensions have existed for roughly two decades and never went mainstream.** The category long
predates this project — the commonly cited origin is Opera's mouse gestures around 2001
`[CITATION NEEDED — not verified in this project]` — and it has remained a power-user niche throughout. That
is a real prior against the practical significance of any result here: a positive interaction effect would
show that feedforward is what makes contextual vocabularies *usable*, not that contextual gesture vocabularies
are something users want. The report must not let the first conclusion imply the second.

**The contextual vocabulary is partly self-created.** The sixteen-command vocabulary in SRS §3.2 was designed
for this study. Its context boundaries, its precedence rule, and the choice of which commands live in which
context are the author's, and the difficulty of the contextual condition is partly a property of that design
rather than of contextual vocabularies in general. A vocabulary with more mnemonic bindings, or fewer
contexts, would presumably be easier to hold from memory, and the size of any observed interaction is
conditional on this particular vocabulary. There is some external anchoring — the link and selection commands
resemble mappings shipping extensions already use [6] — but it is partial and does not discharge the
objection.

**No retention arc.** The study is single-session by design (SRS §2.4 constraint 6). Nothing here can speak to
whether a contextual vocabulary becomes memorizable with sustained use, which is the strongest available
counter-argument to the enabling claim.

---

## References

Numbering follows `docs/SRS.md` §1.4 where the entry appears there; entries [6]–[8] are the prior-art systems
verified in `docs/memos/prior-art.md` §1.

[3] Bau, O. & Mackay, W. E. *OctoPocus: A Dynamic Guide for Learning Gesture-Based Command Sets.* UIST '08,
Proc. 21st Annual ACM Symposium on User Interface Software and Technology, Monterey, CA, USA, 2008,
pp. 37–46. **(Verified in Phase 1; `docs/memos/prior-art.md` §2.1.)**

[4] Kurtenbach, G. & Buxton, W. *The Limits of Expert Performance Using Hierarchic Marking Menus.*
INTERCHI 1993, pp. 482–487. *(Carried from SRS §1.4; not independently re-verified in this project.)*

[5] Wobbrock, J. O., Wilson, A. D., & Li, Y. *Gestures without Libraries, Toolkits or Training: A $1
Recognizer for User Interface Prototypes.* UIST 2007, pp. 159–168. *(Carried from SRS §1.4; not independently
re-verified in this project.)*

[6] crxMouse Gestures, Chrome Web Store listing.
https://chromewebstore.google.com/detail/crxmouse-mouse-gestures/jlgkpaicikihijadgifklkbpdajbkhjo
(vendor listing; verified 2026-09-19, `docs/memos/prior-art.md` §1, A1.)

[7] easyGestures N, addons.mozilla.org listing and project repository,
https://github.com/ngdeleito/easyGestures (verified 2026-09-19, `docs/memos/prior-art.md` §1, A2.)

[8] Circle Mouse Gestures, project repository, https://github.com/emvaized/circle-mouse-gestures
(verified 2026-09-19, `docs/memos/prior-art.md` §1, A3.)

Also referenced, as project documents rather than as literature: `docs/SRS.md` (requirements, §1.4 references,
§2.4 constraints, §3.2 vocabulary), `docs/memos/prior-art.md` (prior-art verification), `docs/PLAN.md` (phase
plan and risks).

---

## Open items for the rewrite

1. `[TODO: needs study data]` in §1.3, §2.2 and §4.3 — all three need the analysis before they can be written.
2. `[CITATION NEEDED — not verified in this project]` in §5 (Opera mouse gestures, ~2001). Either verify it or
   drop the date and keep the claim qualitative ("for around two decades").
3. `docs/memos/prior-art.md` §4 lists four still-open prior-art items. Item 4 (native-desktop tools: StrokeIt,
   StrokesPlus) is the only one that could undercut §4.2 and should be closed before submission.
4. References [4] and [5] should be checked against the papers before submission; this project verified only
   the OctoPocus citation.
5. This draft was written without opening `PRISM-HANDOFF.md` (standing working rule). Its §2, §3, §5, §6 and
   §11 content reached this draft via `docs/pipeline/CONTEXT.md` and `docs/memos/prior-art.md`, which quote
   and relay them. Cross-check §2 and §5 of this document against handoff §3 and §5 before submission.
