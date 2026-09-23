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
 */

'use strict';

(() => {
  /** Log prefix, so an operator can filter devtools by "PRISM". */
  const TAG = '[PRISM]';

  /** Schemes the demonstrator can act on (A-10). */
  const SUPPORTED_PROTOCOLS = ['http:', 'https:'];

  /** Guard against a second injection into the same frame. */
  if (window.__prismDemonstratorLoaded === true) return;
  window.__prismDemonstratorLoaded = true;

  /**
   * A-10: the extension cannot act on browser-privileged pages (`chrome://`,
   * the Chrome Web Store, the new tab page). The manifest's match patterns
   * already keep us off most of them; this is the belt to that braces, so a
   * frame we cannot serve exits quietly instead of half-initialising.
   *
   * @returns {boolean} whether this document is one the demonstrator can serve
   */
  function isSupportedDocument() {
    return (
      typeof chrome === 'object' &&
      chrome !== null &&
      typeof chrome.runtime?.getURL === 'function' &&
      SUPPORTED_PROTOCOLS.includes(window.location.protocol)
    );
  }

  /**
   * Whether this script's extension context is still alive. When the extension
   * is disabled, reloaded or auto-updated, Chrome leaves this script running in
   * the tabs already open but kills its runtime: `chrome.runtime.id` reads
   * `undefined` from then on. The standard check, and it never throws.
   *
   * @returns {boolean} whether `chrome.runtime` can still be used
   */
  function isContextValid() {
    try {
      return typeof chrome.runtime?.id === 'string' && chrome.runtime.id.length > 0;
    } catch {
      return false;
    }
  }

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
   * Add the guide's own stylesheet to the page. The renderer writes every
   * *position* inline, so the sheet carries appearance only; without it the
   * pinwheel still blooms in the right places but unstyled.
   *
   * Best-effort by design: a site with a restrictive style policy must cost us
   * a plain-looking guide, never a broken page.
   *
   * @returns {object | null} the link element, or null when it could not be added
   */
  function injectGuideStyles() {
    try {
      const parent = document.head ?? document.documentElement;
      if (parent === null || typeof parent.appendChild !== 'function') return null;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = chrome.runtime.getURL('testbed/guide.css');
      link.setAttribute('data-prism-guide-styles', '');
      parent.appendChild(link);
      return link;
    } catch (error) {
      console.debug(`${TAG} the guide stylesheet could not be added:`, error?.message ?? error);
      return null;
    }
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
    if (!isSupportedDocument()) {
      // A-10: not a defect, and not something to shout about in a page console.
      window.__prismDemonstratorLoaded = false;
      return;
    }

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
      window.__prismDemonstratorLoaded = false;
      console.error(
        `${TAG} could not import the technique from the extension origin. ` +
          'Check that the folder loaded unpacked is src/ (the one holding manifest.json, ' +
          'not src/extension) and that every module is listed in web_accessible_resources.',
        error,
      );
      return;
    }

    let host = null;
    let announcer = null;
    let effects = null;
    let layer = null;
    let guard = null;

    try {
      announcer = bridgeModule.createStatusAnnouncer({ doc: document, win: window });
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

      const runner = commandsModule.createCommandRunner({
        effects,
        getSelectionText: () => String(window.getSelection() ?? ''),
      });
      const bridge = bridgeModule.createCommandBridge({
        runner,
        dispatch,
        announcer,
        getSelectionText: () => String(window.getSelection() ?? ''),
      });

      injectGuideStyles();

      // FR-22: the saved bindings merged over the §3.2 vocabulary in a *fresh*
      // trie (the testbed's own is never touched), so a custom gesture is
      // matchable and reachable in the guide exactly like a study one.
      layer = bindingsModule.createBindingLayer(await loadSavedBindings(bindingsModule));

      host = hostModule.createGestureHost({
        doc: document,
        win: window,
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

      if (!host.start()) throw new Error('the gesture host refused to start');

      // The orphan check. Its capture listener on the window runs before the
      // host's own press handler, so a press that finds the context dead is
      // never intercepted: the host is stopped, its contextmenu gate goes with
      // it, and the page's native menu is back in full (FR-02).
      const liveHost = host;
      const liveEffects = effects;
      guard = bridgeModule.createContextGuard({
        isContextValid,
        announcer,
        teardown: () => {
          liveHost.stop();
          liveEffects.destroy();
        },
      });
      guard.install(window);
    } catch (error) {
      // A-10 / graceful: leave nothing behind rather than half a technique.
      try {
        guard?.uninstall();
        host?.stop();
        effects?.destroy();
        announcer?.destroy();
      } catch {
        // Rollback is best-effort; the page must not see a second error.
      }
      window.__prismDemonstratorLoaded = false;
      console.error(`${TAG} the technique loaded but could not be started on this page.`, error);
      return;
    }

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

    // The operator's handle, for the X-T4 recording: `window.__prism.host`.
    window.__prism = Object.freeze({ host, announcer, effects, bindings: layer, guard });
  }

  main();
})();
