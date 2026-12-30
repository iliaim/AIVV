// The viewer on Windows: it runs in the Bash of Git for Windows, paths have backslashes, and jq ends
// its lines with CR LF. On other systems only that jq is imitated.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import './support/no-outer-git.mjs';
import { skipWithout } from './support/skip-without.mjs';
import { addWindowsJq } from './support/windows-jq.mjs';

const windows = process.platform === 'win32';
const plugin = fileURLToPath(new URL('../plugin', import.meta.url));
// `bash` alone can be the one of WSL.
const bash = windows ? path.resolve(execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim(), '../../../bin/bash.exe') : 'bash';

test('every view shows the reviews of the project', { skip: skipWithout(bash, 'jq') }, (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'aivv-viewer-windows-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...names) => path.join(root, ...names);
  for (const folder of ['a project', 'bin']) mkdirSync(at(folder));
  const env = { ...process.env, HOME: root, LOCALAPPDATA: at('local'), XDG_STATE_HOME: at('state'), XDG_CACHE_HOME: at('cache') };
  if (!windows) {
    addWindowsJq(at('bin'));
    env.PATH = `${at('bin')}${path.delimiter}${env.PATH}`;
  }
  const run = (...command) => spawnSync(command[0], command.slice(1), { cwd: at('a project'), encoding: 'utf8', env });
  const view = (...args) => run(bash, path.join(plugin, 'skills/aivv-view/scripts/view.sh'), ...args);
  const { state_dir } = JSON.parse(run(process.execPath, path.join(plugin, 'tools/storage-paths.mjs'), 'ensure').stdout);
  const [older, id] = ['2026-10-05T14-22-00-a1b2', '2026-10-06T08-00-00-c3d4'];
  for (const name of [older, id]) writeFileSync(path.join(state_dir, `review-${name}.json`), JSON.stringify({ id: name, status: 'completed', findings: [{ id: 'F001', severity: 'MAJOR', summary: 'The total is wrong.' }] }));

  for (const args of [['--list'], ['--json'], ['--summary'], ['--html'], ['--browser'], ['--html', '-o', at('pages/one.html')], ['--browser', '-o', at('pages/all.html')]]) {
    const { status, stdout, stderr } = view(...args);
    assert.equal(status, 0, `${args}: ${stderr}`);
    assert.ok((args[2] ? readFileSync(args[2], 'utf8') : stdout).includes(id), args.join(' '));
  }
  const several = view('2026', '--summary');
  assert.deepEqual([several.status, several.stderr.trimEnd().split(/\r?\n/).slice(1)], [70, [`  ${older}`, `  ${id}`]]);
});
