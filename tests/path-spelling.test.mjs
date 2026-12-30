// A folder has one store, however its path is typed: in another letter case on Windows and macOS, on
// Windows also with a short name. Versions before 0.7.0 saved paths as they were typed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import './support/no-outer-git.mjs';
import { storeFrom } from './support/store-from.mjs';

const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
const makeFolder = () => mkdtempSync(path.join(os.tmpdir(), 'aivv-spelling-'));
// The temporary folder of Windows can have a short name in it, like C:\Users\RUNNER~1.
const otherSpelling = (folder) => [path.join(path.dirname(folder), path.basename(folder).toUpperCase()), folder]
  .find((name) => existsSync(name) && realpathSync(name) !== realpathSync.native(name));
const probe = makeFolder();
const skip = !otherSpelling(probe) && 'a path has only one spelling on this system';
rmSync(probe, { recursive: true });

function fixture(t) {
  const root = makeFolder();
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...names) => path.join(root, ...names);
  const project = at('project');
  mkdirSync(project);
  execFileSync('git', ['init', '-q', project]);
  const env = { ...process.env, HOME: root, LOCALAPPDATA: at('local'), XDG_STATE_HOME: at('state'), XDG_CACHE_HOME: at('cache') };
  const run = (name, ...args) => {
    const done = spawnSync(process.execPath, [path.join(plugin, 'tools', `${name}.mjs`), ...args], { encoding: 'utf8', env });
    assert.equal(done.status, 0, done.stderr);
    return done;
  };
  const write = (file, value) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  const typed = otherSpelling(project);
  return { at, project, typed, saved: typed && realpathSync(typed), run, write, context: (target) => JSON.parse(run('storage-paths', 'resolve', '--target', target).stdout) };
}

test('/aivv-fix works with a review that 0.6.7 saved for another spelling', { skip }, (t) => {
  const { at, project, typed, saved, run, write, context } = fixture(t);
  const id = '2026-10-05T14-22-00-a1b2';
  const store = storeFrom(context(project), () => {}, `review-${id}.json`, (identity) => {
    identity.target = saved;
    identity.git_dir.path = realpathSync(execFileSync('git', ['-C', typed, 'rev-parse', '--absolute-git-dir'], { encoding: 'utf8' }).trim());
  });
  write(path.join(store, 'state', `review-${id}.json`), { schema_version: 2, id, target_project: saved, findings: [{ ref: 'F001', description: 'The total is wrong.', severity: 'MAJOR', category: 'code-bug' }] });

  const small = project.replace(/^[A-Z]:/, (letter) => letter.toLowerCase()); // Some editors write a drive letter like this.
  assert.deepEqual([typed, project, small].map((target) => context(target).target_dir), [store, store, store]);
  write(at('context.json'), context(typed));
  const listed = run('storage-paths', 'list', '--context', at('context.json'), '--prefix', 'review-');
  assert.deepEqual([JSON.parse(listed.stdout), listed.stderr], [[`review-${id}.json`], '']);
  write(at('request.json'), { review_id: id });
  assert.deepEqual(JSON.parse(run('aivv-fix-records', 'start', at('context.json'), at('request.json'), at('log.json')).stdout).warnings, []);
  run('storage-paths', 'publish-fix-log', '--context', at('context.json'), '--source', at('log.json'));
});

