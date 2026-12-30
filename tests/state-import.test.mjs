// Importing brings records of an older version, or of a moved project, into the store.
// It must never cost anyone a newer record, and a stop halfway must leave no trace.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = (name) => fileURLToPath(new URL(`../plugin/tools/${name}.mjs`, import.meta.url));
const windows = process.platform === 'win32';

// `old` holds the records to import, `current` those already in the store: { name: note }.
function project(t, { old = {}, current = {} }) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-import-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...names) => path.join(root, ...names);
  mkdirSync(at('project'));
  mkdirSync(at('old', '.aivv', 'state'), { recursive: true });
  const env = { ...process.env, HOME: root, LOCALAPPDATA: at('local'), XDG_STATE_HOME: at('state'), XDG_CACHE_HOME: at('cache') };
  const run = (name, args, node = []) => spawnSync(process.execPath, [...node, tool(name), ...args], { encoding: 'utf8', env });
  const context = JSON.parse(run('storage-paths', ['ensure', '--target', at('project')]).stdout);
  const record = (note) => JSON.stringify({ schema_version: 1, target_project: at('project'), note });
  const setOld = (name, note) => writeFileSync(at('old', '.aivv', 'state', name), record(note));
  const setStored = (name, note) => writeFileSync(path.join(context.state_dir, name), record(note), { mode: 0o600 });
  for (const [name, note] of Object.entries(old)) setOld(name, note);
  for (const [name, note] of Object.entries(current)) setStored(name, note);

  const importer = (command, args = [], node = []) => run('state-import', [command, '--target', at('project'), '--source', at('old'), ...args], node);
  const preview = () => {
    const result = importer('preview');
    assert.equal(result.status, 0, result.stderr);
    writeFileSync(at('preview.json'), result.stdout);
  };
  const confirm = (choices = {}, node = []) => {
    writeFileSync(at('choices.json'), JSON.stringify(choices));
    return importer('import', ['--preview', at('preview.json'), '--choices', at('choices.json')], node);
  };
  return {
    at, context, importer, preview, confirm, setOld, setStored,
    note: (name) => JSON.parse(readFileSync(path.join(context.state_dir, name), 'utf8')).note,
    stored: () => readdirSync(context.state_dir).sort(),
    store: (command) => run('storage-paths', [command, '--target', at('project')]),
  };
}

test('a newer record stays unless the user chose to replace it, and then a copy is kept', (t) => {
  const { context, preview, confirm, note } = project(t, { old: { 'review-a.json': 'old', 'review-b.json': 'old' }, current: { 'review-b.json': 'newer' } });
  preview();
  const first = confirm();
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual([note('review-a.json'), note('review-b.json')], ['old', 'newer']);

  preview();
  assert.equal(confirm({ 'state/review-b.json': 'replace' }).status, 0);
  assert.equal(note('review-b.json'), 'old');
  const imports = path.join(context.target_dir, 'imports');
  const copies = readdirSync(imports).map((name) => path.join(imports, name, 'before', 'state', 'review-b.json')).filter(existsSync);
  assert.ok(copies.length, 'no copy of the replaced record');
  for (const copy of copies) assert.equal(JSON.parse(readFileSync(copy, 'utf8')).note, 'newer');
});

test('nothing is imported that the preview did not show', (t) => {
  const { preview, confirm, setOld, stored } = project(t, { old: { 'review-a.json': 'as previewed' } });
  preview();
  setOld('review-a.json', 'changed since');
  assert.match(confirm().stderr, /STORAGE_IMPORT_STALE_PREVIEW/);
  assert.deepEqual(stored(), []);
});

test('imported records are private', { skip: windows }, (t) => {
  const { context, preview, confirm } = project(t, { old: { 'review-a.json': 'old' } });
  preview();
  assert.equal(confirm().status, 0);
  assert.equal(statSync(path.join(context.state_dir, 'review-a.json')).mode & 0o777, 0o600);
});

test('a link among the old records is refused', { skip: windows }, (t) => {
  const { at, importer } = project(t, { old: { 'review-a.json': 'old' } });
  writeFileSync(at('private.json'), '{}');
  symlinkSync(at('private.json'), at('old', '.aivv', 'state', 'review-link.json'));
  assert.match(importer('preview').stderr, /STORAGE_IMPORT_UNSAFE/);
});

