/**
 * PRISM extension demonstrator — the three user settings (W-T38, extension 1.1.0).
 *
 *   trackpadMode   off by default. On, Alt + left-button drag works exactly like
 *                  a right-drag (`createCaptureTarget` in gesture-host.js does
 *                  the translation; nothing in `src/engine/` changes).
 *   sensitivity    `standard` (10 px to arm, 34 px per stroke — the study's own
 *                  values, A-1) or `larger` (20 px, 60 px). The numbers are
 *                  passed to `createGestureHost`, which passes them on to the
 *                  engine, the guide and the viewport fit, and to the options
 *                  page's sequence recorder, so a recorded gesture is one the
 *                  user can draw.
 *   disabledSites  hostnames PRISM stays off on. An entry matches its own
 *                  hostname and every subdomain of it (`example.com` covers
 *                  `www.example.com`, never `notexample.com`). A sub-frame is
 *                  also off when any frame above it, up to the top-level page,
 *                  is on a listed site (`location.ancestorOrigins`).
 *
 * STORAGE. One `chrome.storage.local` key, `prism.settings`, holding
 * `{ version: 1, trackpadMode, sensitivity, disabledSites }` and nothing else
 * (docs/extension/PRIVACY.md §2). Whatever is read back goes through
 * `sanitiseSettings`, the same way `sanitiseBindings` treats saved gestures: a
 * value of the wrong version or shape gives the defaults, a bad field gives
 * that field's default, and a bad site entry is dropped. A corrupt value can
 * therefore never break a page; at worst PRISM runs with today's behaviour.
 *
 * Pure apart from the injected storage area: no DOM, no globals, so it runs
 * under Node (NFR-10). The options page imports it as a module; the content
 * script imports it dynamically and falls back to the defaults if it cannot.
 */

import { DEFAULT_TOKEN_THRESHOLD_PX } from '../engine/tokenizer.js';
import { DEFAULT_MOVE_THRESHOLD_PX } from '../engine/trigger-controller.js';

// --- storage contract -------------------------------------------------------

/** The one `chrome.storage.local` key the settings live under. */
export const SETTINGS_KEY = 'prism.settings';

/** Stored-payload version. Anything else is read as the defaults. */
export const SETTINGS_VERSION = 1;

// --- sensitivity ------------------------------------------------------------

/** Today's thresholds: 10 px to arm (FR-01/FR-02), 34 px per token (FR-04). */
export const SENSITIVITY_STANDARD = 'standard';

/** Larger movements: 20 px to arm, 60 px per token. */
export const SENSITIVITY_LARGER = 'larger';

/** The choices, in the order the options page lists them. */
export const SENSITIVITIES = Object.freeze([SENSITIVITY_STANDARD, SENSITIVITY_LARGER]);

/**
 * The thresholds each choice stands for. Standard is the engine's own
 * defaults, imported rather than restated, so it can never drift from them.
 */
export const SENSITIVITY_THRESHOLDS = Object.freeze({
  [SENSITIVITY_STANDARD]: Object.freeze({
    moveThresholdPx: DEFAULT_MOVE_THRESHOLD_PX,
    tokenThresholdPx: DEFAULT_TOKEN_THRESHOLD_PX,
  }),
  [SENSITIVITY_LARGER]: Object.freeze({
    moveThresholdPx: 20,
    tokenThresholdPx: 60,
  }),
});

// --- sites ------------------------------------------------------------------

/** The most sites the "turn PRISM off" list holds. */
export const MAX_DISABLED_SITES = 200;

/** The longest hostname DNS allows. */
const MAX_HOSTNAME_LENGTH = 253;

/** One DNS label: letters, digits and inner hyphens, 1–63 characters. */
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** A dotted IPv4 address, each part 0–255 with no leading zeros. */
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

/** A leading `scheme://`. */
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//;

// --- defaults ---------------------------------------------------------------

/** What PRISM does when nothing (or nothing usable) is stored: today's behaviour. */
export const DEFAULT_SETTINGS = Object.freeze({
  version: SETTINGS_VERSION,
  trackpadMode: false,
  sensitivity: SENSITIVITY_STANDARD,
  disabledSites: Object.freeze([]),
});

// --- hostnames --------------------------------------------------------------

