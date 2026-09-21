# 3. Limitations

**Why this section is long, and why it comes before the results.** Every limitation below is already
documented, measured and dated inside this project. Stating them plainly costs nothing that a reviewer would
not find anyway, and several of them bound what the results can be claimed to mean. Numbers are quoted from
the verification records and carry their source; none is rounded or estimated. UK spelling throughout.

---

## 3.1 The 10–34 px dead band

The trigger has two thresholds that do not meet. The native context menu is suppressed once the pointer has
moved more than **10 px** with the secondary button held (FR-01, FR-02), but a direction token is not emitted
until displacement exceeds **34 px** (FR-04). A press that travels between those two figures therefore
**suppresses the user's context menu and cannot produce a command**: the user loses the menu and gains
nothing, silently.

This is measured, not hypothesised. Pooling **every** press the engine logged across the two Phase 2 operator
sessions (`docs/pipeline/ENGINE-CHECK-P2.md`, "The dead band"; `docs/pipeline/VERIFICATION-P2.md` §5):

| Press distance at the context-menu decision | Count (of 32) |
|---|---|
| under 10 px — menu kept | 12 |
| **10–30 px — menu suppressed, no gesture possible** | **9** |
| over 30 px — a real gesture | 11 |

Row labels are reproduced verbatim from the source record, which describes the same nine presses in prose as
falling "between 10 px and 34 px"; the two descriptions agree in fact, because the nine hazard-band distances
observed were **10.7, 11.3, 11.3, 11.6, 15.3, 18.7, 21.1, 22.1, 23.4 px** — the largest well short of 30.
**None of the nine could ever have produced a command**, because every one died below the 34 px token
threshold.

**9 of 32 is 28 %, and 28 % is not an incidence rate.** Those 32 presses were **deliberate test gestures
performed by an operator exercising the engine**, not natural clicking by a user going about a task. Nothing
here licenses a claim about how often real users land in the band. What the figure *does* establish is
narrower and still worth stating: the band is easy to land in, its failure mode is silent, and two
independent operator sessions hit it repeatedly **without trying to**.

**It is still unresolved.** A-1 makes the thresholds tunable **by the pilot and by nothing else**, and the
pilot has not run (`docs/pipeline/VERIFICATION-P4.md` §8.2, item 3). The options recorded for that decision —
raise the arm gate towards the token threshold, require a token before suppressing rather than mere distance,
or restore the menu on a release that produced no token — are listed but deliberately not pre-judged
(`docs/pipeline/ENGINE-CHECK-P2.md`). One consequence is recorded in the design history: suppressing the menu
once the guide has bloomed was **rejected** precisely because it would widen this band into "any press held a
quarter-second also loses its menu" (SRS §3.3 note, 2026-09-19).

---

## 3.2 The trigger pilot is n = 1, one machine, and 2 of 6 cells

Right-drag was chosen as the trigger on the strength of `docs/pipeline/PILOT-RESULTS.md`. That record is
candid about its own scope and this report repeats it rather than quietly inheriting the conclusion.

- **2 of 6 planned cells were run.** Right-drag was piloted on a mouse and on a trackpad; **alt-drag and
  long-press-then-drag were not piloted on either device.** Right-drag was therefore never compared against
  its alternatives by measurement, so rejecting them rests on grounds other than data.
- **One person, one machine.** Both blocks were **10 trials** run by the same person on Windows 11 / Chrome
  on one set of hardware. The risk the pilot retires — "right-drag is a mouse idiom, and this is a trackpad
  project" — is retired **for Windows 11 / Chrome on this hardware only**.
- **The two blocks are not independent.** Block 2 (trackpad) followed block 1 (mouse) on the same warmed-up
  person, so the two must not be read as a matched comparison of novice performance. The record says so
  explicitly: the flat trackpad profile (~270 ms throughout) against the steeply falling mouse block is
  consistent with the learning effect having been spent in block 1, not with a device advantage.
- **A within-block learning effect is visible in 10 trials.** Press-to-arm falls from 313 / 287 / 315 ms in
  trials 1–3 to 93 / 152 / 96 ms in trials 8–10. The **256 ms** median for the mouse block is therefore
  inflated by early trials and is **not** a steady-state figure.
- **No comfort notes were collected** — the operator declined to write them, and the record refuses to
  substitute impressions for them.
- **A measurement gap remains open.** The pilot harness counts *accidental* context menus (a menu that
  appeared when it should have been suppressed); it does **not** count the inverse — a deliberate right-click
  whose menu was **wrongly suppressed** because the pointer drifted past 10 px during the press. Trackpad
  trial 6 armed in **7 ms**, which is not a plausible press-then-move and means the pointer had already
  travelled ≥ 10 px as the button registered. Drift-at-press is real on this hardware, and FR-02 —
  "real right-clicks must survive" — is exactly the requirement at risk.

