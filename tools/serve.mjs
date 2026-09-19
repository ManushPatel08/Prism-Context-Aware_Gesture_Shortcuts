#!/usr/bin/env node
/**
 * PRISM static server (dev-only tool, zero dependencies — SRS NFR-09).
 *
 * Why this exists: a page opened over `file://` gets a `null` origin, so the
 * browser blocks its ES-module imports. `tools/engine-check/` imports the real
 * `src/engine/` modules and therefore cannot be double-clicked; it has to be
 * served. Lead ruling: `docs/pipeline/DECISIONS.md` §Phase 2, "P2-T5 blocker".
 *
 * Built from `node:http`, `node:fs`, `node:path` and `node:url` only — no
 * package, no install, no build step (SRS §2.4 constraint 5, NFR-09). Serving
 * the project root as bare static files is the same shape as the static hosting
 * named in SRS §2.3, and it is what NFR-09's own verification procedure asks for.
 *
 * Usage:
 *   npm run serve                  # http://localhost:8080
 *   npm run serve -- 3000          # explicit port
 *   npm run serve -- --port=3000   # same thing
 *   PORT=3000 npm run serve        # or PRISM_PORT
 *   npm run serve -- --help
 *
 * Root guard: any request path that would escape the project root is answered
 * 403 and the file is never read (the check is textual and runs before any
 * filesystem call). Manual check, with the server on 8080:
 *
 *   curl -i --path-as-is "http://localhost:8080/../package.json"  -> 403
 *   curl -i "http://localhost:8080/..%2f..%2fpackage.json"        -> 403
 *   curl -i "http://localhost:8080/tools/engine-check/index.html" -> 200
 *
 * Binds to loopback only, so nothing is exposed on the network.
 */

import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Absolute path of the project root; nothing outside it is ever served. */
const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Loopback only — this is a development instrument, not a host. */
const HOST = '127.0.0.1';

/** Port used when no argument and no environment variable is given. */
const DEFAULT_PORT = 8080;

/** The page this server exists to unblock (FR-01, FR-02, FR-03). */
const ENTRY_PATH = '/tools/engine-check/index.html';

/** Content types by file extension. Anything else falls back to DEFAULT_TYPE. */
const CONTENT_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.htm', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.pdf', 'application/pdf'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
]);

/** Fallback content type for unknown extensions. */
const DEFAULT_TYPE = 'application/octet-stream';

/** A literal NUL byte; a request path carrying one is rejected. */
const NUL_CHARACTER = String.fromCharCode(0);

const HELP = `PRISM static server — serves the project root over http, Node built-ins only.

  npm run serve                  start on http://localhost:${DEFAULT_PORT}
  npm run serve -- 3000          start on port 3000
  npm run serve -- --port=3000   same thing
  PORT=3000 npm run serve        port from the environment (PRISM_PORT wins)

Port 0 asks the operating system for a free port; the chosen one is printed.
Stop the server with Ctrl+C.
`;

/**
 * Content type for a file path.
 * @param {string} filePath absolute or relative file path
 * @returns {string} a MIME type, never empty
 */
export function contentTypeFor(filePath) {
  return CONTENT_TYPES.get(extname(filePath).toLowerCase()) ?? DEFAULT_TYPE;
}

/**
 * Is `target` the project root itself, or something inside it?
 * @param {string} target absolute path
 * @returns {boolean}
 */
function isInsideRoot(target) {
  if (target === PROJECT_ROOT) return true;
  const rel = relative(PROJECT_ROOT, target);
  if (rel === '' || isAbsolute(rel)) return rel === '';
  return rel.split(sep)[0] !== '..';
}

/**
 * Map a request path onto a path inside the project root.
 *
 * The traversal check is textual and happens before any filesystem call, so a
 * traversal attempt is refused without the file ever being opened.
 *
 * @param {string} pathname percent-encoded request path (no query, no hash)
 * @returns {{ ok: true, path: string } | { ok: false, status: number, message: string }}
 */
