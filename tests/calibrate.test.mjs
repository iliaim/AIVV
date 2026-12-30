import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import './support/no-outer-git.mjs';

const plugin = new URL('../plugin/', import.meta.url);
const tool = (name) => fileURLToPath(new URL(`tools/${name}`, plugin));
const many = (count, record) => Array.from({ length: count }, () => record);
const jsonl = (records) => records.map((record) => `${typeof record === 'string' ? record : JSON.stringify(record)}\n`).join('');

// A project with in-project calibration files: { 'code.jsonl': [records], 'sec/run.jsonl': [...] }.
function project(t, files) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-calibrate-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'project');
  const calibration = path.join(target, '.aivv/calibration');
  mkdirSync(calibration, { recursive: true });
  for (const [name, records] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(calibration, name)), { recursive: true });
    writeFileSync(path.join(calibration, name), jsonl(records));
  }
  const env = { ...process.env, HOME: root, XDG_STATE_HOME: path.join(root, 'state'), XDG_CACHE_HOME: path.join(root, 'cache'), LOCALAPPDATA: path.join(root, 'local') };
  const run = (name, ...args) => {
    const done = spawnSync(process.execPath, [tool(name), ...args], { encoding: 'utf8', env });
    assert.equal(done.status, 0, done.stderr);
    return done.stdout;
  };
  return { root, target, calibration, env, run, report: (...args) => run('aivv-calibrate.mjs', '--target', target, ...args) };
}

test('percentages in the report match the counts behind them', (t) => {
  const { report } = project(t, { 'code.jsonl': [
    ...many(29, { kind: 'false_positive', likelihood: 'PROBABLE', manifestation: 'not_observed' }),
    ...many(14, { kind: 'true_positive', likelihood: 'PROBABLE', manifestation: 'not_observed' }),
    ...many(57, { kind: 'true_positive', likelihood: 'PROBABLE', manifestation: 'observed' }),
  ] });
  const output = report();
  assert.match(output, /^Judged findings: 71 of 100 were real problems \(71%\)$/m);
  assert.match(output, /^ {2}PROBABLE: 57 of 100 \(57%\)$/m);
  assert.match(output, /^ {2}CERTAIN: no record$/m);
});

test('every lens is reported unless one is named', (t) => {
  const { report } = project(t, { 'general/a.jsonl': [{ kind: 'review_meta', review_id: 'a', findings_produced: 3 }], 'sec/a.jsonl': [{ kind: 'false_positive' }] });
  assert.match(report(), /, lens: general$[\s\S]*^Judged findings: none$[\s\S]*, lens: sec$/m);
  assert.doesNotMatch(report('--lens', 'sec'), /general/);
});

test('--raw prints JSON: a list for all lenses, one report for one lens, and what was ignored', (t) => {
  const { report } = project(t, { 'general/a.jsonl': [{ kind: 'false_positive' }], 'sec/a.jsonl': [{ kind: 'true_positive' }] });
  const raw = (...args) => JSON.parse(report('--raw', ...args));
  assert.deepEqual(raw().map((entry) => entry.lens ?? entry), ['general', 'sec', { total_lenses_analyzed: 2 }]);
  assert.deepEqual(raw('--colour')[0], { warnings: ['unknown flag ignored: --colour'] });
  const one = raw('--lens', 'sec', '--colour');
  assert.deepEqual([one.lens, one.records_by_kind.true_positive, one.warnings], ['sec', 1, ['unknown flag ignored: --colour']]);
  assert.match(raw('--lens', 'ux').message, /^Lens 'ux' not available in .*Available lenses: general, sec$/);
});

test('rejected findings are measured against everything the reviews reported', (t) => {
  // Rejections are recorded automatically and confirmations are not, so without
  // confirmations the share among judged findings would always be 100%.
  const reviews = Array.from({ length: 10 }, (_, index) => ({ kind: 'review_meta', review_id: `r${index}`, findings_produced: 10 }));
  const { report } = project(t, { 'general.jsonl': [...reviews, ...many(10, { kind: 'false_positive' })] });
  const output = report();
  assert.match(output, /^Reviews: 10, with 10\.0 findings on average$/m);
  assert.match(output, /^Rejected findings: 10 of 100 \(10%\)$/m);
  assert.match(output, /^Judged findings: 10, but nobody confirmed one, so there is no rate$/m);
  assert.doesNotMatch(output, /100%/);
});

test('no rate is given from fewer than five judged findings', (t) => {
  const { report } = project(t, { 'code.jsonl': [...many(3, { kind: 'true_positive' }), { kind: 'false_positive' }] });
  assert.match(report(), /^Judged findings: 4, too few for a rate$/m);
});

