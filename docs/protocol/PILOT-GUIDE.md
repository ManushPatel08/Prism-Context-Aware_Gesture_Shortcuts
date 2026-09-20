# PRISM Pilot Guide — the 3–4 person pilot

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Phase** | 4 — Hi-Fi Build, Integration & Pilot. **The last thing that happens before real participants.** |
| **Who runs it** | One operator (you), 3–4 piloters |
| **Slot per piloter** | **75 minutes** — a ~34-minute protocol session, ~20 minutes of pilot-only probes, 10 minutes turnaround, and slack |
| **Total** | **one day**: 45 min setup + 3–4 × 75 min + 60 min write-up |
| **Companion record** | `docs/pipeline/VERIFICATION-P4.md` — what the pilot is being asked to close |

> **This document is self-contained.** Everything you need to say, set, watch, record and run is
> written out below, including the scripts, the command table and the exact commands. You do not
> need to open the protocol, the SRS or any other file to run this pilot. Read it top to bottom
> once before the first piloter arrives.

---

## 0. Why this pilot exists — read this first

The prototype has been built and tested, but almost everything a person actually touches is
**unwitnessed**. Specifically:

- **No human has ever seen the feedforward guide.** Conditions **B** and **D** have never been
  selected by anyone. Every piece of evidence for the guide is a test harness running under Node
  against a fake DOM.
- **Two commands have never been executed by a human**: `close tab` (page, `down` then `right`) and
  `copy` (selection, `left`).
- **Both two-token strokes were abandoned** the one time a human was prompted for them: in the
  operator's own session, the trials prompting `close tab` and `new tab` recorded no tokens and no
  command at all. That was with **no guide on screen** — which is exactly the effect the study
  predicts, and exactly why they must now be tried **with** the guide.
- **A dead band exists between 10 px and 34 px.** A right-press that travels more than 10 px
  suppresses the browser's own context menu, but a direction token needs more than 34 px. A press
  that stops in between eats the menu and produces nothing, silently. In the earlier engine
  sessions, **9 of 32 logged presses landed in that gap and none of them could ever have produced a
  command.**
- **The study's input device is not decided.** Mouse or trackpad — the study runs on one, and
  nobody has ruled.
- **Three commands share a word across three contexts**: `Copy link` (on a link), `Copy image` (on
  an image) and `Copy` (on selected text). In the operator's 24-trial session, **2 of 24 trials went
  wrong on exactly this** — prompted `Copy`, the operator started the stroke on a link and on an
  image and got `Copy link` and `Copy image`. Near-identical names load recall, and recall is the
  measure the study attributes to guidance. If that is a naming problem rather than a guidance
  effect, it is contaminating the headline result.

**The pilot's job is to settle the four open questions in §7 and to let a human confirm the guide
works at all.** It is not a rehearsal and it is not a data-collection run. **No pilot data is ever
analysed, and no piloter counts toward the study's 16 participants.**

### The four things this pilot must settle

| # | Question | Where it is answered |
|---|---|---|
| **Q-A** | **The 10–34 px dead band** — how often do people land in it, and what should be done? | §7.1 + the tally in §6.2 + the export check in §8.2 |
| **Q-B** | **Mouse or trackpad** — which device does the study run on? | §7.2 device-swap probe + §9 question 5 |
| **Q-C** | **Do the simulated commands read as real enough?** A simulation that reads as fake may change behaviour | §7.3 + §9 questions 2 and 3 |
| **Q-D** | **Do `Copy` / `Copy link` / `Copy image` cause confusion?** | §7.4 + §8.2 count + §9 question 4 |

Plus one required observation, not a question: **§7.5 — the two-token strokes `↓→` (close tab) and
`↑→` (new tab), performed with the guide visible.**

---

## 1. What you need

- [ ] The study machine. Mains power. Notifications and auto-update prompts **off**. Nothing else
      running.
- [ ] **Both** a mouse **and** the trackpad attached and working. You need both, even though the
      session itself runs on one.
- [ ] Chrome, current stable, launched in a **fresh profile**, one tab, window at least
      1280 × 720.
- [ ] A terminal open at the project root — the folder that holds `package.json`.
- [ ] **Printed**, one set per piloter: §6.1 the session record, §6.2 the dead-band tally, §6.3 the
      per-block sheet, §9 the debrief sheet. A pen. A timer (your phone is fine).
- [ ] The printed consent text (`docs/protocol/CONSENT.md`) — the piloter reads and signs it exactly
      as a real participant would. **Pilot or not, nobody sits down without consent.**
- [ ] A folder for pilot exports that is **not** the folder the study will use. Create it now:
      `pilot-exports/` somewhere outside the project, e.g. your Desktop.
- [ ] Recruit **3 or 4 people** who have **not** seen this prototype and will **not** be
      participants later. Colleagues are fine. Tell them it is a 75-minute session testing a
      research prototype.

**Do not install anything.** This project has zero dependencies and that is a requirement. If
something appears to need installing, stop and report it instead.

---

## 2. Ground rules — read before touching anything

