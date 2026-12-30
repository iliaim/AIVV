// Saved reviews must stay reachable: after an interrupted command, while another command runs,
// after a reboot and after the project folder moved.
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tools = fileURLToPath(new URL('../plugin/tools/', import.meta.url));
const helper = path.join(tools, 'storage-paths.mjs');
const REVIEW = '{"id":"old","findings":[]}\n';

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aivv-recovery-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'project');
  fs.mkdirSync(target);
  const env = { ...process.env, HOME: root, LOCALAPPDATA: path.join(root, 'local'), XDG_STATE_HOME: path.join(root, 'state'), XDG_CACHE_HOME: path.join(root, 'cache') };
  const source = path.join(root, 'candidate.json');
  const run = (args, node = []) => spawnSync(process.execPath, [...node, helper, ...args], { encoding: 'utf8', env });
  const list = (dir = target) => run(['list', '--target', dir, '--area', 'state']);
  const write = (name, bytes = REVIEW, ...rest) => {
    fs.writeFileSync(source, bytes);
    return run(['write', '--target', target, '--area', name.endsWith('.jsonl') ? 'calibration' : 'state', '--relative', name, '--source', source, ...rest]);
  };
  const context = () => JSON.parse(run(['resolve', '--target', target]).stdout);
  // Like run, but leaves the other test lanes running.
  const start = (args, node = []) => new Promise((resolve) => execFile(process.execPath, [...node, helper, ...args], { encoding: 'utf8', env },
    (error, stdout, stderr) => resolve({ status: error ? error.code ?? 1 : 0, stdout, stderr })));
  return { root, target, env, source, run, start, list, write, context };
}

const lines = (result) => { assert.equal(result.status, 0, result.stderr); return JSON.parse(result.stdout); };

