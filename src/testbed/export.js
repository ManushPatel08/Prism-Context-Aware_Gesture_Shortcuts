/**
 * PRISM session export — one JSON file, downloaded locally (SRS FR-19,
 * NFR-07; STUDY-PROTOCOL §9.1; VRM FR-19 row).
 *
 * ONE FILE, EVERYTHING IN IT. `buildSessionExport` puts the whole session in a
 * single object — every trial record (practice and test) and every
 * questionnaire record — under one envelope carrying the schema name, the
 * schema version and the export time. `serializeSession` renders it as JSON;
 * `parseSessionExport` reads it back and checks the envelope, so the round trip
 * the VRM verifies is a function call, not a manual inspection.
 *
 * NOTHING LEAVES THE BROWSER EXCEPT BY THIS PATH (NFR-07). The download is a
 * `Blob` + object URL + an anchor click: no `fetch`, no `XMLHttpRequest`, no
 * `sendBeacon`, no form post, no third-party asset. The object URL is revoked
 * straight after the click, so the blob does not leak. Every DOM handle is
 * injected, which is what lets the whole path run — and be asserted — under
 * plain Node.
 *
 * EXPORT OFTEN. §9.1 has the experimenter export after every block, each file a
 * cumulative snapshot named `P-nn_after-block-k.json`; `sessionFileName` builds
 * exactly that name from the participant index and a label. The participant
 * index is the only identity in the file (NFR-07).
 */

import { TRIAL_FIELDS, formatParticipantId } from './logger.js';

/** The envelope's schema name — what `parseSessionExport` insists on. */
export const EXPORT_SCHEMA = 'prism-session-export';
/** Bumped only when the record shape changes. */
export const EXPORT_SCHEMA_VERSION = 1;
/** The MIME type of the downloaded file. */
export const EXPORT_MEDIA_TYPE = 'application/json';
/** The file-name label used when the caller names none. */
export const DEFAULT_EXPORT_LABEL = 'session';

/** @returns {number} wall-clock milliseconds */
function defaultNow() {
  return Date.now();
}

/**
 * Accept either a session logger or an already-taken snapshot, so a caller can
 * export a session it only has the data for (a reloaded file, a test fixture).
 *
 * @param {object} source a logger or a `logger.getSession()` snapshot
 * @param {string} where caller name, used in the error message
 * @returns {object} the snapshot
 */
function toSession(source, where) {
  if (source !== null && typeof source === 'object') {
    if (typeof source.getSession === 'function') return source.getSession();
    if (Array.isArray(source.trials)) return source;
  }
  throw new TypeError(`${where}: expected a session logger or a session snapshot`);
}

/**
 * Build the complete export object (FR-19). Plain data only — no functions, no
 * class instances — so `JSON.stringify` cannot silently drop anything.
 *
 * @param {object} source a session logger or snapshot
 * @param {object} [options]
 * @param {number} [options.exportedAt] the export timestamp
 * @param {string} [options.label] what this export is (`after-block-2`, …)
 * @param {() => number} [options.now=defaultNow] injectable clock
 * @returns {object} the export object
 */
export function buildSessionExport(source, options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { exportedAt, label = DEFAULT_EXPORT_LABEL, now = defaultNow } = settings;
  const session = toSession(source, 'buildSessionExport');
  const at = Number.isFinite(exportedAt) ? exportedAt : now();

  return {
    schema: EXPORT_SCHEMA,
    schemaVersion: EXPORT_SCHEMA_VERSION,
    label: String(label),
    exportedAt: at,
    exportedAtIso: new Date(at).toISOString(),
    // The field list travels with the data, so an analysis script reads the
    // FR-17 record shape from the file rather than assuming it.
    trialFields: [...TRIAL_FIELDS],
    session: {
      participantId: session.participantId ?? null,
      participantLabel: session.participantLabel ?? null,
      orderingIndex: session.orderingIndex ?? null,
      startedAt: session.startedAt ?? null,
      consent: session.consent ?? null,
      counts: session.counts ?? null,
    },
    trialCount: session.trials.length,
    questionnaireCount: (session.questionnaires ?? []).length,
    trials: session.trials,
    questionnaires: session.questionnaires ?? [],
  };
}

/**
 * The export as JSON text — the exact bytes the file holds.
 *
 * @param {object} source a session logger or snapshot
 * @param {object} [options] as `buildSessionExport`, plus `{ space }`
 * @returns {string} the JSON text
 */
