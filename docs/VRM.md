# Verification Requirements Matrix

| | |
|---|---|
| **Project** | Prism: Context-Aware Gesture Shortcuts |
| **Author** | Manush Patel |
| **Course** | CSE 518 — Foundations of Human-Computer Interaction, Stony Brook University |
| **Instructor** | Prof. Xiaojun Bi |
| **Date** | September 17, 2026 |
| **Version** | 1.0 |

---

## Verification Methods

Four verification methods are used. **Test** executes the system against controlled inputs (scripted strokes, replayed pointer traces, automated suites, or structured manual checklists) and compares observed behavior to the requirement's acceptance criterion. **Inspection** examines the artifact itself — source code, DOM structure, log schemas, network captures, or accessibility scan output — without exercising runtime behavior end-to-end. **Analysis** derives compliance from collected data by computation: statistical summaries of study measures, latency distributions from instrumented timestamps, or coverage reports. **Demonstration** shows the requirement being satisfied through operation in a realistic scenario without instrumented measurement, and is used where an observable end-to-end behavior is the evidence (e.g., the extension acting on a live page).

**Usability NFRs and the user study.** NFR-03, NFR-04, and NFR-05 are verified through the formal user study (Phase 5): a 2 × 2 within-subjects experiment, N = 16, single ~35-minute session per participant, with counterbalanced condition order. The testbed's trial logs supply command accuracy and selection time per condition; NASA-RTLX responses are collected after each condition block and SUS at session end. Verification is by Analysis of this dataset against the numeric targets (mean accuracy ≥ 80% in contextual+guide, mean selection time ≤ 4.0 s in guided conditions' final block, SUS mean ≥ 68, RTLX mean ≤ 50 in contextual+guide). The study cannot begin until every Must-priority engine and testbed requirement scheduled in Phases 2–4 has passed, since instrument failures would invalidate the collected data.

## Matrix

Phases refer to the project plan: P1 Requirements & user research · P2 Lo-fi prototype & design · P3 Core implementation · P4 Hi-fi build, integration & pilot · P5 User study & verification · P6 Analysis, fixes & final delivery.

