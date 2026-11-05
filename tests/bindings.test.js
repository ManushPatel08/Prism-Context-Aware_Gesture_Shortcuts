/**
 * Custom gesture bindings — SRS FR-22 (record, bind, persist across a browser
 * restart) and FR-23 (warn on equal / prefix / extension, and require explicit
 * confirmation to save).
 *
 * The load-bearing assertions, in the order X-T3 states them:
 *
 *   1. FR-22 end to end, the VRM's own case  — record U,L, bind it to scroll to
 *                                              top, "restart" (a fresh store
 *                                              over the same stored bytes), and
 *                                              execute it through the study
 *                                              runner
 *   2. FR-23, three kinds, distinguished     — equal, prefix and extension are
 *                                              reported separately, each with
 *                                              its own wording, and each blocks
 *                                              the save until confirmed
 *   3. the non-colliding case                — saves in one step, no warning,
 *                                              no confirmation
 *   4. the study vocabulary is untouched     — nothing written here reaches the
 *                                              testbed's tries (X-T3 acc. 4)
 *
 * Everything runs under plain Node against a stubbed `chrome.storage.local`:
 * no browser, no extension, no DOM. The stub serialises on `set`, exactly as
 * the real area does, so a payload that could not survive a restart fails here.
 * The browser half of FR-22 is Demonstration and is recorded in X-T4.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  COLLISION_EQUAL,
  COLLISION_EXTENSION,
  COLLISION_PREFIX,
  MAX_SEQUENCE_TOKENS,
  SAVE_FAILED,
  SAVE_INVALID,
  SAVE_NEEDS_CONFIRMATION,
  SAVE_SAVED,
  STORAGE_KEY,
  bindableCommandsFor,
  createBindingLayer,
  createBindingsStore,
  createSequenceRecorder,
  detectCollisions,
  formatSequence,
  validateBinding,
} from '../src/extension/bindings.js';
import { MATCH_EXACT } from '../src/engine/trie.js';
import {
  COMMANDS,
  commandIdFor,
  createCommandRunner,
  createRecordingEffects,
  createVocabularyTrie,
} from '../src/testbed/commands.js';

/* ------------------------------------------------------------------ *
 * A `chrome.storage.local` stub
 * ------------------------------------------------------------------ */

/**
 * @param {object} [seed] the initial stored map
 * @returns {object} the stub: a storage area plus the bytes behind it
 */
function createStorageStub(seed = {}) {
  /** The stored map. Written through JSON, as the real area is. */
  let data = JSON.parse(JSON.stringify(seed));
  /** @type {Error | null} thrown by the next call, when set */
  let failure = null;

  return {
    /** @returns {object} what is actually stored right now */
    bytes() {
      return JSON.parse(JSON.stringify(data));
    },
    /**
     * @param {Error | null} error what the next get/set should throw
     * @returns {void}
     */
    failWith(error) {
      failure = error;
    },
    async get(key) {
      if (failure !== null) throw failure;
      return key in data ? { [key]: JSON.parse(JSON.stringify(data[key])) } : {};
    },
    async set(items) {
      if (failure !== null) throw failure;
      data = { ...data, ...JSON.parse(JSON.stringify(items)) };
    },
  };
}

/** The VRM's own case (docs/VRM.md, FR-22 row). */
const VRM_CASE = Object.freeze({
  context: 'page',
  tokens: Object.freeze(['U', 'L']),
  commandId: 'scroll-to-top',
});

/* ------------------------------------------------------------------ *
 * 1. FR-22 — record, bind, persist across a restart, execute
 * ------------------------------------------------------------------ */

