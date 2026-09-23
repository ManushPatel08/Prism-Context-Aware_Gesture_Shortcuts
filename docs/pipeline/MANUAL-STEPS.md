# PRISM — manual steps runbook, everything except the user study

Written 2026-09-22 by the lead, expanded the same day into a step-by-step runbook on request.

**Scope: the work that needs a human at a keyboard, excluding the 3–4 person pilot and the N = 16
study.** Nothing here is dispatchable to a builder — each item needs a real browser, a real-world
fact, or the student's own judgement. **None of it re-opens the Phase 5 gate. Only the pilot does.**

Each step below gives: why it matters · what you need · how to do it · what to record · what counts
as a failure.

---

## 0. Order, and the one step that gets thrown away if you run it early

`A-1` puts threshold tuning in the pilot's hands. If the pilot moves the **10 px** arm gate or the
**34 px** token length, that is a code change, and every check that exercises those distances must be
re-run.

| Step | Time | Closes | Do it now? |
|---|---|---|---|
| **M-1a** Consent contacts (`CONSENT.md`) | ~2 min | **Blocks the pilot itself** | **Yes — first, before anything** |
| **M-1b** Room + 16-slot sign-up table | ~10 min | N = 16 recruiting only | Room yes; **the slot times should wait for the pilot** |
| **M-2** The four citations | ~1 hr | 4 report markers | Blocks nothing — do it while waiting |
| **M-3** "Four strokes" correction | ~5 min | A false headline claim | **Yes** |
| **M-4** Accessibility pass | ~30 min | **NFR-06** | **Yes** |
| **M-5** DevTools network capture | ~5 min | **NFR-07**'s stated procedure | **Yes — same sitting as M-4** |
| **M-6** NFR-08, 6 cells × 21 checks | ~3–4 hrs | **NFR-08** | **No — after the pilot** |
| **M-7** Extension, 22 steps | ~25 min | **FR-21, FR-22, FR-23** | DONE 2026-09-22 — priority since raised to `Should` |

**Why M-6 waits:** three of its 21 checks (FR-01, FR-02, FR-24) are threshold checks, and FR-24's
nine sub-steps are built on the 10 px return and the 34 px token. A dead-band ruling re-runs all six
cells. Running it before the pilot risks throwing away half a day.

---

# M-1 — Consent contact and recruiting room (~10 min)

**Why it matters — and the two halves are not equally urgent.**

- **M-1a, the two `CONSENT.md` contacts, blocks the pilot itself.** `PILOT-GUIDE.md` line 76 puts the
  printed consent text on the setup checklist and states: *"the piloter reads and signs it exactly as
  a real participant would. **Pilot or not, nobody sits down without consent.**"* The pilot gates
  Phase 5, so these two blanks sit in front of everything else in the project. They take two minutes.
- **M-1b, the room and the sign-up table, blocks only the N = 16 recruiting** — which is downstream of
  the pilot anyway. The pilot's 3–4 people are recruited directly, not off the slot sheet.
  **Book the room, but do not build the 16-slot timetable yet:** one of the pilot's jobs is to settle
  session timing against the ~35-minute budget, and slot spacing depends on the answer. A naive
  participant may run far longer, and a timetable built on 35 minutes would have to be rebuilt.

**What you need:** your campus address, the instructor's official contact, a booked room, and the
dates you intend to run.

**How to do it**

1. **Open `docs/protocol/CONSENT.md`, line 48.** Two placeholders sit in the same sentence:
   - `[RESEARCHER CONTACT — campus address, fill before freeze]` → your **campus address**. Use the
     departmental/postal contact, **not a personal email**: the same document promises participants
     that no personal information changes hands, and a personal address in the debrief sentence
     reads badly against that promise.
   - `[INSTRUCTOR CONTACT — fill before freeze]` → the course instructor's **official** contact.
2. **Open `docs/protocol/RECRUITING.md`.** Four `[ROOM]` placeholders, and they are not all the same
   job:
   - **line 50** — inside the spoken announcement script. Fill with the room as you would say it out loud.
   - **line 58** — the sign-up sheet. **Read the next point before filling this one.**
   - **line 141** — the day-before checklist item ("Room booking for tomorrow confirmed").
   - **line 220** — an open question, not a blank to fill. See point 4.
