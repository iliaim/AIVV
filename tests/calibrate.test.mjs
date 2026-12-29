import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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
  assert.match(output, /FP rate .*: 29% \(N=100\)/);
  assert.match(output, /TP rate .*: 71% \(N=100\)/);
  assert.match(output, /PROBABLE: 57\/100 manifestation observed \(57%\)/);
});

test('every lens is reported unless one is named', (t) => {
  const { report } = project(t, { 'general/a.jsonl': [{ kind: 'review_meta', review_id: 'a', findings_produced: 3 }], 'sec/a.jsonl': [{ kind: 'false_positive' }] });
  assert.match(report(), /lens: general\)[\s\S]*lens: sec\)/);
  assert.doesNotMatch(report('--lens', 'sec'), /general/);
});

test('rejected findings are measured against everything the reviews reported', (t) => {
  // Rejections are recorded automatically and confirmations are not, so without
  // confirmations the share among judged findings would always be 100%.
  const reviews = Array.from({ length: 10 }, (_, index) => ({ kind: 'review_meta', review_id: `r${index}`, findings_produced: 10 }));
  const { report } = project(t, { 'general.jsonl': [...reviews, ...many(10, { kind: 'false_positive' })] });
  const output = report();
  assert.match(output, /Rejected findings: 10 of 100 \(10%\)/);
  assert.doesNotMatch(output, /100%/);
});

test('no rate is given from fewer than five judged findings', (t) => {
  const { report } = project(t, { 'code.jsonl': [...many(3, { kind: 'true_positive' }), { kind: 'false_positive' }] });
  assert.match(report(), /FP rate .*: insufficient_data \(N=4, threshold=5\)/);
});

test('a review that was recorded twice counts once', (t) => {
  const review = { kind: 'review_meta', review_id: 'r1', findings_produced: 4 };
  const { report } = project(t, { 'code.jsonl': [review], 'code/r1.jsonl': [review] });
  assert.match(report(), /Findings per review: 4\.00 \(S=4, R=1\)/);
});

test('only rejected review findings count as false positives', (t) => {
  const { report } = project(t, { 'code.jsonl': [
    ...many(5, { kind: 'true_positive' }), { kind: 'dual_false_positive_on_style' }, { kind: 'n_way_true_positive_agreement_on_auth' },
    ...many(4, { kind: 'challenger_false_positive' }), ...many(4, { kind: 'pre_write_validator_false_positive' }),
  ] });
  assert.match(report(), /FP rate .*: 14% \(N=7\)/);
});

test('every kind the schema allows is on-schema in the report', (t) => {
  const { pattern } = JSON.parse(readFileSync(new URL('.aivv/schemas/calibration.json', plugin), 'utf8')).properties.kind;
  const kinds = pattern.slice(2, -2).split('|').map((kind) => kind.replace('(_.+)?', ''));
  assert.ok(kinds.includes('review_meta'));
  const { report } = project(t, { 'code.jsonl': kinds.map((kind) => ({ kind })) });
  assert.match(report(), /All records on-schema/);
});

test('a likelihood tier outside its expected range is called out', (t) => {
  const { report } = project(t, { 'code.jsonl': [
    ...many(10, { kind: 'true_positive', likelihood: 'CERTAIN', manifestation: 'not_observed' }),
    ...many(10, { kind: 'true_positive', likelihood: 'PROBABLE', manifestation: 'observed' }),
  ] });
  const output = report();
  assert.match(output, /CERTAIN: .*expected at least 70%/);
  assert.doesNotMatch(output, /PROBABLE: .*expected/);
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
  assert.match(stdout, /Findings per review: 4\.00/);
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

function importFrom({ root, target, run }, source) {
  const preview = path.join(root, 'preview.json');
  writeFileSync(preview, run('state-import.mjs', 'preview', '--target', target, '--source', source));
  return JSON.parse(run('state-import.mjs', 'import', '--target', target, '--source', source, '--preview', preview)).files;
}

test('importing a file with one damaged line keeps its other records', (t) => {
  const files = project(t, { 'code.jsonl': [...many(6, { kind: 'true_positive' }), '{"kind":'], 'sec.jsonl': ['{"kind":'] });
  importFrom(files, files.calibration);
  const output = files.report('--lens', 'code');
  assert.match(output, /true_positive: 6/);
  assert.match(output, /malformed JSONL line ignored/);
});

test('importing a single record keeps its place in the store', (t) => {
  const files = project(t, { 'sec/run.jsonl': [{ kind: 'true_positive' }] });
  assert.deepEqual(importFrom(files, path.join(files.calibration, 'sec/run.jsonl')).map((file) => file.key), ['calibration/sec/run.jsonl']);
  assert.match(files.report(), /lens: sec\)/);
});
