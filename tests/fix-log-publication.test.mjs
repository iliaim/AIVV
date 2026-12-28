// A fix log is saved many times during a run. The command that saves it must accept what the documents
// tell an agent to write, and must leave the saved log alone when it refuses.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { validateFixLogTransition, validateReviewLogNewWrite } from '../plugin/tools/pre-write-validator.mjs';
import { makeCheckout } from './support/checkout-fixture.mjs';

const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
const helper = path.join(plugin, 'tools/storage-paths.mjs');

// The example of a complete log in a document, for the given project.
function example(document, heading, values) {
  const text = fs.readFileSync(path.join(plugin, 'skills', document), 'utf8');
  const start = text.indexOf(heading);
  assert.ok(start >= 0, `${document} has no ${heading}`);
  let json = /```json\n([\s\S]*?)\n *```/.exec(text.slice(start))[1];
  for (const [placeholder, value] of Object.entries(values)) json = json.replaceAll(placeholder, JSON.stringify(value).slice(1, -1));
  return JSON.parse(json);
}

const examples = (target, instanceKey) => ({
  review: example('aivv/references/review-log-schema.md', '## Canonical Example', { '/path/to/project': target }),
  fix: example('aivv-fix/references/fix-log-contract.md', '**Schema**', {
    '/absolute/path/resolved/at/Step/5.0': target, '<instance_key in the storage context file>': instanceKey,
  }),
});

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aivv-fix-log-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = makeCheckout(path.join(root, 'project'));
  const env = { ...process.env, HOME: root, LOCALAPPDATA: path.join(root, 'local'), XDG_STATE_HOME: path.join(root, 'state'), XDG_CACHE_HOME: path.join(root, 'cache') };
  const contextFile = path.join(root, 'context.json');
  const source = path.join(root, 'candidate.json');
  const run = (...args) => spawnSync(process.execPath, [helper, ...args], { encoding: 'utf8', env });
  const ensured = run('ensure', '--target', target);
  assert.equal(ensured.status, 0, ensured.stderr);
  fs.writeFileSync(contextFile, ensured.stdout);
  const context = JSON.parse(ensured.stdout);
  const send = (command, value, ...rest) => {
    fs.writeFileSync(source, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`);
    return run(command, '--context', contextFile, '--source', source, ...rest);
  };
  const logs = examples(target, context.instance_key);
  const file = path.join(context.state_dir, `fix-${logs.fix.id}.json`);
  const saves = (log, message) => {
    const result = send('publish-fix-log', log);
    assert.equal(result.status, 0, `${message ?? ''} ${result.stderr}`);
    assert.deepEqual(JSON.parse(result.stdout), { id: log.id, relative: `fix-${log.id}.json` });
    assert.equal(fs.readFileSync(path.join(context.state_dir, `fix-${log.id}.json`), 'utf8'), fs.readFileSync(source, 'utf8'));
  };
  const refuses = (log, error, message) => {
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    const result = send('publish-fix-log', log);
    assert.equal(result.status, 1, message ?? result.stdout);
    assert.equal(result.stderr.trimEnd(), error, message);
    assert.equal(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null, before, 'the saved log stays as it was');
  };
  return { ...logs, context, send, saves, refuses, file };
}

// The log of a run that has a plan and no result yet.
function planned(fix) {
  const { completed_at, write_boundary_shown, change_readiness, objective_evidence, final_dispositions, changes_summary, verification_cycles, findings_addressed, findings_deferred, ...plan } = fix;
  return { ...plan, status: 'in-progress', files_modified: [] };
}

test('the examples in the documents pass the commands that save them', (t) => {
  const { review, fix, context, send, saves } = fixture(t);
  const saved = send('publish-review', review);
  assert.equal(saved.status, 0, saved.stderr);
  assert.deepEqual(JSON.parse(saved.stdout), { id: review.id, relative: fix.source_review_relative_path });
  saves(planned(fix));
  saves(fix);
  assert.deepEqual(fs.readdirSync(context.state_dir).sort(), [`fix-${fix.id}.json`, `review-${review.id}.json`]);
});

test('a run is saved at each step, and a stop right after a write loses nothing', (t) => {
  const { review, fix, send, saves, refuses, file } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const { files_modified, changes_summary, findings_addressed, write_boundary_shown, change_readiness } = fix;
  const plan = planned(fix);
  saves(plan, 'the plan');
  saves({ ...plan, write_boundary_shown, change_readiness, files_modified }, 'before the write');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).files_modified, ['src/api/routes.py'], 'the file is named before it is written');
  const written = { ...plan, write_boundary_shown, change_readiness, files_modified, changes_summary, findings_addressed };
  saves(written, 'after the write, before any check has run');
  refuses({ ...written, status: 'completed' }, [
    'STORAGE_FIX_LOG_INVALID: fix-log-final-disposition-coverage-missing',
    '$.final_dispositions: needs an entry for F001',
  ].join('\n'));
  saves(fix, 'the end');
});

test('a run that changes nothing ends as completed', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const plan = planned(fix);
  saves(plan);
  const deferred = { finding_id: 'F001', disposition: 'deferred', rationale: 'The route is removed next week.', reopen_trigger: 'Reopen if the route stays.' };
  refuses({ ...plan, status: 'completed' }, [
    'STORAGE_FIX_LOG_INVALID: fix-log-findings-addressed-invalid',
    '$.findings_addressed: F001 was selected and has no result; add it here, to findings_deferred or to final_dispositions',
  ].join('\n'));
  saves({ ...plan, status: 'completed', final_dispositions: [deferred] });
});

test('a refusal names every problem with its field', (t) => {
  const { review, fix, send, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  refuses({ ...planned(fix), cycle_count: '1', files_modified: 'src/api/routes.py', decision_ledger: [{ challenge_status: 'approved' }] }, [
    'STORAGE_FIX_LOG_INVALID: fix-log-cycle-count-invalid',
    '$.cycle_count: must be an integer, got "1"',
    '$.decision_ledger[0].finding_id: is required',
    '$.files_modified: must be an array, got "src/api/routes.py"',
  ].join('\n'));
  refuses({ ...planned(fix), files_modified: ['docs/a.md', '.env'], authorized_scope: { ...fix.authorized_scope, finding_ids: ['F001', 'F009'] } }, [
    'STORAGE_FIX_LOG_INVALID: fix-log-write-target-outside-explicit-inclusions',
    '$.files_modified[0]: docs/a.md is outside included_paths (src/api)',
    '$.files_modified[1]: .env is protected, because it can hold secrets or tool data',
    '$.authorized_scope.finding_ids: F009 not found in the source review',
  ].join('\n'));
  refuses('{"id": ', "STORAGE_FIX_LOG_INVALID: fix-log-json-invalid\nUnexpected end of JSON input");
  refuses('null', 'STORAGE_FIX_LOG_INVALID: fix-log-object-invalid\n$: must be an object, got null');
});

test('only publish-fix-log writes a fix log', (t) => {
  const { fix, context, send, refuses, file } = fixture(t);
  for (const relative of [`fix-${fix.id}.json`, `./fix-${fix.id}.json`, `FIX-${fix.id}.JSON`, `archive/fix-${fix.id}.json`, `archive/old/fix-${fix.id}.json`]) {
    const result = send('write', planned(fix), '--area', 'state', '--relative', relative);
    assert.deepEqual([result.status, result.stderr], [1, 'STORAGE_FIX_LOG_WRITE_REQUIRED: use publish-fix-log, for a new fix log and for every change to it\n'], relative);
  }
  assert.equal(send('publish-fix-log', planned(fix), '--area', 'state').stderr, 'STORAGE_USAGE: unexpected option for publish-fix-log: --area\n');

  // An archived run is over, and a saved log that cannot be read is not overwritten.
  const conversation = { ...planned(fix), source: 'conversation', authorized_scope: { ...fix.authorized_scope, source: 'conversation' } };
  for (const field of ['source_review_id', 'source_review_relative_path', 'lifecycle_context']) delete conversation[field];
  const archived = path.join(context.state_dir, 'archive', path.basename(file));
  fs.mkdirSync(path.dirname(archived));
  fs.writeFileSync(archived, '{}');
  refuses(conversation, `STORAGE_FIX_LOG_EXISTS: ${path.basename(file)} already exists`);
  fs.rmSync(archived);
  fs.writeFileSync(file, '{"id": ');
  refuses(conversation, `STORAGE_RECORD_INVALID: the saved ${path.basename(file)} cannot be read: Unexpected end of JSON input`);
});

test('an unfinished log of an older version can be given up, but not continued', (t) => {
  const { review, fix, send, saves, refuses, file } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const old = { schema_version: 2, id: fix.id, command: 'aivv-fix', status: 'in-progress', source: 'review_id', findings_addressed: ['F001'], files_modified: ['/elsewhere/a.py'] };
  fs.writeFileSync(file, JSON.stringify(old));
  refuses(planned(fix), [
    'STORAGE_FIX_LOG_INVALID: fix-log-transition-baseline-missing-or-invalid',
    '$: the saved log has no authorized_scope, max_rework_retries, rework_retry_history, cycle_count, so the run cannot go on; start a new one from the same findings',
  ].join('\n'));
  saves({ ...old, status: 'abandoned', completed_at: '2026-12-06T10:00:00Z', warnings: [{ code: 'reaped-stale', ts: '2026-12-06T10:00:00Z' }] });
});

test('a log that the reaper closed can be resumed', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const plan = planned(fix);
  saves(plan);
  const reaped = { ...plan, status: 'abandoned', completed_at: '2026-12-14T09:00:00Z', warnings: [{ code: 'reaped-stale', ts: '2026-12-14T09:00:00Z' }] };
  saves(reaped);
  saves(plan, 'resumed');
  const givenUp = { ...plan, status: 'abandoned', completed_at: '2026-12-14T09:00:00Z' };
  saves(givenUp);
  refuses(plan, [
    'STORAGE_FIX_LOG_INVALID: fix-log-transition-prior-state-not-in-progress',
    '$.status: the saved log is "abandoned" and takes no more changes; start a new run',
  ].join('\n'));
});

// An agent writes these records by hand, so any field can hold anything.
test('a wrong value in any field gives a verdict', () => {
  const { review, fix } = examples('/path/to/project', 'a'.repeat(64));
  const paths = (value, at = []) => [at, ...(value !== null && typeof value === 'object' ? Object.entries(value).flatMap(([key, item]) => paths(item, [...at, key])) : [])];
  const changed = (record, at, value) => {
    const copy = structuredClone({ record });
    const parent = ['record', ...at].slice(0, -1).reduce((part, key) => part[key], copy);
    parent[at.at(-1) ?? 'record'] = value;
    return copy.record;
  };
  for (const [name, record, check] of [
    ['review', review, (log) => validateReviewLogNewWrite(log, { requirePublishable: true })],
    ['fix', fix, (log) => validateFixLogTransition(log, planned(fix), { read: () => review })],
    ['saved fix', fix, (log) => validateFixLogTransition(fix, log, { read: () => review })],
    ['source review', review, (log) => validateFixLogTransition(fix, planned(fix), { read: () => log })],
  ]) {
    for (const at of paths(record)) {
      for (const value of [undefined, null, 7, '', 'text', [], {}, [null], [7]]) {
        const place = `${name} ${at.join('.')} = ${JSON.stringify(value)}`;
        let verdict;
        try {
          verdict = check(changed(record, at, value));
        } catch (error) {
          assert.fail(`${place}: ${error.stack}`);
        }
        if (verdict.status === 'halt') assert.match(verdict.detail, /^\$/, place);
      }
    }
  }
});