1. **Run the blocks in full: 24 logged trials each.** Do not shorten them. The rating questions
   (RTLX) appear **only** after a block that ran to its last trial; a block ended early raises
   none, and the final questionnaire (SUS) never appears at all. A shortened pilot would prove
   nothing about the questionnaires and would not test the ~35-minute session budget, which is one
   of the things the pilot exists to check.
2. **Change no thresholds.** The 10 px / 34 px / 250 ms numbers are tunable only *as a result of*
   this pilot, and there is no control in the interface for them — changing one is a code change.
   If a threshold changes, **every pilot session run before the change is void and must be
   re-run.** So: collect the evidence first, rule afterwards.
3. **Never tell a piloter whether a trial was right or wrong**, and never name a stroke-to-command
   mapping, at any point, until the debrief. This is the whole point of the technique being
   studied.
4. **Pilot files never touch study files.** The participant index is limited to 1–16 by design, so
   a pilot session will carry a code like `P-01` that a real participant will also carry later.
   **Rename every export the moment it lands** (§5 step 8) and keep it in `pilot-exports/`. Do this
   at export time, not at the end of the day.
5. **If something in §4's bench check fails, do not run any piloter.** Stop, write down what you
   saw, and report it. A broken guide makes the entire pilot meaningless.
6. **Use participant indices 1, 2, 3, 4** — one per piloter, in that order. They map to ordering
   indices 1, 2, 3, 4, which are the four different block orders, so 4 piloters cover all four and
   3 piloters cover three. Note in the write-up which order went untested.

---

## 3. Setup — once, before the first piloter (45 minutes)

### Step 1 — Start the server (2 min)

In the terminal, at the project root:

```
npm run serve
```

It prints `serve: serving http://localhost:8080/`. **Leave this terminal running all day.**
If it says `port 8080 is already in use`, run `npm run serve -- 8081` and use 8081 in every URL
below.

### Step 2 — Confirm the build is sound (3 min)

In a **second** terminal, at the project root:

```
npm run verify
```

Expect `check: OK` and `pass 567 · fail 0`, exit 0. **If anything fails, stop.**

### Step 3 — Open the testbed (1 min)

In Chrome:

```
http://localhost:8080/src/testbed/index.html
```

An article, *"The quiet arithmetic of a seed library"*, behind a **Consent** card.
Double-clicking the HTML file will not work — the page uses ES modules and needs `http://`.

### Step 4 — Open DevTools and start a network capture (2 min)

Press **F12** → the **Network** tab → tick **Preserve log** → leave it open and recording for the
whole of piloter 1's session. This is a required piece of evidence (§8.3): the privacy requirement
says **no study data may leave the machine**, and a DevTools capture is the only thing that can
confirm it in a real browser.

*(For piloters 2–4 you may close DevTools; one clean capture is what is owed.)*

### Step 5 — **The bench check. Do not skip this.** (20 min)

You are the first human ever to see the guide. Work through this yourself, as P-00, before anyone
arrives.

- [ ] Tick consent, press **Start session**.
- [ ] Panel: **Participant index** `16`, **Ordering index** `4` — a throwaway identity.
- [ ] Select condition **D  contextual · guide on**. The read-only status reads `guide on`.
- [ ] Press and **hold the right button** on plain body text. Move about **60 px down**. **Stop
      moving and hold completely still.** Count *one… two…*

  **After a quarter of a second the guide should bloom** around the point where you first pressed —
  not where the pointer is now:

  - **Blue arms** radiating from the press point. Nothing at all is painted within about 48 px of
    the press point, so you can still see what you pressed on.
  - **White plates with a blue border**, one per available command. Each plate carries a small blue
    chip on the left with the **remaining directions** to draw (`R`, `D,R`, …) or the words
    **`release now`**, and the **command name** beside it.
  - A **grey trail with a dark chip** showing the direction the system has already heard (`D`).
  - After your 60 px of downward travel, in page context, you should see **exactly two plates**:
    **`release now` — Scroll to bottom**, and **`R` — Close tab**.

- [ ] **Now move right, another 60 px, still holding.** The `Scroll to bottom` plate must
      **disappear**, and `Close tab` must change to **`release now`**. That is the live pruning.
- [ ] **Release.** The guide vanishes completely, and a dark banner appears near the bottom of the
      window reading **"Close tab — This tab would now close"** with a yellow **SIMULATED** badge,
      plus a full-screen dark curtain for about a second. **The tab must not close.**
- [ ] Now select condition **C  contextual · guide off**. Repeat the first step: press, drag 60 px
      down, **hold still for a full 10 seconds**. **Nothing may be drawn — no guide, no hint, no
      overlay of any kind.** Release: the page scrolls to the bottom.
- [ ] Repeat once in condition **A**. Again: nothing drawn.
- [ ] Look at the browser console (DevTools → Console). **Expect zero errors.**

**Stop the pilot and report if:** the guide never appears in B or D after a clear pause · the guide
appears in A or C · plates do not disappear as you add a direction · the guide follows the pointer
instead of staying at the press point · the tab actually closes · there are console errors.

