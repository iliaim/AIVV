import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeCheckout } from './support/checkout-fixture.mjs';

const helper = fileURLToPath(new URL('../plugin/tools/storage-paths.mjs', import.meta.url));
const stager = fileURLToPath(new URL('../plugin/tools/stage-native-solo-review.mjs', import.meta.url));

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aivv-publish-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const target = path.join(root, 'checkout');
  makeCheckout(target);
  const env = { ...process.env, HOME: home, LOCALAPPDATA: path.join(home, 'local'),
    XDG_STATE_HOME: path.join(home, 'state'), XDG_CACHE_HOME: path.join(home, 'cache') };
  const contextFile = path.join(root, 'context.json');
  const source = path.join(root, 'candidate.json');
  const cli = (...args) => spawnSync(process.execPath, [helper, ...args], { encoding: 'utf8', env });
  const ok = (result) => {
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout);
  };
  const context = ok(cli('ensure', '--target', target));
  fs.writeFileSync(contextFile, JSON.stringify(context));
  const run = (command, ...opts) => cli(command, '--context', contextFile, '--source', source, ...opts);
  const runWithCleanupFault = (command, fault, ...opts) => {
    const preload = path.join(root, 'cleanup-fault.cjs');
    fs.writeFileSync(preload, `const fs = require('node:fs'); const path = require('node:path');\nconst remove = fs.unlinkSync;\nfs.unlinkSync = function (file) {\n  const name = path.basename(file);\n  if (${JSON.stringify(fault)} === 'staging' ? name.startsWith('.write-') : name === 'owner.json') {\n    throw Object.assign(new Error('fixture cleanup failure'), {code: 'EIO'});\n  }\n  return remove.call(this, file);\n};\n`);
    return spawnSync(process.execPath, ['--require', preload, helper, command,
      '--context', contextFile, '--source', source, ...opts], { encoding: 'utf8', env });
  };
  const stage = value => {
    const bytes = typeof value === 'string' || Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`;
    fs.writeFileSync(source, bytes);
    return bytes;
  };
  const storePath = relative => path.join(context.state_dir, relative);
  const seed = (relative, value) => {
    const file = storePath(relative);
    fs.mkdirSync(path.dirname(file), { mode: 0o700, recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(value)}\n`, { flag: 'wx', mode: 0o600 });
    return fs.readFileSync(file, 'utf8');
  };
  const stageSolo = (header, findings) => {
    const headerFile = path.join(root, 'header.json');
    const findingsFile = path.join(root, 'findings.json');
    fs.writeFileSync(headerFile, JSON.stringify(header));
    fs.writeFileSync(findingsFile, JSON.stringify(findings));
    return spawnSync(process.execPath, [stager, headerFile, findingsFile, source], { encoding: 'utf8', env });
  };
  return { context, contextFile, cli, ok, run, runWithCleanupFault, stage, stageSolo, storePath, seed };
}

const idFor = (index) => `2026-11-05T20-45-00-ab0${index}`;
const reviewName = id => `review-${id}.json`;