// Waits until another process has done something. It must not end before that.
async function waitFor(child, isDone) {
  while (!isDone()) {
    assert.equal(child.exitCode, null, 'the other process ended too early');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

// Kills the process at its nth file operation: before it, or halfway through a write.
function killAt(root, step) {
  const file = path.join(root, `kill-${step}.cjs`);
  fs.writeFileSync(file, `const fs = require('node:fs'); let left = ${step};
for (const name of ['mkdirSync', 'openSync', 'writeFileSync', 'appendFileSync', 'renameSync', 'linkSync', 'unlinkSync', 'rmdirSync', 'rmSync']) {
  const real = fs[name];
  fs[name] = function (...args) {
    if (--left === 0) {
      if (name === 'writeFileSync' && typeof args[0] === 'string') real.call(fs, args[0], '', args[2]);
      process.kill(process.pid, 'SIGKILL');
    }
    return real.apply(this, args);
  };
}
require('node:module').syncBuiltinESMExports();`);
  return ['--require', file];
}

for (const command of ['list', 'write']) {
  test(`a ${command} killed at any step leaves a store that recover-lock can free`, async (t) => {
    const lanes = 4;
    let last = Infinity; // The first step beyond the command's last file operation.
    const lane = async (first) => {
      for (let step = first; step < last; step += lanes) {
        assert.ok(step < 60, 'the command never finished');
        const f = fixture(t);
        const source = path.join(f.root, 'candidate.json');
        fs.writeFileSync(source, REVIEW);
        const list = ['list', '--target', f.target, '--area', 'state'];
        const write = ['write', '--target', f.target, '--area', 'state', '--relative', 'record-old.json', '--source', source];
        // A read needs an existing store; a first write also creates one.
        if (command === 'list') lines(await f.start(write));
        if ((await f.start(command === 'list' ? list : write, killAt(f.root, step))).status === 0) last = Math.min(last, step);
        const targets = path.join(f.root, process.platform === 'linux' ? 'state/aivv/targets' : process.platform === 'win32' ? 'local/AIVV/targets' : 'Library/Application Support/AIVV/targets');
        for (const store of fs.existsSync(targets) ? fs.readdirSync(targets) : []) {
          const lock = path.join(targets, store, '.storage-lock');
          if (fs.existsSync(lock)) assert.ok(JSON.parse(fs.readFileSync(path.join(lock, 'owner.json'), 'utf8')).pid > 0, `step ${step} left an unsigned lock`);
        }
        const recovery = await f.start(['recover-lock', '--target', f.target]);
        assert.equal(recovery.status, 0, `recover-lock after step ${step}: ${recovery.stderr}`);
        const after = await f.start(list);
        assert.equal(after.status, 0, `list after step ${step}: ${after.stderr}`);
        lines(await f.start(write));
        assert.deepEqual(lines(await f.start(list)), ['record-old.json']);
      }
    };
    await Promise.all(Array.from({ length: lanes }, (_, index) => lane(index + 1)));
    assert.ok(last > 5, `only ${last - 1} steps were tried`);
  });
}

test('a power cut does not leave empty records', (t) => {
  const f = fixture(t);
  // A file that got its name before its text was on the disk can be empty after a power cut.
  const powerCut = path.join(f.root, 'power-cut.cjs');
  fs.writeFileSync(powerCut, `const fs = require('node:fs'); const names = new Map(); const unsaved = new Set();
const { openSync, writeFileSync, fsyncSync } = fs;
fs.openSync = (file, ...rest) => { const fd = openSync(file, ...rest); names.set(fd, file); return fd; };
fs.writeFileSync = (file, ...rest) => { writeFileSync(file, ...rest); unsaved.add(names.get(file) ?? file); };
fs.fsyncSync = (fd) => { fsyncSync(fd); unsaved.delete(names.get(fd)); };
for (const name of ['renameSync', 'linkSync']) {
  const real = fs[name];
  fs[name] = (from, to) => { real(from, to); if (unsaved.delete(from)) unsaved.add(to); };
}
process.on('exit', () => { for (const file of unsaved) if (fs.existsSync(file)) fs.truncateSync(file); });
require('node:module').syncBuiltinESMExports();`);
  const node = ['--require', powerCut];
  const importer = (...args) => lines(spawnSync(process.execPath, [...node, path.join(tools, 'state-import.mjs'), ...args, '--target', f.target, '--source', old], { encoding: 'utf8', env: f.env }));
  const old = path.join(f.root, 'old', '.aivv', 'state');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'fix-imported.json'), REVIEW);

  fs.writeFileSync(f.source, REVIEW);
  lines(f.run(['write', '--target', f.target, '--area', 'state', '--relative', 'record-saved.json', '--source', f.source], node));
  const preview = path.join(f.root, 'preview.json');
  fs.writeFileSync(preview, JSON.stringify(importer('preview')));
  importer('import', '--preview', preview);
  for (const name of ['record-saved.json', 'fix-imported.json']) {
    assert.equal(f.run(['read', '--target', f.target, '--area', 'state', '--relative', name]).stdout, REVIEW, name);
  }
});

test('a command waits for another one that is about to finish', async (t) => {
  const f = fixture(t);
  lines(f.write('record-old.json'));
  const lock = path.join(f.context().target_dir, '.storage-lock');
  const holder = spawn(process.execPath, [helper, 'lock', '--target', f.target, '--', process.execPath, '-e', 'setTimeout(() => {}, 600)'], { env: f.env, stdio: 'ignore' });
  const done = new Promise((resolve) => holder.once('exit', resolve));
  await waitFor(holder, () => fs.existsSync(lock));
  assert.deepEqual(lines(f.list()), ['record-old.json']);
  assert.equal(await done, 0);
});

test('a virus scanner that briefly opens the lock does not leave the store locked', (t) => {
  const f = fixture(t);
  lines(f.write('record-old.json'));
  // Windows refuses to rename a folder while a file inside it is open.
  const scanner = path.join(f.root, 'scanner.cjs');
  fs.writeFileSync(scanner, `const fs = require('node:fs'); const real = fs.renameSync; const refusals = {};
fs.renameSync = (from, to) => {
  const names = [from, to].join();
  refusals[names] = (refusals[names] ?? 0) + 1;
  if (names.includes('.storage-lock') && refusals[names] < 4) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' });
  return real(from, to);
};
require('node:module').syncBuiltinESMExports();`);
  assert.deepEqual(lines(f.run(['list', '--target', f.target, '--area', 'state'], ['--require', scanner])), ['record-old.json']);
  assert.deepEqual(lines(f.list()), ['record-old.json']);
});

