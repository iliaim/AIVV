// A fix log is saved many times during a run. The command that saves it must accept what the documents
// tell an agent to write, and must leave the saved log alone when it refuses.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { intentSha, validateFixLogTransition, validateReviewLogNewWrite } from '../plugin/tools/pre-write-validator.mjs';

const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
const helper = path.join(plugin, 'tools/storage-paths.mjs');
const validator = path.join(plugin, 'tools/pre-write-validator.mjs');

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
    '/path/to/project': target, '<instance_key in the storage context file>': instanceKey,
  }),
});

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aivv-fix-log-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'project');
  fs.mkdirSync(target);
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
  // The check right before a write, for the write intents of a log.
  const mayWrite = ({ id, target_project, authorized_scope, write_intents }) => {
    const batch = path.join(root, 'batch.json');
    fs.writeFileSync(batch, JSON.stringify({ command: 'aivv-fix', invocation_id: id, target_project, authorized_scope, write_intents, rework_retry_count: 0, max_rework_retries: 3 }));
    const result = spawnSync(process.execPath, [validator, '--fixture', batch, '--context', contextFile], { encoding: 'utf8', env });
    return JSON.parse(result.stdout);
  };
  const read = (relative) => JSON.parse(run('read', '--context', contextFile, '--area', 'state', '--relative', relative).stdout || 'null');
  return { ...logs, context, send, saves, refuses, mayWrite, read, file };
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

test('a fix is written only during its run, and only after a go', (t) => {
  const { review, fix, send, saves, mayWrite } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const intent = { id: 'WI-1', finding_id: 'F001', branch: 'A', kind: 'generated_patch', operation: 'create', target_file: 'src/api/routes.py',
    proposed_edits: [{ old_string: '', new_string: 'print("checked")\n' }], source_step: 'Step 4.4', pre_write_assertions: [] };
  intent.content_sha = intentSha(intent);
  const plan = { ...planned(fix), write_intents: [intent] };
  saves(plan);
  assert.deepEqual(mayWrite(plan), { status: 'pass', reason: 'pass' });

  saves({ ...plan, change_readiness: { ...fix.change_readiness, go_no_go: 'no-go' } });
  assert.deepEqual(mayWrite(plan), {
    status: 'halt', reason: 'fix-log-change-readiness-approval-invalid',
    detail: 'the saved fix log, $.change_readiness.go_no_go: must be "go", got "no-go"',
  });

  saves({ ...fix, write_intents: [intent] });
  assert.deepEqual(mayWrite(plan), {
    status: 'halt', reason: 'fix-log-authorized-scope-baseline-mismatch',
    detail: '$.invocation_id: must name a run on this checkout that is in progress; the status of the saved log is "completed"',
  });
});

test('retries are saved one at a time, and a saved retry stays as it was', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const retry = (retry_number, defect) => ({ retry_number, gate: 'challenge', finding_ids: ['F001'], defect, evidence: 'The challenger names line 3.' });
  const log = (...history) => ({ ...planned(fix), rework_retry_count: history.length, rework_retry_history: history });
  const [first, second] = [retry(1, 'The guard comes too late.'), retry(2, 'The guard misses empty text.')];
  saves(log());
  refuses(log(first, second), 'STORAGE_FIX_LOG_INVALID: fix-log-rework-retry-count-transition-invalid\n' +
    '$.rework_retry_history: has 2 new entries; save the log after each retry');
  saves(log(first));
  for (const history of [[], [retry(1, 'Nothing was wrong.')], [second]]) {
    refuses(log(...history.map((entry, index) => ({ ...entry, retry_number: index + 1 }))), 'STORAGE_FIX_LOG_INVALID: fix-log-rework-retry-history-mutated\n' +
      '$.rework_retry_history: must keep every saved entry as it was');
  }
  saves(log(first, second));
});