function review(context, index = 1, count = 1) {
  const id = idFor(index);
  const lens = 'code';
  const final_scope = 'Inspect the fixture source for correctness.';
  const review_mode = count === 1 ? 'cold_single_review' : 'cold_multi_review';
  const reviewers = ['alpha', 'beta'].slice(0, count).map(label => ({ label, lens, dispatch_path: 'agent-tool', provider: null, model: 'inherited', reasoning: null }));
  const roster = reviewers.map(settings => ({ ...settings, display_name: settings.label, status: 'completed' }));
  const method = {
    display: `${count} reviewer${count === 1 ? '' : 's'}; mode ${review_mode}; lenses code; balanced depth; ${count} reviewer${count === 1 ? '' : 's'} per lens; direction on; severity model default; ${reviewers.map(({ label }) => `${label}/code via agent-tool provider=unreported model=inherited/unreported reasoning=unreported`).join('; ')}`,
    reviewer_count: count, lenses: [lens], review_mode, thoroughness: 'balanced', direction_enabled: true,
    severity_model: 'default', replication_count: count, reviewers,
  };
  return {
    schema_version: 2, id, command: 'aivv', status: 'completed', invoked_at: '2026-11-05T20:45:00Z',
    target_project: context.target, lens, reviewers: count, review_mode, capability_degradations: [],
    trust_summary: {
      review_mode, reviewers: { count, labels: reviewers.map(({ label }) => label) },
      lenses: { applied: [lens], detected: [] }, agreement: count === 1 ? 'clean' : 'converged',
      filtering: { hidden_count: 0, forced_show_count: 0 }, evidence_posture: [],
    },
    decision_checkpoint: { required: false, interactive: false, reason_codes: [], recorded_at: '2026-11-05T20:45:01Z' },
    ...(count === 2 ? { assurance_plan: {
      scope: final_scope, criticality: 'medium',
      required_evidence: [{ id: 'E001', kind: 'test-output', required: true, applies_to_finding_refs: ['F001'] }],
      acceptance_criteria: [{ id: 'C001', statement: 'Invalid input is rejected.', applies_to_finding_refs: ['F001'] }],
    } } : {}),
    storage_context: { instance_key: context.instance_key, target_project: context.target, policy_target: context.target },
    review_scope: {
      subject_type: 'project', final_scope, target_project: context.target, state_target: context.target,
      scope_confirmation: {
        mode: 'announce', was_trivial: false, classification_reason: 'explicit-project-request',
        proposed_scope: final_scope, options_offered: [], invocation_id: id,
        proposal_id: `${id}:scope:1`, proposal_revision: 1, user_choice: 'explicit-request-announced',
        confirmed_scope: final_scope, resolved_method: method,
      },
    },
    reviewer_roster: roster,
    review_prompt_profile: { prompt_name: 'aivv-review', lens, reviewer_count: count,
      thoroughness: 'balanced', direction_enabled: true, severity_model: 'default' },
    findings: count === 1 ? [] : [{
      ref: 'F001', fingerprint: 'a'.repeat(40), severity: 'MAJOR', file: 'src/fixture.js', line: 1,
      description: 'The fixture lacks a boundary check.', agreement: 'unanimous', quality_profile: 'modern',
      evidence: [{ kind: 'internal-repo', ref: 'src/fixture.js', excerpt: 'Missing boundary check.' }],
      impact: 'The invalid input is accepted.', severity_rationale: 'Affects fixtures at the input boundary.',
      recommended_next_step: 'fix-now', verification_path: 'Add an invalid-input case.',
      proportional_remediation: { present_problem: 'Missing check.', simplest_viable_correction: 'Validate input.',
        net_complexity: 'One guard.', why_current_shape_insufficient: 'Invalid input is not rejected.' },
    }],
  };
}

function rejected(result, reason) {
  assert.equal(result.status, 1, result.stderr || result.stdout);
  assert.equal(result.stdout, '', 'a halted operation must not print success');
  assert.match(result.stderr, reason);
}

test('native solo staging round-trips a finding and an explicitly clean review', async t => {
  for (const clean of [false, true]) await t.test(clean ? 'clean' : 'finding', t => {
    const f = fixture(t);
    const { ref, description, ...fields } = review(f.context, 1, 2).findings[0];
    const header = review(f.context);
    if (!clean) {
      header.trust_summary.agreement = 'single';
      header.assurance_plan = review(f.context, 1, 2).assurance_plan;
    }
    const row = { ...fields, id: ref, summary: `${description} É`, file: './src/fixture.js' };
    const result = f.stageSolo(header, clean ? [] : [row]);
    assert.equal(result.status, 0, result.stderr);
    const receipt = f.ok(f.run('publish-review'));
    assert.equal(receipt.id, header.id);
    const saved = f.ok(f.cli('read', '--context', f.contextFile, '--area', 'state', '--relative', reviewName(receipt.id)));
    assert.deepEqual(saved.reviewer_roster[0].finding_refs, clean ? [] : [ref]);
    if (clean) return assert.deepEqual(saved.findings, []);
    const git = spawnSync('git', ['hash-object', '--stdin', '--no-filters'], {
      input: `src/fixture.js:${row.summary.toLowerCase()}\n`, encoding: 'utf8',
    });
    assert.equal(git.status, 0, git.stderr);
    assert.equal(saved.findings[0].ref, ref);
    assert.equal(saved.findings[0].fingerprint, git.stdout.trim());
    assert.deepEqual(saved.findings[0].evidence, row.evidence);
  });
});