3. **The sign-up sheet has exactly one row.** §2.2 shows a single template row — `S07 · Fri Nov 13,
   10:45 · [ROOM] · ☐`. You need **16 participants plus reserves**, so you must build the table out
   to 16+ rows with real slot codes, real dates and real times. Keep the four columns exactly as
   they are: **Slot code · Day and time · Room · Taken**. **Do not add a name column** — the absence
   of one is a NFR-07 commitment, not an oversight.
4. **Settle the two open questions in §220** before anything is announced:
   - **Who books the room?**
   - **Does the instructor have to approve the §2.1 announcement wording before it is read in a
     lecture?**

**Record it:** the files themselves. No separate record.

**Fails if:** a personal email address ends up in CONSENT.md, or a name column appears on the sheet.

---

# M-2 — The citations (~1 hr with library access)

**Why it matters.** The drafts deliberately refused to supply sources they could not verify, so every
marker is a real gap rather than a formatting artefact. **No model-supplied citations** — that rule
held through drafting and should keep holding.

**Read this first: six marker lines, four actual sources.** Two of the six are not citations to find:

- `docs/report/01-framing-and-related-work.md:13` — the convention note that *explains* the marker. Leave it.
- `docs/report/01-framing-and-related-work.md:370` — the open-items entry *pointing at* the §5 marker.
  Same source as line 315; fixing 315 retires it.

**How to do it — the four real ones**

1. **NASA-TLX / RTLX** — `docs/report/02-method.md:245`.
   You administer the **unweighted RTLX**: 6 scales, **no pairwise weighting step**, four times per
   participant. So you need **two** things: the original instrument (Hart & Staveland, 1988) and a
   source that sanctions dropping the weighting step — because the sentence the marker sits under is
   about the *unweighted* form specifically. Citing only the 1988 paper leaves the claim unsupported
   where it is actually contestable.
2. **SUS** — `docs/report/02-method.md:248`.
   Standard 10-item, one administration at session end. Brooke (1996) is the usual cite. **Check it
   separately for the threshold:** NFR-05 asserts **SUS ≥ 68**, and that number comes from later
   benchmarking work, not from Brooke. If you cite only Brooke for both, a reviewer who knows the
   literature will catch it.
3. **Opera mouse gestures, ~2001** — `docs/report/01-framing-and-related-work.md:315`.
   The draft calls it "the commonly cited origin". Either find something citable for the date, or
   soften the claim to reported/approximate. **Do not let a model supply a version number or a
   month** — this is exactly the kind of detail that gets confabulated.
4. **Marking-menu numeric claims** — `docs/report/01-framing-and-related-work.md:204`. **Conditional.**
   SRS §1.4 refs **[4] Kurtenbach & Buxton, INTERCHI 1993, pp. 482–487** and **[5] Wobbrock, Wilson
   & Li, UIST 2007, pp. 159–168** carry correct venue, year and pages but were **never independently
   re-verified in this project** (Phase 1's verification pass covered the OctoPocus citation only).
   You need the papers in hand **only if you add a numeric claim from them while rewriting**. If your
   rewrite makes no numeric claim, **delete the marker** rather than chase a citation you do not use.

**Record it:** in the report drafts, replacing each marker.

**Fails if:** a citation arrives without the paper in hand.

---

# M-3 — The "four strokes" correction (~5 min)

**Why it matters.** It is the project's headline sentence and it is false. A reviewer who checks it
against the SRS §3.2 vocabulary table finds it in under a minute.

**The correct claim.** It is **six shapes**: `D`, `U`, `L`, `R`, plus the two-token `D,R` and `U,R`.
The **sixteen** comes from the contexts: page 6 + link 4 + image 3 + selection 3 = 16.

**How to do it**

1. **`PRISM-HANDOFF.md:30`** — rewrite the headline sentence. The honest version is about contexts
   doing the work, e.g. *"Six stroke shapes cover sixteen commands, because the same stroke means
   different things in different contexts."* (Lines 649–654 and 746 already record the error; they
   are the correction, leave them.)
2. **`PrismProposal.pdf`** — open it, search for **"four"**, and fix the same sentence wherever it
   appears. This is the copy a reviewer holds.

