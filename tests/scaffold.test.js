/**
 * Scaffold tests — guard the zero-dependency, no-build-step constraints
 * (SRS §2.4 constraints 5 & 7, §5.4, NFR-09).
 */

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const packageJsonPath = resolve(PROJECT_ROOT, 'package.json');

/** @returns {Record<string, unknown>} the parsed manifest */
function readPackageJson() {
  return JSON.parse(readFileSync(packageJsonPath, 'utf8'));
}

test('package.json parses as JSON', () => {
  assert.doesNotThrow(readPackageJson);
  const pkg = readPackageJson();
  assert.equal(typeof pkg, 'object');
  assert.notEqual(pkg, null);
});

test('package.json declares zero dependencies and zero devDependencies', () => {
  const pkg = readPackageJson();

  assert.deepEqual(pkg.dependencies, {}, 'dependencies must be declared and empty');
  assert.equal(Object.keys(pkg.dependencies).length, 0);

  const devDependencies = pkg.devDependencies ?? {};
  assert.equal(
    Object.keys(devDependencies).length,
    0,
    'devDependencies must be absent or empty',
  );
});

test('package.json is a private ES module project', () => {
  const pkg = readPackageJson();
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.private, true);
});

test('package.json exposes the verification scripts', () => {
  const pkg = readPackageJson();
  assert.equal(typeof pkg.scripts, 'object');
  for (const script of ['check', 'test', 'verify']) {
    assert.equal(typeof pkg.scripts[script], 'string', `missing script: ${script}`);
    assert.ok(pkg.scripts[script].length > 0, `empty script: ${script}`);
  }
});

test('no dependencies are installed (node_modules absent)', () => {
  assert.equal(
    existsSync(resolve(PROJECT_ROOT, 'node_modules')),
    false,
    'node_modules/ must not exist — PRISM installs nothing',
  );
});

test('Phase 1 scaffold files and folders exist', () => {
  for (const relativePath of [
    'README.md',
    '.gitignore',
    'tools/check-syntax.mjs',
    'docs/memos',
    'docs/protocol',
  ]) {
    assert.ok(existsSync(resolve(PROJECT_ROOT, relativePath)), `missing: ${relativePath}`);
  }
});

// Phase-boundary guard. It exists to stop work running ahead of the plan: the
// directory named below belongs to a later phase, so if it appears early, a task
// has built past its boundary. MAINTENANCE RULE — this guard is meant to be moved
// forward, not deleted: when the phase it names actually begins, retarget it at the
// next unbuilt boundary. It has already been moved twice (`src/` -> `src/testbed/`
// -> the extension demonstrator). The extension demonstrator is the LAST build
// boundary in the plan (PLAN §Phase 6; SRS §3.5, FR-21…FR-23), so this placement
// covers Phases 3, 4 and 5 with no further edits. Both candidate paths are guarded
// because the extension's location is not fixed by any document yet.
test('the extension demonstrator does not exist yet (PLAN Phase 6, SRS §3.5)', () => {
  for (const relativePath of ['src/extension', 'extension']) {
    assert.equal(
      existsSync(resolve(PROJECT_ROOT, relativePath)),
      false,
      `${relativePath}/ is Phase 6 work (FR-21…FR-23) — Phase 5 builds nothing new`,
    );
  }
});