test('native solo staging rejects malformed findings and scope or method drift', t => {
  const f = fixture(t);
  const { ref, description, ...fields } = review(f.context, 1, 2).findings[0];
  const row = { ...fields, id: ref, summary: description };
  const header = review(f.context);
  header.assurance_plan = review(f.context, 1, 2).assurance_plan;
  const badScope = structuredClone(header);
  badScope.review_scope.final_scope = 'Different scope';
  const badMethod = structuredClone(header);
  badMethod.review_scope.scope_confirmation.resolved_method.display = 'Different method';
  for (const [h, rows, reason] of [
    [header, [{ ...row, id: 'F-1' }], /finding ID invalid/],
    [header, [row, row], /finding ID invalid/],
    [header, [{ ...row, severity: 'LOW' }], /finding-severity-invalid/],
    [header, [{ ...row, evidence: [] }], /finding-modern-evidence-invalid/],
    [header, null, /explicit findings array/],
    [badScope, [row], /review-scope-invalid/],
    [badMethod, [row], /method/],
  ]) {
    rejected(f.stageSolo(h, rows), reason);
    assert.equal(fs.existsSync(f.storePath(reviewName(header.id))), false);
  }
  rejected(f.run('publish-review'), /ENOENT|NOT_FOUND/);
});

test('generic writes refuse normalized review destinations; typed publication refuses malformed or AGY-shaped payloads', t => {
  const { context, run, stage, storePath } = fixture(t);
  const malformedId = review(context);
  malformedId.id = 'not-an-id';
  for (const [value, relative, reason] of [
    [{ schema_version: '2.0.0', review_id: idFor(1), reviewers: [{ label: 'alpha' }, { label: 'beta' }], findings: [] }, `scratch/../${reviewName(idFor(1))}`, /review-log-schema-version-invalid/],
    ['{"id":', 'archive/nested/review-bad-id.json', /review-log-json-invalid/],
    [malformedId, 'other/../archive/review-not-an-id.json', /review-log-id-invalid/],
    [Buffer.from([0x22, 0xff, 0x22]), 'REVIEW-malformed.JSON', /review-log-json-invalid/],
  ]) {
    stage(value);
    rejected(run('write', '--relative', relative, '--append'), /STORAGE_REVIEW_WRITE_REQUIRED/);
    rejected(run('write', '--relative', relative), /STORAGE_REVIEW_WRITE_REQUIRED/);
    rejected(run('publish-review'), reason);
    assert.equal(fs.existsSync(storePath(path.normalize(relative))), false);
  }
  stage(review(context));
  for (const opts of [['--append'], ['--relative', 'other.json'], ['--area', 'state']]) {
    rejected(run('publish-review', ...opts), /STORAGE_USAGE/);
  }
  assert.deepEqual(fs.readdirSync(context.state_dir), []);
});

test('typed publication checks required fields and binds record, scope and provenance to the context', t => {
  const { context, run, stage, storePath } = fixture(t);
  for (const [location, field, reason] of [
    [record => record, 'status', /review-log-status-invalid/],
    [record => record, 'command', /review-log-command-invalid/],
    [record => record, 'invoked_at', /review-log-invoked-at-invalid/],
    [record => record, 'target_project', /review-log-target-project-invalid/],
    [record => record, 'capability_degradations', /review-log-capability-degradations-invalid/],
    [record => record, 'reviewers', /review-log-reviewers-invalid/],
    [record => record, 'lens', /review-log-lens-invalid/],
    [record => record, 'review_mode', /review-log-review-mode-invalid/],
    [record => record, 'findings', /review-log-findings-invalid/],
    [record => record.findings[0], 'ref', /review-log-finding-ref-invalid/],
    [record => record.findings[0], 'severity', /review-log-finding-severity-invalid/],
    [record => record.findings[0], 'description', /review-log-finding-description-invalid/],
  ]) {
    const record = review(context, 2, 2);
    if (field === 'target_project') delete record.storage_context;
    delete location(record)[field];
    stage(record);
    rejected(run('publish-review'), reason);
  }
  const wrongRecord = review(context);
  wrongRecord.target_project = wrongRecord.storage_context.target_project = context.state_dir;
  stage(wrongRecord);
  rejected(run('publish-review'), /review-log-target-project-mismatch/);
  for (const field of ['target_project', 'state_target']) {
    for (const value of [undefined, context.state_dir]) {
      const wrongScope = review(context);
      wrongScope.review_scope[field] = value;
      stage(wrongScope);
      rejected(run('publish-review'), /review-log-scope-target-mismatch/);
    }
  }
  const wrongInstance = review(context);
  wrongInstance.storage_context.instance_key = '0'.repeat(64);
  stage(wrongInstance);
  rejected(run('publish-review'), /review-log-storage-context-instance-mismatch/);
  stage({ ...review(context), fix_invocation_id: idFor(8) });
  rejected(run('publish-review'), /review-log-new-fix-link-not-allowed/);
  assert.equal(fs.existsSync(storePath(reviewName(idFor(1)))), false);
  assert.equal(fs.existsSync(storePath(reviewName(idFor(2)))), false);
});

