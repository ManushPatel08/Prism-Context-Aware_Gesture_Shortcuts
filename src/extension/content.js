/**
 * PRISM extension demonstrator — content script (SRS FR-21, §3.5).
 *
 * THE CONSTRAINT THIS FILE EXISTS TO SATISFY
 * ------------------------------------------
 * An MV3 content script is a **classic script, not an ES module**. A top-level
 * `import` here is a syntax error, and the manifest offers no `"type":
 * "module"` for content scripts. The engine (`src/engine/`) and the guide
 * (`src/testbed/guide.js`, `guide-prune.js`) are ES modules and must not be
 * forked, copied or bundled (SRS §2.4 constraint 5, NFR-09: zero dependencies,
 * no build step).
 *
 * The way through is dynamic import from the extension's own origin: the
 * modules are declared in `web_accessible_resources`, and this script does
 * `await import(chrome.runtime.getURL('extension/gesture-host.js'))` from
 * inside an async function. What comes back is a real ES module graph, so
 * `gesture-host.js`'s own relative imports (`../engine/…`, `../testbed/…`)
 * resolve normally against the extension origin — which is why every module in
 * that graph is web-accessible and why this file imports only the two entry
 * points and lets the graph do the rest.
 *
 * WHERE THIS FILE SITS
 * --------------------
 * The extension root is `src/` (DECISIONS.md, "Extension demonstrator — X-T1
 * blocker"): Chrome resolves resources only beneath the manifest's own folder
 * and normalises `..` away, so with the manifest in `src/extension/` the engine
 * was unreachable. `src/manifest.json` therefore names this file as
 * `extension/content.js`, and `engine/…` IS `src/engine/`, `testbed/…` IS
 * `src/testbed/` — plain subdirectories of the root, no links and no copies.
 * There is exactly one engine and one guide, the tested ones, and the
 * demonstrator runs those.
 *
 * WHAT THIS FILE DOES, AND WHAT IT LEAVES ALONE
 * ---------------------------------------------
 * It is a bootstrap and nothing else: check the page is one we may serve
 * (A-10), import the modules, read the saved custom bindings, build the effects
 * stack, start the host, and log one line of evidence. Every decision about the
 * technique — the trigger, the context, the guide, FR-02's menu gate — belongs
 * to the imported modules.
 *
 * FR-22 lands here as two lines and no logic: `bindings.js` returns the merged
 * trie and the custom-hit resolution, this file reads `chrome.storage.local`
 * once per injection and hands both to the host. Because the read happens on
 * every injection and storage outlives the browser process, a gesture recorded
 * in the options page is live on the next page load — including the first one
 * after a restart, which is what FR-22 actually asks for.
 *
 * FR-02, on real websites. Nothing in this file installs a `contextmenu`
 * listener or calls `preventDefault()`. A ≤ 10 px right-click opens the site's
 * own menu exactly as the site intended, guide bloomed or not; the gate is the
 * trigger controller's, decided on distance.
 *
 * W-T33 — REACHING MORE SITES
 * ---------------------------
 *   - It runs at `document_start`, before any page script, and every gesture
 *     listener goes on the *window* in the capture phase (`createCaptureTarget`
 *     for the pointer events, the window itself for FR-02's gate), so a site
 *     that stops propagation cannot hide a press. The context guard is
 *     installed on the same target and phase *before* `host.start()`, so it
 *     still runs before the host's press handler. Nothing touches
 *     `document.body`: the guide lives in a closed shadow root on `<html>`
 *     (`createGuideMount`), attached at the first press, and that root loads
 *     `testbed/guide.css` itself. Nothing is added to `<head>`.
 *   - In a sub-frame (`all_frames`) it does not start until the frame's
 *     viewport is at least `MIN_FRAME_WIDTH_PX` x `MIN_FRAME_HEIGHT_PX`, checked
 *     at load and on every `resize`, so a tiny ad frame is never touched. A
 *     frame with no URL of its own (`about:blank`, `blob:`) is served as the
 *     http(s) origin that made it.
 *   - Re-injection (the service worker attaches this file to tabs that were
 *     already open after an install or update). A second copy in a frame
 *     whose first copy is alive returns at once. A first copy left behind by
 *     the old extension (its runtime is dead: `window.__prism.isAlive()`
 *     answers false, or it predates that check) is taken down **silently** —
 *     no "reload this page" notice — and this copy starts fresh.
 */