**The study's input device is still undecided.** Mouse versus trackpad was not settled by the pilot, and the
protocol is explicitly "not frozen" until it is (protocol §11 Q1; `docs/pipeline/VERIFICATION-P4.md` §8.2,
item 4).

---

## 3.3 NFR-08 is not met: 0 of 12 browser/OS/device combinations

NFR-08 requires a **21-item acceptance checklist (FR-01…FR-20 and FR-24)** to pass in **3 browsers × 2
operating systems × 2 input devices = 12 combinations = 252 checks**, with a check that was not executed
recorded "not run" and never "pass" (`docs/pipeline/COMPATIBILITY-P4.md` §3).

**Executed: 0. Passing: 0.** The breakdown, as recorded:

| Status | Cells | Why |
|---|---|---|
| Awaiting an operator on an installed browser | **4** | Chrome 153 and Edge 153 on Windows 11, mouse and trackpad |
| Needs a browser installed first | **2** | Firefox on Windows 11, mouse and trackpad — no Firefox on this machine |
| **Blocked for want of macOS** | **6** | Chrome, Firefox and Edge on macOS, mouse and trackpad. **There is no Mac, no VM and no remote Mac in this project.** |

Two further honesty points from the same record:

- **The real-browser evidence that does exist is not partial credit.** Two operator runs in Chrome 153 /
  Windows 11 closed FR-01, FR-02 and FR-03 — real human browser evidence, not discounted — but against
  NFR-08 that is **3 of 21 checks, in 1 of 12 combinations, on `tools/engine-check/index.html` rather than
  the testbed**. It makes no cell pass (`docs/pipeline/COMPATIBILITY-P4.md` §3.4).
- **Safari is structurally absent.** A literal 3 × 2 grid needs three browsers present on both operating
  systems, which forces Chrome / Firefox / Edge and loses Safari — the browser most macOS users would
  actually use (§3.2 of the same record).

**Consequence for this report.** The honest entry is **not met**, not "narrowed to Windows"
(`docs/pipeline/VERIFICATION-P4.md` §6). Every generalisation made anywhere in this report is therefore
narrowed to the configuration actually tested, and the configuration must be named with the result.
`[TODO: needs study data]`

---

## 3.4 NFR-01 and NFR-02 were measured in a harness, not in a browser

Both latency requirements pass, and both passes are bounded in the same way
(`docs/pipeline/VERIFICATION-P4.md` §3, Appendix C):

| Requirement | Budget | Measured | What was measured |
|---|---|---|---|
| **NFR-01** guide update | 95th percentile ≤ 50 ms | **p95 = 0.033 ms** over 100 emissions (min 0.003, p50 0.007, p99 0.062, max 0.341, mean 0.014; 0 over budget) | the real pruner and renderer, driven 100 times |
| **NFR-02** execution | all ≤ 100 ms; mean per event ≤ 8 ms | **50/50 executions inside 100 ms, max 0.214 ms**; per-event mean **0.003 ms** over 1 300 events | the real trigger controller, tokenizer, trie and engine, 50 scripted gestures |

**These ran in Node with a DOM shim. They are JavaScript cost only: browser layout, style recalculation,
paint and the compositor are all excluded.** The numbers show that this project's code is not the
bottleneck; they are **not end-to-end latency and must never be quoted as such**. A real-browser measurement
of both is outstanding and is part of what NFR-08 would deliver. `[TODO: needs study data]`

---

## 3.5 The extension demonstrator cannot act on privileged pages

The post-study extension demonstrator cannot operate on **`chrome://` URLs, the Chrome Web Store, or the new
tab page** (**A-10**). This is a stated restriction applying to all Chrome extensions, not a defect in this
implementation, and it is declared here rather than left for a reviewer to raise. FR-21's verification runs
on ordinary live pages. The practical reading is that a user's first encounter with the extension — a new tab
— is exactly where it does nothing.

---

## 3.6 Guide discoverability: fixed in the requirement, untested in people

**What happened.** The guide's dwell watcher was originally armed only once the engine reported the FR-01
arm, and arming requires more than **10 px** of movement with the button held. So the guide required
*press → move past 10 px → then hold still 250 ms*. **Press and wait showed nothing.** The implementation
matched FR-01 and FR-10 exactly; the problem was not a defect but a discoverability trap
(`docs/pipeline/AUDIT-P4.md`, lead finding 2026-09-19).