export function resolveWithinRoot(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { ok: false, status: 400, message: 'Malformed percent-encoding in the request path.' };
  }
  if (decoded.includes(NUL_CHARACTER)) {
    return { ok: false, status: 400, message: 'Null byte in the request path.' };
  }

  // Split on both separators: a decoded path may carry Windows backslashes.
  const segments = decoded.split(/[/\\]+/).filter((part) => part.length > 0 && part !== '.');
  if (segments.includes('..')) {
    return { ok: false, status: 403, message: 'Path escapes the project root.' };
  }

  const target = resolve(PROJECT_ROOT, ...segments);
  if (!isInsideRoot(target)) {
    return { ok: false, status: 403, message: 'Path escapes the project root.' };
  }
  return { ok: true, path: target };
}

/**
 * Parse a port from a string.
 * @param {string} raw candidate value
 * @returns {number | null} the port, or null when it is not a valid one
 */
export function parsePort(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const port = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(port) || port < 0 || port > 65535) return null;
  return port;
}

/**
 * Pick the port from the command line, then the environment, then the default.
 * @param {string[]} argv arguments after the script name
 * @param {Record<string, string | undefined>} env process environment
 * @returns {{ ok: true, port: number, source: string } | { ok: false, message: string }}
 */
export function selectPort(argv, env) {
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    let raw = null;
    let label = null;
    if (arg === '--port' || arg === '-p') {
      raw = argv[index + 1] ?? '';
      label = `${arg} ${raw}`;
    } else if (arg.startsWith('--port=')) {
      raw = arg.slice('--port='.length);
      label = arg;
    } else if (!arg.startsWith('-')) {
      raw = arg;
      label = `argument "${arg}"`;
    }
    if (raw === null) continue;
    const port = parsePort(raw);
    if (port === null) {
      return { ok: false, message: `not a valid port: ${label} (use a whole number 0-65535)` };
    }
    return { ok: true, port, source: label };
  }

  for (const name of ['PRISM_PORT', 'PORT']) {
    const value = env[name];
    if (value === undefined || value === '') continue;
    const port = parsePort(value);
    if (port === null) {
      return {
        ok: false,
        message: `not a valid port: ${name}=${value} (use a whole number 0-65535)`,
      };
    }
    return { ok: true, port, source: `${name}=${value}` };
  }

  return { ok: true, port: DEFAULT_PORT, source: 'default' };
}

/**
 * Write one log line for a finished request.
 * @param {number} status HTTP status code
 * @param {string} method HTTP method
 * @param {string} url request URL as received
 * @param {string} note content type or reason
 */
function log(status, method, url, note) {
  process.stdout.write(`serve: ${status} ${method} ${url} — ${note}\n`);
}

/**
 * Send a short plain-text response and log it.
 * @param {import('node:http').ServerResponse} response the response
 * @param {number} status HTTP status code
 * @param {string} method HTTP method
 * @param {string} url request URL as received
 * @param {string} message body text, also used as the log note
 */
function sendText(response, status, method, url, message) {
  const body = `${status} — ${message}\n`;
  response.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(method === 'HEAD' ? undefined : body);
  log(status, method, url, message);
}

/**
 * Stream one file back to the client.
 * @param {import('node:http').ServerResponse} response the response
 * @param {string} method HTTP method
 * @param {string} url request URL as received
 * @param {string} filePath absolute path, already proven to be inside the root
 * @param {import('node:fs').Stats} stats stat result for `filePath`
 */