test('a review that was recorded twice counts once', (t) => {
  const review = { kind: 'review_meta', review_id: 'r1', findings_produced: 4 };
  const { report } = project(t, { 'code.jsonl': [review], 'code/r1.jsonl': [review] });
  assert.match(report(), /^Reviews: 1, with 4\.0 findings on average$/m);
});

test('only rejected review findings count as false positives', (t) => {
  const { report } = project(t, { 'code.jsonl': [
    ...many(5, { kind: 'true_positive' }), { kind: 'dual_false_positive_on_style' }, { kind: 'n_way_true_positive_agreement_on_auth' },
    ...many(4, { kind: 'challenger_false_positive' }), ...many(4, { kind: 'pre_write_validator_false_positive' }),
  ] });
  assert.match(report(), /^Judged findings: 6 of 7 were real problems \(86%\)$/m);
});

test('the report knows every kind the schema allows, and names any other', (t) => {
  const { pattern } = JSON.parse(readFileSync(new URL('.aivv/schemas/calibration.json', plugin), 'utf8')).properties.kind;
  const kinds = pattern.slice(2, -2).split('|').map((kind) => kind.replace('(_.+)?', ''));
  assert.ok(kinds.includes('review_meta'));
  const { report } = project(t, { 'code.jsonl': kinds.map((kind) => ({ kind })), 'sec.jsonl': [{ kind: 'review_meta' }, { kind: 'surprise' }] });
  const [code, sec] = report().split(/, lens: sec$/m);
  assert.match(code, /^ {2}bad_fix: 1$/m);
  assert.doesNotMatch(code, /unknown/);
  assert.match(sec, /^ {2}surprise: 1 \(an unknown kind\)$/m);
});

test('a likelihood tier outside its expected range is called out', (t) => {
  const { report } = project(t, { 'code.jsonl': [
    ...many(10, { kind: 'true_positive', likelihood: 'CERTAIN', manifestation: 'not_observed' }),
    ...many(10, { kind: 'true_positive', likelihood: 'PROBABLE', manifestation: 'observed' }),
  ] });
  const output = report();
  assert.match(output, /^ {2}CERTAIN: 0 of 10 \(0%\), expected at least 70%$/m);
  assert.match(output, /^ {2}PROBABLE: 10 of 10 \(100%\)$/m);
});

test('damaged lines are named and skipped', (t) => {
  const { report } = project(t, { 'code.jsonl': [{ kind: 'true_positive' }, 'null', '{"kind":', '7', { kind: 'true_positive' }] });
  const output = report();
  assert.match(output, /true_positive: 2/);
  for (const line of [2, 3, 4]) assert.match(output, new RegExp(`malformed JSONL line ignored: .*code\\.jsonl:${line}`));
});

test('without --target it reports on the project around the current folder, whatever Git is told elsewhere', (t) => {
  const { root, target, env } = project(t, { 'code.jsonl': [{ kind: 'review_meta', review_id: 'r1', findings_produced: 4 }] });
  const other = path.join(root, 'other');
  for (const folder of [target, other]) assert.equal(spawnSync('git', ['init', '-q', folder]).status, 0);
  mkdirSync(path.join(target, 'src'));
  const { stdout } = spawnSync(process.execPath, [tool('aivv-calibrate.mjs')], { encoding: 'utf8', cwd: path.join(target, 'src'),
    env: { ...env, GIT_DIR: path.join(other, '.git'), GIT_WORK_TREE: other } }); // as inside a Git hook
  assert.match(stdout, /with 4\.0 findings on average/);

  const neighbor = `${target} `;
  assert.equal(spawnSync('git', ['init', '-q', neighbor]).status, 0);
  const own = spawnSync(process.execPath, [tool('aivv-calibrate.mjs')], { encoding: 'utf8', cwd: neighbor, env }).stdout;
  assert.ok(own.startsWith('No calibration records yet') && own.includes(path.join(neighbor, '.aivv')), `a name that ends in a space: ${own}`);
});

test('options work with and without an equals sign', (t) => {
  const { root, target, run } = project(t, { 'sec.jsonl': [{ kind: 'true_positive' }] });
  const context = path.join(root, 'context.json');
  writeFileSync(context, run('storage-paths.mjs', 'resolve', '--target', target));
  for (const args of [[`--context=${context}`, '--lens=sec'], ['--context', context, '--lens', 'sec']]) {
    const output = run('aivv-calibrate.mjs', ...args);
    assert.match(output, /lens: sec/);
    assert.doesNotMatch(output, /unknown flag/);
  }
});

