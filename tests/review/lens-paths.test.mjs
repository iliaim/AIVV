import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import '../support/no-outer-git.mjs';

test('the ux lens finds forms by their file name, but not format, platform or performance', t => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'aivv-lens-paths-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => {
    const result = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.split('\n').filter(Boolean);
  };
  const forms = ['LoginForm.ts', 'form-field.ts', 'form.ts', 'formState.ts', 'forms.py', 'login-form.ts', 'useForm.ts', 'user-form.component.ts'];
  const others = ['date-format.ts', 'DateFormat.ts', 'format.ts', 'information.md', 'performance.ts', 'platform.ts', 'transform.ts'];
  git('init', '--quiet');
  mkdirSync(path.join(root, 'src'));
  for (const name of [...forms, ...others]) writeFileSync(path.join(root, 'src', name), '');
  const lens = readFileSync(new URL('../../plugin/.aivv/lenses/ux.md', import.meta.url), 'utf8');
  const patterns = /^detect_paths: "(.*)"$/m.exec(lens)[1].split(',').map(pattern => `:(glob)${pattern.trim()}`);
  const found = git('ls-files', '--others', '--', ...patterns);
  assert.deepEqual(found.sort(), forms.map(name => `src/${name}`).sort());
});
