import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const runtime = fileURLToPath(new URL('../plugin', import.meta.url));
const viewer = path.join(runtime, 'skills/aivv-view/scripts/view.sh');
const hasJq = spawnSync('bash', ['-c', 'command -v jq'], { stdio: 'ignore' }).status === 0;
const skip = process.platform === 'win32' || !hasJq ? 'requires POSIX Bash and jq' : false;

// Presses Enter on the first row, quoting the row's id the way fzf does.
const FZF_ENTER = `#!/usr/bin/env bash
if [ "$1" = --version ]; then echo 0.60.0; exit; fi
IFS=$'\\t' read -r id _
for arg in "$@"; do
  case "$arg" in "enter:execute("*) action="\${arg#enter:execute(}" ;; esac
done
action="\${action%)}"
eval "\${action//\\{1\\}/\\'$id\\'}"
`;
const EDITOR = `#!/usr/bin/env bash
printf '%s\\n' "$@" > "$EDITOR_ARGS"
`;

function editorArguments(t, finding) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-view-tui-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const state = path.join(root, 'state');
  const bin = path.join(root, 'bin');
  for (const dir of [state, bin]) mkdirSync(dir);
  for (const [name, body] of [['fzf', FZF_ENTER], ['my-editor', EDITOR]]) {
    writeFileSync(path.join(bin, name), body);
    chmodSync(path.join(bin, name), 0o755);
  }
  writeFileSync(path.join(state, 'review-one.json'), JSON.stringify({
    id: 'one', invoked_at: '2026-01-01T00:00:00Z',
    findings: [{ id: 'F-1', severity: 'MAJOR', summary: 'Example', ...finding }],
  }));
  const received = path.join(root, 'editor-arguments');
  const result = spawnSync('bash', [viewer, 'one', '--tui', '--state-dir', state], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30_000,
    env: {
      ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: root, TMPDIR: root,
      XDG_STATE_HOME: path.join(root, 'xdg'), XDG_CACHE_HOME: path.join(root, 'cache'),
      AIVV_ROOT: runtime, EDITOR: 'my-editor', EDITOR_ARGS: received,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(existsSync(received), `the editor was not opened: ${result.stderr}`);
  return readFileSync(received, 'utf8').trimEnd().split('\n');
}

test('Enter opens the finding at its line', { skip }, (t) => {
  assert.deepEqual(editorArguments(t, { file: 'app.js', line: 12 }), ['+12', 'app.js']);
  assert.deepEqual(editorArguments(t, { file: 'app.js', line: '12-20' }), ['+12', 'app.js']);
  assert.deepEqual(editorArguments(t, { file: 'app.js' }), ['app.js']);
});

// vi runs "+text" and "-ctext" as commands, and a cloned project can ship a review record.
test('a review record cannot pass a command to the editor', { skip }, (t) => {
  assert.deepEqual(editorArguments(t, { file: 'app.js', line: '!touch pwned' }), ['app.js']);
  assert.deepEqual(editorArguments(t, { file: '+!touch pwned', line: 1 }), ['+1', './+!touch pwned']);
  assert.deepEqual(editorArguments(t, { file: '-c!touch pwned', line: 1 }), ['+1', './-c!touch pwned']);
});