test('a record of another project or of a newer version is kept as history and does not become active', (t) => {
  const { at, preview, confirm, stored } = project(t, { old: { 'review-a.json': 'old' } });
  writeFileSync(at('old', '.aivv', 'state', 'review-b.json'), JSON.stringify({ schema_version: 1, target_project: at('elsewhere') }));
  writeFileSync(at('old', '.aivv', 'state', 'review-c.json'), JSON.stringify({ schema_version: 3, target_project: at('project') }));
  preview();
  const result = confirm();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(stored(), ['review-a.json']);
});

test('a record that an import only kept as history can be imported later', (t) => {
  const { at, preview, confirm, setOld, stored } = project(t, {});
  // After two moves, the store in between still names the first folder.
  writeFileSync(at('old', '.aivv', 'state', 'review-a.json'), JSON.stringify({ schema_version: 1, target_project: at('elsewhere') }));
  preview();
  assert.equal(confirm().status, 0);
  assert.deepEqual(stored(), []);

  setOld('review-a.json', 'from its own store');
  preview();
  assert.equal(confirm().status, 0);
  assert.deepEqual(stored(), ['review-a.json']);
});

// The process ends right after the first record has reached the store.
const STOP = `const fs = require('node:fs');
const rename = fs.renameSync;
fs.renameSync = (from, to) => { rename(from, to); if (to.endsWith('review-a.json')) process.kill(process.pid, 'SIGKILL'); };
require('node:module').syncBuiltinESMExports();`;

test('an import that was stopped halfway is undone, unless someone changed the record since', { skip: windows }, (t) => {
  const { at, context, preview, confirm, setStored, stored, note, store } = project(t, { old: { 'review-a.json': 'old', 'review-b.json': 'old' }, current: { 'review-a.json': 'newer' } });
  writeFileSync(at('stop.cjs'), STOP);
  preview();
  assert.equal(confirm({ 'state/review-a.json': 'replace' }, ['--require', at('stop.cjs')]).signal, 'SIGKILL');
  assert.equal(note('review-a.json'), 'old');
  assert.equal(store('recover-lock').status, 0);
  assert.match(store('list').stderr, /STORAGE_IMPORT_PENDING/, 'half an import is not shown');

  setStored('review-a.json', 'edited by hand');
  assert.match(confirm().stderr, /STORAGE_IMPORT_RECOVERY_CONFLICT/);
  assert.equal(note('review-a.json'), 'edited by hand');

  // The copy of the replaced record has to be sound before it takes the place of anything.
  setStored('review-a.json', 'old');
  const [operation] = readdirSync(path.join(context.target_dir, 'imports'));
  const copy = path.join(context.target_dir, 'imports', operation, 'before', 'state', 'review-a.json');
  const kept = readFileSync(copy);
  writeFileSync(copy, '');
  assert.match(confirm().stderr, /STORAGE_IMPORT_RECOVERY_CONFLICT/);
  assert.equal(note('review-a.json'), 'old');

  // Undone first, so the preview is true again and the import can run to its end.
  writeFileSync(copy, kept);
  assert.equal(confirm().status, 0);
  assert.deepEqual([stored(), note('review-a.json')], [['review-a.json', 'review-b.json'], 'newer']);
});

test('a record that arrives damaged does not count as imported', (t) => {
  const { at, preview, confirm, stored, store, note } = project(t, { old: { 'review-a.json': 'old' } });
  writeFileSync(at('damage.cjs'), `const fs = require('node:fs');
const rename = fs.renameSync;
fs.renameSync = (from, to) => { if (to.endsWith('review-a.json')) fs.writeFileSync(from, '{}'); rename(from, to); };
require('node:module').syncBuiltinESMExports();`);
  preview();
  const { status, stderr } = confirm({}, ['--require', at('damage.cjs')]);
  assert.equal(status, 1);
  assert.match(stderr, /STORAGE_IMPORT_VERIFY/);
  assert.match(store('list').stderr, /STORAGE_IMPORT_PENDING/);
  assert.deepEqual(stored(), ['review-a.json'], 'it is there for whoever wants to look');
});