test('publishes clean and two-reviewer candidates exactly once, including archive duplicate checks', t => {
  const { context, ok, run, stage, storePath, seed } = fixture(t);
  for (const count of [1, 2]) {
    const record = review(context, count, count);
    const relative = reviewName(record.id);
    const file = storePath(relative);
    const bytes = stage(record);
    assert.equal(ok(run('publish-review')).id, record.id);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
    stage({ ...record, warnings: ['different bytes'] });
    rejected(run('publish-review'), /STORAGE_REVIEW_EXISTS/);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  }
  const archived = review(context, 3);
  const relative = `archive/older/${reviewName(archived.id)}`;
  const original = seed(relative, archived);
  stage({ ...archived, warnings: ['different bytes'] });
  rejected(run('publish-review'), /STORAGE_REVIEW_EXISTS/);
  assert.equal(fs.readFileSync(storePath(relative), 'utf8'), original);
  assert.equal(fs.existsSync(storePath(reviewName(archived.id))), false);
});

for (const [fault, warning] of [
  ['staging', 'STORAGE_REVIEW_STAGING_CLEANUP_FAILED'],
  ['lock', 'STORAGE_REVIEW_LOCK_CLEANUP_FAILED'],
]) {
  test(`reports a published review accurately when ${fault} cleanup fails`, t => {
    const { context, ok, runWithCleanupFault, stage, storePath } = fixture(t);
    const record = review(context);
    const bytes = stage(record);
    const result = runWithCleanupFault('publish-review', fault);
    assert.equal(fs.readFileSync(storePath(reviewName(record.id)), 'utf8'), bytes);
    assert.deepEqual(ok(result), { id: record.id, relative: reviewName(record.id), warnings: [warning] });
  });
}

test('backfill changes only the fix link of the exact active or archived legacy review', t => {
  const { context, ok, run, stage, storePath, seed } = fixture(t);
  for (const [reviewIndex, fixIndex, prefix] of [[1, 3, ''], [2, 4, 'archive/older/']]) {
    const id = idFor(reviewIndex);
    const fixId = idFor(fixIndex);
    const relative = `${prefix}${reviewName(id)}`;
    const legacy = {
      schema_version: 2, id, command: 'aivv', status: 'completed', invoked_at: '2026-11-05T20:45:00Z',
      target_project: context.target, findings: [{ ref: 'F001', summary: 'Legacy finding with no quality profile.' }],
    };
    const original = seed(relative, legacy);
    const link = { id: fixId, source: 'review_id', source_review_id: id, source_review_relative_path: relative };
    const fixPath = `${prefix}fix-${fixId}.json`;
    const linked = { ...legacy, fix_invocation_id: fixId };
    stage(linked);
    rejected(run('backfill-review', '--relative', relative), /review-log-backfill-fix-log-not-found-or-ambiguous/);
    seed(fixPath, { ...link, source_review_relative_path: reviewName(idFor(8)) });
    rejected(run('backfill-review', '--relative', relative), /review-log-backfill-fix-source-mismatch/);
    fs.writeFileSync(storePath(fixPath), JSON.stringify({ ...link, source_review_id: idFor(8) }));
    rejected(run('backfill-review', '--relative', relative), /review-log-backfill-fix-source-mismatch/);
    fs.writeFileSync(storePath(fixPath), JSON.stringify(link));
    stage({ ...linked, findings: [] });
    rejected(run('backfill-review', '--relative', relative), /review-log-backfill-mutates-historical-review/);
    assert.equal(fs.readFileSync(storePath(relative), 'utf8'), original);
    const bytes = stage(linked);
    rejected(run('write', '--relative', relative), /STORAGE_REVIEW_WRITE_REQUIRED/);
    assert.equal(ok(run('backfill-review', '--relative', relative)).id, id);
    assert.equal(fs.readFileSync(storePath(relative), 'utf8'), bytes);
    if (prefix) assert.equal(fs.existsSync(storePath(reviewName(id))), false);
    const otherFix = idFor(7);
    fs.writeFileSync(storePath(`fix-${otherFix}.json`), JSON.stringify({ ...link, id: otherFix }));
    stage({ ...linked, fix_invocation_id: otherFix });
    rejected(run('backfill-review', '--relative', relative), /review-log-backfill-existing-fix-link-conflict/);
    stage({ ...linked, warnings: ['stale candidate'] });
    rejected(run('backfill-review', '--relative', relative), /review-log-backfill-mutates-historical-review/);
    assert.equal(fs.readFileSync(storePath(relative), 'utf8'), bytes);
  }
});