test('a review is saved only with the fingerprints of its own findings', (t) => {
  const { review, send } = fixture(t);
  const [finding] = review.findings;
  const changed = send('publish-review', { ...review, findings: [{ ...finding, description: 'Another defect.' }] });
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /^STORAGE_REVIEW_INVALID: review-log-finding-fingerprint-invalid\n\$\.findings\[0\]\.fingerprint: must be "[0-9a-f]{40}", got "[0-9a-f]{40}"\n$/);
  assert.ok(changed.stderr.includes(`got "${finding.fingerprint}"`));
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

test('a finding that the run changed is closed only if its last check says that it is solved', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  saves(planned(fix));
  const checked = (status) => ({ finding_id: 'F001', status, verifier: 'separate verifier', evidence: '/search takes an empty query.' });
  // The failed check is not among the evidence, as is right after an attempt that failed.
  const ended = (closing, ...verification_cycles) => ({ ...fix, verification_cycles, final_dispositions: [{ ...fix.final_dispositions[0], evidence_refs: ['E1', 'E2'], ...closing }] });
  for (const closing of [{ disposition: 'closed' }, { disposition: 'closed_with_residual_risk', residual_risk: 'Old links still fail.', decided_by: 'user' }]) {
    for (const [checks, last] of [
      [[checked('verified_unresolved')], 'is "verified_unresolved"'],
      [[checked('verified_resolved'), checked('needs_rework')], 'is "needs_rework"'],
      [[checked('skipped')], 'is "skipped"'],
      [[], 'is missing'],
    ]) {
      refuses(ended(closing, ...checks), [
        'STORAGE_FIX_LOG_INVALID: fix-log-final-disposition-evidence-missing',
        `$.final_dispositions[0]: F001 is ${closing.disposition}, but its last entry in verification_cycles ${last}; it must be "verified_resolved"`,
      ].join('\n'), `${closing.disposition}: ${last}`);
    }
  }
  saves(ended({}, checked('verified_unresolved'), checked('verified_resolved')), 'the second attempt holds');
});

test('what was left open for lack of proof is closed later only with proof that is new', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  saves(planned(fix));
  const waits = { finding_id: 'F001', disposition: 'needs_evidence', rationale: 'Nobody has seen it with real data.' };
  const left = { ...fix, final_dispositions: [waits], verification_cycles: [{ finding_id: 'F001', status: 'verified_unresolved', verifier: 'separate verifier', evidence: 'The log is missing.' }] };
  saves(left);
  const decided = (evidence_refs, ...added) => ({
    ...left, objective_evidence: [...left.objective_evidence, ...added],
    final_dispositions: [{ finding_id: 'F001', disposition: 'closed', decided_by: 'user', rationale: 'It works.', decided_at: '2026-12-07T09:00:00Z', evidence_refs, supersedes: waits }],
  });
  const seen = (outcome) => ({ id: 'E9', finding_id: 'F001', kind: 'runtime-evidence', ref: 'the log of 7 December', outcome, summary: 'A day with real data.' });
  // E1 is the test that passed during the run and did not settle it.
  for (const log of [decided(['E1']), decided(['E1', 'E9'], seen('inconclusive'))]) {
    refuses(log, [
      'STORAGE_FIX_LOG_INVALID: fix-log-final-disposition-evidence-missing',
      '$.final_dispositions[0].evidence_refs: must name new entries of objective_evidence for F001: at least one check with the outcome "pass", and none with "fail", because F001 is closed',
    ].join('\n'));
  }
  saves(decided(['E1', 'E9'], seen('pass')));
});

