// The interactive list of findings (`--tui`), with a stand-in for fzf.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { skipWithout } from './support/skip-without.mjs';
import { addWindowsJq } from './support/windows-jq.mjs';

const runtime = fileURLToPath(new URL('../plugin', import.meta.url));
const viewer = path.join(runtime, 'skills/aivv-view/scripts/view.sh');
const skip = process.platform === 'win32' ? 'requires POSIX Bash' : skipWithout('bash', 'jq');

// Presses the keys in $FZF_KEYS on the first row, and saves what a person then sees. Like fzf, it stops at an
// option that it does not know. These are the ones of 0.21, the oldest version that the viewer accepts.
const FZF = `#!/usr/bin/env node
const { execSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log(process.env.FZF_VERSION); process.exit(); }
const known = ['--bind', '--delimiter', '--header', '--no-sort', '--preview', '--preview-window', '--tabstop', '--with-nth'];
const unknown = args.find((arg) => /^--[a-z-]+$/.test(arg) && !known.includes(arg));
if (unknown) { console.error('unknown option: ' + unknown); process.exit(2); }
let rows = readFileSync(0, 'utf8').trimEnd().split('\\n');
const values = (flag) => args.filter((_, index) => args[index - 1] === flag);
const run = (command) => execSync(command.replaceAll('{1}', "'" + rows[0].split('\\t')[0] + "'"), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const keys = Object.fromEntries(values('--bind').map((bind) => [bind.split(':')[0], bind.slice(bind.indexOf(':') + 1)]));
for (const key of process.env.FZF_KEYS.split(' ').filter(Boolean)) {
  for (const [, action, command] of keys[key].matchAll(/([a-z-]+)\\((.*?)\\)(?=\\+|$)/g)) {
    const output = run(command);
    if (action === 'reload') rows = output.trimEnd().split('\\n');
  }
}
writeFileSync(process.env.FZF_SEEN, JSON.stringify({
  keys: Object.keys(keys), rows: rows.map((row) => row.split('\\t').slice(1)), preview: run(values('--preview')[0]),
}));
`;
const EDITOR = `#!/usr/bin/env bash
printf '%s\\n' "$@" > "$EDITOR_ARGS"
`;