export function serializeSession(source, options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const { space = 2 } = settings;
  return JSON.stringify(buildSessionExport(source, settings), null, space);
}

/**
 * Read an exported file back and check its envelope — the round trip the VRM
 * FR-19 row asks for.
 *
 * @param {string} json the file's text
 * @returns {object} the parsed export
 */
export function parseSessionExport(json) {
  if (typeof json !== 'string' || json.length === 0) {
    throw new TypeError('parseSessionExport: expected the exported JSON text');
  }
  const parsed = JSON.parse(json);
  if (parsed === null || typeof parsed !== 'object') {
    throw new TypeError('parseSessionExport: the file does not hold an object');
  }
  if (parsed.schema !== EXPORT_SCHEMA) {
    throw new TypeError(`parseSessionExport: not a ${EXPORT_SCHEMA} file`);
  }
  if (!Array.isArray(parsed.trials) || !Array.isArray(parsed.questionnaires)) {
    throw new TypeError('parseSessionExport: trials and questionnaires must both be arrays');
  }
  return parsed;
}

/**
 * The protocol's file name (§9.1): `P-07_after-block-2.json`, or
 * `P-07_session.json` when no label is given. Unlabelled sessions and stray
 * characters cannot produce a path — the label is reduced to `[a-z0-9-]`.
 *
 * @param {object} source a session logger or snapshot
 * @param {object} [options] `{ label }`
 * @returns {string} the file name
 */
export function sessionFileName(source, options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const session = toSession(source, 'sessionFileName');
  const participant =
    session.participantId === null || session.participantId === undefined
      ? 'P-unknown'
      : formatParticipantId(session.participantId);
  const label = String(settings.label ?? DEFAULT_EXPORT_LABEL)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${participant}_${label || DEFAULT_EXPORT_LABEL}.json`;
}

/**
 * Download the session as one JSON file (FR-19).
 *
 * Blob -> object URL -> anchor click -> revoke. That is the whole mechanism:
 * the data never touches the network (NFR-07), and nothing is written anywhere
 * but the user's own download folder.
 *
 * @param {object} source a session logger or snapshot
 * @param {object} [options]
 * @param {object} [options.document=globalThis.document] the document to build
 *   the anchor in — injected, so the path is testable under Node
 * @param {object} [options.url=globalThis.URL] `createObjectURL` / `revokeObjectURL`
 * @param {(parts: unknown[], init: object) => object} [options.createBlob] blob factory
 * @param {string} [options.fileName] override the §9.1 name
 * @param {string} [options.label] the §9.1 label (`after-block-2`, …)
 * @param {number} [options.space] JSON indentation
 * @returns {{fileName: string, bytes: number, trialCount: number,
 *   questionnaireCount: number}} what was written
 */
export function downloadSession(source, options = {}) {
  const settings = options === null || typeof options !== 'object' ? {} : options;
  const {
    document: doc = typeof globalThis.document === 'undefined' ? null : globalThis.document,
    url = typeof globalThis.URL === 'undefined' ? null : globalThis.URL,
    createBlob = (parts, init) => new globalThis.Blob(parts, init),
    fileName,
    label = DEFAULT_EXPORT_LABEL,
  } = settings;

  if (doc === null || typeof doc.createElement !== 'function') {
    throw new TypeError('downloadSession: a document is required — pass one in under Node');
  }
  if (url === null || typeof url.createObjectURL !== 'function') {
    throw new TypeError('downloadSession: a URL object with createObjectURL is required');
  }

  const payload = buildSessionExport(source, settings);
  const json = JSON.stringify(payload, null, settings.space ?? 2);
  const name = fileName ?? sessionFileName(source, { label });

  const blob = createBlob([json], { type: EXPORT_MEDIA_TYPE });
  const objectUrl = url.createObjectURL(blob);
  const anchor = doc.createElement('a');
  anchor.href = objectUrl;
  anchor.download = name;
  anchor.rel = 'noopener';

  const parent = doc.body ?? doc.documentElement ?? null;
  if (parent !== null && typeof parent.appendChild === 'function') parent.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    if (parent !== null && typeof parent.removeChild === 'function') parent.removeChild(anchor);
    if (typeof url.revokeObjectURL === 'function') url.revokeObjectURL(objectUrl);
  }

  return Object.freeze({
    fileName: name,
    bytes: json.length,
    trialCount: payload.trialCount,
    questionnaireCount: payload.questionnaireCount,
  });
}