test('another data folder of the same project is not called an earlier place', { skip }, (t) => {
  const { at, project, saved, run, write, context } = fixture(t);
  const made = context(project);
  const stores = [
    storeFrom(made, () => {}, 'review-a.json', (identity) => { identity.target = saved; identity.git_dir.path = path.join(saved, '.git'); }),
    storeFrom(made, () => {}, 'review-b.json'),
  ];
  write(at('request.json'), { source: 'conversation', findings: [{ description: 'The total is wrong.' }] });
  for (const [index, store] of stores.entries()) {
    const lastUsed = new Date(Date.now() + (index + 1) * 60_000);
    utimesSync(path.join(store, 'state'), lastUsed, lastUsed);
    write(at('context.json'), context(project));
    const { warnings } = JSON.parse(run('aivv-fix-records', 'start', at('context.json'), at('request.json'), at(`log-${index}.json`)).stdout);
    assert.equal(context(project).target_dir, store);
    assert.match(warnings.join(), /^Reviews, fixes and accepted problems of this project are also in an older data folder,/);
    const { stdout } = run('../skills/aivv-view/scripts/storage', plugin, 'elsewhere', '--storage-context', at('context.json'));
    assert.match(stdout, /^ Reviews of this folder are also in an older data folder\./);
  }
});

test('an import accepts records that name the project in another spelling', { skip }, (t) => {
  const { project, saved, run, write } = fixture(t);
  write(path.join(project, '.aivv/state/review-a.json'), { schema_version: 2, target_project: saved });
  const { files } = JSON.parse(run('state-import', 'preview', '--target', project, '--source', project).stdout);
  assert.deepEqual(files.map((file) => file.classification), ['eligible']);
});

test('calibration that was imported under another spelling counts once', { skip }, (t) => {
  const { at, project, typed, saved, run, write, context } = fixture(t);
  write(path.join(project, '.aivv/calibration/code.jsonl'), '{"kind":"true_positive"}\n');
  const reportAfterImport = (source) => {
    const given = ['--target', project, '--source', source];
    write(at('preview.json'), run('state-import', 'preview', ...given).stdout);
    run('state-import', 'import', ...given, '--preview', at('preview.json'));
    return run('aivv-calibrate', '--target', project).stdout;
  };
  const made = context(project);
  const store = storeFrom(made, () => {}, 'fix-a.json', (identity) => { identity.target = saved; });
  assert.match(reportAfterImport(path.join(typed, '.aivv/calibration')), /^Judged findings: 1,/m);

  // It still counts once when that store is imported into a newer one.
  const [name] = readdirSync(path.join(store, 'imports'));
  const manifest = path.join(store, 'imports', name, 'manifest.json');
  write(manifest, { ...JSON.parse(readFileSync(manifest, 'utf8')), target: saved });
  storeFrom(made, () => {}, 'fix-b.json');
  assert.match(reportAfterImport(path.join(store, 'calibration')), /^Judged findings: 1,/m);
});

test('where the system cannot tell how a path is stored, it stays as it was typed', (t) => {
  const { project } = fixture(t);
  const given = realpathSync(project);
  // Some RAM disks give no answer. A folder can also lead to a volume that has its own drive letter.
  for (const answer of ['throw new Error("EISDIR")', 'return "Q:\\\\volume"']) {
    const system = `import fs from 'node:fs'; const { native } = fs.realpathSync;
      fs.realpathSync.native = (p) => { if (p === ${JSON.stringify(given)}) ${answer}; return native(p); };`;
    const { stdout, stderr } = spawnSync(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(system)}`,
      path.join(plugin, 'tools/storage-paths.mjs'), 'resolve', '--target', project], { encoding: 'utf8' });
    assert.equal(stdout && JSON.parse(stdout).target, given, stderr);
  }
});

test('a drive letter that stands for a folder stays in the paths, and the names below it are found', { skip: process.platform !== 'win32' && 'only Windows has drive letters' }, (t) => {
  const { at, context } = fixture(t);
  const drive = ['X:', 'Y:', 'W:', 'V:'].find((letter) => !existsSync(`${letter}\\`));
  execFileSync('subst', [drive, at()]);
  t.after(() => execFileSync('subst', [drive, '/d']));
  const typed = `${drive}\\project`;
  assert.notEqual(realpathSync.native(typed), typed, 'Windows itself answers with the folder behind the letter');
  const other = drive.toLowerCase();
  assert.deepEqual([typed, `${other}\\PROJECT`, `${other}\\`].map((name) => context(name).target), [typed, typed, `${drive}\\`]);
});
