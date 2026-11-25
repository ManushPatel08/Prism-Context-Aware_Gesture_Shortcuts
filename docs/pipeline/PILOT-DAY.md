# PRISM pilot: the run order for the day

`docs/protocol/PILOT-GUIDE.md` is still the authority for **what** to say, watch and record. This page
replaces only its **mechanics**. Where the two differ, this page wins on mechanics and the guide wins
on everything else.

**The pilot console does the paperwork.** `npm run pilot` opens the session Chrome with the testbed in
the first tab and the **Pilot console** in the second. The console walks you through guide §5 in
order. Every announcement, probe and debrief question it shows is extracted word for word from the
guide and `CONSENT.md` at start-up, and it refuses to start if one cannot be read. Nothing needs
printing except, optionally, the consent copy the piloter keeps (a button on the consent screen).

**Two rulings by the student, 2026-11-24, change guide §5 for this pilot:**

1. **No setup screen, no §5.1 familiarisation script, no demonstration.** The piloter gets the
   consent text and each block's §5.2 announcement, and nothing else; block 1 starts straight after
   consent. So the pilot no longer tests the study's familiarisation (the 5-minute script NFR-03
   assumes), and everyone starts cold. Expect block 1's practice to be rough in every condition.
2. **The guide-off blocks (A and C) stay, and either can be skipped.** See *Skipping a guide-off
   block* below.

## What you need

- **3–4 people, or more if you can get them,** who have never seen PRISM and **will never be study
  participants**. Friends or classmates are fine. About **75 minutes** each.
- **A mouse and the laptop's trackpad**, both working. Sessions run on the mouse; the trackpad is
  used in one 5-minute probe afterwards.
- The laptop on mains power, **Do not disturb on**, other apps closed.

## The day

1. **Bench check, before anyone arrives (5 min): `npm run pilot:bench`.** You play the piloter. Tick
   consent on the testbed; then a card at the top of the page tells you each move:
   - condition D: press, down, hold still, move right, release;
   - condition C, then A: press, down, hold still for 10 s, release.

   The console checks the guide's §3 step 5 list itself:
   - the guide blooms at the press point with two plates;
   - Scroll to bottom goes and Close tab reads *release now*;
   - SIMULATED Close tab, and the tab stays;
   - nothing is drawn in C or A;
   - export works, zero console errors, nothing off the machine.

   **PASS →** press *Delete the bench export*, then *Close Chrome*. **FAIL → run no piloter; tell Claude.**