/**
 * @param {string} host a lower-case candidate
 * @returns {boolean} whether it is a hostname PRISM can match: an IPv4
 *   address, or DNS labels whose last one is not all digits
 */
function isHostname(host) {
  if (host.length === 0 || host.length > MAX_HOSTNAME_LENGTH) return false;
  if (IPV4.test(host)) return true;
  const labels = host.split('.');
  if (!labels.every((label) => LABEL.test(label))) return false;
  return !/^\d+$/.test(labels[labels.length - 1]);
}

/**
 * The hostname inside something that looks like an address, for the error
 * message only: `https://www.example.com:8080/path` → `www.example.com`.
 *
 * @param {string} text a trimmed, lower-case input
 * @returns {string | null} the hostname, when one can be read
 */
function suggestHostname(text) {
  let rest = text.replace(SCHEME, '');
  rest = rest.split(/[/?#]/)[0];
  if (rest.includes('@')) rest = rest.slice(rest.lastIndexOf('@') + 1);
  rest = rest.replace(/:\d*$/, '').replace(/^(?:\*\.)+/, '').replace(/^\.+/, '').replace(/\.+$/, '');
  return isHostname(rest) && rest !== text ? rest : null;
}

/**
 * Validate one site entry. It is trimmed and lower-cased, and must then be a
 * hostname and nothing else: no scheme, path, port or wildcard. An address
 * that contains a usable hostname is refused with that hostname suggested, so
 * the stored list always holds exactly what the user typed.
 *
 * @param {unknown} input what was typed (or stored)
 * @returns {{ok: true, host: string, error: null} | {ok: false, host: null, error: string, suggestion: string | null}}
 *   the verdict
 */
export function normaliseHostname(input) {
  if (typeof input !== 'string' || input.trim() === '') {
    return { ok: false, host: null, error: 'Type a site name, like example.com.', suggestion: null };
  }
  const text = input.trim().toLowerCase();
  if (isHostname(text)) return { ok: true, host: text, error: null };
  // A single trailing dot is the DNS root, not part of the name.
  if (text.endsWith('.') && isHostname(text.slice(0, -1))) {
    return { ok: true, host: text.slice(0, -1), error: null };
  }
  if (/[^\x20-\x7e]/.test(text)) {
    return {
      ok: false,
      host: null,
      error: 'Use the plain-letters form of the site name (the one that starts with “xn--”).',
      suggestion: null,
    };
  }
  const suggestion = suggestHostname(text);
  if (suggestion !== null) {
    return {
      ok: false,
      host: null,
      error: `Type just the site name: ${suggestion}. It already covers every page and subdomain of that site.`,
      suggestion,
    };
  }
  return {
    ok: false,
    host: null,
    error: `“${input.trim()}” is not a site name. Use letters, digits, dots and hyphens, like example.com.`,
    suggestion: null,
  };
}

/**
 * Keep only valid hostnames, each once, at most `MAX_DISABLED_SITES`, in the
 * order given. Never throws.
 *
 * @param {unknown} value the stored list
 * @returns {string[]} the clean list
 */
export function sanitiseDisabledSites(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  for (const entry of value) {
    if (seen.size >= MAX_DISABLED_SITES) break;
    const { ok, host } = normaliseHostname(entry);
    if (ok) seen.add(host);
  }
  return [...seen];
}

/**
 * Whether `hostname` is the listed site or one of its subdomains. An IPv4
 * entry matches only itself.
 *
 * @param {unknown} hostname the page's hostname
 * @param {unknown} entry one listed site
 * @returns {boolean} whether the entry covers the hostname
 */
export function hostMatches(hostname, entry) {
  if (typeof hostname !== 'string' || typeof entry !== 'string' || entry === '') return false;
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  if (host === '') return false;
  if (host === entry) return true;
  if (IPV4.test(entry) || IPV4.test(host)) return false;
  return host.endsWith(`.${entry}`);
}

/**
 * @param {unknown} hostname a hostname
 * @param {ReadonlyArray<string>} disabledSites the listed sites
 * @returns {boolean} whether any listed site covers it
 */
export function isHostDisabled(hostname, disabledSites) {
  if (!Array.isArray(disabledSites)) return false;
  return disabledSites.some((entry) => hostMatches(hostname, entry));
}

/**
 * @param {unknown} origin a serialised origin, e.g. from `ancestorOrigins`
 * @returns {string} its hostname, or '' (an opaque `"null"` origin has none)
 */
function hostnameOfOrigin(origin) {
  if (typeof origin !== 'string' || origin === '' || origin === 'null') return '';
  try {
    return new URL(origin).hostname;
  } catch {
    return '';
  }
}

/**
 * Every hostname that decides whether PRISM may run in a frame: the frame's
 * own (for an `about:blank` or `blob:` frame, the origin it inherited), then
 * each ancestor's from `location.ancestorOrigins`, nearest first, ending with
 * the top-level page. A browser without `ancestorOrigins` yields the frame's
 * own hostname only.
 *
 * @param {object} frame a window-like `{ location, origin }`
 * @returns {string[]} the hostnames, lower-case, without blanks
 */
export function frameHostnames(frame) {
  const hosts = [];
  const where = frame?.location ?? null;
  let own = typeof where?.hostname === 'string' ? where.hostname : '';
  if (own === '') own = hostnameOfOrigin(frame?.origin);
  if (own === '') own = hostnameOfOrigin(where?.origin);
  if (own !== '') hosts.push(own.toLowerCase());
  let ancestors = [];
  try {
    const list = where?.ancestorOrigins;
    ancestors = list === null || list === undefined ? [] : Array.from(list);
  } catch {
    ancestors = [];
  }
  for (const origin of ancestors) {
    const host = hostnameOfOrigin(origin);
    if (host !== '') hosts.push(host.toLowerCase());
  }
  return hosts;
}

/**
 * Whether PRISM stays off in this frame.
 *
 * @param {object} settings sanitised settings
 * @param {object} frame a window-like `{ location, origin }`
 * @returns {boolean} whether this frame, or any frame above it, is on a listed site
 */
export function isFrameDisabled(settings, frame) {
  const sites = settings?.disabledSites;
  if (!Array.isArray(sites) || sites.length === 0) return false;
  return frameHostnames(frame).some((host) => isHostDisabled(host, sites));
}

// --- the whole value --------------------------------------------------------

/**
 * Read a stored value into settings that are always usable. Never throws.
 *
 * @param {unknown} value whatever was stored under `SETTINGS_KEY`
 * @returns {Readonly<{version: number, trackpadMode: boolean, sensitivity: string, disabledSites: ReadonlyArray<string>}>}
 *   frozen settings; the defaults for anything unusable
 */
export function sanitiseSettings(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return DEFAULT_SETTINGS;
  if (value.version !== SETTINGS_VERSION) return DEFAULT_SETTINGS;
  let sites = [];
  try {
    sites = sanitiseDisabledSites(value.disabledSites);
  } catch {
    sites = [];
  }
  return Object.freeze({
    version: SETTINGS_VERSION,
    trackpadMode: value.trackpadMode === true,
    sensitivity: SENSITIVITIES.includes(value.sensitivity) ? value.sensitivity : SENSITIVITY_STANDARD,
    disabledSites: Object.freeze(sites),
  });
}

/**
 * @param {object} settings sanitised settings
 * @returns {{moveThresholdPx: number, tokenThresholdPx: number}} the thresholds it stands for
 */
export function thresholdsFor(settings) {
  return (
    SENSITIVITY_THRESHOLDS[settings?.sensitivity] ?? SENSITIVITY_THRESHOLDS[SENSITIVITY_STANDARD]
  );
}

/**
 * What the content script hands the capture target and the gesture host.
 *
 * @param {object} settings sanitised settings
 * @returns {{trackpadMode: boolean, moveThresholdPx: number, tokenThresholdPx: number}} the options
 */
export function hostOptionsFor(settings) {
  const { moveThresholdPx, tokenThresholdPx } = thresholdsFor(settings);
  return { trackpadMode: settings?.trackpadMode === true, moveThresholdPx, tokenThresholdPx };
}

/**
 * @param {object} a sanitised settings
 * @param {object} b sanitised settings
 * @returns {boolean} whether a running host built for `a` must be rebuilt for `b`
 */
export function hostOptionsDiffer(a, b) {
  const left = hostOptionsFor(a);
  const right = hostOptionsFor(b);
  return (
    left.trackpadMode !== right.trackpadMode ||
    left.moveThresholdPx !== right.moveThresholdPx ||
    left.tokenThresholdPx !== right.tokenThresholdPx
  );
}

/**
 * The new settings carried by a `chrome.storage.onChanged` event, if it is
 * about them.
 *
 * @param {object} changes the event's changes
 * @param {string} areaName the event's area
 * @param {string} [key] the settings key (tests override it)
 * @returns {object | null} sanitised settings, or null when the event is not about them
 */
export function settingsFromChange(changes, areaName, key = SETTINGS_KEY) {
  if (areaName !== 'local' || changes === null || typeof changes !== 'object') return null;
  if (!Object.prototype.hasOwnProperty.call(changes, key)) return null;
  return sanitiseSettings(changes[key]?.newValue);
}

// --- list edits for the options page ---------------------------------------

/**
 * Add one site to a list.
 *
 * @param {ReadonlyArray<string>} sites the current list
 * @param {unknown} input what the user typed
 * @returns {{ok: boolean, sites: string[], host: string | null, error: string | null}}
 *   the new list (unchanged when refused)
 */
export function addDisabledSite(sites, input) {
  const current = sanitiseDisabledSites(sites);
  const verdict = normaliseHostname(input);
  if (!verdict.ok) return { ok: false, sites: current, host: null, error: verdict.error };
  if (current.includes(verdict.host)) {
    return { ok: false, sites: current, host: verdict.host, error: `${verdict.host} is already on the list.` };
  }
  if (current.length >= MAX_DISABLED_SITES) {
    return {
      ok: false,
      sites: current,
      host: verdict.host,
      error: `The list holds at most ${MAX_DISABLED_SITES} sites. Remove one to add another.`,
    };
  }
  return { ok: true, sites: [...current, verdict.host], host: verdict.host, error: null };
}

/**
 * @param {ReadonlyArray<string>} sites the current list
 * @param {string} host the site to remove
 * @returns {string[]} the list without it
 */
export function removeDisabledSite(sites, host) {
  return sanitiseDisabledSites(sites).filter((entry) => entry !== host);
}

// --- persistence ------------------------------------------------------------

/**
 * @param {unknown} error what was thrown
 * @returns {string} a message for the page
 */
function messageOf(error) {
  if (error && typeof error.message === 'string' && error.message.length > 0) return error.message;
  return String(error);
}

/**
 * The settings store over one `chrome.storage.local`-shaped area. Every method
 * resolves; none rejects. A failure comes back as data with the defaults (or
 * the unchanged settings), so neither the options page nor a live page ever
 * dies in a promise.
 *
 * @param {object} options
 * @param {{get: Function, set: Function}} options.storage the storage area
 * @param {string} [options.key] the storage key (tests override it)
 * @returns {object} the frozen store
 */
export function createSettingsStore(options = {}) {
  const config = options === null || typeof options !== 'object' ? {} : options;
  const { storage, key = SETTINGS_KEY } = config;
  if (
    storage === null ||
    typeof storage !== 'object' ||
    typeof storage.get !== 'function' ||
    typeof storage.set !== 'function'
  ) {
    throw new TypeError('createSettingsStore: storage must expose get and set (chrome.storage.local)');
  }

  return Object.freeze({
    key,

    /**
     * @returns {Promise<{ok: boolean, settings: object, error: string | null}>} the settings in force
     */
    async read() {
      try {
        const stored = await storage.get(key);
        const value = stored === null || typeof stored !== 'object' ? undefined : stored[key];
        return { ok: true, settings: sanitiseSettings(value), error: null };
      } catch (error) {
        return { ok: false, settings: DEFAULT_SETTINGS, error: messageOf(error) };
      }
    },

    /**
     * Sanitise and save. Only the four fields are written.
     *
     * @param {object} next the settings to save
     * @returns {Promise<{ok: boolean, settings: object, error: string | null}>} what is now stored
     */
    async write(next) {
      const settings = sanitiseSettings({ ...(next ?? {}), version: SETTINGS_VERSION });
      try {
        await storage.set({
          [key]: {
            version: settings.version,
            trackpadMode: settings.trackpadMode,
            sensitivity: settings.sensitivity,
            disabledSites: [...settings.disabledSites],
          },
        });
        return { ok: true, settings, error: null };
      } catch (error) {
        return { ok: false, settings, error: messageOf(error) };
      }
    },
  });
}