### Step 6 — Reset (2 min)

- [ ] Press **Export session JSON** once to confirm the button works, then **delete** the file.
- [ ] Close Chrome, discard the profile, relaunch fresh, reopen the testbed URL. The consent card
      must be back.
- [ ] Leave the **mouse** as the active device (see §7.2 for why).

---

## 4. What you are running — the whole technique on one page

You must be able to answer procedural questions instantly, so here it all is.

### The gesture

Put the pointer on whatever you want to act on. **Press and hold the right button.** While holding,
**move in a straight direction** — up, down, left or right. **Release.** The command runs on
release, never before.

- A short right-press that barely moves (**10 px or less**) is **not** a gesture: the browser's
  normal menu opens. That is correct behaviour.
- A direction only registers after about **34 px** of travel, so strokes must be decisive.
- A stroke can be one direction (`down`) or two (`down` then `right`) — one continuous drag with a
  corner in it.
- If you pause mid-stroke for **a quarter of a second** without moving much, and the block is a
  guide-on block, the guide appears.
- Releasing on a shape that means nothing runs nothing. That is how you back out.

### The four contexts and the sixteen commands

Context is decided **once, at the moment you press**, by what is under the pointer. Precedence:
**selected text > image > link > page**. So pressing on an image that is inside a link gives you
the *image* commands.

| Start on | `↓` down | `↑` up | `←` left | `→` right | `↓→` down-right | `↑→` up-right |
|---|---|---|---|---|---|---|
| **page** (body text) | Scroll to bottom | Scroll to top | Back | Forward | **Close tab** *(sim)* | **New tab** *(sim)* |
| **a link** | Open in background tab *(sim)* | Open in new window *(sim)* | Copy link | Bookmark link *(sim)* | — | — |
| **an image** | Save image *(sim)* | Open image in tab | Copy image | *(nothing)* | — | — |
| **selected text** | Define | Search this | Copy | *(nothing)* | — | — |

*(sim)* = **simulated**. Six commands are things a web page is not allowed to really do, so the
testbed shows a dark banner with a yellow **SIMULATED** badge and, for some, a full-screen curtain
or a yellow flash around the target, instead of doing it. **That is intentional, not a fault.**
Three more — *Open image in tab*, *Define*, *Search this* — are real commands whose navigation is
deliberately blocked, so they also show the badge. Whether any of this reads as convincing is
**Q-C**, and §7.3 is how you find out.

`image · right` and `selection · right` are **deliberately empty**. Silence is the correct result.

### The four conditions

| | Guide **off** | Guide **on** |
|---|---|---|
| **Fixed** vocabulary (the *page* row applies everywhere, even on a link or image) | **A** | **B** |
| **Contextual** vocabulary (the table above) | **C** | **D** |

In **A** and **B** the prompt will still name a target ("Close tab — start on an image"). That is
deliberate: start on the thing it names and draw the stroke anyway. The page commands answer
wherever you start. It is not a trick and it is not a bug.

### The screen

- **Top band** — the current prompt: a command name, `start on: …`, and a practice counter.
  Between blocks it reads **"No block is running"**.
- **Right-hand column** — the experimenter panel. It **collapses when a block starts** and stays
  collapsed until the block ends. That is by design. Opening it mid-block requires confirming a
  "recovery", and doing so means the block must be re-run from its first trial.
- **Near the bottom** — the dark effect banner naming what just happened.
- **Full screen, ~1 second** — the curtain, for some simulated commands.

---

## 5. Per-piloter runsheet (~34 min session + probes)

Do the steps in order. Times are targets; record the actual ones on §6.1.

| # | Step | What you do / say | Target |
|---|---|---|---|
| 1 | Seat them; adjust chair and mouse | — | 0:30 |
| 2 | Write the piloter number (1–4) and the time on the §6.1 sheet | — | 0:30 |
| 3 | **Consent.** Hand them the printed consent text. *"Please read this and confirm if you agree; the session can't start otherwise."* Then they tick the box on screen and press **Start session** themselves | never do this for them | 1:30 |
| 4 | Panel: **Participant index** = the piloter number. Check **Participant ID** fills in and **Ordering index** auto-fills. Read the **Block order** aloud to yourself and write it on §6.1 — that is the order you must run the blocks in | verify both on screen | 0:30 |
| 5 | **Read §5.1 aloud, verbatim**, and demonstrate | **do not exceed 5:00** | 5:00 |
| 6 | **Block 1.** Select the condition (first letter of the block order). Read §5.2. Set **Practice trials** to `4`. Press **Start practice (4)**. Run the 4 practice trials. Then press **Start logged block (24)** and run all 24 | never comment on correctness | 4:40 |
| 7 | **Rating questions** appear by themselves. Read §5.3, then leave them to it | do not read the items aloud | 1:00 |
| 8 | **Export.** Panel → **Export session JSON**. Then **immediately** go to Downloads, rename the file `PILOT-n_after-block-1.json`, and move it to `pilot-exports/` | do it now, not later | 0:30 |
| 9 | **Block 2** — repeat steps 6–8 with the next condition in the order | | 6:10 |
| 10 | **Block 3** — repeat steps 6–8 | | 6:10 |
| 11 | **Block 4** — repeat steps 6–8 | | 6:10 |
| 12 | **The final questionnaire** appears after block 4's ratings. Read §5.4 | | 2:00 |
| 13 | **Final export**, renamed `PILOT-n_final.json` | | 0:30 |
| 14 | **§7 probes** — device swap and the two-token strokes | | 12:00 |
| 15 | **§9 debrief** — the five questions, then explain what the study was about and thank them | | 8:00 |
| 16 | **§8 checks** on the exported file, and finish the §6 sheets | in turnaround | 5:00 |
| 17 | Close Chrome, discard the profile, relaunch fresh, reopen the testbed | | 5:00 |