| Req ID | Requirement (short) | Method (Test / Inspection / Analysis / Demonstration) | Verification procedure | Pass criterion | Verified in phase | Status |
|---|---|---|---|---|---|---|
| FR-01 | Right-drag > 10 px starts capture | Test | Script right-button drags of 5 px and 30 px against the engine; read engine state from the log | 30 px drag enters capturing state; 5 px drag does not | P2 | Not started |
| FR-02 | Context menu kept for ≤ 10 px right-clicks | Test | Manually right-click (≤ 10 px) and right-drag (30 px) on the testbed; observe native menu | Menu opens for the click; suppressed for the drag | P2 | Not started |
| FR-03 | Coalesced events fully captured | Test | Replay a scripted stroke; compare logged path-point count to the browser-reported coalesced-event count | Counts equal | P2 | Not started |
| FR-04 | 34 px displacement tokenization, 4-way snap, no duplicates | Test | Replay scripted strokes: 100 px down + 100 px right; wavering 200 px down | Sequences are exactly D,R and D respectively | P2 | Not started |
| FR-05 | Unmatched release executes nothing | Test | Draw R,L in page context and release; inspect log and page state | No command executed; engine returns to idle | P2 | Not started |
| FR-06 | Context resolved at press with precedence | Test | Press on a linked image and on selected text inside a link; read resolved context from log | Resolves to image and selection respectively | P3 | Not started |
| FR-07 | Per-context tries; matching against active context only | Test | Execute D starting on body text, then D starting on a link, same session | Scroll-to-bottom fires, then open-in-background-tab fires | P2 | Not started |
| FR-08 | All 16 vocabulary commands implemented | Test | Execute each of the 16 stroke × context cells once in the testbed using a checklist | 16 of 16 produce the listed effect (native or simulated per SRS A-3) | P3 | Not started |
| FR-09 | Command executes on button release | Test | Draw D on a link, hold; then release; observe effect timing in log | No execution while held; execution on release | P2 | Not started |
| FR-10 | Guide appears on 250 ms dwell, from press onward | Test | Hold still 300 ms after the secondary-button press without crossing the 10 px arm gate; hold still 300 ms mid-capture; separately complete a stroke in < 250 ms | Guide shows in both dwell cases and never in the third | P4 | Not started |
| FR-11 | Guide shows all reachable commands with paths | Test | Open guide at stroke start on a link; enumerate rendered entries | Exactly the 4 link commands with paths D, U, L, R | P4 | Not started |
| FR-12 | Guide prunes live on each token | Test | Open guide in page context; emit D; enumerate rendered entries | Exactly 2 entries remain (Scroll to bottom; Close tab via R) | P4 | Not started |
| FR-13 | Guidance-off mode leaves recognition intact | Test | In guide-off mode, dwell 10 s mid-capture, then complete D | No guide renders; command still executes | P3 | Not started |
| FR-14 | Testbed has ≥ 5 targets per context type | Inspection | Run a DOM query counting elements per context marker | ≥ 5 links, ≥ 5 images, ≥ 5 selectable passages, body text present | P3 | Not started |
| FR-15 | Four conditions selectable live | Test | Select each condition in turn; probe guide behavior and vocabulary behavior without reload | All 4 conditions behave per definition; no page reload needed | P3 | Not started |
| FR-16 | One prompt per trial; advance on completion/abandonment | Test | Run a 10-trial block; count prompts and advancement events in the log | Exactly 10 prompts, each advancing correctly | P3 | Not started |
| FR-17 | Full 14-value trial logging (12 always populated) | Inspection | Run a block including its practice trials, export, inspect every record against the FR-17 field list (trial phase and guide trigger included) | All 14 values present, the 12 always-populated ones non-empty, trial phase reading practice or test, guide trigger reading press-hold or mid-stroke wherever a guide onset is present (guide onset and guide trigger empty only where allowed, and empty together) | P3 | Not started |
| FR-18 | NASA-TLX after each block | Test | Complete a condition block; fill the 6 scales; repeat the same condition's block and fill them again; inspect both stored records | 6 values stored per administration, each tagged with participant, condition and run ordinal; the first run reads ordinal 1 and the repeat reads 2, so the two records are distinguishable | P4 | Not started |
| FR-19 | One-file JSON session export | Test | Press Export after a session; parse the downloaded file | Single JSON parses; contains every trial and questionnaire record | P3 | Not started |
| FR-20 | Latin-square ordering by index | Test | Enter indices 1–4; record the four block orders | Four distinct orders forming a 4 × 4 Latin square | P4 | Not started |
| FR-21 | MV3 extension applies technique on live pages | Demonstration | Install the extension; browse to a live article; gesture D on a link; dwell for guide | Link opens in background tab; guide renders reachable commands | P6 | Not started |
| FR-22 | Custom gesture recording persists | Demonstration | Record U,L; bind to scroll-to-top; restart browser; execute | Binding survives restart and executes | P6 | Not started |
| FR-23 | Collision warning on equal/prefix/extension | Test | Attempt to bind D where D exists; attempt a non-colliding bind | Warning + required confirmation for the collision; none otherwise | P6 | Not started |
| FR-24 | Return within 10 px of origin resets prefix and re-blooms guide | Test | In page context with the guide open, emit D, then return the pointer within 10 px of the press origin; read the token sequence from the log and enumerate the rendered guide entries; repeat the return in a guide-absent condition | Token sequence empty; guide lists all 6 page commands again; no guide renders in the guide-absent condition | P4 | Not started |
| NFR-01 | Guide update ≤ 50 ms per token | Analysis | Instrument token-emission and render timestamps; run 100 scripted emissions; compute distribution | 95th percentile ≤ 50 ms | P4 | Not started |
| NFR-02 | Execution ≤ 100 ms; per-event cost ≤ 8 ms | Analysis | Instrument 50 scripted gestures; compute release-to-execution and per-event means | All executions ≤ 100 ms; mean per-event ≤ 8 ms | P4 | Not started |
| NFR-03 | ≥ 80% novice accuracy (contextual+guide) | Analysis | User study (Phase 5, N = 16); compute mean command accuracy in the contextual+guide condition | Mean accuracy ≥ 80% | P5 | Not started |
| NFR-04 | ≤ 4 s mean selection time (guided, final block) | Analysis | User study; compute mean selection time in guided conditions' final block | Mean ≤ 4.0 s | P5 | Not started |
| NFR-05 | SUS ≥ 68; RTLX ≤ 50 (contextual+guide) | Analysis | User study; score SUS and RTLX questionnaires | SUS mean ≥ 68 and RTLX mean ≤ 50 | P5 | Not started |
| NFR-06 | WCAG 2.2 AA on testbed/experimenter UI | Inspection | Run axe-core (or equivalent) scan; manual keyboard-operability pass over all experimenter controls | 0 AA contrast/focus violations; 100% of controls keyboard-operable | P4 | Not started |
| NFR-07 | Local-only data; no PII; consent gate | Inspection | Full session with DevTools network capture; schema review of exported JSON; attempt to start without consent | 0 network requests carry study data; 0 PII fields; start blocked before consent | P4 | Not started |
| NFR-08 | Full suite passes on 3 browsers × 2 OS, mouse + trackpad | Test | Execute the 21-item testbed acceptance checklist — FR-01…FR-20 **and FR-24**; FR-21…FR-23 are the SRS §3.5 extension demonstrator, verified in P6 by Demonstration, and are deliberately excluded — once per browser/OS/input combination, recording the browser build, OS build and input device per cell | All 21 checks pass in each of the 6 browser/OS combinations, mouse and trackpad (12 cells, 252 checks); a check not executed is recorded 'not run', never 'pass' | P4 | Not started |
| NFR-09 | ≥ 90% engine coverage; zero runtime dependencies | Analysis | Run unit-test coverage on tokenizer + trie; serve testbed as bare static files and re-run FR-08 checklist | Coverage ≥ 90% statements; testbed fully functional with no dependencies | P3 | Not started |
| NFR-10 | Deterministic recognition; complete logs | Test | Replay 200 recorded recognitions; audit a full pilot session's log | 0 divergent outcomes; 0 incomplete trial records | P4 | Not started |

**Coverage check:** 34 rows — FR-01…FR-24 and NFR-01…NFR-10, each exactly once, matching SRS v1.0.
