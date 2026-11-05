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
 *     (`createGuideMount`), attached at the first press, holding the text of
 *     `testbed/guide.css` in a `<style>` (W-T39, below). Nothing is added to
 *     `<head>`.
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
 *
 * W-T38 — THE THREE SETTINGS
 * --------------------------
 * `extension/settings.js` is imported on its own, beside the four modules,
 * and the one `prism.settings` key is read and sanitised before anything is
 * built. If that module or that key cannot be read, the defaults stand, which
 * is today's behaviour exactly, so a settings failure never costs a page its
 * gestures.
 *   - On a listed site (this frame's hostname, or any frame above it up to
 *     the top-level page, by `location.ancestorOrigins`) nothing is built: no
 *     listener but `chrome.storage.onChanged`, no guide host, no console line
 *     beyond one saying so.
 *   - Trackpad mode and the sensitivity go to `createCaptureTarget` and
 *     `createGestureHost`.
 *   - `chrome.storage.onChanged` applies a change live: a newly listed site
 *     has its gestures taken off the page, an unlisted one gets them, and a
 *     running page whose trackpad mode or sensitivity changed is rebuilt with
 *     the new values. Starts and stops run one at a time, in order.
 *
 * W-T39 — THE GUIDE'S STYLESHEET, AS TEXT
 * ---------------------------------------
 * The shadow root used to load `testbed/guide.css` with a `<link>` to the
 * extension URL, which some frames refused ("Unsafe attempt to load URL …").
 * This script now reads that one file's text once per injection, from the
 * extension's own URL (`readGuideStyles`: a content script may read its own
 * extension's resources; nothing leaves the machine), in parallel with the
 * imports, and the mount puts it in a `<style>` inside the shadow root. If the
 * read fails, the guide mounts unstyled, as it did when the link failed.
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

  /** W-T38: the imported `extension/settings.js`, or null (the defaults stand). */
  let settingsApi = null;
  /** W-T38: the sanitised settings in force, or null for the defaults. */
  let settings = null;
  /** W-T38: the `chrome.storage.onChanged` listener, while one is installed. */
  let settingsListener = null;
  /** W-T38: starts and stops, one at a time, in order. */
  let transitions = Promise.resolve();
  /** @type {object | null} the four imported modules, once loaded */
  let loaded = null;
  /** W-T38: whether a settings change arrived before `main` finished loading. */
  let changedWhileLoading = false;
  /** W-T39: the text of `testbed/guide.css`, read once; null when it could not be read. */
  let guideStyles = null;

  /**
   * @param {() => (void | Promise<void>)} step a start or a stop
   * @returns {Promise<void>} when it (and everything queued before it) is done
   */
  function enqueue(step) {
    transitions = transitions.then(step).catch((error) => {
      console.debug(`${TAG} settings change could not be applied:`, error?.message ?? error);
    });
    return transitions;
  }

  /** @returns {void} take every part this copy built off the page, silently */
  function takeDown() {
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
    parts.host = null;
    parts.announcer = null;
    parts.effects = null;
    parts.guard = null;
    parts.mount = null;
  }

  /** @returns {void} stop listening for settings changes */
  function stopWatchingSettings() {
    if (settingsListener === null) return;
    try {
      chrome.storage?.onChanged?.removeListener?.(settingsListener);
    } catch {
      // A dead runtime takes its listeners with it.
    }
    settingsListener = null;
  }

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
    stopWatchingSettings();
    takeDown();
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
   * W-T38: import `extension/settings.js` and read the one settings key.
   * Best-effort like `loadSavedBindings`: any failure answers null, and null
   * means the defaults — today's behaviour.
   *
   * @returns {Promise<object | null>} the sanitised settings, or null
   */
  async function loadSettings() {
    try {
      settingsApi = await importFromExtension('extension/settings.js');
    } catch (error) {
      settingsApi = null;
      console.debug(`${TAG} settings could not be loaded; using the defaults:`, error?.message ?? error);
      return null;
    }
    if (retired) return null;
    // Listening before reading, so a change made while this page loads is
    // never missed; `main` then keeps that newer value over the read.
    watchSettings();
    const area = chrome.storage?.local ?? null;
    if (area === null) return settingsApi.DEFAULT_SETTINGS;
    try {
      const result = await settingsApi.createSettingsStore({ storage: area }).read();
      if (!result.ok) console.debug(`${TAG} settings were not read; using the defaults:`, result.error);
      return result.settings;
    } catch (error) {
      console.debug(`${TAG} settings could not be read; using the defaults:`, error?.message ?? error);
      return settingsApi.DEFAULT_SETTINGS;
    }
  }

  /**
   * W-T39: read the guide's stylesheet from the extension's own URL. This is
   * the content script's only `fetch`, and its only target is that one file
   * inside the extension (`tools/audit/privacy.mjs` holds it to exactly this
   * call). Best-effort: any failure answers null, and the guide mounts
   * unstyled.
   *
   * @returns {Promise<string | null>} the CSS text, or null
   */
  async function readGuideStyles() {
    try {
      const response = await window.fetch(chrome.runtime.getURL('testbed/guide.css'));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      return typeof text === 'string' && text.length > 0 ? text : null;
    } catch (error) {
      console.debug(`${TAG} the guide's stylesheet could not be read; the guide is unstyled:`, error?.message ?? error);
      return null;
    }
  }

  /**
   * @param {object | null} value sanitised settings, or null for the defaults
   * @returns {boolean} whether PRISM stays off in this frame
   */
  function isOffHere(value) {
    if (settingsApi === null || value === null) return false;
    try {
      return settingsApi.isFrameDisabled(value, window);
    } catch {
      return false;
    }
  }

  /**
   * @param {object | null} value sanitised settings, or null for the defaults
   * @returns {object} what the capture target and the host are given; empty
   *   for the defaults, so they use their own
   */
  function hostOptions(value) {
    if (settingsApi === null || value === null) return {};
    try {
      return settingsApi.hostOptionsFor(value);
    } catch {
      return {};
    }
  }

  /**
   * W-T38: apply a settings change to this frame, live.
   *
   * @param {object} next the new sanitised settings
   * @returns {Promise<void>}
   */
  async function applySettings(next) {
    if (retired) return;
    const previous = settings;
    settings = next;
    if (isOffHere(next)) {
      if (parts.host !== null) {
        takeDown();
        publish();
        console.info(`${TAG} turned off on this site in PRISM's settings.`);
      }
      return;
    }
    if (parts.host !== null) {
      if (!settingsApi.hostOptionsDiffer(previous ?? settingsApi.DEFAULT_SETTINGS, next)) return;
      takeDown();
      publish();
    }
    if (!isContextValid()) return;
    await startStack();
  }

  /** @returns {void} start listening for settings changes */
  function watchSettings() {
    if (settingsApi === null || settingsListener !== null) return;
    const events = chrome.storage?.onChanged ?? null;
    if (events === null || typeof events.addListener !== 'function') return;
    settingsListener = (changes, areaName) => {
      if (retired || settingsApi === null) return;
      let next = null;
      try {
        next = settingsApi.settingsFromChange(changes, areaName);
      } catch {
        next = null;
      }
      if (next === null) return;
      changedWhileLoading = true;
      enqueue(() => applySettings(next));
    };
    try {
      events.addListener(settingsListener);
    } catch {
      settingsListener = null;
    }
  }

  /**
   * Load the modules and the settings, then start the host — unless this site
   * is one the user turned PRISM off on.
   *
   * @returns {Promise<void>}
   */
  async function main() {
    if (retired) return;

    // W-T38: in parallel with the modules, never instead of them.
    const settingsRead = loadSettings();
    // W-T39: so is the guide's stylesheet, once for every start on this page.
    const stylesRead = readGuideStyles();
    let modules;

    try {
      const [hostModule, bridgeModule, commandsModule, bindingsModule] = await Promise.all([
        importFromExtension('extension/gesture-host.js'),
        importFromExtension('extension/commands-bridge.js'),
        importFromExtension('testbed/commands.js'),
        importFromExtension('extension/bindings.js'),
      ]);
      modules = { hostModule, bridgeModule, commandsModule, bindingsModule };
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
    const read = await settingsRead;
    guideStyles = await stylesRead;
    if (retired) return;
    // A change that arrived while loading is newer than the read.
    if (!changedWhileLoading) settings = read;
    loaded = modules;

    // Queued, so a change still being applied is applied first.
    await enqueue(() => {
      if (!isOffHere(settings)) return startStack();
      console.info(`${TAG} turned off on this site in PRISM's settings.`);
      return undefined;
    });
  }

  /** Whether the service worker has had this page's hello. */
  let greeted = false;

  /**
   * Wire the stack with the settings in force and start the host.
   *
   * @returns {Promise<void>}
   */
  async function startStack() {
    if (retired || loaded === null || parts.host !== null) return;
    const { hostModule, bridgeModule, commandsModule, bindingsModule } = loaded;
    const options = hostOptions(settings);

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

      // FR-22: the saved bindings merged over the §3.2 vocabulary and the
      // extension's built-in commands (W-T36) in a *fresh* trie (the
      // testbed's own is never touched), so a custom gesture is matchable and
      // reachable in the guide exactly like a study one.
      layer = bindingsModule.createBindingLayer(await loadSavedBindings(bindingsModule));
      // Retired while storage answered: retire() already took the parts down.
      if (retired) return;

      // W-T33: the guide's own closed shadow root, on <html>, with its own
      // stylesheet. Attached at the first press, not here: nothing of ours is
      // in the page until it is needed, and <body> is never touched. W-T39:
      // the stylesheet is the text read once above, in a <style>; none, and
      // the guide is unstyled.
      mount = hostModule.createGuideMount({ doc: document, styleText: guideStyles });
      parts.mount = mount;

      host = hostModule.createGestureHost({
        doc: document,
        win: window,
        // W-T33: window, capture phase — the first listener any press reaches.
        // W-T38: trackpad mode (Alt + left-drag) is the adapter's, and it
        // measures the same gate the host is given.
        target: hostModule.createCaptureTarget({
          win: window,
          doc: document,
          ...(options.trackpadMode === true ? { trackpadMode: true } : {}),
          ...(Number.isFinite(options.moveThresholdPx) ? { moveThresholdPx: options.moveThresholdPx } : {}),
        }),
        contextMenuTarget: window,
        // W-T38: the sensitivity setting; absent, the engine's own 10 px / 34 px.
        ...(Number.isFinite(options.moveThresholdPx) ? { moveThresholdPx: options.moveThresholdPx } : {}),
        ...(Number.isFinite(options.tokenThresholdPx) ? { tokenThresholdPx: options.tokenThresholdPx } : {}),
        mount,
        trie: layer.trie, // custom + study
        runCommand: (context, tokens, target) => {
          // A context that died mid-stroke: tear down, run nothing.
          if (guard !== null && !guard.check()) return null;
          const hit = layer.resolve(context, tokens); // custom binding?
          // A custom hit re-enters its command's own cell, so the binding
          // produces exactly the effect that command produces in the study —
          // no second executor, and no change to commands.js. W-T36: a
          // built-in extension slot (page D,L and U,L, link U,L) is not a
          // custom hit; the bridge recognises it, and a custom binding to a
          // built-in command re-enters that command's slot the same way.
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
      // Every part built so far is in `parts`; rollback is best-effort and
      // silent, so the page never sees a second error.
      takeDown();
      window.__prismDemonstratorLoaded = false;
      console.error(`${TAG} the technique loaded but could not be started on this page.`, error);
      return;
    }

    // The operator's handle, for the X-T4 recording: `window.__prism.host`.
    publish({ host, announcer, effects, bindings: layer, guard, mount });

    // One line per start: evidence the real modules are running, not merely fetched.
    const altDrag = options.trackpadMode === true ? ' (or Alt + left-drag)' : '';
    console.info(
      `${TAG} live on this page — right-drag${altDrag} to gesture, hold still 250 ms for the guide. ` +
        'Context precedence is selection > image > link > page (A-7); a right-click of ' +
        `${host.engine.moveThresholdPx} px or less still opens this site's own context menu (FR-02).`,
      {
        contexts: ['selection', 'image', 'link', 'page'],
        nativeCommands: bridgeModule.NATIVE_COMMAND_IDS,
        // W-T36: the extension's own commands, in the trie beside the study's.
        builtInCommands: bridgeModule.EXTRA_COMMAND_IDS,
        // FR-22 evidence: what was read back out of storage on this load.
        customBindings: layer
          .list()
          .map((b) => `${b.context} ${b.tokens.join(',')} → ${b.commandId}`),
        moveThresholdPx: host.engine.moveThresholdPx,
        tokenThresholdPx: host.engine.tokenThresholdPx,
        dwellMs: host.guide.getThresholds().dwellMs,
        // W-T38: the settings in force on this page.
        trackpadMode: options.trackpadMode === true,
        sensitivity: settings?.sensitivity ?? 'standard',
      },
    );

    // Tell the service worker we are up, once per page. Best-effort: if it is
    // not listening the demonstrator still works, so this must never throw.
    if (greeted) return;
    greeted = true;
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