test('FR-22: the recorded sequence comes from the engine tokenizer, by pointer or by key', () => {
  const recorder = createSequenceRecorder();

  // A pointer drag: up past the 34 px threshold, then left past it.
  recorder.push({ x: 100, y: 100 });
  recorder.push({ x: 100, y: 58 });
  recorder.push({ x: 50, y: 58 });
  assert.deepEqual(recorder.getTokens(), ['U', 'L']);

  // Travel below the threshold adds nothing.
  recorder.push({ x: 40, y: 58 });
  assert.deepEqual(recorder.getTokens(), ['U', 'L']);

  // The keyboard path appends the same tokens, and FR-04's "never twice in a
  // row" rule holds on it too.
  assert.equal(recorder.append('L'), null);
  assert.equal(recorder.append('d'), 'D');
  assert.deepEqual(recorder.getTokens(), ['U', 'L', 'D']);

  assert.equal(recorder.undo(), 'D');
  assert.deepEqual(recorder.getTokens(), ['U', 'L']);

  recorder.clear();
  assert.deepEqual(recorder.getTokens(), []);
});

test('FR-22: the recorder stops at the sequence cap', () => {
  const recorder = createSequenceRecorder();
  for (const direction of ['U', 'L', 'D', 'R', 'U', 'L']) recorder.append(direction);
  assert.equal(recorder.getTokens().length, MAX_SEQUENCE_TOKENS);
  assert.equal(recorder.isFull(), true);
});

test('FR-22: the command list is fixed, and is the context’s own §3.2 commands', () => {
  assert.deepEqual(
    bindableCommandsFor('page').map((command) => command.id),
    [
      'scroll-to-bottom',
      'scroll-to-top',
      'back',
      'forward',
      'close-tab',
      'new-tab',
      'reopen-closed-tab',
      'new-incognito-window',
    ],
  );
  assert.equal(bindableCommandsFor('image').length, 3);
  assert.equal(bindableCommandsFor('nonsense').length, 0);

  // A command outside the chosen context's list is refused before storage.
  assert.equal(validateBinding({ ...VRM_CASE, commandId: 'bookmark-link' }).ok, false);
  assert.equal(validateBinding(VRM_CASE).ok, true);
});

test('FR-22: U,L bound to scroll-to-top survives a restart and executes', async () => {
  const storage = createStorageStub();
  const before = createBindingsStore({ storage, now: () => 1_000 });

  // U,L extends the study's page U (scroll to top), so FR-23 asks first — the
  // VRM's own case is itself a collision, and the operator confirms it once.
  const first = await before.save(VRM_CASE);
  assert.equal(first.status, SAVE_NEEDS_CONFIRMATION);

  const saved = await before.save(VRM_CASE, { confirmed: true });
  assert.equal(saved.status, SAVE_SAVED);
  assert.equal(saved.ok, true);
  assert.equal(saved.binding.label, 'Scroll to top');

  // The bytes that would still be on disk after Chrome quits.
  const persisted = storage.bytes()[STORAGE_KEY];
  assert.equal(persisted.version, 1);
  assert.deepEqual(persisted.bindings[0].tokens, ['U', 'L']);

  // --- restart: a brand new store over the same bytes ---
  const after = createBindingsStore({ storage });
  const listed = await after.list();
  assert.equal(listed.ok, true);
  assert.equal(listed.bindings.length, 1);
  assert.equal(listed.bindings[0].commandId, 'scroll-to-top');

  // --- and it fires: the merged trie matches, and the command runs ---
  const layer = createBindingLayer(listed.bindings);
  const match = layer.trie.lookup('page', ['U', 'L']);
  assert.equal(match.status, MATCH_EXACT);
  assert.equal(match.command, 'scroll-to-top');

  const hit = layer.resolve('page', ['U', 'L']);
  assert.equal(hit.homeContext, 'page');
  assert.deepEqual(hit.homeTokens, ['U']);

  const effects = createRecordingEffects();
  const runner = createCommandRunner({ effects });
  const result = runner.execute(hit.homeContext, hit.homeTokens, null);
  assert.equal(result.commandId, 'scroll-to-top');
  assert.equal(result.effect.position, 'top');
  assert.deepEqual(
    effects.calls.map((call) => call.method),
    ['scrollTo'],
  );

  // A stroke that is not a custom binding is left entirely alone.
  assert.equal(layer.resolve('page', ['U']), null);
});