**Do not touch these three — they are already correct**, and a careless search-and-replace will break them:

| Location | Says | Why it is right |
|---|---|---|
| `PILOT-GUIDE.md:225` | "The four **contexts** and the sixteen commands" | There *are* four contexts |
| `PILOT-GUIDE.md:557, 785` | "**six of sixteen** commands are simulated" | A different count entirely — simulation, not shapes |
| `01-framing-and-related-work.md:36` | sixteen commands cannot come from four **directions** | That is the argument the paper makes, not the error |

**Fails if:** the proposal still says it. That is the copy being marked.

---

# M-4 — Accessibility pass, ~30 min, one sitting (closes NFR-06)

**Why it matters.** `AUDIT-P4.md` §3.1 lists **eleven criteria a static checker provably cannot
judge** — screen-reader output, 400 % reflow, high-contrast, rendered target size. They are
**uncovered, not passed**, and they include the ones most likely to hurt a real participant. NFR-06
currently reads PARTLY MET for exactly this reason.

**What you need:** `npm run serve`, Chrome **and one other browser**, NVDA, ~30 uninterrupted minutes.

**Setup:** run `npm run serve` and open **`http://localhost:8080/src/testbed/index.html`**.
(ES modules will not load over `file://` — the server is not optional. `npm run serve -- 3000` if
8080 is taken.)

**How to do it**

1. **Tab the whole page, once, end to end.** Load → consent gate → condition panel → a trial block →
   RTLX → SUS → Export. Keep your eyes on the focus ring the whole way. Two judgements the checker
   cannot make:
   - **Is the tab order *meaningful*?** DOM order is already proven; whether it makes sense to a
     person is a human call.
   - **Does anything cover the focused control?** The fixed banner sits at **z 30** and the docked
     panel at **z 35**. Scroll to a few different positions and re-check — the failure only appears
     at certain scroll offsets (2.4.7 / 2.4.11).
2. **Repeat at 400 % zoom** (1.4.10 reflow). Only the declared 375 px and 1440 px rules were
   evaluated; at 400 % you are looking for clipped text, lost controls, and any horizontal scrolling.
3. **Repeat in Windows high-contrast.** The `@media (forced-colors: active)` block resolves to *your*
   system colours, so no author value exists to measure. Check the three **UA-drawn** widgets
   specifically — the **checkbox tick**, the **radio dot**, and the **range track and thumb** — since
   those are painted by the browser, not by our CSS.
4. **Measure the five controls of §1.7** with the browser's own box inspector (2.5.8, rendered target
   size). Only *declared* geometry was read; the `<label>` hit area was not:
   - **`#consent-affirm`** — declared **20 × 20 px**, below the 24 px minimum. Its `<label>` is the
     whole consent sentence, so the real target is probably far larger — **measure it and say so**.
   - **`#condition-a` … `#condition-d`** — declared **18 × 18 px**, 6 px row gap → **24 px between
     centres**. The spacing exception holds at *exactly* 24 px on declared geometry, which is no
     margin at all. Confirm the rendered gap is not smaller.
5. **Run one block with NVDA on.** Nothing in this repository can produce screen-reader output, so
   this is the only way to know. Confirm three things read sensibly: the **consent gate**, the
   **refusal message**, and the **RTLX scales**.

**Record it:** write the result into `docs/pipeline/AUDIT-P4.md` §3.1, or a new record beside it,
criterion by criterion.

**Do not install axe-core.** NFR-09 forbids the dependency and that call has already been made once.

**Fails if:** any criterion is recorded as passed without being rendered and looked at.

---

# M-5 — DevTools network capture, ~5 min (closes NFR-07's stated procedure)

**Why it matters.** The traps prove **the application** issues no request. A browser can still emit
traffic the process never sees — favicon, DNS prefetch, an extension. VRM's stated procedure is a
**capture**, and only the study machine can produce one.

**How to do it**

1. With the testbed served (from M-4), open **DevTools → Network** and **clear** it.
2. **Reload the page**, run a short block, and **press Export**.
3. Expect **three local files plus one local module, and nothing else**. Anything to a non-localhost
   host is a finding — note what it was, since an installed extension is the likeliest cause.