'use strict';

(() => {
  /** Log prefix, so an operator can filter devtools by "PRISM". */
  const TAG = '[PRISM]';

  /** Schemes the demonstrator can act on (A-10). */
  const SUPPORTED_PROTOCOLS = ['http:', 'https:'];

  /**
   * Frames with no URL of their own, which the manifest's `match_about_blank`
   * and `match_origin_as_fallback` hand us by the origin that created them.
   */
  const INHERITING_PROTOCOLS = ['about:', 'blob:'];

  /** W-T33: the smallest sub-frame viewport the demonstrator starts in, px. */
  const MIN_FRAME_WIDTH_PX = 200;
  const MIN_FRAME_HEIGHT_PX = 150;

  /**
   * This copy's own runtime, captured once. A copy left behind by an update
   * keeps the dead one, so asking it is how that copy answers "am I alive".
   */
  const ownRuntime = (() => {
    try {
      return typeof chrome === 'object' && chrome !== null ? chrome.runtime ?? null : null;
    } catch {
      return null;
    }
  })();

  /**
   * Whether this script's extension context is still alive. When the extension
   * is disabled, reloaded or auto-updated, Chrome leaves this script running in
   * the tabs already open but kills its runtime: `chrome.runtime.id` reads
   * `undefined` from then on. The standard check, and it never throws.
   *
   * @returns {boolean} whether this copy's `chrome.runtime` can still be used
   */
  function isContextValid() {
    try {
      const id = ownRuntime?.id;
      return typeof id === 'string' && id.length > 0;
    } catch {
      return false;
    }
  }

  /**
   * @param {unknown} previous the `window.__prism` a previous copy left
   * @returns {boolean} whether that copy is alive. One without `isAlive` was
   *   built before W-T33, and no such build can be current while this file
   *   runs, so it is not.
   */
  function isPreviousAlive(previous) {
    if (previous === null || typeof previous !== 'object' || typeof previous.isAlive !== 'function') {
      return false;
    }
    try {
      return previous.isAlive() === true;
    } catch {
      return false;
    }
  }

  /**
   * Take a dead previous copy off the page without a word: its listeners, its
   * guide, its banner, its effects. Never its guard's `invalidate()`, which
   * would show "reload this page" for a page that no longer needs it.
   *
   * @param {unknown} previous the `window.__prism` a previous copy left
   * @returns {void}
   */
  function retirePrevious(previous) {
    if (previous === null || typeof previous !== 'object') return;
    if (typeof previous.retire === 'function') {
      try {
        previous.retire();
      } catch {
        // The page must never see an error from a copy that is leaving.
      }
      return;
    }
    // A build from before W-T33 exposed only its parts.
    const steps = [
      () => previous.guard?.uninstall?.(),
      () => previous.host?.stop?.(),
      () => previous.effects?.destroy?.(),
      () => previous.announcer?.destroy?.(),
      () => {
        // And the stylesheet it put in <head>.
        const links = document.querySelectorAll?.('link[data-prism-guide-styles]') ?? [];
        for (const link of Array.from(links)) link.parentNode?.removeChild(link);
      },
    ];
    for (const step of steps) {
      try {
        step();
      } catch {
        // As above: best-effort, and silent.
      }
    }
  }

  /** Guard against a second injection into the same frame (W-T33: unless the first is dead). */
  if (window.__prismDemonstratorLoaded === true) {
    const previous = window.__prism;
    if (isPreviousAlive(previous)) return;
    retirePrevious(previous);
    window.__prismDemonstratorLoaded = false;
  }

  /**
   * A-10: the extension cannot act on browser-privileged pages (`chrome://`,
   * the Chrome Web Store, the new tab page). The manifest's match patterns
   * already keep us off most of them; this is the belt to that braces, so a
   * frame we cannot serve exits quietly instead of half-initialising.
   *
   * @returns {boolean} whether this document is one the demonstrator can serve
   */
  function isSupportedDocument() {
    if (typeof chrome !== 'object' || chrome === null || typeof chrome.runtime?.getURL !== 'function') {
      return false;
    }
    const { protocol } = window.location;
    if (SUPPORTED_PROTOCOLS.includes(protocol)) return true;
    if (!INHERITING_PROTOCOLS.includes(protocol)) return false;
    // `window.origin` is the document's (inherited) origin; `location.origin`
    // of about:blank is "null".
    try {
      return SUPPORTED_PROTOCOLS.includes(new URL(window.origin).protocol);
    } catch {
      return false;
    }
  }

  if (!isSupportedDocument()) return;
  window.__prismDemonstratorLoaded = true;

  /** What this copy has built, so `retire()` can take it down at any point. */
  const parts = { host: null, announcer: null, effects: null, guard: null, mount: null };
  let retired = false;
  /** @type {Function | null} the `resize` listener of a sub-frame still too small */
  let pendingResize = null;

  /** @returns {void} stop waiting for a sub-frame to grow */
  function stopWaitingForSize() {
    if (pendingResize === null) return;
    try {
      window.removeEventListener('resize', pendingResize);
    } catch {
      // Gone either way.
    }
    pendingResize = null;
  }

  /**
   * Take this copy off the page, silently and for good. A newer copy calls it
   * through `window.__prism.retire()` when this one is dead.
   *
   * @returns {void}
   */
  function retire() {
    if (retired) return;
    retired = true;
    stopWaitingForSize();
    for (const step of [
      () => parts.guard?.uninstall(),
      () => parts.host?.stop(),
      () => parts.effects?.destroy(),
      () => parts.announcer?.destroy(),
      () => parts.mount?.destroy(),
    ]) {
      try {
        step();
      } catch {
        // Best-effort, and silent.
      }
    }
  }

  /**
   * Publish this copy's handle. The liveness check and `retire` are there from
   * the first line, so a re-injection never mistakes a copy still loading for
   * a dead one; the operator's parts (`window.__prism.host`, for the X-T4
   * recording) are added once the host is live.
   *
   * @param {object} [extra] the live parts
   * @returns {void}
   */
  function publish(extra = {}) {
    window.__prism = Object.freeze({ ...extra, isAlive: isContextValid, retire });
  }
  publish();

  /**
   * Dynamically import one module from the extension origin.
   *
   * @param {string} path path inside the extension root (`src/`)
   * @returns {Promise<object>} the module namespace
   */
  function importFromExtension(path) {
    return import(chrome.runtime.getURL(path));
  }

  /**
   * Read the gestures the user recorded in the options page (FR-22).
   *
   * This read is the whole of "persists across browser restarts": the options
   * page writes one `chrome.storage.local` key, that key outlives the browser
   * process, and every fresh injection of this script reads it back before the
   * host starts — so a binding recorded yesterday is in the trie the first time
   * a page loads today. Nothing is cached in memory across pages, and nothing
   * is re-derived; storage is the only source.
   *
   * Best-effort by design: `list()` resolves rather than rejects, and a missing
   * or refusing storage area costs the *custom* gestures only. The §3.2
   * vocabulary must still work on a page where saved gestures cannot be read.
   *
   * @param {object} bindingsModule the imported `extension/bindings.js`
   * @returns {Promise<Array<object>>} the saved bindings, or an empty list
   */
  async function loadSavedBindings(bindingsModule) {
    const area = chrome.storage?.local ?? null;
    if (area === null) {
      console.debug(`${TAG} chrome.storage.local is unavailable; saved gestures were not loaded.`);
      return [];
    }
    try {
      const stored = await bindingsModule.createBindingsStore({ storage: area }).list();
      if (!stored.ok) console.debug(`${TAG} saved gestures were not loaded:`, stored.error);
      return stored.bindings;
    } catch (error) {
      console.debug(`${TAG} saved gestures could not be read:`, error?.message ?? error);
      return [];
    }
  }


  /**
   * Load the modules, wire the stack, and start the host.
   *
   * @returns {Promise<void>}
   */
  async function main() {
    if (retired) return;

    let hostModule;
    let bridgeModule;
    let commandsModule;
    let bindingsModule;

    try {
      [hostModule, bridgeModule, commandsModule, bindingsModule] = await Promise.all([
        importFromExtension('extension/gesture-host.js'),
        importFromExtension('extension/commands-bridge.js'),
        importFromExtension('testbed/commands.js'),
        importFromExtension('extension/bindings.js'),
      ]);
    } catch (error) {
      if (retired) return;
      window.__prismDemonstratorLoaded = false;
      console.error(
        `${TAG} could not import the technique from the extension origin. ` +
          'Check that the folder loaded unpacked is src/ (the one holding manifest.json, ' +
          'not src/extension) and that every module is listed in web_accessible_resources.',
        error,
      );
      return;
    }
    if (retired) return;

    let host = null;
    let announcer = null;
    let effects = null;
    let layer = null;
    let guard = null;
    let mount = null;

    try {
      announcer = bridgeModule.createStatusAnnouncer({ doc: document, win: window });
      parts.announcer = announcer;
      // An orphaned script (the extension was updated under this page) must
      // not show "Extension context invalidated" as a raw toast: the dispatcher
      // reports it to the guard below, which says one friendly thing and takes
      // the gestures off the page.
      const dispatch = bridgeModule.createRuntimeDispatch({
        runtime: chrome.runtime,
        isContextValid,
        onInvalidated: () => guard?.invalidate(),
      });

      // The testbed's own browser adapter does scroll, history and clipboard —
      // all genuinely native in a page already. `openRealPages` is on here:
      // A-2's guard exists to stop *automated study runs* spawning tabs, and
      // this is a hand-driven demonstrator, not a study run.
      const base = commandsModule.createDomEffects({ doc: document, win: window, openRealPages: true });
      // Back and Forward: the testbed's historyGo is session-guarded on purpose
      // (a participant must never Back out of the instrument, FR-17/FR-19), so
      // on a live site it never navigates. Passing the page's real history
      // overrides it here, on the extension's effects only; commands.js keeps
      // its guard exactly as it is.
      effects = bridgeModule.createExtensionEffects({
        base,
        dispatch,
        announcer,
        history: window.history,
      });
      parts.effects = effects;

      // W-T33: the selection commands act on a text field's own selected
      // substring when the press resolved to one (the host read it at the
      // press; never from a password field), else on the window's selection.
      const getSelectionText = () =>
        host === null ? String(window.getSelection() ?? '') : host.getSelectionText();
      const runner = commandsModule.createCommandRunner({ effects, getSelectionText });
      const bridge = bridgeModule.createCommandBridge({
        runner,
        dispatch,
        announcer,
        getSelectionText,
      });

      // FR-22: the saved bindings merged over the §3.2 vocabulary in a *fresh*
      // trie (the testbed's own is never touched), so a custom gesture is
      // matchable and reachable in the guide exactly like a study one.
      layer = bindingsModule.createBindingLayer(await loadSavedBindings(bindingsModule));
      // Retired while storage answered: retire() already took the parts down.
      if (retired) return;

      // W-T33: the guide's own closed shadow root, on <html>, with its own
      // stylesheet. Attached at the first press, not here: nothing of ours is
      // in the page until it is needed, and <body> is never touched.
      mount = hostModule.createGuideMount({
        doc: document,
        styleUrl: chrome.runtime.getURL('testbed/guide.css'),
      });
      parts.mount = mount;

      host = hostModule.createGestureHost({
        doc: document,
        win: window,
        // W-T33: window, capture phase — the first listener any press reaches.
        target: hostModule.createCaptureTarget({ win: window, doc: document }),
        contextMenuTarget: window,
        mount,
        trie: layer.trie, // custom + study
        runCommand: (context, tokens, target) => {
          // A context that died mid-stroke: tear down, run nothing.
          if (guard !== null && !guard.check()) return null;
          const hit = layer.resolve(context, tokens); // custom binding?
          // A custom hit re-enters its command's own cell, so the binding
          // produces exactly the effect that command produces in the study —
          // no second executor, and no change to commands.js.
          return hit === null
            ? bridge.execute(context, tokens, target)
            : bridge.execute(hit.homeContext, hit.homeTokens, target);
        },
        onError: (scope, error) => console.debug(`${TAG} ${scope}:`, error?.message ?? error),
      });
      parts.host = host;

      // The orphan check. It is installed on the window's capture phase
      // *before* the host starts, and listeners on one target and phase run
      // in registration order, so it still runs before the host's own press
      // handler: a press that finds the context dead is never intercepted —
      // the host is stopped, its contextmenu gate goes with it, and the
      // page's native menu is back in full (FR-02).
      const liveHost = host;
      const liveEffects = effects;
      const liveMount = mount;
      guard = bridgeModule.createContextGuard({
        isContextValid,
        announcer,
        teardown: () => {
          liveHost.stop();
          liveEffects.destroy();
          liveMount.destroy();
        },
      });
      parts.guard = guard;
      guard.install(window);

      if (!host.start()) throw new Error('the gesture host refused to start');
    } catch (error) {
      // A-10 / graceful: leave nothing behind rather than half a technique.
      for (const step of [
        () => guard?.uninstall(),
        () => host?.stop(),
        () => effects?.destroy(),
        () => announcer?.destroy(),
        () => mount?.destroy(),
      ]) {
        try {
          step();
        } catch {
          // Rollback is best-effort; the page must not see a second error.
        }
      }
      window.__prismDemonstratorLoaded = false;
      console.error(`${TAG} the technique loaded but could not be started on this page.`, error);
      return;
    }

    // The operator's handle, for the X-T4 recording: `window.__prism.host`.
    publish({ host, announcer, effects, bindings: layer, guard, mount });

    // One line, once: evidence the real modules are running, not merely fetched.
    console.info(
      `${TAG} live on this page — right-drag to gesture, hold still 250 ms for the guide. ` +
        'Context precedence is selection > image > link > page (A-7); a right-click of ' +
        '10 px or less still opens this site\'s own context menu (FR-02).',
      {
        contexts: ['selection', 'image', 'link', 'page'],
        nativeCommands: bridgeModule.NATIVE_COMMAND_IDS,
        // FR-22 evidence: what was read back out of storage on this load.
        customBindings: layer
          .list()
          .map((b) => `${b.context} ${b.tokens.join(',')} → ${b.commandId}`),
        moveThresholdPx: host.engine.moveThresholdPx,
        tokenThresholdPx: host.engine.tokenThresholdPx,
        dwellMs: host.guide.getThresholds().dwellMs,
      },
    );

    // Tell the service worker we are up. Best-effort: if it is not listening
    // the demonstrator still works, so this must never throw into the page.
    try {
      await chrome.runtime.sendMessage({ type: 'prism:hello', url: window.location.href });
    } catch (error) {
      console.debug(`${TAG} service worker did not answer the hello:`, error?.message ?? error);
    }
  }

  /**
   * Whether this frame is a sub-frame. A `top` that cannot be read is not
   * provably this window, so it counts as a sub-frame.
   *
   * @returns {boolean} whether this window is not the tab's top window
   */
  function isSubFrame() {
    try {
      return window.top !== window;
    } catch {
      return true;
    }
  }

  /** @returns {boolean} whether this frame's viewport is big enough to gesture in */
  function isFrameLargeEnough() {
    const { innerWidth: width, innerHeight: height } = window;
    return (
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width >= MIN_FRAME_WIDTH_PX &&
      height >= MIN_FRAME_HEIGHT_PX
    );
  }

  // W-T33: the top frame starts at once; a sub-frame only once its viewport
  // is at least 200 x 150, so a tiny ad frame is never touched. Until then it
  // holds one passive `resize` listener and nothing else.
  if (!isSubFrame() || isFrameLargeEnough()) {
    main();
  } else {
    pendingResize = () => {
      if (retired || !isFrameLargeEnough()) return;
      stopWaitingForSize();
      main();
    };
    window.addEventListener('resize', pendingResize, { passive: true });
  }
})();