test('FR-22: deleting a binding removes it from storage', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  await store.save({ context: 'image', tokens: ['R'], commandId: 'copy-image' });

  const removed = await store.remove('image/R');
  assert.equal(removed.ok, true);
  assert.equal(removed.removed.commandId, 'copy-image');
  assert.deepEqual(storage.bytes()[STORAGE_KEY].bindings, []);

  // Removing something that is not there is not an error.
  assert.deepEqual(await store.remove('image/R'), { ok: true, removed: null, error: null });
});

/* ------------------------------------------------------------------ *
 * 2. FR-23 — the three collision kinds, each distinguished
 * ------------------------------------------------------------------ */

test('FR-23 equal: a sequence already bound in the same context', () => {
  // page L is the study's back, and nothing hangs below it, so this is an
  // equal collision and nothing else.
  const report = detectCollisions('page', ['L']);
  assert.deepEqual(report.kinds, [COLLISION_EQUAL]);
  assert.equal(report.requiresConfirmation, true);

  const [collision] = report.collisions;
  assert.deepEqual(collision.tokens, ['L']);
  assert.equal(collision.commandId, 'back');
  assert.equal(collision.source, 'study');
  assert.match(collision.message, /^Replaces an existing binding/);
  assert.match(collision.message, /left with no gesture/);
});

test('FR-23 prefix: the new sequence is a prefix of a longer existing one', () => {
  const existing = [
    { context: 'image', tokens: ['R', 'U', 'D'], commandId: 'copy-image' },
  ].map((row) => validateBinding(row).binding);

  // image R is an absent cell (SRS §3.2), so R,U collides *only* as a prefix.
  const report = detectCollisions('image', ['R', 'U'], existing);
  assert.deepEqual(report.kinds, [COLLISION_PREFIX]);
  assert.equal(report.requiresConfirmation, true);

  const [collision] = report.collisions;
  assert.deepEqual(collision.tokens, ['R', 'U', 'D']);
  assert.equal(collision.source, 'custom');
  assert.match(collision.message, /^Shadows a longer gesture/);
  assert.match(collision.message, /R,U,D/);
});

test('FR-23 extension: the new sequence extends a shorter existing one', () => {
  // page D is the study's scroll to bottom; D,U hangs off it and nothing hangs
  // off D,U, so this is an extension and nothing else. (D,L was the fixture
  // until 1.1.0 made it the built-in Reopen closed tab, W-T36.)
  const report = detectCollisions('page', ['D', 'U']);
  assert.deepEqual(report.kinds, [COLLISION_EXTENSION]);

  const [collision] = report.collisions;
  assert.deepEqual(collision.tokens, ['D']);
  assert.equal(collision.commandId, 'scroll-to-bottom');
  assert.match(collision.message, /^Your own gesture is shadowed/);
  assert.match(collision.message, /carries on to the end/);
});

test('FR-23: the three kinds are worded differently, because they shadow differently', () => {
  const messages = [
    detectCollisions('page', ['L']).collisions[0].message,
    detectCollisions('image', ['R', 'U'], [
      validateBinding({ context: 'image', tokens: ['R', 'U', 'D'], commandId: 'copy-image' })
        .binding,
    ]).collisions[0].message,
    detectCollisions('page', ['D', 'U']).collisions[0].message,
  ];
  assert.equal(new Set(messages).size, 3);
  for (const message of messages) assert.ok(message.length > 40, message);
});