// A store whose lock is held by the given owner record.
function locked(t, owner) {
  const f = fixture(t);
  lines(f.write('record-old.json'));
  const lock = path.join(f.context().target_dir, '.storage-lock');
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'owner.json'), owner);
  return { ...f, lock, list: ['list', '--target', f.target, '--area', 'state'], recover: ['recover-lock', '--target', f.target] };
}

test('a lock held by a running process names it and cannot be recovered', async (t) => {
  const f = locked(t, JSON.stringify({ pid: process.pid }));
  assert.match((await f.start(f.list)).stderr, new RegExp(`STORAGE_BUSY.*process ${process.pid}.*still running`));
  assert.match((await f.start(f.recover)).stderr, /STORAGE_BUSY.*still running/);
  assert.ok(fs.existsSync(path.join(f.lock, 'owner.json')), 'a running owner keeps its lock');
});

test('a lock nobody holds is recovered and kept for inspection', async (t) => {
  const gone = spawnSync(process.execPath, ['-e', '']).pid;
  await Promise.all([JSON.stringify({ pid: gone }), '', '{"pid":"x"}'].map(async (owner) => {
    const f = locked(t, owner);
    const started = Date.now();
    assert.match((await f.start(f.list)).stderr, /STORAGE_BUSY.*recover-lock/);
    if (owner.includes(gone)) assert.ok(Date.now() - started < 1500, 'nobody will free it, so there is nothing to wait for');
    const { preserved } = lines(await f.start(f.recover));
    assert.equal(fs.readFileSync(path.join(preserved, 'owner.json'), 'utf8'), owner);
    assert.deepEqual(lines(await f.start(f.list)), ['record-old.json']);
    assert.deepEqual(lines(await f.start(f.recover)), { preserved: null });
  }));
});

test('stopping a locked child command stops the child and frees the lock', { skip: process.platform === 'win32' }, async (t) => {
  const f = fixture(t);
  lines(f.write('record-old.json'));
  const pidFile = path.join(f.root, 'child.pid');
  const holder = spawn(process.execPath, [helper, 'lock', '--target', f.target, '--', process.execPath, '-e',
    `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000)`], { env: f.env, stdio: 'ignore' });
  const done = new Promise((resolve) => holder.once('exit', resolve));
  await waitFor(holder, () => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8'));
  const child = Number(fs.readFileSync(pidFile, 'utf8'));
  t.after(() => { try { process.kill(child, 'SIGKILL'); } catch { /* already gone */ } });
  holder.kill('SIGTERM');
  await done;
  assert.throws(() => process.kill(child, 0), { code: 'ESRCH' });
  assert.deepEqual(lines(f.list()), ['record-old.json']);
});

// Builds the store that an earlier boot, an earlier version or another folder left behind.
function storeFrom(context, change, name, changeIdentity = () => {}) {
  const identity = structuredClone(context.identity);
  for (const signature of [identity.target_signature, identity.git_dir?.signature]) if (signature) change(signature);
  changeIdentity(identity);
  const key = crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  const dir = path.join(context.root, 'targets', key);
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(dir, 'calibration'), { mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify({ instance_key: key, identity }), { mode: 0o600 });
  fs.writeFileSync(path.join(dir, 'state', name), REVIEW, { mode: 0o600 });
  return dir;
}

test('records survive a new device number for the same folder', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  assert.equal(spawnSync('git', ['init', '-q', f.target]).status, 0);
  fs.writeFileSync(path.join(f.target, '.git/touched'), '');
  const context = f.context();
  const renumber = (by) => (signature) => { signature.dev = String(BigInt(signature.dev) + by); };
  const older = storeFrom(context, renumber(1n), 'record-older.json');
  const latest = storeFrom(context, renumber(2n), 'record-latest.json');
  storeFrom(context, (signature) => { signature.birthtime_ns = '1'; }, 'record-other-folder.json');
  fs.utimesSync(path.join(older, 'state'), new Date('2026-01-01'), new Date('2026-01-01'));
  assert.deepEqual(lines(f.list()), ['record-latest.json'], 'the store used last is the one that continues');
  assert.equal(path.dirname(path.dirname(JSON.parse(f.write('record-new.json').stdout).path)), latest);
  assert.deepEqual(lines(f.list()), ['record-latest.json', 'record-new.json']);
});