**Total in the room: ~54 minutes. Book 75.**

### 5.1 Familiarisation script — read aloud, verbatim

This is the study's own familiarisation script with **one deliberate change**: the opening says
*"about an hour"* instead of *"about thirty-five minutes"*, because a pilot slot carries the probes
and the debrief on top of the session. Everything else is word for word what a real participant will
hear, which is the point — the script is one of the things being piloted.

> Thanks for coming in. This session takes about an hour, and you can stop at any point, for any
> reason.
>
> You'll be using a research prototype that lets you run browser commands by drawing short strokes
> with the pointer instead of using a menu. Here's how a stroke works: you put the pointer on
> whatever you want to act on, and you press and hold down the **right** button — the secondary one,
> the one that normally opens the little pop-up menu. Keep it held down, and while it's down, move
> the pointer in a straight direction — up, down, left, or right. Then let go of the right button,
> and the command runs. The button has to stay down the whole time — moving the pointer while it is
> held is what makes it a stroke. A stroke can be one direction, like down, or two directions, like
> down-then-right. Only those four directions matter; the prototype doesn't care how neat your line
> is, only which way you moved.
>
> A normal right-click still works the way you expect. If you press the right button and let go
> again without really moving, you'll get the browser's usual menu — that's not a mistake, and
> nothing breaks. Just close it with Escape or by clicking somewhere else, and carry on. It only
> becomes a stroke if you move while the button is held down.
>
> If you change your mind in the middle of a stroke, you can move somewhere that doesn't mean
> anything and let go without committing. No command runs, and we move on to the next prompt.
>
> Some of these commands are things a web page isn't allowed to really do, like closing a tab. When
> you run one of those, the page will show you that it happened instead of actually doing it. That's
> intentional. What I'm measuring is which command you chose, not what it did to the browser.
>
> The session has four blocks. In each block, the screen shows you one command at a time, along with
> the kind of thing to start the stroke on — the page itself, a link, an image, or some text you've
> selected. Find something of that kind on the page, start the stroke there, and draw what you think
> runs that command. Then the next prompt appears.
>
> Two things change between blocks. Sometimes the strokes mean the same command everywhere on the
> page, and sometimes what a stroke means depends on what you started it on. And sometimes, if you
> hold still for a moment in the middle of a stroke, the prototype will show you which strokes are
> available from where you are; other times it won't. I'll tell you before each block which kind it
> is, and you'll get a few practice trials to feel it out.
>
> Please work at a comfortable pace — I'm recording both what you choose and how long it takes, so
> don't rush, but don't linger either. I won't tell you whether a trial was right or wrong, and
> that's not a hint that you're doing badly. If a command doesn't seem to exist for what you're
> looking at, make your best guess, or let go without committing, and we'll move on.
>
> After each block I'll ask you six short rating questions about how that block felt, and at the
> very end there's one short questionnaire about the prototype overall. Nothing you do here is
> recorded under your name — the data is stored under a code number only.
>
> Do you have any questions before we start?

**Then demonstrate**, on the testbed, **one single-direction stroke and one two-direction stroke**.
Choose commands that will **not** be prompted in their first block.

> **Demonstrate the distance — never state it.** Perform each stroke in full, slowly enough for them
> to watch the pointer travel: press and hold, move far enough that it registers, release. Say
> nothing about how far: no measurement, no number in pixels or centimetres, and no "far enough is
> about this much". A quoted figure anchors them to the minimum and leaves every stroke of theirs
> sitting marginal — which would manufacture the very dead-band problem Q-A is trying to measure.
> If their practice strokes don't register, **demonstrate again** rather than naming a distance.

### 5.2 Per-block announcement — read before each block's practice trials

> This block is: strokes mean **[the same command everywhere on the page / something different
> depending on what you start on]**, and the prototype **[will / would not]** show you the available
> strokes if you pause mid-stroke. You'll do **four practice trials** first; those aren't part of the
> results. Ready?

Fill the brackets from the condition letter: **A** = same everywhere / will not · **B** = same
everywhere / will · **C** = depends / will not · **D** = depends / will.

### 5.3 Rating-questions script