function openList(t, findings, { keys = '', version = '0.60.0', review = () => ({}), windowsJq = false } = {}) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-view-tui-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'state');
  const bin = path.join(root, 'bin');
  for (const dir of [state, bin]) mkdirSync(dir);
  for (const [name, body] of [['fzf', FZF], ['my-editor', EDITOR]]) {
    writeFileSync(path.join(bin, name), body);
    chmodSync(path.join(bin, name), 0o755);
  }
  if (windowsJq) addWindowsJq(bin);
  writeFileSync(path.join(state, 'review-one.json'), JSON.stringify({ id: 'one', invoked_at: '2026-01-01T00:00:00Z', findings, ...review(root) }));
  const seen = path.join(root, 'seen.json');
  const editor = path.join(root, 'editor-arguments');
  const result = spawnSync('bash', [viewer, 'one', '--tui', '--state-dir', state], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30_000,
    env: {
      ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: root, TMPDIR: root,
      XDG_STATE_HOME: path.join(root, 'xdg'), XDG_CACHE_HOME: path.join(root, 'cache'),
      AIVV_ROOT: runtime, EDITOR: 'my-editor', EDITOR_ARGS: editor, FZF_KEYS: keys, FZF_SEEN: seen, FZF_VERSION: version,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return {
    ...result,
    root,
    ...(existsSync(seen) ? JSON.parse(readFileSync(seen, 'utf8')) : {}),
    editor: existsSync(editor) ? readFileSync(editor, 'utf8').trimEnd().split('\n') : null,
  };
}
const editorArguments = (t, finding) => openList(t, [{ id: 'F-1', severity: 'MAJOR', summary: 'Example', ...finding }], { keys: 'enter' }).editor;

const FINDINGS = [
  { id: 'F1', severity: 'MINOR', file: 'b.js', summary: 'Minor in b.' },
  { id: 'F2', severity: 'POLISH', file: 'a.js', summary: 'Polish in a.' },
  { id: 'F3', severity: 'CRITICAL', file: 'c.js', line: 4, summary: 'Critical in c.', impact: 'Every row is public.', suggested_action: 'Bind the value.' },
];

test('the list starts with the worst finding, and shows all of it', { skip }, (t) => {
  const { rows, preview, keys } = openList(t, FINDINGS);
  // In a narrow terminal the end of a row is cut off, so the problem comes first.
  assert.deepEqual(rows, [['CRITICAL', 'Critical in c.', 'No fix session yet', 'c.js:4'], ['MINOR', 'Minor in b.', 'No fix session yet', 'b.js']]);
  assert.equal(preview, `CRITICAL F3 · No fix session yet
  Critical in c.
  c.js:4
  Why it matters: Every row is public.
  Suggested fix: Bind the value.
`);
  // Letters belong to the search.
  assert.deepEqual(keys, ['enter', 'ctrl-t', 'ctrl-g', 'ctrl-r', 'tab', 'shift-tab']);
});

test('Ctrl-T adds the POLISH findings, and Ctrl-G groups by file', { skip }, (t) => {
  const problems = (keys) => openList(t, FINDINGS, { keys }).rows.map(([, problem]) => problem);
  assert.deepEqual(problems('ctrl-t'), ['Critical in c.', 'Minor in b.', 'Polish in a.']);
  assert.deepEqual(problems('ctrl-t ctrl-g'), ['Polish in a.', 'Minor in b.', 'Critical in c.']);
});

test('an fzf that is too old is named, and the summary is printed instead', { skip }, (t) => {
  const { stdout, stderr } = openList(t, FINDINGS, { version: '0.20.0 (abc)' });
  assert.match(stderr, /^aivv-view: found fzf 0\.20, but the interactive view needs fzf 0\.21 or later\./m);
  assert.match(stdout, /Critical in c\./);
});

test('Enter opens the finding at its line', { skip }, (t) => {
  assert.deepEqual(editorArguments(t, { file: 'app.js', line: 12 }), ['+12', 'app.js']);
  assert.deepEqual(editorArguments(t, { file: 'app.js', line: '12-20' }), ['+12', 'app.js']);
  assert.deepEqual(editorArguments(t, { file: 'app.js' }), ['app.js']);
});

for (const windowsJq of [false, true]) test(`Enter finds the file from any folder${windowsJq ? ', also with the jq of Windows' : ''}`, { skip }, (t) => {
  const { root, editor } = openList(t, [{ id: 'F1', severity: 'MAJOR', summary: 'Example', file: 'src/app.js', line: 12 }], {
    keys: 'enter', review: (folder) => ({ review_scope: { target_project: path.join(folder, 'state') } }), windowsJq,
  });
  assert.deepEqual(editor, ['+12', path.join(root, 'state/src/app.js')]);
});

test('a review without findings is printed instead of an empty list', { skip }, (t) => {
  for (const windowsJq of [false, true]) {
    const { stdout, rows } = openList(t, [], { windowsJq });
    assert.match(stdout, /No findings\./);
    assert.equal(rows, undefined);
  }
});

// vi runs "+text" and "-ctext" as commands, and a cloned project can ship a review record.
test('a review record cannot pass a command to the editor', { skip }, (t) => {
  assert.deepEqual(editorArguments(t, { file: 'app.js', line: '!touch pwned' }), ['app.js']);
  assert.deepEqual(editorArguments(t, { file: '+!touch pwned', line: 1 }), ['+1', './+!touch pwned']);
  assert.deepEqual(editorArguments(t, { file: '-c!touch pwned', line: 1 }), ['+1', './-c!touch pwned']);
});
