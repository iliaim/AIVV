// The record store lies outside the project and holds review text, so a command must never
// follow a planted link, a forged context or a stale one to another place.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../plugin/tools/storage-paths.mjs', import.meta.url));
const windows = process.platform === 'win32';

function store(t) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-store-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...names) => path.join(root, ...names);
  mkdirSync(at('project'));
  const env = { ...process.env, HOME: root, LOCALAPPDATA: at('local'), XDG_STATE_HOME: at('state'), XDG_CACHE_HOME: at('cache') };
  const run = (command, args = [], node = []) => spawnSync(process.execPath, [...node, tool, command, ...args], { encoding: 'utf8', env });
  writeFileSync(at('context.json'), run('ensure', ['--target', at('project')]).stdout);
  writeFileSync(at('record'), '{}');
  const saved = (command, args = [], node = []) => run(command, ['--context', at('context.json'), ...args], node);
  return {
    at, run, saved,
    context: JSON.parse(readFileSync(at('context.json'), 'utf8')),
    write: (relative, args = [], node = []) => saved('write', ['--relative', relative, '--source', at('record'), ...args], node),
  };
}

const refused = (result, reason) => {
  assert.notEqual(result.status, 0, `expected ${reason}`);
  assert.match(result.stderr, reason);
};

test('a record cannot be written outside the store', (t) => {
  const { at, context, write } = store(t);
  refused(write('../../../escaped.json'), /STORAGE_PATH_ESCAPE/);
  refused(write(at('escaped.json')), /STORAGE_PATH_ESCAPE/);
  assert.deepEqual([existsSync(path.join(context.state_dir, '../../../escaped.json')), existsSync(at('escaped.json'))], [false, false]);
});

test('a link inside the store is not followed', { skip: windows }, (t) => {
  const { at, context, saved, write } = store(t);
  mkdirSync(at('elsewhere'));
  writeFileSync(at('elsewhere', 'note.json'), 'outside');
  symlinkSync(at('elsewhere'), path.join(context.state_dir, 'link'));
  refused(write('link/new.json'), /STORAGE_SYMLINK/);
  refused(saved('read', ['--relative', 'link/note.json']), /STORAGE_SYMLINK/);
  assert.deepEqual(readdirSync(at('elsewhere')), ['note.json']);
});

test('a store that others can open, or that belongs to someone else, is not used', { skip: windows }, (t) => {
  const { at, context, write } = store(t);
  writeFileSync(at('other-user.cjs'), 'process.getuid = () => 4242;');
  refused(write('a.json', [], ['--require', at('other-user.cjs')]), /STORAGE_PERMISSIONS/);
  chmodSync(context.state_dir, 0o755);
  refused(write('a.json'), /STORAGE_PERMISSIONS/);
  assert.deepEqual(readdirSync(context.state_dir), []);
});

test('a context file only names the project; it cannot point a command somewhere else', async (t) => {
  await t.test('folders written into it are ignored', (t) => {
    const { at, context, write } = store(t);
    mkdirSync(at('elsewhere'), { mode: 0o700 });
    writeFileSync(at('context.json'), JSON.stringify({ ...context, state_dir: at('elsewhere'), target_dir: at('elsewhere') }));
    assert.equal(write('a.json').status, 0);
    assert.deepEqual([readdirSync(at('elsewhere')), readdirSync(context.state_dir)], [[], ['a.json']]);
  });
  await t.test('a key that does not belong to its project is refused', (t) => {
    const { at, context, write } = store(t);
    writeFileSync(at('context.json'), JSON.stringify({ ...context, instance_key: 'f'.repeat(64) }));
    refused(write('a.json'), /STORAGE_CONTEXT_INVALID/);
  });
  await t.test('a link is refused', { skip: windows }, (t) => {
    const { at, saved } = store(t);
    renameSync(at('context.json'), at('real.json'));
    symlinkSync(at('real.json'), at('context.json'));
    refused(saved('resolve'), /STORAGE_SYMLINK/);
  });
});

test('a store is not used for a project it was not made for', async (t) => {
  await t.test('another folder now has this path', (t) => {
    const { at, saved } = store(t);
    renameSync(at('project'), at('moved'));
    mkdirSync(at('project'));
    refused(saved('resolve'), /STORAGE_IDENTITY_MISMATCH/);
  });
  await t.test('its own description names another folder', (t) => {
    const { context, saved } = store(t);
    const description = JSON.parse(readFileSync(context.metadata_path, 'utf8'));
    description.identity.target_signature.ino = '1';
    writeFileSync(context.metadata_path, JSON.stringify(description));
    refused(saved('resolve'), /STORAGE_IDENTITY_MISMATCH/);
  });
});

test('an interrupted import is recovered before anything else is read or written', (t) => {
  const { context, saved, write } = store(t);
  const operation = path.join(context.target_dir, 'imports', 'one');
  mkdirSync(operation, { recursive: true, mode: 0o700 });
  writeFileSync(path.join(operation, 'pending.json'), '{"writes":[]}');
  refused(write('a.json'), /STORAGE_IMPORT_PENDING/);
  refused(saved('list'), /STORAGE_IMPORT_PENDING/);
});

test('a review link can be added only to a saved review', (t) => {
  const { at, saved } = store(t);
  refused(saved('backfill-review', ['--source', at('record'), '--relative', 'notes/x.json']), /review-log-backfill-location-invalid/);
});

test('a command run under the lock passes its exit code on', (t) => {
  assert.equal(store(t).saved('lock', ['--', process.execPath, '-e', 'process.exit(3)']).status, 3);
});
