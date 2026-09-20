# PRISM — Extension Demonstrator Task Board

An **out-of-order slice of PLAN Phase 6**, at the student's request. Read `docs/pipeline/CONTEXT.md` first.
Requirements: **FR-21, FR-22, FR-23** — all **Could** priority, all first-to-cut.
**The study instrument outranks this absolutely: nothing here may touch `src/testbed/` or `src/engine/`.**

---

## X-T0 — Retire the extension-directory guard

- **ID:** X-T0
- **Goal:** `tests/scaffold.test.js` asserts the extension directory does not exist. It is the last of the phase-boundary guards and it will block every task here. This guard has already blocked two phases; retire it deliberately rather than discovering it twice more.
- **Files:** `tests/scaffold.test.js`
- **Refs:** `docs/pipeline/CONTEXT.md`; `docs/SRS.md` §3.5, NFR-09
- **Approved deps:** none
- **Acceptance criteria:**
  1. The assertion that the extension directory must not exist is removed. It has reached the last boundary in the plan, so there is nothing further to move it to — **delete it, and say in a comment that the guard chain ends here and why.**
  2. Every other assertion stays intact: zero dependencies, zero devDependencies, `type: module`, `private: true`, the verification scripts, `node_modules` absent, scaffold paths.
  3. Re-check the scaffold-path assertions against the current tree and fix any that have gone stale.
  4. Do not touch any file but `tests/scaffold.test.js`.
  5. `npm run verify` exits 0; report the test count.
- **Dependencies:** none
- **Status:** DONE (guard chain ends here, deleted deliberately with a comment; 597 tests. A security classifier flagged it — lead verified the diff: one file, exactly the scoped change.)

## X-T1 — MV3 skeleton and engine loading

- **ID:** X-T1
- **Goal:** A loadable MV3 extension that successfully imports the real engine into a content script. This is the risky part; do it before anything depends on it.
- **Files:** `src/extension/manifest.json`, `src/extension/content.js`, `src/extension/background.js`, `src/extension/README.md`
- **Refs:** `docs/SRS.md` FR-21, §2.3, §2.4 constraint 5, A-10, NFR-09; `docs/VRM.md` FR-21 row
- **Approved deps:** none
- **Acceptance criteria:**
  1. A valid MV3 `manifest.json` (manifest_version 3, service worker, content script, minimal permissions — justify each permission in a comment; do not request `<all_urls>` if a narrower match works).
  2. The content script loads `src/engine/` modules **by dynamic import from `web_accessible_resources`**, not by copying engine code and not via a bundler. If this proves impossible, **stop and report** — do not copy the engine as a workaround.
  3. The extension loads unpacked in Chrome with no console errors on an ordinary article page.
  4. `README.md` gives the operator numbered steps to load it unpacked, and states A-10's limitation plainly: it cannot act on `chrome://` pages, the Web Store, or the new tab page.
  5. **No file under `src/engine/` or `src/testbed/` is modified.** Report the result of checking this.
  6. `npm run verify` exits 0.
- **Dependencies:** X-T0
- **Status:** DONE via X-T1b. Original manifest placement could not reach the engine; builder escalated instead of copying.

## X-T2 — The technique on live pages

- **ID:** X-T2
- **Goal:** FR-21 proper — contextual vocabulary and the feedforward guide working on a real web page.
- **Files:** `src/extension/gesture-host.js`, `src/extension/commands-bridge.js`, `tests/extension-host.test.js`
- **Refs:** `docs/SRS.md` FR-21, §3.2 vocabulary, FR-06, A-7, A-10; `docs/VRM.md` FR-21 row
- **Approved deps:** none
- **Acceptance criteria:**
  1. Right-drag on a live page resolves context by the same precedence as the testbed (selection > image > link > page) and matches against the same per-context tries.
  2. The feedforward guide blooms on dwell and prunes on each token, reusing `guide.js` and `guide-prune.js` rather than a second renderer.
  3. Commands that the extension **can** perform natively (open in background tab, open in new window, close tab, new tab, bookmark) are performed natively via the service worker — that is the entire point of the demonstrator versus the testbed's simulations (A-3).
  4. **FR-02 holds on live pages:** a ≤ 10 px right-click still opens the page's native context menu.
  5. Graceful on pages the extension cannot touch (A-10): no console errors, no half-initialised state.
  6. Unit tests cover the host's context resolution and command dispatch with injected DOM and a stubbed `chrome` API; the browser half is demonstration, recorded for the operator.
  7. **No file under `src/engine/` or `src/testbed/` is modified.**
  8. `npm run verify` exits 0.
- **Dependencies:** X-T1
- **Status:** DONE (28 tests, 625 total. Never installs a contextmenu listener, so FR-02 cannot break on live sites. Five commands performed natively via the service worker.)

