// Historical records join current ones only when both sides carry the same fingerprint.
// Expected hashes were produced with the recipe documented in runtime-contract.md:
//   printf '<location>:<lowercased description>\n' | git hash-object --stdin --no-filters
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildStateCompatIndex, registryForMatching } from '../plugin/tools/state-compat-index.mjs';

const BUG_IN_A = '79308bb5b7cf3fac42db0e0e59d58fa820744f76';

test('proposed fingerprints for old findings equal the canonical ones', (t) => {
  const state = mkdtempSync(path.join(os.tmpdir(), 'aivv-compat-'));
  t.after(() => rmSync(state, { recursive: true, force: true }));
  const cases = [
    [{ file: 'src/a.js', description: 'Bug in the thing' }, BUG_IN_A],
    [{ file: './src/a.js', summary: 'Bug in the thing' }, BUG_IN_A],
    [{ file: '/work/project/src/a.js', title: 'Bug in the thing' }, BUG_IN_A],
    [{ file_path: 'src\\a.js', description: 'Bug in the thing' }, BUG_IN_A],
    [{ files: ['src/a.js'], description: 'Bug in the thing' }, BUG_IN_A],
    [{ file: 'src/two  spaces.js', description: 'Bug in the thing' }, 'ce46c502516abc71571fcd8e25dd1bf3455f2689'],
    [{ scope_ref: { kind: 'user-journey', ref: ' sign up ' }, description: 'Bug in the thing' }, '766db88059514b22d82f5b01b26938b6c55bef01'],
  ];
  writeFileSync(path.join(state, 'review-old.json'), JSON.stringify({
    id: 'old', target_project: '/work/project', findings: cases.map(([finding], index) => ({ id: `F${index + 1}`, ...finding })),
  }));

  const proposed = buildStateCompatIndex(state).review_backfills.filter((entry) => entry.path.endsWith('/fingerprint'));
  assert.deepEqual(proposed.map((entry) => entry.value), cases.map(([, expected]) => expected));
});

test('a fingerprint is not guessed when the location is missing or ambiguous', (t) => {
  const state = mkdtempSync(path.join(os.tmpdir(), 'aivv-compat-'));
  t.after(() => rmSync(state, { recursive: true, force: true }));
  writeFileSync(path.join(state, 'review-old.json'), JSON.stringify({
    id: 'old',
    findings: [
      { id: 'F1', description: 'No location' },
      { id: 'F2', file: 'src/a.js', scope_ref: { kind: 'process', ref: 'release' }, description: 'Two locations' },
      { id: 'F3', files: ['src/a.js', 'src/b.js'], description: 'Several files' },
      { id: 'F4', file: 'src/a.js' },
    ],
  }));
  assert.deepEqual(buildStateCompatIndex(state).review_backfills, []);
});

test('an old wont-fix entry matches a current finding even when its text spans lines', () => {
  const view = registryForMatching({
    entries: [{ fingerprint: 'a'.repeat(64), file_path: './src/a.js', description: 'First line\nsecond line' }],
  }, '/work/project');
  assert.deepEqual(view.entries[0].matching_fingerprints, ['a'.repeat(64), '2d70cfbb3ae8814cc9023178cf5e2901c1106072']);
});