test('records survive git init, and a session that cannot run Git', (t) => {
  const f = fixture(t);
  lines(f.write('record-1.json'));
  assert.equal(spawnSync('git', ['init', '-q', f.target]).status, 0);
  assert.deepEqual(lines(f.list()), ['record-1.json']);

  // The other way round: a store made for a checkout, used where Git is missing.
  const checkout = path.join(f.root, 'checkout');
  assert.equal(spawnSync('git', ['init', '-q', checkout]).status, 0);
  lines(f.run(['write', '--target', checkout, '--area', 'state', '--relative', 'record-2.json', '--source', f.source]));
  f.env.PATH = f.root;
  assert.deepEqual(lines(f.list(checkout)), ['record-2.json']);
});

test('records of a checkout are found where another repository is set in the environment', (t) => {
  const f = fixture(t);
  const other = path.join(f.root, 'other');
  for (const folder of [f.target, other]) assert.equal(spawnSync('git', ['init', '-q', folder]).status, 0);
  lines(f.write('record-1.json'));
  Object.assign(f.env, { GIT_DIR: path.join(other, '.git'), GIT_WORK_TREE: other }); // as inside a Git hook
  assert.deepEqual(lines(f.list()), ['record-1.json']);
  const src = path.join(f.target, 'src');
  fs.mkdirSync(src);
  const found = spawnSync(process.execPath, [helper, 'resolve'], { encoding: 'utf8', cwd: src, env: f.env });
  assert.equal(JSON.parse(found.stdout).target, f.target);
});

test('a checkout whose .git was replaced starts empty', (t) => {
  const f = fixture(t);
  const init = () => assert.equal(spawnSync('git', ['init', '-q', f.target]).status, 0);
  init();
  lines(f.write('record-1.json'));
  fs.renameSync(path.join(f.target, '.git'), path.join(f.root, 'old.git'));
  init();
  assert.deepEqual(lines(f.list()), []);
});

test('a folder re-created at the same path starts empty and says where the old records are', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  const old = path.dirname(path.dirname(JSON.parse(f.write('record-old.json').stdout).path));
  fs.renameSync(f.target, path.join(f.root, 'aside'));
  fs.mkdirSync(f.target);
  const again = f.list();
  assert.deepEqual(lines(again), []);
  assert.ok(again.stderr.includes(`STORAGE_RELATED: ${old}`), again.stderr);
  lines(f.write('record-new.json'));
  assert.equal(f.list().stderr, '', 'an earlier folder is not brought up for ever');

  // The folder that moved away is still the one the records were made for.
  const moved = f.list(path.join(f.root, 'aside'));
  assert.deepEqual(lines(moved), []);
  assert.ok(moved.stderr.includes(old) && moved.stderr.includes(f.target), moved.stderr);
});