2. **Each piloter (75 min): `npm run pilot`.** It takes the next free number, up to 15. Numbers 1–4
   are the four block orders; 5–8 run them again in the same cycle, and so on. To pick one yourself:
   `npm run pilot -- --piloter=5`. A run closed before consent keeps no files and takes no number.
   Follow the console from top to bottom:

   | Step | What you do | What the console does |
   |---|---|---|
   | Consent | Optionally tick *Skip both guide-off blocks*; print their consent copy if you like; say the one line; they read on screen, then tick and press Start session themselves | Picks the slot and shows the block order; enters the participant index; checks P-0n, the ordering index and the block order; goes straight to block 1 |
   | Blocks 1–4 | Read the §5.2 announcement; press **Start practice (4)** once; after practice press **Start logged block (24)**, or skip a guide-off block; say the §5.3 / §5.4 lines when the questionnaires appear | Selects the condition and 4 practice trials; locks *Start practice* once it has run and *Start logged* until it has; keeps the testbed on the right condition between blocks; warns if practice runs twice or a block starts without it; exports after every rating set; names, checks and audits each file; comes back by itself |
   | Final | — | §8.1 completeness on `P-0n_final.json`, or on the last block's export after a skip |
   | Trackpad probe | Hand them the trackpad; read out each card | Sets condition D; shows the 8 strokes one at a time; scores each (first time / retry / never) |
   | Two-token probe | Back to the mouse | Hold-still plates, Close tab, New tab, then C from memory; records pauses and *release now* |
   | Debrief | Ask the 7 questions in order; type their words | Saves as you type |
   | Review | After they leave: fill what only you saw | Shows §8.2, the press tally, per-block counts, timing |

   **Save the record and close Chrome** writes these to `data\pilot\`:
   - `P-0n.pilot-record.json` and `.md`;
   - `P-0n_network.har`, which replaces the F12 HAR, for every piloter;
   - `PILOT-SUMMARY.md`.

   The terminal then prints the summary.
3. **After each piloter:** tell Claude **"piloter n done"**. Claude reads the record and checks it.
4. **After the last piloter:** Claude writes the §10 summary from `PILOT-SUMMARY.md` and the records.
   **The threshold ruling is the student's, and it comes after the evidence.** If it changes code,
   every pilot session is void and the pilot re-runs.

**Withdrawal.** *Stop / withdraw* (top right) shows the guide's one neutral question. *Delete
everything* removes every `P-0n` file in `data\pilot\` and closes Chrome.

## Skipping a guide-off block

A piloter with no script has never been told what a stroke is, so a guide-off block can leave them
with nothing to go on. The console gives you two ways out; B and D always run.

- **Before the session:** on the consent screen, tick *Skip both guide-off blocks (A and C) for this
  piloter*. Only B and D run. You can untick it until block 1 starts.
- **When you reach one:** a guide-off block's screen has *Skip block k…*, available before its
  practice, after its 4 practice trials (instead of the 24 logged ones), or after it ended early. It
  asks once, with a box for why, and cannot be undone. A block that is running cannot be skipped; let
  the practice finish first.

**What a skip costs.** The testbed asks its final questionnaire (SUS) only after four completed
blocks, so **a piloter with any skip has no SUS**. The last block's export
(`P-0n_after-block-n.json`) becomes the session's last record, and §8.1 is held to the blocks that
ran: 28 records each, plus any practice the skipped block left behind, one rating set per block. The
testbed numbers blocks by how many it has completed. After a skip, its "block n of 4" runs behind
the console's count, and the console says so on the block screen. The record, the Markdown sheet
and `PILOT-SUMMARY.md` list every skip and the reason you typed.

## What the console watches, and what it leaves to you

It raises a red **Stop** for every §12 rule a browser can see:
- any console error;
- any request off the machine;
- a real tab opening, or the testbed tab closing;
- a real download;
- a page reload;
- the guide recorded in A or C;
- an incomplete record;
- a block in the wrong condition;
- the participant ID or ordering index not filling in.

It flags a guide-on block with no guide onset for you to judge. It never shows accuracy or dead-band
numbers while the piloter can see the screen.

**Yours to watch, as before:**
- the guide following the pointer, or plates not pruning, during the session;
- a trial that won't advance;
- everything a person says or does.

The console's press counter sees every right-press, trials and reading alike, so the §6.2 tally is
filled in. Your job there is what they said and where they looked.

## What changed from the guide

| Guide says | Now |
|---|---|
| §5 step 5: read §5.1 aloud and demonstrate | **Removed** (student's ruling, 2026-11-24). Block 1 follows consent |
| §5 steps 6–11: every block runs in full | A guide-off block (A, C) may be skipped; a skip means no SUS (above) |
| §1 checklist, §6.1 device line | Checklist in *What you need* above; the device question is in Review |
| §3 steps 1, 3, 6: start the server, open the testbed, fresh Chrome profile | `npm run pilot` does all three, maximised (F-13) |
| §3 step 2: expect `pass 567` | 1,004 tests on 2026-11-24 (983 + the console's 21) |
| §3 step 4 and §8.3: DevTools Network capture, piloter 1 | Recorded through Chrome's debugging pipe for every piloter: `P-0n_network.har` (request list, no bodies) |
| §3 step 5: the bench check by eye | `npm run pilot:bench`, scored by the console; files to `data\smoke\` |
| §5 steps 4, 6, 8, 13: enter the index, select the condition, set practice, export and rename | Done by the console; files named by content in `data\pilot\` |
| §6–§9 paper sheets | The console's fields, saved as you type, written to `P-0n.pilot-record.md` |
| §8.1, §8.2 in a terminal | Run by the console on every export; shown in Review and the record |
| §5.5 withdrawal: delete `PILOT-n_*.json` | *Stop / withdraw* deletes every `P-0n` file while they watch |

## If the console is not wanted

`npm run session:pilot` is the plain launcher. It opens the same clean Chrome on the testbed and files
the exports when Chrome closes. `docs/pipeline/pilot-packet.html` is the printed packet for that way
of running it.

Before the day you can prove the console works with **`npm run pilot:selftest`** (about 3 minutes, a
visible Chrome). A synthetic piloter runs all 4 blocks, both probes and the debrief, in a throwaway
folder that is deleted afterwards. Nothing is written to `data\`. `npm run pilot:selftest -- --skip`
does the same with A skipped before it starts and C skipped after its practice.

## Stop rules (guide §12, unchanged)

**Stop the pilot if any of these happens:**
- the guide appears in A or C;
- the guide never appears in B or D after clear pauses;
- plates don't prune;
- the guide follows the pointer;
- a real tab closes or opens, or a real file downloads;
- any console error;
- any non-localhost network request;
- the audit reports an incomplete record;
- a trial can't be advanced past.

**Never adjust a step to make it pass.**
