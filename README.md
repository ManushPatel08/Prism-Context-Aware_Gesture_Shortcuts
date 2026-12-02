# PRISM: Context-Aware Gesture Shortcuts

PRISM is a mouse-gesture technique in which **the target under the pointer decides what a stroke means**,
and a **live feedforward guide** shows the available commands when the user hesitates. The same
downward stroke scrolls the page, opens a link in a background tab, saves an image, or looks up selected
text. If the user holds the right button still for 250 ms, a guide blooms around the pointer with every
command reachable in that context, and it drops the ones that can no longer be reached as the stroke
advances. An expert who does not pause never sees it.

CSE 518 Foundations of Human-Computer Interaction, Stony Brook University, Fall 2026 (instructor:
Prof. Xiaojun Bi). Author: Manush Patel.

- **Watch it:** [`presentation/PRISM-demo.webm`](presentation/PRISM-demo.webm), a 2 min 47 s captioned demo
  (no sound) on a live Wikipedia article, the options page and the study testbed
- **Install it:** [PRISM on the Chrome Web Store](https://chromewebstore.google.com/detail/dffefhigobgkdlfhgcogefngbkffkphn) (version 1.1.1)
- **Read about it:** [`presentation/PRISM-report.pdf`](presentation/PRISM-report.pdf), the project report
  (technique, system, user study and results)
- **Talk:** [`presentation/PRISM-slides.pptx`](presentation/PRISM-slides.pptx) and its script,
  [`presentation/SCRIPT.pdf`](presentation/SCRIPT.pdf)

## Contents

1. [How the code is organized](#how-the-code-is-organized)
2. [The shared engine: `src/engine/`](#the-shared-engine-srcengine)
3. [The study testbed: `src/testbed/`](#the-study-testbed-srctestbed)
4. [The Chrome extension: `src/manifest.json` and `src/extension/`](#the-chrome-extension-srcmanifestjson-and-srcextension)
5. [Tools: `tools/`](#tools-tools)
6. [Tests: `tests/`](#tests-tests)
7. [Documents: `docs/` and the rest of the repository](#documents-docs-and-the-rest-of-the-repository)
8. [Running it](#running-it)
9. [Data and privacy](#data-and-privacy)

## How the code is organized

PRISM is plain JavaScript (ES modules) with **no runtime dependencies and no build step**: the browser
loads the files in `src/` exactly as they are written. The code has one engine and two programs that
use it:

```mermaid
flowchart LR
  subgraph ENGINE["src/engine/ (shared, pure)"]
    TC["trigger-controller.js<br/>right-drag arming,<br/>context-menu gate"] --> EN["engine.js<br/>runs a command<br/>only on release"]
    TK["tokenizer.js<br/>path to U/D/L/R tokens"] --> EN
    CR["context-resolver.js<br/>page, link, image<br/>or selection"] --> EN
    TR["trie.js<br/>one trie per context"] --> EN
  end
  subgraph GUIDE["guide (in src/testbed/)"]
    G["guide.js<br/>dwell and drawing"] --- GP["guide-prune.js<br/>drop what is unreachable"]
    CM["commands.js<br/>the 16-command vocabulary"]
  end
  ENGINE --> TB["Study testbed<br/>src/testbed/main.js"]
  GUIDE --> TB
  ENGINE --> EX["Chrome extension<br/>src/extension/gesture-host.js"]
  GUIDE --> EX
  EX --> BG["background.js<br/>service worker:<br/>real browser commands"]
```

The extension does not copy the engine or the guide. It imports the same files at run time (they are
listed as `web_accessible_resources` in `src/manifest.json`), so the product runs the code the study
validated.

```
src/
  engine/         the recognition engine, shared by both programs (5 modules)
  testbed/        the study instrument: a local web app, plus the guide and the vocabulary
  extension/      the Chrome extension's own code
  manifest.json   the extension manifest: the extension's root folder is src/, not src/extension/
  icons/          extension icons
tests/            1,005 automated tests (Node's built-in test runner), one file per module
tools/            development and study tools: server, replay, live-site check, audits, session console
docs/             requirements, study protocol, design notes, decision log, report source
presentation/     the report, the slides, the talk script and the demo video
store-assets/     Chrome Web Store screenshots and promo images
```

## The shared engine: `src/engine/`

Five small modules. The tokenizer and the tries touch no browser objects at all, and the trigger
controller and the resolver receive the DOM by injection, so the same code runs in Node tests, in the
replay tool and in the browser.

| File | What it does |
| --- | --- |
| `trigger-controller.js` | A state machine (*idle → pending → capturing*) on the right button. It arms a stroke once the pointer has moved more than **10 px**, suppresses the browser's context menu on that same condition (so a plain right-click keeps its menu), and collects every coalesced pointer sample. |
| `tokenizer.js` | Turns the pointer path into direction tokens: a token is emitted when the pointer has moved more than **34 px** from the last anchor, snapped to U, D, L or R (an exact 45° tie goes to the vertical axis). A token equal to the previous one is never repeated. |
| `context-resolver.js` | Decides, at the moment of the press, whether the stroke is on a **selection, image, link or page** (in that order of precedence) and freezes that answer for the whole stroke. |
| `trie.js` | One trie of token sequences per context. A lookup returns *exact*, *prefix* or *none*, and `reachableFrom(context, prefix)` returns every command still reachable, which is what the guide draws. |
| `engine.js` | Wires the four together and decides only *when* a command runs: on release of the button, on a complete gesture, never on a prefix or an unmatched stroke. |

## The study testbed: `src/testbed/`

A static web page that runs the user study on the study machine. It makes no network requests, keeps
everything in the browser, and saves each session as a local JSON file.

| File | What it does |
| --- | --- |
| `index.html`, `testbed.css` | The study page: an article with links, images, selectable passages and plain text to start strokes on, the prompt bar, the consent screen and the experimenter panel. |
| `main.js` | The wiring: connects the engine, the guide, the trial engine, the logger and the panel. |
| `commands.js` | The study vocabulary (16 commands in 4 contexts) and what each command does in the testbed. The six commands a web page cannot perform on itself (close tab, new tab, open in background tab, open in new window, bookmark, save image) are simulated with a visible effect, and define, search and open image in tab announce the address instead of opening it. |
| `guide.js`, `guide.css` | The feedforward guide: detects the 250 ms / 5 px dwell, then draws every reachable command as a path from the press point ending in a labelled plate. |
| `guide-prune.js` | On every new token, rebuilds the guide from the trie's answer so that unreachable commands disappear, and resets it when the pointer returns to the press point. |
| `conditions.js` | The four study conditions: fixed or context-aware vocabulary, guide on or off. |
| `ordering.js` | The Williams-square order of the four conditions for each participant. |
| `trial-engine.js` | Shows one prompt at a time, advances on a completed or abandoned stroke, and never tells the participant whether a trial was right. |
| `logger.js` | The 14-field trial record (participant code, condition, trial, prompted and executed command, context, tokens, correctness, stroke path, timestamps, guide trigger) and the consent gate. |
| `questionnaires.js` | NASA-RTLX after every block and the System Usability Scale at the end. |
| `export.js` | Saves the whole session as one JSON file on the local machine. |
| `instrumentation.js` | Measures guide-update and command latency. |
| `panel.js` | The experimenter panel: participant code, condition, block order and export. |

## The Chrome extension: `src/manifest.json` and `src/extension/`

A Manifest V3 extension that carries the technique onto any `http(s)` website. **Its root folder is
`src/`**, because the manifest must be able to reach `src/engine/` and `src/testbed/`.

| File | What it does |
| --- | --- |
| `content.js` | The content script injected into every page. Content scripts cannot be ES modules, so it loads `gesture-host.js` with a dynamic `import()`. |
| `gesture-host.js` | Runs the technique on a live page: it creates the engine and the guide, resolves the context, and sends each command to the right place. |
| `site-context.js` | Works out what a press really landed on in real websites: links inside shadow DOM, transparent overlays on pictures, selections inside text fields. |
| `frame-shield.js` | Keeps a stroke alive when the pointer passes over an iframe, by switching off pointer events on frames during the stroke and restoring them afterwards. |
| `commands-bridge.js` | Performs each command for real on the page (scrolling the nearest scrollable container, copying, looking up), or hands it to the service worker. |
| `background.js` | The service worker: commands only an extension may run, such as background tabs, new and incognito windows, bookmarks, closing and reopening tabs, and downloads. |
| `extra-commands.js` | The three commands only the extension has (reopen closed tab, new incognito window, open link in incognito window). |
| `bindings.js` | Custom gestures: the commands a user may bind, and the check that warns when a new gesture equals, extends or is a prefix of an existing one. |
| `settings.js` | The three settings: trackpad mode (Alt + left-drag acts as a right-drag), larger strokes (20 px to arm, 60 px per token), and sites where PRISM is off. |
| `options.html`, `options.js` | The options page: settings and the gesture recorder. |

`src/extension/README.md` is the operator guide for loading and checking the extension by hand.

## Tools: `tools/`

All tools use Node's built-in modules only.

| Path | What it does |
| --- | --- |
| `serve.mjs` | A local static server for the testbed and the engine-check page (`npm run serve`). |
| `check-syntax.mjs` | Syntax-checks every `.js` and `.mjs` file (`npm run check`). |
| `replay/` | Replays 200 recorded and synthetic strokes through the engine and checks that every outcome is identical (`node tools/replay/replay.mjs`; `fixtures/` holds the strokes). |
| `e2e/` | The live-website check: loads the unpacked extension in a throwaway headless Chrome profile and tests it on twelve popular sites (`npm run e2e:sites`). |
| `audit/` | The privacy audit (no network requests, no personal data) and the accessibility audit of the testbed. |
| `session/launch.mjs` | Starts a smoke, pilot or study session in a clean Chrome profile and saves exports into `data/` (`npm run session:study`). |
| `pilot/` | The session console used to run the study sessions: it drives the testbed, checks every export and writes a session record (`npm run pilot`). |
| `pack-extension.mjs` | Builds the extension ZIP that is uploaded to the Chrome Web Store (`npm run pack`, into `dist/`). |
| `engine-check/` | A browser page that exercises the real engine modules by hand. |
| `trigger-pilot/` | The early trigger pilot that chose right-drag as the gesture trigger. |
| `icons/` | Generates the extension icons and the store promo images. |

## Tests: `tests/`

One `*.test.js` file per module or feature: the engine (`tokenizer`, `trie`, `context-resolver`,
`engine`), the testbed (`guide`, `guide-prune`, `commands`, `conditions`, `ordering`, `trial-engine`,
`logger`, `questionnaires`, `instrumentation`, `testbed-integration`), the extension (`extension-*`,
`bindings`) and the tools (`replay`, `pilot-console`, `session-launch`, `e2e-helpers`). They use only
`node:test` and `node:assert`.

## Documents: `docs/` and the rest of the repository

| Path | What it holds |
| --- | --- |
| `docs/SRS.md`, `docs/VRM.md`, `docs/PLAN.md` | The requirements (23 functional, 10 non-functional), how each is verified, and the schedule. |
| `docs/protocol/` | The study protocol, the consent text, the pilot guide and the recruiting plan. |
| `docs/pipeline/` | The working record: the decision log (`DECISIONS.md`), verification and audit results, the KLM estimate, and the task lists of each phase. |
| `docs/design/` | The low-fidelity layout and the walkthrough of the testbed. |
| `docs/extension/` | The extension's privacy policy and its Web Store listing text. |
| `docs/memos/` | The prior-art search and the trigger-pilot memo. |
| `docs/report/` | The report's source (`report.html`) and figures; the PDF in `presentation/` is printed from it. |
| `PRISM-HANDOFF.md` | The project log, phase by phase. |
| `PrismProposal.pdf` | The original project proposal. |
| `research_notes/`, `reports/` | Notes on further gesture features. |

## Running it

Requirements: [Node.js](https://nodejs.org/) 20 or newer and Google Chrome. There is nothing to
install: `npm install` is not needed.

| Goal | Command |
| --- | --- |
| Run every check | `npm run verify` (syntax check, then all 1,005 tests) |
| Engine coverage | `npm run coverage` |
| Replay the 200 strokes | `node tools/replay/replay.mjs` |
| Open the study testbed | `npm run serve`, then open <http://localhost:8080/src/testbed/index.html> |
| Try the extension from source | Chrome → `chrome://extensions` → turn on Developer mode → **Load unpacked** → choose the `src/` folder |
| Check the extension on live websites | `npm run e2e:sites` |
| Build the Web Store package | `npm run pack` |

To use PRISM: press and hold the right mouse button on a page, link, image or selected text. Hold still
for a moment to see the guide, then move in a direction and let go. A right-click that barely moves still
opens the normal menu.

## Data and privacy

- No participant data is in this repository. Study sessions are saved to `data/`, which `.gitignore`
  excludes; participants are identified only by codes (P-01 to P-16).
- The testbed makes no network requests; the privacy audit and a recorded network capture
  (`docs/pipeline/nfr07-capture-2026-09-22.har`) show only local file loads.
- The extension sends nothing anywhere. Its only network traffic is what a user's own command does,
  such as opening a link. Privacy policy: [`docs/extension/PRIVACY.md`](docs/extension/PRIVACY.md).

## License

MIT. See [LICENSE](LICENSE).