test('a folder that a script just made keeps its records', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  const target = path.join(f.root, 'new');
  const write = (name) => f.run(['write', '--target', target, '--area', 'state', '--relative', name, '--source', f.source]);
  fs.writeFileSync(f.source, REVIEW);
  fs.mkdirSync(target);
  const { birthtimeNs, ctimeNs } = fs.statSync(target, { bigint: true });
  assert.equal(birthtimeNs, ctimeNs, 'a folder nobody changed shows its creation time as its change time');
  lines(write('record-1.json'));
  assert.deepEqual(lines(f.list(target)), ['record-1.json']);
  do fs.writeFileSync(path.join(target, `${Math.random()}`), ''); while (fs.statSync(target, { bigint: true }).ctimeNs === birthtimeNs);
  assert.deepEqual(lines(f.list(target)), ['record-1.json']);

  // Deleted and made again, often with the same inode number, it is another folder.
  fs.rmSync(target, { recursive: true });
  fs.mkdirSync(target);
  const again = f.list(target);
  assert.deepEqual(lines(again), []);
  assert.match(again.stderr, /STORAGE_RELATED: .* an earlier folder/);
});

test('a folder without a creation time keeps its records', { skip: process.platform !== 'linux' }, (t) => {
  // Network, container and WSL mounts often report none. /sys never does.
  const f = fixture(t);
  assert.equal(fs.statSync('/sys/kernel', { bigint: true }).birthtimeNs, 0n);
  fs.writeFileSync(f.source, REVIEW);
  lines(f.run(['write', '--target', '/sys/kernel', '--area', 'state', '--relative', 'record-1.json', '--source', f.source]));
  assert.deepEqual(lines(f.list('/sys/kernel')), ['record-1.json']);

  // An equal inode number elsewhere means nothing.
  const context = JSON.parse(f.run(['resolve', '--target', '/sys/kernel']).stdout);
  storeFrom(context, () => {}, 'record-2.json', (identity) => { identity.target = '/some/other/mount'; });
  fs.rmSync(path.join(context.state_dir, 'record-1.json'));
  const empty = f.list('/sys/kernel');
  assert.deepEqual(lines(empty), []);
  assert.doesNotMatch(empty.stderr, /STORAGE_RELATED/);
});

test('records that an earlier version put into a one-time store are found again', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  const store = storeFrom(f.context(), (signature) => Object.assign(signature, { birthtime_ns: '0', reliable: false }), 'record-lost.json',
    (identity) => Object.assign(identity, { reliable: false, session_nonce: crypto.randomUUID() }));
  assert.deepEqual(lines(f.list()), ['record-lost.json']);

  // A store older than the folder was made for another folder at this path.
  fs.utimesSync(path.join(store, 'target.json'), new Date('2026-01-01'), new Date('2026-01-01'));
  const older = f.list();
  assert.deepEqual(lines(older), []);
  assert.ok(older.stderr.includes(`STORAGE_RELATED: ${store}`), older.stderr);
});

test('importing a moved project\'s own store makes its records active again', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  const log = JSON.stringify({ id: 'f1', target_project: f.target });
  const old = lines(f.run(['ensure', '--target', f.target])).state_dir;
  fs.writeFileSync(path.join(old, 'fix-f1.json'), log);
  const moved = path.join(f.root, 'moved');
  fs.renameSync(f.target, moved);
  const importer = (...args) => spawnSync(process.execPath, [path.join(tools, 'state-import.mjs'), ...args], { encoding: 'utf8', env: f.env });
  const preview = lines(importer('preview', '--target', moved, '--source', old));
  assert.deepEqual(preview.files.map((file) => file.classification), ['eligible']);

  // Another project's records stay out.
  fs.writeFileSync(path.join(old, 'fix-f2.json'), JSON.stringify({ id: 'f2', target_project: '/somewhere/else' }));
  assert.deepEqual(lines(importer('preview', '--target', moved, '--source', old)).files.map((file) => file.classification), ['eligible', 'target-mismatch']);
});