test('a decision needs its reasons as soon as it is saved, not only at the end of a run', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const plan = planned(fix);
  saves(plan);
  const decided = (decision, more) => ({ ...plan, final_dispositions: [{ finding_id: 'F001', ...decision }], ...more });
  for (const more of [{}, { status: 'abandoned', completed_at: '2026-12-06T09:30:00Z' }, { status: 'failed', completed_at: '2026-12-06T09:30:00Z' }]) {
    refuses(decided({ disposition: 'closed' }, more), [
      'STORAGE_FIX_LOG_INVALID: fix-log-final-disposition-evidence-missing',
      '$.final_dispositions[0].evidence_refs: must name entries of objective_evidence for F001: at least one check with the outcome "pass", and none with "fail", because F001 is closed',
    ].join('\n'), more.status);
  }
  refuses(decided({ disposition: 'accepted_risk' }), [
    'STORAGE_FIX_LOG_INVALID: fix-log-final-disposition-approver-missing',
    '$.final_dispositions[0].decided_by: is required for accepted_risk',
    '$.final_dispositions[0].rationale: is required for accepted_risk',
  ].join('\n'));
  saves(decided({ disposition: 'accepted_risk', decided_by: 'user', rationale: 'The route goes away next week.' }));
  refuses(decided({ disposition: 'closed_with_residual_risk', evidence_refs: ['E1'] }, { objective_evidence: fix.objective_evidence }), [
    'STORAGE_FIX_LOG_INVALID: fix-log-final-disposition-residual-risk-missing',
    '$.final_dispositions[0].residual_risk: is required for closed_with_residual_risk',
    '$.final_dispositions[0].decided_by: is required for closed_with_residual_risk',
  ].join('\n'));
});

test('a run stays within what it was started for', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const plan = planned(fix);
  saves(plan);
  refuses({ ...plan, authorized_scope: { ...plan.authorized_scope, included_paths: ['src'] } }, [
    'STORAGE_FIX_LOG_INVALID: fix-log-authorized-scope-mutated',
    '$.authorized_scope: must stay as it was in the first save',
  ].join('\n'));
  // Giving up changes nothing else either.
  refuses({ ...plan, status: 'abandoned', authorized_scope: { ...plan.authorized_scope, included_paths: ['src'] } }, [
    'STORAGE_FIX_LOG_INVALID: fix-log-authorized-scope-mutated',
    '$.authorized_scope: must stay as it was in the first save',
  ].join('\n'));
});

