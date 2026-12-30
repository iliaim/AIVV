// Codex, Antigravity and Claude Code can run commands in a sandbox. AIVV's data folder may then be
// read-only, or look as if it were not there. No command may answer as if nothing had been saved.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { skipWithout } from './support/skip-without.mjs';

const plugin = fileURLToPath(new URL('../plugin', import.meta.url));
const tool = (name) => path.join(plugin, 'tools', `${name}.mjs`);
const skip = process.platform === 'win32' ? 'the simulated sandbox needs POSIX paths' : skipWithout('jq');

const SIMULATED = {
  // Codex, Claude Code: everything can be read. Antigravity on Linux: the folder looks as if it were not there.
  'read-only': (folder) => `
    const writes = (name, file, mode) => name === 'accessSync' ? mode & fs.constants.W_OK
      : name === 'mkdirSync' ? !fs.existsSync(file) : ['writeFileSync', 'renameSync', 'unlinkSync'].includes(name);
    refuse(${JSON.stringify(folder)}, 'EROFS', writes);`,
  // Antigravity on macOS and Windows: whatever is asked about the folder is refused.
  hidden: (folder, records) => `refuse(${JSON.stringify(records)}, 'EPERM', () => true);
    const exists = fs.existsSync;
    fs.existsSync = (file) => { try { fs.accessSync(file); return exists(file); } catch { return false; } };`,
};
const preload = (body) => `
const fs = require('node:fs');
const refuse = (folder, code, applies) => {
  for (const name of ['accessSync', 'lstatSync', 'mkdirSync', 'readdirSync', 'readFileSync', 'renameSync', 'statSync', 'unlinkSync', 'writeFileSync']) {
    const real = fs[name];
    fs[name] = (file, ...rest) => {
      if (\`\${file}/\`.startsWith(folder + '/') && applies(name, file, ...rest)) {
        throw Object.assign(new Error(\`\${code}: \${name} '\${file}'\`), { code });
      }
      return real(file, ...rest);
    };
  }
};
${body}
require('node:module').syncBuiltinESMExports();
`;

function sandbox(t) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-sandbox-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...names) => path.join(root, ...names);
  mkdirSync(at('project'));
  mkdirSync(at('home'));
  writeFileSync(at('record'), '{}');
  const env = { ...process.env, HOME: at('home'), XDG_STATE_HOME: at('home', 'state'), XDG_CACHE_HOME: at('home', 'cache'), NODE_OPTIONS: '' };
  const run = (command, args, more = {}) => spawnSync(command, args, { cwd: at('project'), encoding: 'utf8', env: { ...env, ...more } });
  // Every system has its own place for them.
  const { root: records, cache_root: reports } = JSON.parse(run('node', [tool('storage-paths'), 'resolve']).stdout);
  for (const [name, body] of Object.entries(SIMULATED)) writeFileSync(at(`${name}.cjs`), preload(body(at('home'), records)));
  return {
    at, records, reports,
    outside: (...call) => run(...call),
    inside: (kind, ...call) => run(...call, { NODE_OPTIONS: `--require=${JSON.stringify(at(`${kind}.cjs`))}` }),
  };
}

const viewer = path.join(plugin, 'skills/aivv-view/scripts/view.sh');
const storage = (command, ...args) => ['node', [tool('storage-paths'), command, '--area', 'state', ...args]];
const COMMANDS = {
  'list the records': () => storage('list'),
  'read a record': () => storage('read', '--relative', 'note.json'),
  'save a record': (at) => storage('write', '--relative', 'note.json', '--source', at('record')),
  'list the reviews': () => ['bash', [viewer, '--list']],
  'show the latest review': () => ['bash', [viewer]],
  'show one review': () => ['bash', [viewer, '1']],
  'show the page of all reviews': () => ['bash', [viewer, '--browser']],
  'report the calibration': () => ['node', [tool('aivv-calibrate')]],
  'start a fix': (at) => ['node', [tool('aivv-fix-records'), 'start', at('fix-context.json'), at('request.json'), at('fix-log.json')]],
  'save a fix log': (at) => ['node', [tool('storage-paths'), 'publish-fix-log', '--context', at('fix-context.json'), '--source', at('record')]],
};

for (const [name, kind, code, saved] of [
  ['that is not there and cannot be made', 'read-only', 'EROFS', false],
  ['that is there but read-only', 'read-only', 'EROFS', true],
  ['that the system refuses to show', 'hidden', 'EPERM', true],
]) {
  test(`every command names a data folder ${name}`, { skip }, async (t) => {
    const box = sandbox(t);
    if (saved) {
      const { status, stderr } = box.outside(...COMMANDS['save a record'](box.at));
      assert.equal(status, 0, stderr);
    }
    writeFileSync(box.at('fix-context.json'), box.outside(...storage('resolve').with(1, [tool('storage-paths'), 'resolve'])).stdout);
    writeFileSync(box.at('request.json'), JSON.stringify({ findings: [{ description: 'The total is wrong.', severity: 'MAJOR', category: 'code-bug', file: 'a.js', line: 1 }] }));
    const before = readdirSync(box.at('home'), { recursive: true });
    for (const [purpose, command] of Object.entries(COMMANDS)) await t.test(purpose, () => {
      const { status, stdout, stderr } = box.inside(kind, ...command(box.at));
      assert.notEqual(status, 0, stdout + stderr);
      assert.equal(stdout, '', 'nothing that looks like an answer');
      assert.ok(stderr.includes(`AIVV cannot write to ${box.records} (${code})`), stderr);
      assert.match(stderr, /sandbox/);
    });
    await t.test('a review can still start, because that needs only the paths', () => {
      const first = box.inside(kind, 'node', [tool('storage-paths'), 'resolve']);
      assert.equal(first.status, 0, first.stderr);
      assert.equal(JSON.parse(first.stdout).root, box.records);
      writeFileSync(box.at('context.json'), first.stdout);
      const next = box.inside(kind, 'node', [tool('storage-paths'), 'resolve', '--context', box.at('context.json')]);
      assert.deepEqual([next.status, next.stdout], [0, first.stdout], next.stderr);
    });
    assert.deepEqual(readdirSync(box.at('home'), { recursive: true }), before);
  });
}

test('a folder for reports that cannot be written is named too', { skip }, (t) => {
  const box = sandbox(t);
  const { status, stdout, stderr } = box.inside('read-only', 'node', [tool('storage-paths'), 'ensure-cache']);
  assert.deepEqual([status, stdout], [1, '']);
  assert.ok(stderr.includes(`AIVV cannot write to ${box.reports} (EROFS)`), stderr);
});