> Six quick ratings about the block you just finished — not the session overall, just that block.
> There's no right answer.

Do not read the items aloud and do not interpret them.

### 5.4 Final-questionnaire script

> Last thing: ten statements about the prototype as a whole. Answer for the whole session, not one
> block.

### 5.5 Standing rules during a session

- Never state whether a trial was correct.
- Never name a stroke-to-command mapping before the debrief.
- Answer condition questions with *"I can answer that fully at the end of the session."*
- During **practice only** you may answer procedural questions ("where do I start the stroke?") but
  not vocabulary questions ("what stroke is *back*?").
- **Practice ends after 4 trials regardless of how they went.** Do not extend it to get someone to
  succeed.
- Do not touch their pointer during logged trials.
- If they want to stop, they stop — immediately, mid-trial if need be. Offer once, neutrally, to
  delete their session: *"Would you like me to delete your session now? Either answer is fine."* No
  clear answer counts as yes. If yes, delete every `PILOT-n_*.json` file while they watch and
  discard the Chrome profile.

---

## 6. What to record — the three sheets

Print one set per piloter. **Everything you write here is the pilot's output.** The exported JSON
files are the other half.

### 6.1 Session record (one per piloter)

```
PILOTER  n = ____     date ____________      operator ______________
participant index ____   ordering index ____   block order  ___ ___ ___ ___
device used for the session:   MOUSE  /  trackpad     (see §7.2 — normally MOUSE)
browser build ____________________   OS build ____________________
window size at start  ______ x ______

              started    finished   minutes
consent        ______     ______     ____
script         ______     ______     ____   (must be <= 5:00)
block 1        ______     ______     ____
block 2        ______     ______     ____
block 3        ______     ______     ____
block 4        ______     ______     ____
SESSION TOTAL (consent -> final export): ________ minutes    target ~34

pauses taken (when, how long, why): ________________________________________

console errors seen:   none  /  ____________________________________________
anything the operator had to intervene in: _________________________________
```

### 6.2 Dead-band tally (Q-A) — **the one you must not forget**

**What you are watching for.** A press where **nothing whatever happens**: no browser menu opens,
**and** no effect banner appears, **and** the prompt does not seem to respond to anything. That is
the signature of the dead band — the press travelled far enough to eat the menu but not far enough
to make a direction. From the piloter's side it looks like the prototype ignored them.

Put a mark in the right box every time you see one. Also mark ordinary right-clicks where the menu
*did* open, because the ratio is what matters.

```
                                                 block 1   block 2   block 3   block 4
menu opened normally (a short right-press)       ______    ______    ______    ______
NOTHING HAPPENED AT ALL (dead band)              ______    ______    ______    ______
piloter said something about it? (quote)  ______________________________________________
                                          ______________________________________________
did they repeat the stroke immediately?   yes / no / sometimes
did they look at you, or at the screen?   ______________________________________________
```

**Do not explain it while it is happening.** Note it and move on. Explaining it teaches them the
distance, which destroys the measurement.

### 6.3 Per-block sheet (one per block, four per piloter)

```
block __ of 4     condition  A / B / C / D     started ______
guide expected:  ON (B, D)  /  OFF (A, C)      guide actually seen?  yes / no

guide questions — only for B and D:
  did it appear when they paused?              yes / no / not once
  roughly how many trials did they pause on?   ______ of 24
  did they read it, or glance and move on?     _______________________________
  did it ever appear somewhere unhelpful (off-screen, over the thing
    they were looking at, on top of the prompt band)?  ______________________
  did plates disappear as they added a direction?      yes / no / didn't see

for A and C only:
  did anything at all get drawn during a pause?        NO / YES  <- YES is a defect, stop

trials where they seemed to hunt for the right target: ______
trials where they gave up and released on nothing:     ______
anything they said out loud (quote it):
  ____________________________________________________________________
  ____________________________________________________________________
```

---

## 7. The probes — the four questions plus the two-token check

§7.1, §7.3 and §7.4 happen **during** the session as observations. §7.2 and §7.5 happen **after**
the final questionnaire, at step 14, with no block running.

### 7.1 Q-A — the 10–34 px dead band (observational, all four blocks)

**During the session:** just fill in §6.2. Nothing else. Do not intervene, do not coach, do not
mention distance.

**After the session** the export gives you the objective half. §8.2 has the command; it classifies
every logged press as menu-kept (≤ 10 px), **dead band (10–34 px)** or real gesture (> 34 px).

**What a result looks like.** For each piloter you will end up with: a dead-band count from the
paper tally (which includes non-trial right-clicks), a dead-band count from the export (trials
only), and whether they noticed. Across 3–4 piloters, that is the evidence the lead needs.

**What you must not do:** decide the fix. Three options are on the table and all three are design
changes that need weighing, not asserting — raise the arm gate toward 34 px; require a token before
suppressing the menu rather than mere distance; or restore the menu on a release that produced no
token. **Record, do not rule.**

### 7.2 Q-B — mouse or trackpad (step 14, 5 minutes)