test('the records from before a move are named until they are imported', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  lines(f.write('record-old.json'));
  lines(f.write('general/old.jsonl', '{"n":1}\n'));
  const { target_dir: old } = f.context();
  const moved = path.join(f.root, 'moved');
  fs.renameSync(f.target, moved);
  lines(f.run(['write', '--target', moved, '--area', 'state', '--relative', 'record-new.json', '--source', f.source]));
  const named = (area) => f.run(['list', '--target', moved, '--area', area]).stderr.split('\n').filter((line) => line.startsWith('STORAGE_RELATED'));
  assert.deepEqual(lines(f.list(moved)), ['record-new.json']);
  assert.deepEqual(named('state'), [`STORAGE_RELATED: ${old} holds state records made for this folder at ${f.target}; import them to use them here (see state-maintenance.md)`]);

  const preview = path.join(f.root, 'preview.json');
  const importer = (...args) => lines(spawnSync(process.execPath, [path.join(tools, 'state-import.mjs'), ...args, '--target', moved, '--source', path.join(old, 'state')], { encoding: 'utf8', env: f.env }));
  fs.writeFileSync(preview, JSON.stringify(importer('preview')));
  importer('import', '--preview', preview);
  assert.deepEqual(lines(f.list(moved)), ['record-new.json', 'record-old.json']);
  assert.deepEqual([named('state').length, named('calibration').length], [0, 1], 'each folder is imported on its own');
});

test('an import goes on when the creation time of a new folder becomes known after the preview', { skip: process.platform !== 'linux' }, (t) => {
  const f = fixture(t);
  const old = path.join(f.target, '.aivv/state');
  fs.mkdirSync(old, { recursive: true });
  fs.writeFileSync(path.join(old, 'fix-f1.json'), '{"id":"f1"}');
  // Until something changes in a new folder, its change time and its creation time are the same.
  const early = path.join(f.root, 'early.cjs');
  fs.writeFileSync(early, `const fs = require('node:fs'); const { statSync } = fs;
fs.statSync = (...args) => { const stats = statSync(...args); if (stats?.birthtimeNs) stats.ctimeNs = stats.birthtimeNs; return stats; };
require('node:module').syncBuiltinESMExports();`);
  const importer = (node, ...args) => lines(spawnSync(process.execPath, [...node, path.join(tools, 'state-import.mjs'), ...args, '--target', f.target, '--source', old], { encoding: 'utf8', env: f.env }));
  const preview = path.join(f.root, 'preview.json');
  fs.writeFileSync(preview, JSON.stringify(importer(['--require', early], 'preview')));
  const { birthtimeNs } = fs.statSync(f.target, { bigint: true });
  do fs.writeFileSync(path.join(f.target, 'later'), `${Math.random()}`); while (fs.rmSync(path.join(f.target, 'later')), fs.statSync(f.target, { bigint: true }).ctimeNs === birthtimeNs);
  assert.deepEqual(importer([], 'import', '--preview', preview).files.map((file) => file.action), ['copied']);
  assert.deepEqual(lines(f.list()), ['fix-f1.json']);
});

test('write refuses records nothing could read back', (t) => {
  const f = fixture(t);
  lines(f.write('wont-fix-registry.json', '{"entries":[1]}\n'));
  for (const bytes of ['', '{"entries":[1]', '\ufeff{}']) {
    const refused = f.write('wont-fix-registry.json', bytes);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /STORAGE_RECORD_INVALID/);
  }
  const read = (area, name) => f.run(['read', '--target', f.target, '--area', area, '--relative', name]).stdout;
  assert.equal(read('state', 'wont-fix-registry.json'), '{"entries":[1]}\n', 'the saved registry is untouched');

  // Records appended without a final newline must not run together.
  lines(f.write('general/run.jsonl', '{"n":1}', '--append'));
  fs.appendFileSync(path.join(f.context().calibration_dir, 'general/run.jsonl'), '{"n":2}'); // An older version left this open.
  lines(f.write('general/run.jsonl', '{"n":3}', '--append'));
  assert.equal(read('calibration', 'general/run.jsonl'), '{"n":1}\n{"n":2}\n{"n":3}\n');
  for (const bytes of ['{"n":4', '[4]', 'null', '']) assert.match(f.write('general/run.jsonl', bytes, '--append').stderr, /STORAGE_RECORD_INVALID/);
  assert.equal(read('calibration', 'general/run.jsonl'), '{"n":1}\n{"n":2}\n{"n":3}\n');
});