## X-T3 — Custom gestures with collision warning

- **ID:** X-T3
- **Goal:** FR-22 and FR-23 — record a gesture, bind it, persist it, and refuse to let it silently shadow another.
- **Files:** `src/extension/options.html`, `src/extension/options.js`, `src/extension/bindings.js`, `tests/bindings.test.js`
- **Refs:** `docs/SRS.md` FR-22, FR-23; `docs/VRM.md` FR-22, FR-23 rows; `src/engine/trie.js` (prefix logic already exists)
- **Approved deps:** none
- **Acceptance criteria:**
  1. **FR-22:** the user records a direction sequence, binds it to a command from a **fixed** list, and the binding survives a browser restart (`chrome.storage.local`). The VRM's own case must work: record `U,L`, bind to scroll-to-top, restart, execute.
  2. **FR-23:** at creation time, warn when the new sequence **equals**, **prefixes**, or **extends** an existing sequence in the same context, and require explicit confirmation to save. Use the trie's existing prefix walk — do not write a second matcher.
  3. The three collision kinds are distinguished in the warning text, because they shadow differently: an equal sequence replaces, a prefix makes the longer one unreachable, an extension makes itself unreachable.
  4. A non-colliding binding saves with no warning.
  5. Custom bindings never corrupt the study vocabulary — the testbed's tries are untouched at runtime.
  6. Tests cover all three collision kinds, the non-colliding case, and persistence round-trip with a stubbed `chrome.storage`.
  7. **No file under `src/engine/` or `src/testbed/` is modified.**
  8. `npm run verify` exits 0.
- **Dependencies:** X-T2
- **Status:** DONE via X-T3b (19 tests, 644 total). Options page, chrome.storage.local, three collision kinds distinguished.

## X-T4 — Demonstration record

- **ID:** X-T4
- **Goal:** The evidence FR-21/22/23 actually require — they are verified by **Demonstration**, which means an operator on a live page, not a unit test.
- **Files:** `docs/pipeline/VERIFICATION-EXT.md`
- **Refs:** `docs/VRM.md` FR-21, FR-22, FR-23 rows; `docs/pipeline/VERIFICATION-P4.md` (format)
- **Approved deps:** none
- **Acceptance criteria:**
  1. One row per requirement: the VRM's procedure, what was run, observed result, pass/fail, evidence.
  2. A **numbered operator script**, self-contained: load unpacked, open a named live article, gesture D on a link, dwell for the guide, record a custom gesture, restart Chrome, confirm it survives, attempt a colliding bind.
  3. Rows are **AWAITING OPERATOR** until a human has run them. Do not mark a Demonstration row passed from unit tests.
  4. States plainly that these are **Could**-priority rows and that the study does not depend on any of them.
  5. `npm run verify` exits 0.
- **Dependencies:** X-T3
- **Status:** DONE (VERIFICATION-EXT.md + refreshed README. All three rows AWAITING OPERATOR — Demonstration is not discharged by unit tests.)

---

## X-T1b, X-T3b — added mid-phase

- **X-T1b** — move the extension root to `src/` so the live engine is reachable. **DONE.**
- **X-T3b** — close three storage-permission gaps left outside X-T3's file list. **DONE.**

---

## Phase status — code-complete, NOT closed

All tasks DONE. `npm run verify` exit 0, **644 tests**. `src/engine/` and `src/testbed/` **untouched across the entire phase** — the standing constraint held.

**FR-21, FR-22, FR-23 are all AWAITING OPERATOR.** They are verified by Demonstration; 644 unit tests do not discharge that. The 22-step script is in `docs/pipeline/VERIFICATION-EXT.md` §4.

---

## Incident log

_(one line per incident: task, cause, action)_

- X-T1 — Chrome resolves extension resources only beneath the manifest folder and normalises `..` away, so `src/engine/` was unreachable from `src/extension/`. Builder escalated rather than copying the engine → lead ruled **`src/` becomes the extension root**; a copy step was available under SRS §2.4 c5 (which scopes the no-build rule to the testbed) and was rejected anyway, because a copied engine can drift from the one the study validated.
- X-T3 — blocked by three changes in files outside its list (`commands-bridge.js`, `background.js`, `content.js`), leaving the suite red at 643/1. **Lead spec error** — the second this phase, after omitting `src/manifest.json` from X-T2 whose criteria required editing it. Fixed by **X-T3b**; the failing assertion was fixed in the code, never weakened.
- X-T0 — a security classifier flagged the subagent for deleting a test. Lead inspected the diff before accepting: one file, exactly the scoped change, NFR-09 assertions intact. **False positive**, but the shape of the action (an agent deleting a test) is worth flagging.