**Why the session itself runs on the mouse for everyone.** With only 3–4 piloters, splitting them
between devices gives two people per device and tells you nothing. Instead every session runs on the
**mouse**, so the session data is comparable across piloters, and then every piloter does the **same
short task on the trackpad** immediately afterwards. That is a within-person comparison on a fixed
task, which 3–4 people can actually support.

With **no block running**, select condition **D**, and ask them to do these eight strokes **on the
trackpad**, reading each one out:

1. body text, **down** → Scroll to bottom
2. body text, **up** → Scroll to top
3. a link, **down** → Open in background tab
4. a link, **left** → Copy link
5. an image, **down** → Save image
6. select a few words, then **left** inside the highlight → Copy
7. body text, **down then right** → Close tab
8. body text, **up then right** → New tab

```
TRACKPAD PROBE
strokes that worked first time:        ___ of 8
strokes that needed a second attempt:  ___ of 8
strokes that never worked:             ___ of 8
"nothing happened at all" (dead band): ___
the two-token strokes (7 and 8) on the trackpad:  both fine / one failed / both failed
did the right-press itself give them trouble (two-finger tap, corner, ctrl-click)?
  ____________________________________________________________________

ASK:  "Which of the two would you rather do this on, and why?"
  ____________________________________________________________________
```

**What the lead is deciding with this.** The study runs on **one** device for all 16 participants —
a per-participant choice would make the device an uncontrolled variable confounded with condition,
and the 2 × 2 interaction effect is the entire finding. The default is the mouse; this probe is the
evidence for keeping or changing it. Note that the compatibility requirement separately needs the
suite to pass on **both** devices, whichever one the study uses.

### 7.3 Q-C — do the simulated commands feel convincing? (observed during, asked after)

**During the session**, every time a simulated command fires, watch their face and their hands, not
the screen. Write down anything you see:

```
SIMULATION OBSERVATIONS
did they ever look confused after a SIMULATED banner?          ________________
did they ever check whether the tab had really closed / a new
  tab had really opened / a file had really downloaded?        ________________
did they ever laugh at, comment on, or dismiss the curtain?    ________________
did they seem to treat simulated commands as less "real", e.g.
  faster, more careless, less checked?                         ________________
did they ever say "did that work?"                             ________________
```

**Why this matters.** The design assumes the simulation is invisible to behaviour — it is identical
across all four conditions, so it cannot bias the *comparison*. But if it reads as fake, people may
be more careless on simulated commands than real ones, and six of sixteen commands are simulated.
That would add noise to every measure. The debrief question in §9 is the direct ask.

### 7.4 Q-D — `Copy` / `Copy link` / `Copy image` (observed during, counted after)

There are three commands whose names share a word, one per context:

| Prompt says | Start on | Stroke |
|---|---|---|
| **Copy link** | a link | left |
| **Copy image** | an image | left |
| **Copy** | selected text | left |

**Watch for these three failure shapes and mark them on §6.3:**

1. Prompt says **Copy**, they start on a **link or an image** → they get the wrong command.
   *(This happened twice in 24 trials to the operator, who wrote the thing.)*
2. Prompt says **Copy link** or **Copy image**, they **select text first** out of habit → selection
   wins the precedence and they get `Copy`.
3. They hesitate visibly on a `Copy…` prompt but not on others.

```
COPY-NAMING TALLY                              block 1  block 2  block 3  block 4
"Copy"      prompt, started on the wrong kind   ______   ______   ______   ______
"Copy link" prompt, started on the wrong kind   ______   ______   ______   ______
"Copy image" prompt, started on the wrong kind  ______   ______   ______   ______
visible hesitation on a Copy... prompt          ______   ______   ______   ______
```

The export gives the objective count for shape 1 (§8.2).

**Why this must be settled.** If these three names cost accuracy **regardless of condition**, they
are adding error that the analysis will attribute to vocabulary or guidance. That would corrupt the
study's headline comparison. If the pilot shows it, the fix (renaming, or changing the prompt
wording) is a lead decision that must happen **before** Phase 5 — not after data collection.

### 7.5 The two-token strokes, with the guide visible (step 14, 5 minutes)

**Required.** Both two-token strokes were abandoned the one time a human was prompted for them with
no guide on screen. This is the first check of whether the guide fixes that.

With **no block running**, condition **D** selected:

- [ ] Ask them to press on body text, **hold still without moving**, and tell you what they see.
      *(Expect six plates: `D` Scroll to bottom, `D,R` Close tab, `U` Scroll to top, `U,R` New tab,
      `L` Back, `R` Forward.)*
- [ ] **`↓→` — Close tab.** *"Using what's on screen, run Close tab."* Watch: do they follow the
      `D,R` plate? Do they pause again after the `D` to re-read? Do they see `Close tab` change to
      `release now`?
- [ ] **`↑→` — New tab.** Same.
- [ ] Now select condition **C** (guide off) and ask for **Close tab** again — from memory.