function importFrom({ root, target, run }, source, choices) {
  const preview = path.join(root, 'preview.json');
  writeFileSync(preview, run('state-import.mjs', 'preview', '--target', target, '--source', source));
  const chosen = path.join(root, 'choices.json');
  if (choices) writeFileSync(chosen, JSON.stringify(choices));
  return JSON.parse(run('state-import.mjs', 'import', '--target', target, '--source', source, '--preview', preview, ...(choices ? ['--choices', chosen] : []))).files;
}

test('importing a file with one damaged line keeps its other records', (t) => {
  const files = project(t, { 'code.jsonl': [...many(6, { kind: 'true_positive' }), '{"kind":'], 'sec.jsonl': ['{"kind":'] });
  importFrom(files, files.calibration);
  const output = files.report('--lens', 'code');
  assert.match(output, /true_positive: 6/);
  assert.match(output, /malformed JSONL line ignored/);
});

test('imported records are not counted a second time where they came from', (t) => {
  const files = project(t, { 'code.jsonl': many(6, { kind: 'true_positive' }) });
  importFrom(files, files.calibration);
  assert.match(files.report(), /^Judged findings: 6 of 6 were real problems/m);
});

test('imported records are not counted twice either when their file got another name or moved with the project', (t) => {
  const files = project(t, { 'code.jsonl': [{ kind: 'true_positive' }] });
  importFrom(files, files.calibration);
  // Earlier versions renamed a file like this with `aivv-calibrate --migrate`.
  const renamed = path.join(files.calibration, 'code/legacy.jsonl');
  mkdirSync(path.dirname(renamed));
  renameSync(path.join(files.calibration, 'code.jsonl'), renamed);
  writeFileSync(path.join(files.calibration, 'code/new.jsonl'), jsonl([{ kind: 'false_positive' }]));
  assert.match(files.report(), /^Judged findings: 2,/m);
  const imported = readFileSync(renamed);
  writeFileSync(renamed, jsonl(many(2, { kind: 'true_positive' })));
  assert.match(files.report(), /legacy\.jsonl changed after it was imported[\s\S]*^Judged findings: 2,/m);
  writeFileSync(renamed, imported);

  const older = JSON.parse(files.run('storage-paths.mjs', 'resolve', '--target', files.target)).calibration_dir;
  const moved = { ...files, target: path.join(files.root, 'moved') };
  renameSync(files.target, moved.target);
  importFrom(moved, older);
  assert.match(files.run('aivv-calibrate.mjs', '--target', moved.target), /^Judged findings: 2,/m);
});

for (const link of ['', ', also with a link to the home folder']) test(`a store with imported records can be imported itself, and they still count once${link}`, (t) => {
  const files = project(t, { 'code.jsonl': [{ kind: 'true_positive' }] });
  if (link) {
    const home = path.join(files.root, 'home');
    symlinkSync(files.root, home, 'junction');
    for (const [name, value] of Object.entries(files.env)) if (value?.startsWith(files.root)) files.env[name] = value.replace(files.root, home);
  }
  const checkout = () => {
    assert.equal(spawnSync('git', ['init', '-q', files.target]).status, 0);
    return JSON.parse(files.run('storage-paths.mjs', 'resolve', '--target', files.target)).calibration_dir;
  };
  const older = checkout();
  importFrom(files, files.calibration);
  // With another Git folder this is another checkout, so it gets another store.
  renameSync(path.join(files.target, '.git'), path.join(files.root, 'old.git'));
  assert.notEqual(checkout(), older);
  importFrom(files, older);
  assert.match(files.report(), /^Judged findings: 1,/m);
});

test('a file that changed after its import is named with what helps, and that helps', (t) => {
  const files = project(t, { 'code.jsonl': many(6, { kind: 'true_positive' }) });
  const [{ key }] = importFrom(files, files.calibration);
  const old = path.join(files.calibration, 'code.jsonl');
  writeFileSync(old, jsonl(many(8, { kind: 'true_positive' })));
  const output = files.report();
  assert.ok(output.startsWith(`warning: ${old} changed after it was imported. What was added counts only after you import it again with the choice "replace".`), output);
  assert.match(output, /^Judged findings: 6 of 6 /m);
  importFrom(files, files.calibration, { [key]: 'replace' });
  assert.match(files.report(), /^Calibration of [\s\S]*^Judged findings: 8 of 8 /m);
});

test('importing a single record keeps its place in the store', (t) => {
  const files = project(t, { 'sec/run.jsonl': [{ kind: 'true_positive' }] });
  assert.deepEqual(importFrom(files, path.join(files.calibration, 'sec/run.jsonl')).map((file) => file.key), ['calibration/sec/run.jsonl']);
  assert.match(files.report(), /, lens: sec$/m);
});