**Why it mattered to the study, not just to the interface.** "Press and wait for help" is the natural
instinct — it is what the operator did, and they had built the system. A participant with that instinct in
condition B or D would dwell, see nothing, conclude there is no help, and proceed unguided. They would then
be **functionally in the unguided condition while counted in the guided one**, attenuating precisely the
interaction effect the study exists to measure. A quiet misclassification of that kind is worse than a
visible failure, because the data looks clean.

**What was changed.** FR-10 was amended (2026-09-19, student-approved): the dwell now runs from the
secondary-button press onward, **whether or not capture has armed**, so a held press blooms the guide.
**FR-02 was deliberately left untouched** — a release with ≤ 10 px of movement still opens the native context
menu even if the guide bloomed during the hold. Guide and menu are separated by duration, not by suppression
(`docs/pipeline/DECISIONS.md`, Phase 4, Approved 1).

**What is still not known — and this is the limitation.** Whether **naive users discover the guide at all**
is untested. The fix was designed and built in response to one expert user's failure to find it; no
participant has ever met either version. Three facts bound the claim:

1. FR-10, FR-11 and FR-12 are recorded **AWAITING OPERATOR** in the Phase 4 verification run, because at the
   time of writing every piece of evidence for them was a DOM shim under Node
   (`docs/pipeline/VERIFICATION-P4.md` §0, §8.2).
2. A later single-operator session did exercise bloom and pruning in a real browser (§3.8), but the
   **press-and-hold bloom specifically remains unconfirmed by an operator** — built, unit-tested and
   exercised end-to-end in the integration harness, not yet reported as tried by hand
   (`docs/pipeline/VERIFICATION-P4.md`, operator-sessions appendix).
3. The pilot guide carries the instruction to **watch whether piloters discover the guide unprompted in B and
   D, and to record how, without prompting them before first contact** — because the question is whether it
   is discoverable, not whether it works once known (`docs/pipeline/AUDIT-P4.md`). The pilot has not run.
   `[TODO: needs study data]`

The remaining option that was **recorded but not built** — show the guide immediately and fade it after about
a second — is kept as a fallback if press-and-hold proves insufficient; it was set aside because it discards
the "help exactly when you hesitate" property that motivated dwell-triggering in the first place
(`docs/pipeline/DECISIONS.md`, Phase 4).

---

## 3.7 Limits of the contribution itself

**Scope note.** Under this task's working rules `PRISM-HANDOFF.md` was not opened. The three limits below are
the ones the handoff's own §11 names; they are restated here from the evidence held in this repository, and
the student should check the wording against handoff §11 before submission.
`[TODO: verify against PRISM-HANDOFF.md §11]`

**1. The gap is narrow, and it got narrower during the project.** The Phase 1 prior-art search found that
**context-dependent directional commands already ship**: crxMouse's "Super Drag" maps the same drag direction
to different commands depending on whether the grabbed object is a link or text
(`docs/memos/prior-art.md` §1, `docs/pipeline/FINDINGS.md` A1). Any sentence claiming that *no browser
extension varies commands by cursor context* is **verified false** and was withdrawn. What survives is a
pairing, and only a pairing:

> No browser extension pairs a multi-token directional stroke vocabulary that swaps by cursor context with
> live branching feedforward that prunes as the stroke advances.

That is a real gap but a thin one, and the honest framing is that crxMouse is an **existence proof** of the
unguided-contextual cell this study predicts will fail — which supplies a real-world referent, not a
vindication.

**2. Lineage, not mechanism.** The guidance idea is OctoPocus's [3], down to the **250 ms** onset delay
(`docs/memos/prior-art.md` §2.6). OctoPocus already covers a **16-command, two-level mark set** in its second
experiment, so this project **cannot claim novelty from vocabulary size or from two-token strokes**; the
context dimension is the only novel axis (`docs/memos/prior-art.md` §2.5). Nor is the learning question open:
OctoPocus measured guided and unguided modes within the same sessions and found **transfer, not dependence**,
so "does feedforward create dependence?" is not this project's contribution and must not be posed as one. The
direction trie yields *exact* branching where template completion is approximate by its authors' own
admission — a better fit for the same idea, which is a lineage claim rather than a new recognition mechanism.

**3. The vocabulary is self-created.** The 16 commands of SRS §3.2 were designed by the author as a
controlled study vocabulary (SRS §2.4 constraint 4); they were **not elicited from users**, and no
measurement in this project establishes that the specific stroke-to-command assignments are natural, guessable
or representative of what a browser's command set should be. Results therefore speak to this vocabulary in
this testbed, not to contextual gesture vocabularies in general. One concrete symptom is already on record:
the near-identical names `copy`, `copy-link` and `copy-image` across three contexts load exactly the recall
that the study attributes to guidance (§3.8).

---

## 3.8 What was not verified