test('FR-23: one candidate can collide several ways at once, and all are reported', () => {
  // page D (scroll to bottom) and page D,R (close tab) both sit on the way in
  // to D,R,U, and a custom D,R,U,L hangs below it: two extensions and a
  // prefix, every one of them named.
  const existing = [
    validateBinding({ context: 'page', tokens: ['D', 'R', 'U', 'L'], commandId: 'new-tab' })
      .binding,
  ];
  const report = detectCollisions('page', ['D', 'R', 'U'], existing);
  assert.deepEqual(report.kinds, [COLLISION_PREFIX, COLLISION_EXTENSION]);
  assert.equal(report.collisions.length, 3);
  assert.deepEqual(
    report.collisions.map((collision) => `${collision.kind}:${formatSequence(collision.tokens)}`),
    ['prefix:D,R,U,L', 'extension:D', 'extension:D,R'],
  );
});

test('FR-23: a colliding save writes nothing until it is explicitly confirmed', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });

  const warned = await store.save({ context: 'page', tokens: ['L'], commandId: 'new-tab' });
  assert.equal(warned.ok, false);
  assert.equal(warned.status, SAVE_NEEDS_CONFIRMATION);
  assert.deepEqual(warned.kinds, [COLLISION_EQUAL]);
  // Nothing was written: the key does not even exist yet.
  assert.deepEqual(storage.bytes(), {});

  // A confirmation that is not `true` is not a confirmation.
  const still = await store.save(
    { context: 'page', tokens: ['L'], commandId: 'new-tab' },
    { confirmed: 'yes' },
  );
  assert.equal(still.status, SAVE_NEEDS_CONFIRMATION);
  assert.deepEqual(storage.bytes(), {});

  const confirmed = await store.save(
    { context: 'page', tokens: ['L'], commandId: 'new-tab' },
    { confirmed: true },
  );
  assert.equal(confirmed.status, SAVE_SAVED);
  assert.equal(storage.bytes()[STORAGE_KEY].bindings.length, 1);
});

test('FR-23: saving over your own custom binding reports the equal collision', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  await store.save({ context: 'image', tokens: ['R'], commandId: 'copy-image' });

  const again = await store.save({ context: 'image', tokens: ['R'], commandId: 'save-image' });
  assert.equal(again.status, SAVE_NEEDS_CONFIRMATION);
  assert.equal(again.collisions[0].kind, COLLISION_EQUAL);
  assert.equal(again.collisions[0].source, 'custom');

  const replaced = await store.save(
    { context: 'image', tokens: ['R'], commandId: 'save-image' },
    { confirmed: true },
  );
  assert.equal(replaced.status, SAVE_SAVED);
  assert.equal(replaced.replaced.commandId, 'copy-image');
  // Replaced, not duplicated.
  assert.equal(storage.bytes()[STORAGE_KEY].bindings.length, 1);
});

/* ------------------------------------------------------------------ *
 * 3. The non-colliding case
 * ------------------------------------------------------------------ */

test('FR-23: a free sequence saves in one step, with no warning', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });

  // image R is one of the two absent cells, and nothing hangs below it.
  const report = detectCollisions('image', ['R']);
  assert.deepEqual(report.collisions, []);
  assert.deepEqual(report.kinds, []);
  assert.equal(report.requiresConfirmation, false);

  const saved = await store.save({ context: 'image', tokens: ['R'], commandId: 'copy-image' });
  assert.equal(saved.ok, true);
  assert.equal(saved.status, SAVE_SAVED);
  assert.deepEqual(saved.collisions, []);
  assert.equal(saved.replaced, null);
  assert.equal(storage.bytes()[STORAGE_KEY].bindings.length, 1);
});

test('FR-23: collisions are per context, as FR-07 requires', () => {
  // link R is bookmark link; the same sequence is free in the image context.
  assert.equal(detectCollisions('link', ['R']).requiresConfirmation, true);
  assert.equal(detectCollisions('image', ['R']).requiresConfirmation, false);
});

/* ------------------------------------------------------------------ *
 * 4. The study vocabulary is read, never written (X-T3 acceptance 4)
 * ------------------------------------------------------------------ */

