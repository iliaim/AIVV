// Incident evidence can end up in a public issue.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { redactText } from '../plugin/tools/incident-state.mjs';

const tool = fileURLToPath(new URL('../plugin/tools/incident-state.mjs', import.meta.url));

test('a failure is recorded even when its output contained a secret', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'aivv-incident-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'project'));
  writeFileSync(path.join(root, 'stderr.txt'), 'renderer failed: GITHUB_TOKEN=abc123 while reading /home/dana/project/x.json\n');
  writeFileSync(path.join(root, 'stdout.txt'), '');
  const env = { ...process.env, HOME: root, XDG_STATE_HOME: path.join(root, 'state'), XDG_CACHE_HOME: path.join(root, 'cache'), LOCALAPPDATA: path.join(root, 'local') };
  const done = spawnSync(process.execPath, [tool, 'record-viewer-render-error', '--target', path.join(root, 'project'), '--review-id', 'none',
    '--command', '/aivv-view', '--exit-code', '5', '--stderr-file', path.join(root, 'stderr.txt'), '--stdout-file', path.join(root, 'stdout.txt'), '--report-path', 'none'], { encoding: 'utf8', env });
  assert.equal(done.status, 0, done.stdout + done.stderr);
  const record = JSON.parse(readFileSync(JSON.parse(done.stdout).path, 'utf8'));
  assert.equal(record.evidence[0].redacted_excerpt, 'renderer failed: GITHUB_TOKEN=[REDACTED:assigned-secret] while reading [REDACTED:home-directory-path]\n');
  assert.equal(record.sensitive, true);
});

test('evidence loses secrets and personal details', async (t) => {
  for (const [input, expected] of [
    ['password: hunter2', 'password: [REDACTED:assigned-secret]'],
    ['mail dana@example.test', 'mail [REDACTED:email-address]'],
    ['open /Users/dana/app/x.js', 'open [REDACTED:home-directory-path]'],
    ['open /home/dana/app/x.js', 'open [REDACTED:home-directory-path]'],
    ['open C:\\Users\\dana\\app\\x.js', 'open [REDACTED:home-directory-path]'],
  ]) {
    await t.test(input, () => {
      const result = redactText(input);
      assert.equal(result.redacted_excerpt, expected);
      assert.equal(result.sensitive, true);
    });
  }
  assert.equal(redactText('exit code 5').sensitive, false);
});