### The three operator sessions are a system check, not data

Three full 24-trial logged blocks exist, run by **one person — the author — throughout**, in conditions
**C, D and D**. They are labelled in their own record as **not evidence for the hypothesis**: one participant,
repeated exposure, **learning fully confounded with both condition and order**
(`docs/pipeline/VERIFICATION-P4.md`, operator-sessions appendix, appended by the lead 2026-09-19). No
accuracy, timing or workload figure from those sessions is reported as a result anywhere in this report, and
none should be.

What they legitimately close is mechanical: **all 16 vocabulary cells have now been executed by a human** —
including `close-tab` (page D, R) and `copy` (selection L), both of which were *abandoned* in the unguided
session and completed once the guide existed — the guide blooms and prunes in a real browser, the RTLX form
stores, and the FR-24 return-to-origin cancel was exercised by hand.

They also produced a **correction worth recording**, because this project has already had to withdraw one
overstated finding. The lead initially flagged three `copy` / `copy-link` / `copy-image` confusions across
sessions 1 and 2 as evidence of a naming defect. Session 3 produced **zero** such errors, which is consistent
with a recall artifact that dissolves with familiarity rather than an inherent defect; the earlier framing
overstated it. It remains worth **measuring** — participants get one session and never reach session-3
familiarity — but the pilot's probe should be neutral rather than expecting the error.

### The accessibility audit is a source checker, not axe-core

The audit tool has **no layout engine, no accessibility tree, no renderer and no screen reader**; installing
axe-core is forbidden by the project's zero-dependency rule. After remediation it reports **302 PASS · 25
WARN · 0 FAIL** over 120 contrast pairs and 86 focusable controls, with **18 of 18 experimenter controls**
natively focusable and matched by an authored, measured focus ring
(`docs/pipeline/AUDIT-P4.md` §1; `docs/pipeline/VERIFICATION-P4.md` §4.1). That is a mechanical result, and
these WCAG 2.2 AA criteria are **outside what it can decide** (`docs/pipeline/AUDIT-P4.md` §3.1):

- **1.4.10 Reflow at 400 % zoom** — needs a rendering engine; only the declared 375 px and 1440 px rules were
  evaluated.
- **1.4.12 Text spacing** — needs a renderer to apply a user stylesheet and detect clipping.
- **2.4.3 Focus order *sense*** — DOM order is proven; whether the order is *meaningful* is a human judgement.
- **2.4.7 / 2.4.11 Focus appearance and obscuring** — whether the fixed banner or the docked panel covers a
  focused control at some scroll position is a rendered question.
- **2.5.8 Target size, rendered** — only *declared* geometry was read; five controls (a 20 × 20 px consent
  checkbox and four 18 × 18 px condition radios, the latter at exactly 24 px between centres) are
  **unresolved** until measured in a browser.
- **1.4.11 for UA-drawn widgets** — the checkbox tick, radio dot and slider thumb are painted by the browser.
- **Forced colours / high contrast**, and **motion (2.2.2, 2.3.1)** — rendered checks.
- **1.4.3 over images** — a guide plate or arm over arbitrary pixels; only declared SVG fills were measured.
  One is known and reported as a WARN: a guide arm in `#1a4fd6` over the same blue in Figure 3 computes to
  **1.00:1** — literally invisible.
- **Screen-reader output** — nothing in this repository can produce it; roles and names here are derived from
  source, not from an accessibility tree.
- **2.5.7 Dragging movements** — **the technique under study.** The right-drag has no keyboard or single-tap
  alternative. NFR-06 scopes it out in its own wording, and the native context menu (FR-02) still offers the
  same commands — but **the study task itself cannot be performed without a pointing device**, which is a
  recruiting and eligibility fact rather than a defect the testbed can fix.

A roughly 30-minute human pass (tab the page from load to export, repeat at 400 % zoom and in Windows
high-contrast, measure the five controls in a browser, run one block with NVDA) is specified and has **not
been performed**.

### No pilot has run, and the study-readiness gate says so

The Phase 4 verification run asked whether Phase 5 could begin and answered: **"No. Phase 5 may not begin."**
**15 of the 24 Must-priority requirement rows are not closed**, one of them — NFR-08 — **not merely
unverified but not met** (`docs/pipeline/VERIFICATION-P4.md` §8.2). The pilot (`PILOT-GUIDE.md`, 3–4 people)
is the single action that would convert the largest number of open rows and settle the dead band, the input
device, the credibility of the simulated commands and the `copy` naming question. **It has not been run.**

Everything downstream of that sentence — results, effect sizes, interpretation, and any claim about whether
feedforward enables contextual vocabularies — is therefore outstanding. `[TODO: needs study data]`
