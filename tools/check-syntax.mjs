#!/usr/bin/env node
/**
 * PRISM syntax check (dev-only tool, zero dependencies — SRS NFR-09).
 *
 * Walks the repository from the project root, skips ignored directories such
 * as `node_modules`, and runs `node --check` on every `.js` and `.mjs` file.
 * Prints the number of files checked and exits non-zero if any file fails.
 *
 * Usage: npm run check
 */

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Directories never walked into. */
const SKIPPED_DIRS = new Set([
  'node_modules',
  '.git',
  '.claude',
  'coverage',
  '.cache',
]);

/** File extensions that are syntax-checked. */
const CHECKED_EXTENSIONS = ['.js', '.mjs'];

/**
 * Recursively collect every checkable file under `dir`.
 * @param {string} dir absolute directory path
 * @returns {string[]} absolute file paths, sorted for stable output
 */
function collectFiles(dir) {
  const found = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    process.stderr.write(`check: cannot read ${dir}: ${error.message}\n`);
    return found;
  }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      found.push(...collectFiles(full));
    } else if (entry.isFile() && CHECKED_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) {
      found.push(full);
    }
  }
  return found;
}

/**
 * Run `node --check` against one file.
 * @param {string} file absolute file path
 * @returns {{ ok: boolean, output: string }}
 */
function checkFile(file) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.error) {
    return { ok: false, output: result.error.message };
  }
  const output = `${result.stderr ?? ''}${result.stdout ?? ''}`.trim();
  return { ok: result.status === 0, output };
}

function main() {
  const files = collectFiles(PROJECT_ROOT);
  const failures = [];

  for (const file of files) {
    const { ok, output } = checkFile(file);
    if (!ok) {
      failures.push({ file: relative(PROJECT_ROOT, file).split(sep).join('/'), output });
    }
  }

  const label = files.length === 1 ? 'file' : 'files';
  process.stdout.write(`check: ${files.length} ${label} checked\n`);

  if (failures.length > 0) {
    for (const failure of failures) {
      process.stderr.write(`\ncheck: FAIL ${failure.file}\n${failure.output}\n`);
    }
    const failLabel = failures.length === 1 ? 'file' : 'files';
    process.stderr.write(`\ncheck: ${failures.length} ${failLabel} failed\n`);
    process.exitCode = 1;
    return;
  }

  process.stdout.write('check: OK\n');
}

main();