test('a fix log belongs to one project, one review and the record that it was started for', (t) => {
  const { review, fix, context, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  const other = '2026-12-01T08-00-00-ffff';
  fs.writeFileSync(path.join(context.state_dir, `review-${other}.json`), JSON.stringify({ ...review, id: other }));
  const issue = { selector_type: 'issue', selector: 'ISS-1', record_kind: 'issue', record_id: 'ISS-1', record_path: 'issues/ISS-1.json', source_mode: 'review-sourced', source_review_id: review.id };
  const plan = planned({ ...fix, lifecycle_context: issue });
  const stored = plan.storage_context;
  const none = '0'.repeat(64);
  for (const [change, reason, problem] of [
    [{ storage_context: { ...stored, target_project: '/elsewhere' } }, 'storage-context-target-mismatch', `storage_context.target_project: must be "${plan.target_project}", got "/elsewhere"`],
    [{ storage_context: { ...stored, instance_key: none } }, 'transition-storage-context-mismatch', `storage_context.instance_key: must be "${stored.instance_key}", got "${none}"`],
    [{ source_review_relative_path: 'review-gone.json' }, 'source-review-read-failed', `source_review_relative_path: cannot be read (STORAGE_NOT_FOUND: selected runtime file does not exist: ${path.join(context.state_dir, 'review-gone.json')})`],
    [{ source_review_relative_path: `review-${other}.json` }, 'source-review-mismatch', `source_review_relative_path: names a review with the id "${other}", but source_review_id is "${review.id}"`],
    [{ lifecycle_context: { ...issue, source_review_id: other } }, 'lifecycle-context-source-review-id-mismatch', `lifecycle_context.source_review_id: must be "${review.id}", got "${other}"`],
    [{ source: 'conversation', authorized_scope: { ...plan.authorized_scope, source: 'conversation' } }, 'lifecycle-context-source-mismatch', 'lifecycle_context.source_mode: must be "investigation-only", got "review-sourced"'],
  ]) refuses({ ...plan, ...change }, `STORAGE_FIX_LOG_INVALID: fix-log-${reason}\n$.${problem}`, reason);
  saves(plan);
});

test('only a run that writes nothing can be saved for the first time at its end', (t) => {
  const { review, fix, send, saves, refuses } = fixture(t);
  assert.equal(send('publish-review', review).status, 0);
  refuses(fix, [
    'STORAGE_FIX_LOG_INVALID: fix-log-initial-baseline-invalid',
    '$: the first save of a run that writes something needs status "in-progress", and every first save cycle_count 1 and no "verification" retry',
  ].join('\n'));
  const { changes_summary, change_readiness, verification_cycles, files_created, files_modified, findings_addressed, ...rest } = fix;
  saves({
    ...rest, files_modified: [], objective_evidence: [{ id: 'E1', finding_id: 'F001', kind: 'source-citation', ref: 'src/api/routes.py:45', outcome: 'refuted', summary: 'The route checks its input.' }],
    final_dispositions: [{ finding_id: 'F001', disposition: 'false_positive', decided_by: 'aivv-fix', rationale: 'The input is checked.', evidence_refs: ['E1'] }],
  });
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

  // A saved log that is damaged is not overwritten.
  const conversation = { ...planned(fix), source: 'conversation', authorized_scope: { ...fix.authorized_scope, source: 'conversation' } };
  for (const field of ['source_review_id', 'source_review_relative_path', 'lifecycle_context']) delete conversation[field];
  const archived = path.join(context.state_dir, 'archive', path.basename(file));
  fs.mkdirSync(path.dirname(archived));
  fs.writeFileSync(archived, '{}');
  refuses(conversation, 'STORAGE_FIX_LOG_INVALID: fix-log-transition-prior-state-not-in-progress\n$.status: the saved log is undefined and takes no more changes; start a new run');
  assert.equal(fs.readFileSync(archived, 'utf8'), '{}');
  fs.rmSync(archived);
  fs.writeFileSync(file, '{"id": ');
  refuses(conversation, `STORAGE_RECORD_INVALID: the saved ${path.basename(file)} cannot be read: Unexpected end of JSON input`);
});

test('a record that was tidied away can still be used', (t) => {
  const { review, fix, context, send, saves, read, file } = fixture(t);
  const archive = (name) => {
    fs.mkdirSync(path.join(context.state_dir, 'archive'), { recursive: true });
    fs.renameSync(path.join(context.state_dir, name), path.join(context.state_dir, 'archive', name));
  };
  const reviewName = `review-${review.id}.json`;
  assert.equal(send('publish-review', review).status, 0);
  saves(planned(fix));

  // Another session tidies up while the run still works on an old review.
  archive(reviewName);
  const waits = { finding_id: 'F001', disposition: 'deferred', decided_by: 'user', rationale: 'After the release.', reopen_trigger: 'The release is out.' };
  saves({
    ...fix, changes_summary: [], files_modified: [], files_created: [], findings_addressed: [], findings_deferred: ['F001'],
    objective_evidence: [], verification_cycles: [], final_dispositions: [waits],
  });
  assert.deepEqual(read(reviewName), review);
  const linked = { ...review, fix_invocation_id: fix.id };
  const link = send('backfill-review', linked, '--relative', reviewName);
  assert.equal(link.status, 0, link.stderr);
  assert.deepEqual([JSON.parse(link.stdout).relative, read(reviewName)], [`archive/${reviewName}`, linked]);

  // The user decides after the finished log was tidied away.
  const log = read(path.basename(file));
  archive(path.basename(file));
  const decided = { finding_id: 'F001', disposition: 'accepted_risk', decided_by: 'user', rationale: 'It stays.', decided_at: '2027-04-01T00:00:00Z', supersedes: waits };
  const later = send('publish-fix-log', { ...log, final_dispositions: [decided] });
  assert.equal(later.status, 0, later.stderr);
  assert.deepEqual(read(path.basename(file)).final_dispositions, [decided]);
  assert.deepEqual(fs.readdirSync(context.state_dir), ['archive']);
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