test('custom bindings never reach the study vocabulary', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  await store.save(VRM_CASE, { confirmed: true });
  await store.save(
    { context: 'image', tokens: ['R'], commandId: 'copy-image' },
    { confirmed: true },
  );

  const { bindings } = await store.list();
  const layer = createBindingLayer(bindings);
  assert.equal(layer.trie.lookup('page', ['U', 'L']).status, MATCH_EXACT);

  // The testbed's own lookups are exactly as they were.
  assert.equal(commandIdFor('page', ['U', 'L']), null);
  assert.equal(commandIdFor('image', ['R']), null);
  assert.equal(commandIdFor('page', ['U']), 'scroll-to-top');
  assert.equal(createVocabularyTrie().lookup('page', ['U', 'L']).status, 'none');
  assert.equal(COMMANDS.length, 16);
  assert.equal(Object.isFrozen(COMMANDS), true);

  // And the layer's trie is its own instance, not the testbed's.
  assert.notEqual(layer.trie, createVocabularyTrie());
  // 6 study + 2 built-in (W-T36); the custom U,L replaces the built-in U,L.
  assert.equal(layer.trie.size('page'), 8);
});

/* ------------------------------------------------------------------ *
 * 5. Refusals, and failures that are data rather than exceptions
 * ------------------------------------------------------------------ */

test('an undrawable or unbindable candidate is refused before storage', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });

  const cases = [
    { context: 'page', tokens: [], commandId: 'back' },
    { context: 'page', tokens: ['U', 'U'], commandId: 'back' },
    { context: 'page', tokens: ['U', 'L', 'U', 'L', 'U'], commandId: 'back' },
    { context: 'page', tokens: ['X'], commandId: 'back' },
    { context: 'nowhere', tokens: ['U', 'L'], commandId: 'back' },
    { context: 'page', tokens: ['U', 'L'], commandId: 'copy-image' },
  ];
  for (const candidate of cases) {
    const result = await store.save(candidate, { confirmed: true });
    assert.equal(result.status, SAVE_INVALID, formatSequence(candidate.tokens));
    assert.equal(typeof result.error, 'string');
  }
  assert.deepEqual(storage.bytes(), {});
});

test('a storage failure is reported, not thrown', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  storage.failWith(new Error('QUOTA_BYTES quota exceeded'));

  const listed = await store.list();
  assert.equal(listed.ok, false);
  assert.match(listed.error, /QUOTA_BYTES/);

  const saved = await store.save({ context: 'image', tokens: ['R'], commandId: 'copy-image' });
  assert.equal(saved.status, SAVE_FAILED);
  assert.match(saved.error, /QUOTA_BYTES/);
});

test('a payload from another version, or a corrupt row, never becomes a binding', async () => {
  const future = createBindingsStore({
    storage: createStorageStub({ [STORAGE_KEY]: { version: 99, bindings: [] } }),
  });
  const listed = await future.list();
  assert.equal(listed.ok, false);
  assert.deepEqual(listed.bindings, []);

  const mixed = createBindingsStore({
    storage: createStorageStub({
      [STORAGE_KEY]: {
        version: 1,
        bindings: [
          { context: 'page', tokens: ['U', 'L'], commandId: 'scroll-to-top' },
          { context: 'page', tokens: ['U', 'U'], commandId: 'back' },
          null,
        ],
      },
    }),
  });
  const kept = await mixed.list();
  assert.equal(kept.ok, true);
  assert.equal(kept.bindings.length, 1);
  assert.equal(kept.bindings[0].key, 'page/U,L');
});

test('check() previews the warning without writing anything', async () => {
  const storage = createStorageStub();
  const store = createBindingsStore({ storage });
  const preview = await store.check('page', ['L']);
  assert.equal(preview.ok, true);
  assert.deepEqual(preview.kinds, [COLLISION_EQUAL]);
  assert.deepEqual(storage.bytes(), {});
});