function sendFile(response, method, url, filePath, stats) {
  const type = contentTypeFor(filePath);
  response.writeHead(200, {
    'content-type': type,
    'content-length': stats.size,
    'last-modified': stats.mtime.toUTCString(),
    // The operator edits engine files between runs; never hand back a stale one.
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  log(200, method, url, type);

  if (method === 'HEAD') {
    response.end();
    return;
  }

  const stream = createReadStream(filePath);
  stream.on('error', (error) => {
    process.stderr.write(`serve: read failed for ${filePath} — ${error.message}\n`);
    response.destroy();
  });
  stream.pipe(response);
}

/**
 * Answer one request.
 * @param {import('node:http').IncomingMessage} request the request
 * @param {import('node:http').ServerResponse} response the response
 * @returns {Promise<void>}
 */
async function handleRequest(request, response) {
  const method = request.method ?? 'GET';
  const url = request.url ?? '/';

  if (method !== 'GET' && method !== 'HEAD') {
    response.setHeader('allow', 'GET, HEAD');
    sendText(response, 405, method, url, 'This server answers GET and HEAD only.');
    return;
  }

  // The request path is used exactly as sent. URL normalisation would quietly
  // collapse a `/../` instead of refusing it, and a traversal attempt must be
  // refused, not silently rewritten.
  let pathname;
  if (url.startsWith('/')) {
    pathname = url.split('#')[0].split('?')[0];
  } else {
    try {
      pathname = new URL(url, `http://${HOST}`).pathname;
    } catch {
      sendText(response, 400, method, url, 'Unparseable request URL.');
      return;
    }
  }

  const resolved = resolveWithinRoot(pathname);
  if (!resolved.ok) {
    sendText(response, resolved.status, method, url, resolved.message);
    return;
  }

  let stats;
  try {
    stats = await stat(resolved.path);
  } catch {
    sendText(response, 404, method, url, 'No such file under the project root.');
    return;
  }

  if (stats.isDirectory()) {
    if (!pathname.endsWith('/')) {
      const location = `${pathname}/`;
      response.writeHead(301, { location, 'cache-control': 'no-store' });
      response.end();
      log(301, method, url, `redirected to ${location}`);
      return;
    }
    const indexPath = resolve(resolved.path, 'index.html');
    let indexStats;
    try {
      indexStats = await stat(indexPath);
    } catch {
      sendText(
        response,
        404,
        method,
        url,
        `Directory has no index.html; listings are off. The engine check is at ${ENTRY_PATH}`,
      );
      return;
    }
    sendFile(response, method, url, indexPath, indexStats);
    return;
  }

  if (!stats.isFile()) {
    sendText(response, 404, method, url, 'Not a regular file.');
    return;
  }

  // Second guard: a symlink can point outside the root even when the request
  // path did not.
  try {
    const real = await realpath(resolved.path);
    if (!isInsideRoot(real)) {
      sendText(response, 403, method, url, 'Path escapes the project root.');
      return;
    }
  } catch {
    sendText(response, 404, method, url, 'No such file under the project root.');
    return;
  }

  sendFile(response, method, url, resolved.path, stats);
}

/** Start the server. */
function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(HELP);
    return;
  }

  const selection = selectPort(argv, process.env);
  if (!selection.ok) {
    process.stderr.write(`serve: ${selection.message}\n\n${HELP}`);
    process.exitCode = 1;
    return;
  }

  const server = createServer((request, response) => {
    handleRequest(request, response).catch((error) => {
      process.stderr.write(`serve: request failed — ${error.message}\n`);
      if (response.headersSent) {
        response.destroy();
      } else {
        sendText(response, 500, request.method ?? 'GET', request.url ?? '/', 'Server error.');
      }
    });
  });

  server.on('error', (error) => {
    const { port } = selection;
    if (error.code === 'EADDRINUSE') {
      process.stderr.write(
        `serve: port ${port} is already in use.\n` +
          'serve: stop whatever is running there, or choose a free port:\n' +
          `serve:   npm run serve -- ${port + 1}\n` +
          'serve:   npm run serve -- 0    (let the OS pick one)\n',
      );
    } else if (error.code === 'EACCES') {
      process.stderr.write(
        `serve: not allowed to bind port ${port}.\n` +
          'serve: ports below 1024 usually need elevation — pick a higher one:\n' +
          `serve:   npm run serve -- ${DEFAULT_PORT}\n`,
      );
    } else {
      process.stderr.write(`serve: could not start — ${error.code ?? 'error'}: ${error.message}\n`);
    }
    process.exitCode = 1;
  });

  server.listen(selection.port, HOST, () => {
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : selection.port;
    const origin = `http://localhost:${port}`;
    process.stdout.write(
      'serve: PRISM static server — Node built-ins only, nothing installed.\n' +
        `serve: root      ${PROJECT_ROOT}\n` +
        `serve: serving   ${origin}/ (no directory listings)\n` +
        `serve: port      ${port} (${selection.source})\n` +
        `serve: open      ${origin}${ENTRY_PATH}\n` +
        'serve: stop with Ctrl+C\n',
    );
  });

  const stop = () => {
    process.stdout.write('\nserve: stopping.\n');
    server.close(() => process.exit(0));
    // A browser keeps sockets alive; do not let them hold the process open.
    server.closeAllConnections?.();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

// Only start a server when this file is run directly; importing it (for a test of
// the helpers above) must not open a port.
const runDirectly =
  typeof process.argv[1] === 'string' && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly) {
  main();
}