```
TWO-TOKEN PROBE
with the guide:      close tab  ok / needed 2+ tries / failed
                     new tab    ok / needed 2+ tries / failed
did they pause mid-stroke to re-read the guide after the first direction?  yes / no
did they notice the plate change to "release now"?                         yes / no
without the guide (condition C), close tab from memory:  ok / failed / gave up
what they said about the corner / second direction:
  ____________________________________________________________________
```

---

## 8. After each session — the checks (5 minutes)

Open a terminal at the project root. `PATH` below is the file you saved, e.g.
`C:/Users/you/Desktop/pilot-exports/PILOT-1_final.json`.

### 8.1 Completeness — the requirement the pilot is owed

```
node tools/replay/replay.mjs --audit PATH
```

**What you need to see:** `INCOMPLETE  0` and `audit: OK` (exit 0). Also check, in the same output:

- `trial records` — should be **112** for a complete session (4 blocks × (4 practice + 24 test)).
- `questionnaires` — should be **5** (four sets of ratings plus the final questionnaire).
- `guideOnsetAt null` — **must be fewer than the total.** If it says "112 of 112", **the guide was
  never recorded as having appeared**, which contradicts the guide-on blocks. Investigate before
  running the next piloter.

**A single incomplete record is a finding. Write it down and report it — do not shrug it off.**

### 8.2 The pilot's own three counts — dead band, guide onset, copy confusion

One command, in the same terminal:

```
node -e "const f=process.argv[1],s=JSON.parse(require('fs').readFileSync(f,'utf8')),t=s.trials||[];let menu=0,band=0,ges=0,guide=0,copyMiss=0;const b=[];for(const x of t){const p=x.strokePath;if(x.guideOnsetAt!==null&&x.guideOnsetAt!==undefined)guide++;if(x.promptedCommand==='copy'&&x.resolvedContext!=='selection')copyMiss++;if(!p||!p.length)continue;const o=p[0];let m=0;for(const q of p){const v=Math.hypot(q.x-o.x,q.y-o.y);if(v>m)m=v;}if(m<=10)menu++;else if(m<=34){band++;b.push(m.toFixed(1));}else ges++;}console.log('file',f);console.log(' trials',t.length,' questionnaires',(s.questionnaires||[]).length);console.log(' presses: menu-kept',menu,' DEAD BAND 10-34px',band,'['+b.join(' ')+']',' real gesture',ges);console.log(' guide onset recorded on',guide,'trials');console.log(' copy prompts started on a non-selection target',copyMiss);" PATH
```

It prints four lines. This is its **real output on the operator's own 24-trial session**, run on
this machine — one dead-band press at 12.8 px, no guide (that session was condition C), and the two
`Copy` confusions described in §0:

```
file tools/replay/fixtures/sessions/P-05_session_1.json
 trials 24  questionnaires 0
 presses: menu-kept 0  DEAD BAND 10-34px 1 [12.8]  real gesture 23
 guide onset recorded on 0 trials
 copy prompts started on a non-selection target 2
```

On a complete pilot session expect `trials 112`, `questionnaires 5`, and a **non-zero** guide-onset
count.

Copy the three numbers onto the §6.1 sheet:

```
from the export:   dead-band presses ____ of ____    guide onset on ____ trials
                   copy prompts started on the wrong kind of target ____
```

**Caveat, so you read the numbers correctly:** the export only contains presses that were **trials**.
A right-click while reading the article is not in the file. So the export **under-counts** the dead
band, and your paper tally in §6.2 is the count that includes ordinary browsing. Report both.

### 8.3 Privacy capture — piloter 1 only

With DevTools still open from §3 step 4, look at the **Network** tab.

- [ ] The only entries should be the page, the stylesheets and the JavaScript modules, all from
      `localhost`. **Nothing else.**
- [ ] No request to any address that is not `localhost` or `127.0.0.1`.
- [ ] Right-click the request list → **Save all as HAR with content** → save it next to the pilot
      exports as `PILOT-1_network.har`. **This file is required evidence.**
- [ ] Write on §6.1: `network requests to anything other than localhost: ____` (should be 0).

### 8.4 Gate re-run — once, after the last piloter

```
npm run verify
```

Expect exit 0. Confirms nothing was changed during the pilot.

---

## 9. Debrief — the five questions (8 minutes)

Ask these **in this order**, after the final questionnaire and after §7's probes. Write the answers
down **in their words**; do not paraphrase into a verdict.

> **1.** *"Was there ever a moment where you pressed and nothing happened at all — no menu, no
> message, nothing?"* → if yes: *"What did you think had gone wrong?"*
>
> **[Q-A]** Ask this first and openly, before you have taught them anything. Do not mention distance.

```
  ____________________________________________________________________
  ____________________________________________________________________
```

> **2.** *"Some of the commands showed you a message instead of actually doing the thing — closing a
> tab, saving an image. Did those feel like they'd worked?"*
>
> **[Q-C]**

```
  ____________________________________________________________________
```

> **3.** *"Did you ever treat those differently — less carefully, or faster, because nothing real
> was going to happen?"*
>
> **[Q-C, the behavioural half — this is the one that matters]**