4. **Save the HAR** (or a screenshot of the full request list) as the evidence.

**Two operator facts to settle while you are there** — both can break NFR-07 without a line of code
changing:

- **Is the study machine otherwise offline** during sessions?
- **Is the Downloads folder cloud-synced?** Exports land there. A synced folder sends study data off
  the machine, which is exactly what NFR-07 forbids, and no test in this repo can detect it.

**Record it:** `AUDIT-P4.md` §3.2, with the HAR attached.

---

# M-6 — NFR-08: 6 cells × 21 checks = 126. **After the pilot.** ~3–4 hours

**Why it matters.** It is a **Must** requirement currently at **not met — 0 of 6 cells, 0 of 126
checks**. Nothing is blocked on software: Chrome 153, Edge 153 and Firefox 156 are all installed.
It is waiting on a person and nothing else.

**The six cells** (`COMPATIBILITY-P4.md` §3.3). Cell numbers are kept from the original 12-cell
matrix so the two versions line up:

| # | Browser | Input | Engine |
|---|---|---|---|
| 1 | Chrome 153 | mouse | Blink |
| 2 | Chrome 153 | trackpad | Blink |
| 3 | Edge 153 | mouse | Blink |
| 4 | Edge 153 | trackpad | Blink |
| 5 | Firefox 156 | mouse | Gecko |
| 6 | Firefox 156 | trackpad | Gecko |

**The checklist** is `COMPATIBILITY-P4.md` §3.5 — 21 items, **FR-01…FR-20 and FR-24**. FR-21…FR-23
are deliberately excluded: they are the extension, and M-7 closes them.

**How to do it**

1. **Before starting a cell**, record the browser build **from the browser itself** —
   `chrome://version`, `edge://version`, `about:support`. **Do not copy the versions out of §3.1.**
   All three auto-update, and **Edge already moved** (…4234.32 → …4234.48) between two checks two days
   apart. Record the **OS build** and the **input device** too, and re-record if the device changes
   mid-run.
2. **Serve and open** `http://localhost:8080/src/testbed/index.html`.
3. **Walk all 21 checks in order.** Most are one action and one observation — FR-01 is a 5 px drag
   then a 30 px drag; FR-07 is the same `D` on body text then on a link, expecting two different
   commands. Three deserve warning:
   - **FR-08 is 16 cells plus two negatives** (`R` on an image and `R` on a selection, both of which
     must do nothing). It is the longest item on the list and it is the one that has never been run
     as a single checklist pass.
   - **FR-24 is nine sub-steps on one unbroken press** — press, dwell, drag down ≥ 40 px, return
     inside 10 px, check the guide re-blooms to **all 6** page commands, then a fresh down-stroke and
     release. It is written out step by step under the §3.5 table. Read it there; do not improvise it.
   - **FR-17 says 13 values — that is stale. See the box below.**
4. **Fill in §3.3 one cell at a time** with `combination · browser build · OS build · input device ·
   date · operator · 21 verdicts · notes`.
5. **A check you did not perform is written "not run", never "pass".**

> ### ⚠ FR-17: the checklist and the VRM disagree. Resolve before running.
> `COMPATIBILITY-P4.md` §3.5 FR-17 reads **"Every record has 13 values, 12 non-empty"**.
> **SRS FR-17 and the VRM row both require 14** — field 14, **guide trigger** (`press-hold` or
> `mid-stroke`), was added later under X-T6 and the §3.5 checklist was never updated.
> **Inspect 14 fields, not 13.** The 14th matters more than its size suggests: **no `press-hold`
> value has ever appeared in any export**, scripted or human, so this check is the one that would
> first reveal it. Amending the checklist text is a lead action awaiting the student's approval — it
> changes what the 126 checks mean.

**Known and already declared**, so state it rather than rediscover it: this covers **Blink and Gecko
only. WebKit/Safari is untested**, there is no Mac, and **no choice of Windows browser recovers it**.
The 6 macOS cells are recorded **CUT** in §3.3b — leave them cut, do not delete them.

**Two things to watch per device**, both carried findings: the **10–34 px dead band** (a press that
arms but cannot produce a token — it silently eats the context menu), and on trackpads, **how far a
natural right-click drifts**.

---

