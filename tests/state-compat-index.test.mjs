// Decisions and fixes that earlier versions saved must still find their finding and their review.
// Expected hashes were produced with the recipe documented in runtime-contract.md:
//   printf '<location>:<lowercased description>\n' | git hash-object --stdin --no-filters
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { effectiveSourceReviewId, registryForMatching } from '../plugin/tools/state-compat-index.mjs';

const tool = (name) => fileURLToPath(new URL(`../plugin/tools/${name}`, import.meta.url));
const BUG_IN_A = '79308bb5b7cf3fac42db0e0e59d58fa820744f76';
const OLD = 'a'.repeat(64);
const oldEntry = (file_path, description = 'Bug in the thing') => ({ fingerprint: OLD, file_path, description, user_approved: true });
const matches = (entry) => registryForMatching({ entries: [entry] }, '/work/project').entries.map((one) => one.matching_fingerprints);

test('an old wont-fix entry also matches the fingerprint that the same finding has today', () => {
  for (const file of ['src/a.js', './src/a.js', 'src\\a.js', '/work/project/src/a.js', 'src/x/../a.js']) {
    assert.deepEqual(matches(oldEntry(file)), [[OLD, BUG_IN_A]], file);
  }
  assert.deepEqual(matches(oldEntry('src/a.js', 'First line\nsecond line')), [[OLD, '2d70cfbb3ae8814cc9023178cf5e2901c1106072']]);
  assert.deepEqual(matches(oldEntry('src/two  spaces.js')), [[OLD, 'ce46c502516abc71571fcd8e25dd1bf3455f2689']]);
});

test('a current entry matches only itself', () => {
  assert.deepEqual(matches({ ...oldEntry('src/a.js'), fingerprint: BUG_IN_A }), [[BUG_IN_A]]);
  assert.deepEqual(matches({ ...oldEntry('src/a.js'), updated_at_schema_v3: '2026-11-01' }), [[OLD]]);
});

test('an entry that cannot be read is left out and named, and the others stay', () => {
  const view = registryForMatching({ entries: [oldEntry('  '), null, { fingerprint: 'not a hash' }, oldEntry('src/a.js')] }, '/work/project');
  assert.deepEqual(view.entries.map((entry) => entry.file_path), ['src/a.js']);
  assert.deepEqual(view.warnings.map((warning) => warning.entry_index), [0, 1, 2]);
});

test('a registry from a newer version is not read as if it were understood', () => {
  assert.throws(() => registryForMatching({ schema_version: 3, entries: [oldEntry('src/a.js')] }, '/work/project'), /SCHEMA_NEWER_REQUIRED/);
});

test('a fix log leads back to its review whichever field an earlier version used', () => {
  const cases = [
    [{ source_review_id: '2026-11-01-a' }, '2026-11-01-a'],
    [{ source_review_id: 'review-2026-11-01-a' }, '2026-11-01-a'],
    [{ source_review_id: '', review_id_consumed: 'review-2026-11-01-a' }, '2026-11-01-a'],
    [{ source: 'review_id', review_id: '2026-11-01-a' }, '2026-11-01-a'],
    [{ source: 'conversation', review_id: '2026-11-01-a' }, ''],
    [{ source_argument: '--dry-run --review-id=2026-11-01-a' }, '2026-11-01-a'],
    [{ source_argument: 'fix the login page' }, ''],
    [{}, ''],
  ];
  for (const [log, review] of cases) assert.equal(effectiveSourceReviewId(log), review, JSON.stringify(log));
});

test('the command prints the view, leaves the registry alone and stops at a damaged one', (t) => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-compat-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const project = path.join(root, 'project');
  mkdirSync(project);
  const env = { ...process.env, HOME: root, LOCALAPPDATA: path.join(root, 'local'), XDG_STATE_HOME: path.join(root, 'state'), XDG_CACHE_HOME: path.join(root, 'cache') };
  const node = (...args) => spawnSync(process.execPath, args, { encoding: 'utf8', env });
  const context = path.join(root, 'context.json');
  writeFileSync(context, node(tool('storage-paths.mjs'), 'ensure', '--target', project).stdout);
  const view = () => node(tool('state-compat-index.mjs'), '--registry-for-matching', '--context', context);
  assert.deepEqual(JSON.parse(view().stdout), { entries: [], warnings: [] }, 'no decisions yet');

  const registry = path.join(JSON.parse(readFileSync(context, 'utf8')).state_dir, 'wont-fix-registry.json');
  const saved = JSON.stringify({ entries: [oldEntry('src/a.js')] });
  writeFileSync(registry, saved, { mode: 0o600 });
  assert.deepEqual(JSON.parse(view().stdout).entries[0].matching_fingerprints, [OLD, BUG_IN_A]);
  assert.equal(readFileSync(registry, 'utf8'), saved);

  writeFileSync(registry, '{"entries":[');
  const damaged = view();
  assert.deepEqual([damaged.status, damaged.stdout], [2, '']);
  assert.match(damaged.stderr, /REGISTRY_CORRUPT/);
});