```
  ____________________________________________________________________
```

> **4.** *"There were three commands with similar names — Copy, Copy link, Copy image. Did those get
> mixed up?"* → then: *"What would you have called them?"*
>
> **[Q-D]**

```
  ____________________________________________________________________
  ____________________________________________________________________
```

> **5.** *"You did most of this on the mouse and a bit on the trackpad. Which would you pick, and
> why?"*
>
> **[Q-B]**

```
  ____________________________________________________________________
```

Then two open ones:

> **6.** *"Anything that annoyed you, or that you'd change?"*
> **7.** *"Anything you expected to be there that wasn't?"*

```
  ____________________________________________________________________
  ____________________________________________________________________
```

**Then explain the study** — the two things that changed between blocks (whether strokes meant the
same thing everywhere, and whether the guide was shown), what the guide was for, and why you never
told them whether a trial was right. Answer anything you deferred. Thank them.

Finally:

> *"One last thing — please don't describe the strokes to anyone who might still take part; it would
> change what they experience."*

---

## 10. After the whole pilot — what to write up (60 minutes)

Write one short record per piloter and one summary. The summary must answer, in plain words:

1. **Q-A — the dead band.** Total dead-band presses across all piloters, from both the paper tallies
   and the exports, as a fraction of all presses. Did any piloter notice? Did any of them say
   anything? **Recommend nothing; present the evidence and the three options** (raise the arm gate
   toward 34 px · require a token before suppressing the menu · restore the menu on a release that
   produced no token). The ruling is the lead's, and if the ruling changes code, **every pilot
   session becomes void and the pilot re-runs.**
2. **Q-B — the device.** What each piloter said, and how the eight trackpad strokes went. State
   whether the evidence supports keeping the mouse as the study device. This closes an open question
   the protocol is explicitly not frozen without.
3. **Q-C — the simulations.** Whether anyone treated a simulated command differently. If they did,
   say so plainly; it means six of sixteen commands carry extra noise.
4. **Q-D — the copy names.** The counts from the exports plus what people said. If the names cost
   accuracy independently of condition, say so, because renaming must then happen **before**
   Phase 5, not after.
5. **The two-token strokes.** Whether the guide rescued `↓→` and `↑→`. This is the first evidence
   the project will have that the guide does the job it exists to do.
6. **Timing.** Did the session fit in ~35 minutes? Which segment ran long?
7. **Completeness.** Any incomplete trial record, on any piloter. The target is zero.
8. **Defects.** Everything that did not behave as this document says it would.

### What the pilot closes, and what it does not

Running this pilot is what lets the following be re-checked in
`docs/pipeline/VERIFICATION-P4.md`: the context-precedence and sixteen-command checks, the guide's
appearance, contents and pruning, the guide-off blocks, live condition switching, the export, the
rating questions, the privacy capture, and the completeness audit on a real pilot log.

**It does not close the compatibility requirement.** That needs the full checklist executed on three
browsers × two operating systems × mouse and trackpad — twelve runs, of which **zero** have been
done, six are blocked for want of a Mac, two need Firefox installed, and four are simply waiting for
someone to sit down and do them. **A good pilot does not make that requirement pass**, and Phase 5
cannot begin while it is open. See `docs/pipeline/VERIFICATION-P4.md` §6 and §8.

---

## 11. Things that are expected and are **not** faults

So you do not chase them:

- A yellow **SIMULATED** badge, a full-screen curtain for about a second, or a yellow flash around
  the target.
- **The tab does not close** on `Close tab`, and no new tab opens on `New tab`, `Open in background
  tab`, `Define` or `Search this`. Real navigation is deliberately disabled so nothing ever leaves
  the machine.
- **No file downloads** on `Save image`.
- `Back` or `Forward` saying *"No in-session entry behind this one"* with a curtain — the testbed
  refuses to leave the session, because leaving would destroy the unexported log.
- **Silence** on `image · right` and `selection · right`. Those cells are empty on purpose.
- **The panel collapsing when a block starts** and refusing to open until the block ends.
- In blocks **A** and **B**, a prompt naming a page command while pointing at a link or an image.
- A short right-press opening the browser's own menu.
- The browser refusing a clipboard write — that is a browser permission result. Note which browser
  and carry on.

## 12. Things that mean **stop**

Stop the pilot, write down exactly what you saw and which step it was, and report it:

- The guide appears in condition **A** or **C**.
- The guide never appears in **B** or **D**, for a whole block, after clear pauses.
- Plates do not disappear as a stroke adds a direction.
- The guide moves with the pointer instead of staying at the press point.
- The tab actually closes, a real tab opens, or a real file downloads.
- The top band shows a prompt while no block is running.
- Any console error.
- A network request to anything other than `localhost`.
- `--audit` reports a non-zero `INCOMPLETE` count.
- Any trial that cannot be advanced past.

**Do not adjust a step to make it pass.** A pilot that hides a defect is worse than no pilot: the
next people in this chair are real participants.