# M-7 — Extension demonstrator, 22 steps, ~25 min (closes FR-21, FR-22, FR-23)

**Why it matters.** **No browser has ever been opened on this extension.** 28 harness cases ran
against a DOM shim with a fake `chrome` object, and a **Demonstration** row cannot be closed on unit
tests. The §4.4 result sheet reads **"(not run)"** on every field.

**Priority check:** these three rows are **`Should` since the tenth amendment (2026-09-22), and the study still does not depend on them.** Do
M-1…M-5 first.

**What you need:** Chrome 102+, one profile you are willing to restart, one sitting. No terminal, no
`npm install`, no build — Chrome loads the source as written. Full script: `VERIFICATION-EXT.md` §4,
steps 1–22.

**How it runs, in five parts**

1. **Install (steps 1–5).** `chrome://extensions` → Developer mode → **Load unpacked** → select
   **`src`**, the folder that directly contains `manifest.json`. **Not `src/extension`** (no manifest,
   Chrome refuses it) and **not the project root**. The card must appear with **no Errors button**.
   Then open `https://en.wikipedia.org/wiki/Fitts%27s_law`, F12 → Console, and confirm exactly one
   `[PRISM]` line with `moveThresholdPx` 10, `tokenThresholdPx` 34, `dwellMs` 250, `customBindings`
   `[]`. **Screenshot it.**
2. **FR-21 (steps 6–10).** Right-drag down ~60 px on a body link → a **background** tab opens and the
   article **stays focused**. Then press-and-hold on a link → the guide blooms with **exactly four**
   entries (`D` background tab, `U` new window, `L` copy link, `R` bookmark). **Step 9 is the one
   that regresses silently:** a ≤ 10 px right-click must still open the site's own context menu —
   and it must still open after a dwell-bloom followed by a release without movement. **FR-02 is
   absolute.** Step 10 records that `chrome://extensions` does nothing — that is Chrome's rule for
   every extension (A-10), observed, **not** a failure.
3. **FR-22, record and restart (steps 11–17).** Options page → record **U then L** → bind to
   **page / Scroll to top** → Save. **Step 14 is *supposed* to warn** — a "Collision — confirm before
   saving" panel reading "Your new gesture is shadowed". That is correct behaviour; **read §4.3
   before reacting to it**, and screenshot it. Press "Save anyway — I understand what it shadows", then **restart the whole browser** —
   close every window, and on Windows **check the notification area and Task Manager for a lingering
   `chrome.exe`**; if "continue running background apps" is on, quit from the tray. A surviving
   process makes the persistence claim meaningless. After relaunch, `customBindings` must read
   `page U,L → scroll-to-top`.
4. **FR-22, execution and its control (step 18).** Draw `U` then `L` → page jumps to top. **Then do
   the control**: delete the `U,L` row, reload, draw the same stroke, and confirm **nothing happens**.
   `U` alone also scrolls to top, so without that null result the scroll is not attributable to the
   custom binding. Do not skip it.
5. **FR-23, three binds (steps 19–21).** Bind `D`/link/Copy link → expect **one** warning ("Replaces
   an existing gesture") → **Cancel**, and confirm **Saved gestures is unchanged** — a cancelled
   collision must write nothing. Bind `D`/page/Back → expect **two** entries at once (equal *and*
   prefix). Cancel. Then `R`/image/Copy image → expect **no panel at all** and a one-step save; that
   is the "none otherwise" half of the criterion. Delete it and anything else you added so the
   profile is left clean.

**Record it (step 22):** fill `VERIFICATION-EXT.md` §4.4 with the browser build, OS build, pointing
device and a verdict per row, attaching the screenshots from steps **5, 7 and 14**.

---

## What none of this closes

The pilot, and everything downstream of it: the **dead-band ruling** (A-1), the **input-device
ruling** (protocol §11 Q1), **NFR-03**, **NFR-04**, **NFR-05**, the **NFR-10 pilot-log audit**, the
**FR-08** 16-cell checklist run, the **FR-15** condition-B gap, the **FR-18** ordinal-2 gap, and the
**18 `[TODO: needs study data]`** markers in `docs/report/`.

**M-1 through M-7 do not re-open the Phase 5 gate. Only the pilot does.**
