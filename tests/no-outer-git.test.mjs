// Run from a Git hook, a test that starts Git without this import changes the repository of the developer:
// `git add` in a throwaway folder replaces the files of the commit that is being made.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tests = fileURLToPath(new URL('.', import.meta.url));

test('every test that starts Git drops the variables that a Git hook gets', () => {
  const unprotected = fs.readdirSync(tests, { recursive: true }).filter((file) => file.endsWith('.mjs')).filter((file) => {
    const source = fs.readFileSync(path.join(tests, file), 'utf8');
    return /['"]git['"]|\bgit (?:-C|init|clone)\b/.test(source) && !source.includes('support/no-outer-git.mjs');
  });
  assert.deepEqual(unprotected, []);
});
