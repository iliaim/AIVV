#!/usr/bin/env node
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeCheckout } from '../support/checkout-fixture.mjs';
import {
  validateFixture,
  validateFixLogNewWrite,
  validateFixLogTransition,
  multiEditSha,
} from '../../plugin/tools/pre-write-validator.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const STORAGE_HELPER = path.join(REPO_ROOT, 'plugin/tools/storage-paths.mjs');
const validator = path.join(REPO_ROOT, 'plugin/tools/pre-write-validator.mjs');
const PASS = { status: 'pass', reason: 'pass' };
// macOS commonly exposes the temp root through /var while realpath resolves /private/var.
const TEMP_ROOT = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-fix-scope-')));
const TARGET = path.join(TEMP_ROOT, 'target');
const HOME = path.join(TEMP_ROOT, 'home');
const CONTEXT_FILE = path.join(TEMP_ROOT, 'storage-context.json');
const INVOCATION_ID = '2026-11-07T12-00-00-a001';
const originalEnvironment = Object.fromEntries(['HOME', 'LOCALAPPDATA', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']
  .map((name) => [name, process.env[name]]));
const env = {
  ...process.env,
  HOME,
  LOCALAPPDATA: path.join(HOME, 'AppData/Local'),
  XDG_STATE_HOME: path.join(HOME, 'state'),
  XDG_CACHE_HOME: path.join(HOME, 'cache'),
};

// Markdown rule checks assert that a rule is present by its key tokens, not its exact
// sentence, so the instructions can be reworded. A block is one paragraph or one list
// item with whitespace collapsed; a string token matches case-insensitively.
const docBlocks = (text) => text.split(/\n\s*\n|\n(?=\s*(?:[-*•]|\d+\.)\s)/).map((block) => block.replace(/\s+/g, ' ').trim());
const mentions = (block, token) => (token instanceof RegExp ? token.test(block) : block.toLowerCase().includes(token.toLowerCase()));
const ruleBlocks = (text, tokens) => docBlocks(text).filter((block) => tokens.every((token) => mentions(block, token)));
function assertRule(text, tokens, message) {
  assert.ok(ruleBlocks(text, tokens).length > 0, `${message} (no paragraph or list item mentions all of: ${tokens.join(' | ')})`);
}
function section(text, heading) {
  const start = text.indexOf(heading);
  assert.ok(start >= 0, `missing heading: ${heading}`);
  const rest = text.slice(start + heading.length);
  const end = rest.search(new RegExp(`^#{1,${heading.match(/^#+/)[0].length}} `, 'm'));
  return end < 0 ? rest : rest.slice(0, end);
}

function storage(args) {
  const result = spawnSync(process.execPath, [STORAGE_HELPER, ...args], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

// Saves a log with the command that an agent runs. Gives the receipt, or the error with its reason and detail.
function publish(command, log, extra = []) {
  const source = path.join(TEMP_ROOT, 'candidate.json');
  writeFileSync(source, typeof log === 'string' ? log : `${JSON.stringify(log)}\n`);
  const result = spawnSync(process.execPath, [STORAGE_HELPER, command, '--context', CONTEXT_FILE, '--source', source, ...extra], { encoding: 'utf8', env });
  if (result.status === 0) return JSON.parse(result.stdout);
  const [first, ...detail] = result.stderr.trimEnd().split('\n');
  const [code, reason] = first.split(': ');
  return { code, reason, detail: detail.join('\n') };
}
const publishFixLog = (log) => publish('publish-fix-log', log);

function scope() {
  return {
    source: 'conversation',
    goal: 'Fix the selected finding without changing the authorized task.',
    finding_ids: ['F001'],
    included: ['F001'],
    excluded: [],
    included_paths: ['.'],
    excluded_paths: ['private'],
  };
}

function intent(targetFile, id = 'WI-1') {
  const edits = [{ old_string: 'old', new_string: 'new' }];
  return {
    id, finding_id: 'F001', branch: 'A', kind: 'generated_patch', operation: 'edit', target_file: targetFile,
    source_step: 'Step 4.4', pre_write_assertions: [], proposed_edits: edits, content_sha: multiEditSha(edits),
  };
}

function fixture(targetFile = 'src/change.js') {
  return {
    command: 'aivv-fix',
    invocation_id: INVOCATION_ID,
    target_project: TARGET,
    authorized_scope: scope(),
    rework_retry_count: 0,
    max_rework_retries: 3,
    write_intents: [intent(targetFile)],
  };
}

function baseLog() {
  return {
    schema_version: 2,
    id: INVOCATION_ID,
    command: 'aivv-fix',
    status: 'in-progress',
    source: 'conversation',
    invoked_at: '2026-11-07T12:00:00Z',
    target_project: TARGET,
    cycle_count: 1,
    authorized_scope: scope(),
    rework_retry_count: 0,
    max_rework_retries: 3,
    rework_retry_history: [],
  };
}

try {
  Object.assign(process.env, {
    HOME,
    LOCALAPPDATA: env.LOCALAPPDATA,
    XDG_STATE_HOME: env.XDG_STATE_HOME,
    XDG_CACHE_HOME: env.XDG_CACHE_HOME,
  });
  // A plain mkdir can leave the target's storage identity unreliable on Linux
  // (birth time equal to change time), which makes it invocation-bound.
  makeCheckout(TARGET);
  mkdirSync(path.join(TARGET, 'src'), { recursive: true });
  writeFileSync(path.join(TARGET, 'src/change.js'), 'old\n');
  mkdirSync(path.join(TARGET, 'private'), { recursive: true });
  mkdirSync(HOME, { recursive: true });
  const context = JSON.parse(storage(['ensure', '--target', TARGET]));
  writeFileSync(CONTEXT_FILE, `${JSON.stringify(context)}\n`);

  const newRunProposal = validateFixture(fixture(), { contextFile: CONTEXT_FILE, proposalOnly: true });
  assert.equal(newRunProposal.status, 'pass', JSON.stringify(newRunProposal));
  assert.equal(newRunProposal.proposal_only, true);
  assert.equal(newRunProposal.write_authorized, false,
    'a proposal-only pass must not be confused with a write authorization');

  const baseline = baseLog();
  baseline.storage_context = {
    instance_key: context.instance_key,
    target_project: context.target,
    policy_target: context.target,
  };
  const literalRoute = 'src/app/[roomId]/route.ts';
  mkdirSync(path.join(TARGET, path.dirname(literalRoute)), { recursive: true });
  writeFileSync(path.join(TARGET, literalRoute), 'old');
  baseline.write_intents = [intent('src/change.js'), intent(literalRoute, 'WI-2')];
  assert.deepEqual(publishFixLog(baseline), { id: INVOCATION_ID, relative: `fix-${INVOCATION_ID}.json` });

  assert.deepEqual(validateFixture(fixture(), { contextFile: CONTEXT_FILE }), PASS,
    'a write fixture passes only when its scope matches the persisted invocation snapshot');
  assert.deepEqual(validateFixture(baseline, { contextFile: CONTEXT_FILE }), PASS, 'the saved fix log is itself a batch of writes');
  const edited = structuredClone(baseline);
  edited.write_intents[0] = { ...intent('src/change.js'), proposed_edits: [{ old_string: 'old', new_string: 'other' }],
    content_sha: multiEditSha([{ old_string: 'old', new_string: 'other' }]) };
  assert.equal(validateFixture(edited, { contextFile: CONTEXT_FILE }).reason, 'write-intent-not-in-persisted-plan',
    'a changed copy of the log is not the saved one');
  // What is written is what was saved, and so what was approved.
  for (const [change, difference] of [
    [{ id: 'WI-9' }, 'WI-9 is not in the saved fix log'],
    [{ operation: 'replace' }, 'WI-1 differs from the saved fix log in operation'],
    [{ proposed_edits: [{ old_string: 'old', new_string: 'other' }], content_sha: multiEditSha([{ old_string: 'old', new_string: 'other' }]) },
      'WI-1 differs from the saved fix log in content_sha'],
  ]) {
    const unsaved = fixture();
    Object.assign(unsaved.write_intents[0], change);
    assert.deepEqual(validateFixture(unsaved, { contextFile: CONTEXT_FILE }), {
      status: 'halt', reason: 'write-intent-not-in-persisted-plan',
      detail: `$.write_intents[0]: ${difference}; save the plan with storage-paths.mjs publish-fix-log first`,
    });
    assert.equal(validateFixture(unsaved, { contextFile: CONTEXT_FILE, proposalOnly: true }).status, 'pass', 'a proposal may still change');
  }

  // Through the CLI, a write batch must also carry every required Step 4.4
  // intent field; content_sha in particular is what the staleness check binds.
  const cliFixture = path.join(TEMP_ROOT, 'cli-fixture.json');
  const runCli = (value, extra = []) => {
    writeFileSync(cliFixture, JSON.stringify(value));
    const result = spawnSync(process.execPath, [validator, '--fixture', cliFixture, '--context', CONTEXT_FILE, ...extra], { encoding: 'utf8', env });
    return { status: result.status, verdict: JSON.parse(result.stdout) };
  };
  assert.deepEqual(runCli(fixture()), { status: 0, verdict: PASS },
    'a complete write batch passes the CLI gate');
  assert.equal(runCli(fixture(), ['--proposal-only']).verdict.proposal_only, true,
    'the CLI keeps the proposal-only marker on a pass');

  const routeFixture = (target) => ({ ...fixture(), write_intents: [intent(target, 'WI-2')] });
  assert.deepEqual(runCli(routeFixture(literalRoute)), { status: 0, verdict: PASS },
    'bound pre-write validation accepts a literal Next.js route directory');
  const literalLog = baseLog();
  literalLog.authorized_scope.included_paths = ['src/app/[roomId]'];
  literalLog.write_intents = routeFixture(literalRoute).write_intents;
  assert.deepEqual(validateFixLogNewWrite(literalLog), { status: 'pass', reason: 'pass' },
    'the fix-log gate accepts an intent under a literally bracketed scope boundary');
  literalLog.write_intents[0].target_file = 'src/app/r/route.ts';
  assert.equal(validateFixLogNewWrite(literalLog).reason, 'fix-log-write-target-outside-explicit-inclusions',
    'brackets in the authorized scope do not expand into a glob');

  for (const unsafe of ['src/app/[roomId]/../route.ts', 'src/app/[roomId]/.env.local',
    'src/app/[roomId]/*.ts', 'src/app/[roomId]/route?.ts']) {
    assert.equal(runCli(routeFixture(unsafe)).status, 1, unsafe);
  }
  if (process.platform !== 'win32') {
    symlinkSync(TARGET, path.join(TARGET, 'src/app/[redirect]'), 'dir');
    assert.equal(runCli(routeFixture('src/app/[redirect]/src/change.js')).verdict.reason,
      'unsupported-risky-path', 'literal bracketed directories still receive the symlink check');
  }
  for (const field of ['content_sha', 'source_step', 'operation', 'pre_write_assertions', 'finding_id']) {
    const missing = fixture();
    delete missing.write_intents[0][field];
    const { status, verdict } = runCli(missing);
    assert.equal(status, 1, `a write intent without ${field} must halt`);
    assert.equal(verdict.reason, 'write-intent-required-field-missing', `${field}: ${JSON.stringify(verdict)}`);
    assert.match(verdict.detail, new RegExp(field));
  }
  const noBytes = fixture();
  Object.assign(noBytes.write_intents[0], { branch: 'B', kind: 'verbatim_doc_content' });
  delete noBytes.write_intents[0].proposed_edits;
  assert.equal(runCli(noBytes).verdict.reason, 'no-pre-write-inspectable-intent',
    'an intent with no proposed bytes cannot bind content_sha and must halt');

  for (const boundary of ['private/', './private//', 'PRIVATE', 'private/change.js']) {
    assert.equal(validateFixLogNewWrite({ ...baseLog(), authorized_scope: { ...scope(), excluded_paths: [boundary] }, files_modified: ['private/change.js'] }).reason,
      'fix-log-write-target-explicitly-excluded', `${boundary} covers private/change.js`);
    assert.deepEqual(validateFixLogNewWrite({ ...baseLog(), authorized_scope: { ...scope(), included_paths: [boundary], excluded_paths: [] }, files_modified: ['private/change.js'] }), PASS);
  }
  assert.equal(validateFixLogNewWrite({ ...baseLog(), authorized_scope: { ...scope(), included_paths: ['src/**'] } }).detail,
    '$.authorized_scope.included_paths[0]: must be a path inside the project or ".", without ".." or wildcards, got "src/**"');

  const narrowedBoundary = fixture('private/change.js');
  narrowedBoundary.authorized_scope.excluded_paths = [];
  assert.equal(validateFixture(narrowedBoundary, { contextFile: CONTEXT_FILE }).reason,
    'fix-log-authorized-scope-changed-before-write',
    'a fixture cannot remove an explicit exclusion and authorize its own target');

  const excludedTarget = validateFixture(fixture('private/change.js'), { contextFile: CONTEXT_FILE });
  assert.equal(excludedTarget.reason, 'fix-log-write-target-explicitly-excluded');

  if (process.platform !== 'win32') {
    const outside = path.join(TEMP_ROOT, 'outside');
    mkdirSync(outside, { recursive: true });
    symlinkSync(outside, path.join(TARGET, 'redirect'), 'dir');
    assert.equal(validateFixture(fixture('redirect/change.js'), { contextFile: CONTEXT_FILE }).reason,
      'unsupported-risky-path',
      'existing symlink traversal must be rejected before a host write');
  }

  let current = baseLog();
  assert.deepEqual(validateFixLogTransition(current, undefined), { status: 'pass', reason: 'pass' });
  const outOfScopeFinding = baseLog();
  outOfScopeFinding.findings_addressed = ['F999'];
  assert.equal(validateFixLogNewWrite(outOfScopeFinding).reason,
    'fix-log-finding-outside-authorized-scope',
    'a selected invocation cannot record work against an unauthorized finding');
  const retryEvent = (retry_number, gate) => ({
    retry_number,
    gate,
    finding_ids: ['F001'],
    defect: `Specific ${gate} defect in the proposed correction.`,
    evidence: `Observed evidence for retry ${retry_number} at src/change.js.`,
  });
  for (const [gate, cycleCount] of [['challenge', 1], ['verification', 2], ['pre-write', 2]]) {
    const next = structuredClone(current);
    next.rework_retry_count += 1;
    next.rework_retry_history.push(retryEvent(next.rework_retry_count, gate));
    next.cycle_count = cycleCount;
    assert.deepEqual(validateFixLogTransition(next, current), { status: 'pass', reason: 'pass' },
      `${gate} rework consumes the same invocation-wide retry count`);
    current = next;
  }
  const overBudget = structuredClone(current);
  overBudget.rework_retry_count = 4;
  overBudget.rework_retry_history.push(retryEvent(4, 'verification'));
  overBudget.cycle_count = 3;
  // Issue #26 item 2: the limit is a setting and is soft. Past it, one more rework needs a recorded reason.
  const pastLimit = validateFixLogTransition(overBudget, current);
  assert.equal(pastLimit.reason, 'fix-log-rework-retry-history-invalid',
    'a rework past the limit without a recorded reason is refused');
  assert.match(pastLimit.detail, /rework_retry_history\[3\]\.beyond_limit_reason/);
  const justified = structuredClone(overBudget);
  justified.rework_retry_history[3].beyond_limit_reason =
    'Retry 3 produced a right-reason failing test that isolates the defect to one call site; one more correction is expected to pass it.';
  assert.deepEqual(validateFixLogTransition(justified, current), { status: 'pass', reason: 'pass' },
    'past the limit the agent may continue on its recorded judgement');
  const raisedLimit = structuredClone(overBudget);
  raisedLimit.max_rework_retries = 5;
  assert.equal(validateFixLogTransition(raisedLimit, current).reason, 'fix-log-max-rework-retries-mutated',
    'the limit is read from settings once and cannot be raised mid-run');
  const configured = { ...baseLog(), max_rework_retries: 1, rework_retry_count: 1, rework_retry_history: [retryEvent(1, 'challenge')] };
  assert.deepEqual(validateFixLogNewWrite(configured), { status: 'pass', reason: 'pass' }, 'the limit is a setting, not a fixed 3');
  assert.equal(validateFixLogNewWrite({ ...baseLog(), max_rework_retries: 0 }).reason, 'fix-log-rework-retry-state-invalid');
  assert.equal(validateFixLogNewWrite({ ...baseLog(), max_rework_retries: undefined }).reason, 'fix-log-rework-retry-state-invalid',
    'a log without the limit is still refused');
  const configSchema = JSON.parse(readFileSync(path.join(REPO_ROOT, 'plugin/.aivv/schemas/config.schema.json'), 'utf8'));
  assert.equal(configSchema.properties.max_rework_retries.default, 3);
  const fixLogSchema = JSON.parse(readFileSync(path.join(REPO_ROOT, 'plugin/.aivv/schemas/fix-log.json'), 'utf8'));
  assert.equal(fixLogSchema.properties.max_rework_retries.const, undefined);
  assert.equal(fixLogSchema.properties.rework_retry_count.maximum, undefined);

  // Plan-stage persistence (issue #26 item 9): the fix log exists from Step 4.4,
  // before any change, carrying the write intents and the decision ledger.
  const planIntent = {
    id: 'WI-1', finding_id: 'F001', branch: 'A', target_file: 'src/change.js', operation: 'edit',
    kind: 'generated_patch', content_sha: 'a'.repeat(64), source_step: 'Step 4.4',
    pre_write_assertions: [],
    proposed_edits: [{ old_string: 'old', new_string: 'new', content_sha: 'b'.repeat(64) }],
  };
  const planLog = { ...baseLog(), write_intents: [planIntent], decision_ledger: [{ finding_id: 'F001', challenge_status: 'not-triggered' }] };
  assert.deepEqual(validateFixLogTransition(planLog, undefined), { status: 'pass', reason: 'pass' },
    'a plan-stage fix log with intents and ledger but no change is a valid first write');
  const ledgerUpdate = structuredClone(planLog);
  ledgerUpdate.decision_ledger[0].challenge_status = 'approved';
  assert.deepEqual(validateFixLogTransition(ledgerUpdate, planLog), { status: 'pass', reason: 'pass' },
    'recording a later decision is an ordinary update of the same invocation');
  const redRecorded = structuredClone(ledgerUpdate);
  redRecorded.decision_ledger[0].red_run = { status: 'failed-right-reason', test_intent_id: 'WI-1', command_argv: ['node', 'src/change.test.js'], exit: 1 };
  redRecorded.files_created = ['src/change.test.js'];
  assert.deepEqual(validateFixLogTransition(redRecorded, ledgerUpdate), { status: 'pass', reason: 'pass' },
    'the red run and its early test write are recorded before any fix change exists');
  assert.equal(validateFixLogNewWrite({ ...redRecorded, files_created: ['private/change.test.js'] }).reason,
    'fix-log-write-target-explicitly-excluded',
    'an early test write is held to the authorized path boundary');
  const strayLedger = structuredClone(planLog);
  strayLedger.decision_ledger.push({ finding_id: 'F999' });
  assert.equal(validateFixLogNewWrite(strayLedger).reason, 'fix-log-finding-outside-authorized-scope',
    'a ledger entry cannot record decisions for an unauthorized finding');
  const badLedger = { ...planLog, decision_ledger: { finding_id: 'F001' } };
  assert.equal(validateFixLogNewWrite(badLedger).reason, 'fix-log-decision-ledger-invalid');

  // Issue #26 (Nov 15 report): three independent fixes, each proven by its own check.
  const findingIds = ['F001', 'F002', 'F003'];
  const finishedLog = () => ({
    ...baseLog(),
    status: 'completed',
    completed_at: '2026-11-07T13:00:00Z',
    authorized_scope: { ...scope(), finding_ids: findingIds, included: findingIds },
    findings_addressed: ['F001', 'F002'],
    changes_summary: [
      { finding_id: 'F001', file: 'src/a.js', summary: 'Guard a.' },
      { finding_id: 'F002', file: 'src/b.js', summary: 'Guard b.' },
    ],
    files_modified: ['src/a.js', 'src/b.js'],
    write_boundary_shown: true,
    change_readiness: {
      risk_tier: 'low',
      affected_surfaces: ['code'],
      approval_mode: 'user-confirmed',
      rollback_plan: 'Revert src/a.js and src/b.js.',
      required_verification: [
        { id: 'check-a', kind: 'command', command_argv: ['node', 'a.test.js'], required: true },
        { id: 'check-b', kind: 'command', command_argv: ['node', 'b.test.js'], required: true },
      ],
      generated_verification: { present: false, execution_allowed: false, policy: 'inspect-only' },
      monitoring_plan: 'None needed.',
      go_no_go: 'go',
    },
    objective_evidence: [
      { id: 'ev-a', finding_id: 'F001', kind: 'test-output', satisfies: ['check-a'], ref: 'node a.test.js', outcome: 'pass' },
      { id: 'ev-b', finding_id: 'F002', kind: 'test-output', satisfies: ['check-b'], ref: 'node b.test.js', outcome: 'pass' },
    ],
    final_dispositions: [
      { finding_id: 'F001', disposition: 'closed', decided_by: 'aivv-fix-verifier', rationale: 'a.test.js passes.', evidence_refs: ['ev-a'] },
      { finding_id: 'F002', disposition: 'closed', decided_by: 'aivv-fix-verifier', rationale: 'b.test.js passes.', evidence_refs: ['ev-b'] },
      { finding_id: 'F003', disposition: 'deferred', decided_by: 'user', rationale: 'Deleting it needs the owner\'s approval.', reopen_trigger: 'The owner approves.' },
    ],
  });
  assert.deepEqual(validateFixLogNewWrite(finishedLog()), { status: 'pass', reason: 'pass' },
    'each finding carries only its own check; the required checks are proven once for the run');
  const unproven = finishedLog();
  unproven.objective_evidence[1].satisfies = [];
  const unprovenVerdict = validateFixLogNewWrite(unproven);
  assert.equal(unprovenVerdict.reason, 'fix-log-final-disposition-evidence-missing',
    'a required check that no evidence proves still halts');
  assert.match(unprovenVerdict.detail, /"check-b"/, 'the halt names the unproven check');
  const noOwnEvidence = finishedLog();
  noOwnEvidence.final_dispositions[1].evidence_refs = ['ev-a'];
  assert.equal(validateFixLogNewWrite(noOwnEvidence).reason, 'fix-log-final-disposition-evidence-missing',
    'a closed finding still needs evidence of its own; another finding\'s evidence does not join');

  const finishedWith = (mutate) => {
    const log = finishedLog();
    mutate(log);
    return validateFixLogNewWrite(log);
  };
  // A finding is closed by a check that passed.
  for (const outcomes of [['fail'], ['inconclusive'], ['pass', 'fail']]) {
    assert.deepEqual(finishedWith((log) => {
      log.objective_evidence.push(...outcomes.map((outcome, index) => ({ id: `ev-${index}`, finding_id: 'F001', kind: 'test-output', ref: 'node a.test.js', outcome })));
      log.final_dispositions[0].evidence_refs = outcomes.map((_, index) => `ev-${index}`);
    }).detail.split('\n')[0],
    '$.final_dispositions[0].evidence_refs: must name entries of objective_evidence for F001: at least one check with the outcome "pass", and none with "fail", because F001 is closed',
    outcomes.join());
  }
  assert.deepEqual(finishedWith((log) => { log.objective_evidence[0].outcome = 'passed'; }), {
    status: 'halt', reason: 'fix-log-objective-evidence-invalid',
    detail: '$.objective_evidence[0].outcome: must be one of "pass", "fail", "refuted", "inconclusive", got "passed"',
  });
  assert.equal(finishedWith((log) => { log.final_dispositions[0].disposition = 'false_positive'; }).reason, 'fix-log-final-disposition-evidence-missing',
    'a false positive needs a check that refutes it');
  assert.deepEqual(finishedWith((log) => {
    log.final_dispositions[0].disposition = 'false_positive';
    log.objective_evidence[0].outcome = 'refuted';
  }), PASS);
  assert.deepEqual(finishedWith((log) => {
    Object.assign(log.final_dispositions[0], { disposition: 'closed_with_residual_risk', residual_risk: 'One old browser still fails.', decided_by: 'user' });
    log.objective_evidence[0].outcome = 'fail';
  }), PASS, 'a person may accept what a required check still shows');

  // A completed log says once what became of each selected finding.
  assert.deepEqual(finishedWith((log) => { log.final_dispositions.pop(); }), {
    status: 'halt', reason: 'fix-log-findings-addressed-invalid',
    detail: '$.findings_addressed: F003 was selected and has no result; add it here, to findings_deferred or to final_dispositions',
  });
  assert.deepEqual(finishedWith((log) => { log.findings_deferred = ['F003']; }), PASS, 'deferred, with its decision');
  assert.deepEqual(finishedWith((log) => { log.final_dispositions.pop(); log.findings_wont_fix = [{ finding_id: 'F003', reason: 'Out of date.' }]; }), PASS);
  assert.equal(finishedWith((log) => { log.findings_deferred = ['F003', 'F001']; }).detail.split('\n')[0],
    '$.findings_addressed: F001 is in findings_addressed and in findings_deferred; keep one');
  assert.deepEqual(finishedWith((log) => {
    log.findings_deferred = ['F003'];
    log.final_dispositions[2] = { ...log.final_dispositions[0], finding_id: 'F003', evidence_refs: ['ev-c'] };
    log.objective_evidence.push({ ...log.objective_evidence[0], id: 'ev-c', finding_id: 'F003' });
    log.final_dispositions.push(structuredClone(log.final_dispositions[2]));
  }), {
    status: 'halt', reason: 'fix-log-final-dispositions-invalid',
    detail: '$.final_dispositions[2]: F003 is closed, but it is also listed as deferred or not to be fixed\n' +
      '$.final_dispositions[3]: F003 already has an entry; keep one\n' +
      '$.final_dispositions[3]: F003 is closed, but it is also listed as deferred or not to be fixed',
  });

  // Findings derived from a selected one are its own work, each with its own decision.
  assert.deepEqual(finishedWith((log) => {
    for (const suffix of ['cls1', 'cls2', 'cls-overflow', 'sib1']) {
      const finding_id = `F001-${suffix}`;
      log.changes_summary.push({ finding_id, file: 'src/a.js', summary: 'Guard it here too.' });
      log.final_dispositions.push({ finding_id, disposition: 'needs_rework' });
    }
  }), PASS);
  assert.deepEqual(finishedWith((log) => { log.changes_summary.push({ finding_id: 'F003', file: 'src/a.js' }, { finding_id: 'F001-cls1', file: 'src/a.js' }); }), {
    status: 'halt', reason: 'fix-log-change-finding-id-unjoinable',
    detail: '$.changes_summary[2].finding_id: F003 is not in findings_addressed\n$.final_dispositions: needs an entry for F001-cls1',
  });

  // A run that is still going can save a change before its checks have run.
  const going = (more) => {
    const { completed_at: _, objective_evidence: __, final_dispositions: ___, ...log } = finishedLog();
    return { ...log, status: 'in-progress', ...more };
  };
  assert.deepEqual(validateFixLogNewWrite(going()), PASS);
  assert.deepEqual(validateFixLogNewWrite(going({ findings_addressed: undefined })), PASS, 'the summary of a change can come first');
  assert.deepEqual(validateFixLogNewWrite(going({ write_boundary_shown: undefined, change_readiness: undefined })), {
    status: 'halt', reason: 'fix-log-write-boundary-missing',
    detail: '$.write_boundary_shown: must be true before a change is made\n$.change_readiness: is required before a change is made',
  }, 'one save names everything that the first change needs');
  assert.equal(validateFixLogNewWrite(going({ status: 'failed' })).reason, 'fix-log-final-disposition-coverage-missing', 'a failed run says what became of its changes');
  assert.deepEqual(validateFixLogNewWrite(going({ status: 'abandoned', write_boundary_shown: undefined })), PASS);
  for (const [change, reason] of [
    [(readiness) => { readiness.go_no_go = 'no-go'; }, 'fix-log-change-readiness-approval-invalid'],
    [(readiness) => { readiness.approval_mode = 'skipped'; }, 'fix-log-change-readiness-approval-invalid'],
    [(readiness) => { Object.assign(readiness, { risk_tier: 'high', approval_mode: 'auto' }); }, 'fix-log-change-readiness-approval-invalid'],
    [(readiness) => { Object.assign(readiness.generated_verification, { present: true, execution_allowed: true }); }, 'fix-log-change-readiness-generated-verification-invalid'],
    [(readiness) => { Object.assign(readiness.generated_verification, { policy: 'external-ci-only' }); }, 'fix-log-change-readiness-generated-verification-invalid'],
    [(readiness) => { readiness.risk_tier = 'high'; for (const check of readiness.required_verification) check.required = false; }, 'fix-log-change-readiness-high-risk-incomplete'],
    [(readiness) => { readiness.approval_mode = 'dangerous-override'; }, 'fix-log-change-readiness-approval-invalid'],
    [(readiness) => { readiness.rollback_plan = ' '; }, 'fix-log-change-readiness-invalid'],
  ]) {
    const log = going();
    change(log.change_readiness);
    assert.equal(validateFixLogNewWrite(log).reason, reason, String(change));
  }
  const dangerous = going({ dangerously_auto_apply: { confirmed: true, confirmation_source: 'interactive-exact-phrase', bypassed_gates: ['challenge'], applied_count: 1 } });
  dangerous.change_readiness.approval_mode = 'dangerous-override';
  Object.assign(dangerous.changes_summary[0], { dangerously_auto_apply: true, bypassed_gates: ['challenge'] });
  assert.deepEqual(validateFixLogNewWrite(dangerous), PASS);
  dangerous.dangerously_auto_apply.applied_count = 2;
  assert.equal(validateFixLogNewWrite(dangerous).reason, 'fix-log-change-readiness-approval-invalid', 'the count is that of the changes made');

  // Issue #26 (Nov 15 report): a decision made after the run finished can be recorded on its log.
  const finished = finishedLog();
  const later = structuredClone(finished);
  later.objective_evidence.push({ id: 'ev-c', finding_id: 'F003', kind: 'command-output', ref: 'git worktree list', outcome: 'pass', summary: 'The stale worktree is gone.' });
  later.final_dispositions[2] = {
    finding_id: 'F003', disposition: 'closed', decided_by: 'owner', rationale: 'Owner approved the deletion; done.',
    decided_at: '2026-11-15T10:00:00Z', evidence_refs: ['ev-c'], supersedes: structuredClone(finished.final_dispositions[2]),
  };
  assert.deepEqual(validateFixLogTransition(later, finished), { status: 'pass', reason: 'pass' },
    'a deferred finding on a completed log can take the owner\'s later decision');
  assert.deepEqual(validateFixLogTransition(later, { ...finished, status: 'failed' }).reason, 'fix-log-later-decision-invalid',
    'the status of the finished log does not change');
  const failedLater = { ...structuredClone(later), status: 'failed' };
  assert.deepEqual(validateFixLogTransition(failedLater, { ...finished, status: 'failed' }), { status: 'pass', reason: 'pass' },
    'a failed log accepts a later decision too');
  const laterReason = (mutate) => {
    const candidate = structuredClone(later);
    mutate(candidate);
    return validateFixLogTransition(candidate, finished);
  };
  assert.equal(laterReason((c) => { delete c.final_dispositions[2].supersedes; }).reason, 'fix-log-later-decision-invalid',
    'the replaced entry must be kept');
  assert.equal(laterReason((c) => { c.final_dispositions[2].supersedes.rationale = 'edited'; }).reason, 'fix-log-later-decision-invalid',
    'the kept entry must be an exact copy');
  assert.equal(laterReason((c) => { delete c.final_dispositions[2].decided_at; }).reason, 'fix-log-later-decision-invalid');
  assert.equal(laterReason((c) => { c.final_dispositions[2].evidence_refs = []; }).reason, 'fix-log-final-disposition-evidence-missing',
    'closing later still needs evidence for that finding');
  assert.equal(laterReason((c) => {
    c.final_dispositions[0] = { ...c.final_dispositions[0], disposition: 'closed_with_residual_risk', residual_risk: 'Edge case left.', decided_at: '2026-11-15T10:00:00Z', supersedes: structuredClone(finished.final_dispositions[0]) };
  }).reason, 'fix-log-later-decision-invalid', 'a closed finding cannot be changed after the run');
  assert.equal(laterReason((c) => { c.completed_at = '2026-11-15T10:00:00Z'; }).reason, 'fix-log-later-decision-invalid',
    'nothing outside the dispositions and evidence may change');
  assert.equal(laterReason((c) => { c.objective_evidence[0].outcome = 'fail'; }).reason, 'fix-log-later-decision-invalid',
    'recorded evidence cannot be rewritten');
  assert.equal(laterReason((c) => { c.objective_evidence[2].id = 'ev-a'; c.final_dispositions[2].evidence_refs = ['ev-a']; }).reason,
    'fix-log-final-disposition-evidence-missing', 'new evidence reusing an earlier id cannot take over that id');
  assert.equal(laterReason((c) => { c.objective_evidence.push({ ...c.objective_evidence[2], outcome: 'fail' }); }).reason,
    'fix-log-later-decision-invalid', 'new evidence ids are unique');
  assert.equal(laterReason((c) => { c.objective_evidence.push({ id: 'ev-x', finding_id: 'F001', kind: 'grep', ref: 'grep x', outcome: 'pass' }); }).reason,
    'fix-log-later-decision-invalid', 'new evidence belongs to a finding decided in this update');
  assert.equal(laterReason((c) => { c.final_dispositions.pop(); }).reason, 'fix-log-later-decision-invalid');
  assert.equal(laterReason((c) => { c.final_dispositions[2].decided_at = '1'; }).reason, 'fix-log-later-decision-invalid',
    'decided_at is a UTC timestamp');
  // A run that changed nothing (every finding deferred) skips the general disposition checks,
  // so the later-decision gate checks the new value itself.
  const noChanges = finishedLog();
  for (const field of ['findings_addressed', 'changes_summary', 'files_modified', 'change_readiness']) delete noChanges[field];
  noChanges.objective_evidence = [];
  noChanges.final_dispositions = [noChanges.final_dispositions[2]];
  noChanges.authorized_scope.finding_ids = ['F003'];
  assert.deepEqual(validateFixLogNewWrite(noChanges), { status: 'pass', reason: 'pass' });
  const decideOnNoChanges = (fields) => validateFixLogTransition({
    ...structuredClone(noChanges),
    final_dispositions: [{ finding_id: 'F003', decided_by: 'owner', rationale: 'Owner decided.', decided_at: '2026-11-15T10:00:00Z',
      supersedes: structuredClone(noChanges.final_dispositions[0]), ...fields }],
  }, noChanges);
  assert.deepEqual(decideOnNoChanges({ disposition: 'accepted_risk' }), { status: 'pass', reason: 'pass' });
  assert.equal(decideOnNoChanges({ disposition: 'banana' }).reason, 'fix-log-later-decision-invalid',
    'a later decision uses a known disposition');
  assert.equal(decideOnNoChanges({ disposition: 'closed' }).reason, 'fix-log-final-disposition-evidence-missing');
  assert.equal(decideOnNoChanges({ disposition: 'closed_with_residual_risk' }).reason, 'fix-log-final-disposition-residual-risk-missing');
  assert.equal(validateFixLogTransition({ ...structuredClone(finished), status: 'abandoned' }, { ...finished, status: 'abandoned' }).reason,
    'fix-log-transition-prior-state-not-in-progress', 'an abandoned log stays closed to updates');

  const skill = readFileSync(path.join(REPO_ROOT, 'plugin/skills/aivv-fix/SKILL.md'), 'utf8');
  const decisioning = readFileSync(path.join(REPO_ROOT, 'plugin/skills/aivv-fix/references/execution-decisioning.md'), 'utf8');
  assert.match(skill, /### Step 4\.4:[\s\S]*?persist[\s\S]*?`write_intents\[\]`[\s\S]*?### Step 4\.5/,
    'Step 4.4 must persist the plan before the challenge');
  assertRule(decisioning, ['persisted', '`decision_ledger[]`', 'fix log'],
    'the decision ledger is persisted in the fix log, not kept only in memory');

  // Order (issue #26 item 1): the failing test runs before the plan challenge,
  // and the challenger is given the test bytes and the red output.
  const reference = (name) => readFileSync(path.join(REPO_ROOT, 'plugin/skills/aivv-fix/references', name), 'utf8');
  const redStep = skill.indexOf('### Step 4.4.5: RED-GREEN TEST GATE');
  const challengeStep = skill.indexOf('### Step 4.5: CHALLENGE');
  assert.ok(redStep > skill.indexOf('### Step 4.4: MATERIALIZE') && redStep < challengeStep,
    'the red run must sit between write-intent materialization and the plan challenge');
  assertRule(skill, ['remediation boundary', 'Step 5', 'test'],
    'no fix is written before Step 5; the only earlier project write is the failing reproduction test');
  const redGate = reference('red-green-gate.md');
  assertRule(redGate, ['run', 'before Step 4.5'], 'the red run happens before the plan challenge');
  assertRule(redGate, ['early', 'approval_mode: "auto"', 'fix_confidence: "high"', 'Hard approval rule'],
    'the early test write is an allow-list tied to the readiness outcome');
  assertRule(redGate, ['early', 'dangerously-auto-approved', 'policy-skipped', 'architecture approval', 'dangerously_auto_apply'],
    'the dangerous route does not by itself permit the early write');
  assertRule(redGate, ['early', '`ask`', '`skip`', /\b(do not|never)\b/i],
    'a pending user decision still comes before any project write');
  assertRule(redGate, ['undo', 'early test write', 'not applied'], 'a failing test must not be left behind');
  assertRule(redGate, ['early', '`class_scan`', 'verdict gate', 'confidence', 'route'],
    'a decision that only the Step 5 class scan can raise must be known before the early write');
  assertRule(redGate, ['undo', 'preimage', 'this run wrote'],
    'undo must not delete a file the user changed after the run stopped');
  const fixLogContract = reference('fix-log-contract.md');
  assert.ok(ruleBlocks(fixLogContract, ['Restart', 'undo', 'early test write']).length >= 2,
    'both the resume prompt and the reaped-log prompt undo the early test write on Restart');
  assertRule(fixLogContract, ['reuse', '`class_scan`', 'decision_ledger', /\b(do not|never)\b/i],
    'Step 5 and a resumed run must not rescan with the failing test already on disk');
  assertRule(fixLogContract, ['Resume', 'test intent', '`files_created`', /this run wrote|postimage/i],
    'a resumed run confirms an early-written test still holds what this run wrote');
  assertRule(redGate, ['before', 'early write', '`files_created`'],
    'an early test write must be visible to recovery before it happens');
  assert.match(fixLogContract, /\{files_created\}/, 'the recovery prompt shows created files');
  const challengeLoop = reference('challenge-loop.md');
  assert.match(challengeLoop, /`\{red_run_evidence\}`/);
  assertRule(challengeLoop, [/^\W*APPROVE\b/, 'Step 5 EXECUTE'], 'an APPROVE verdict proceeds to Step 5 EXECUTE');
  const challengerPrompt = reference('fix-challenger-prompt-template.md');
  assert.match(challengerPrompt, /\{red_run_evidence/);
  // Issue #26: the reviewer does a cold, independent review; later rounds re-check, they do not widen.
  assertRule(challengerPrompt, [/^\W*APPROVE\b/, 'non_blocking_observations'],
    'the APPROVE verdict rule puts uncertainty in non-blocking observations instead of forcing a concern');
  const recheck = section(challengerPrompt, '## Earlier Challenge of This Plan');
  assert.ok(recheck.includes('{prior_challenge_concerns'),
    'the re-check rule belongs to a repeat challenge of the same plan, with the earlier concerns supplied');
  assertRule(recheck, ['re-check', 'resolved'], 'a repeat challenge only re-checks the earlier must-fix concerns');
  assertRule(recheck, ['advisory', 'round', /\b(never|not)\b/i], 'advisory observations never justify another round');
  assertRule(recheck, ['REJECT', 'all axes'], 'after a REJECT, the replacement plan gets a full review');
  assertRule(section(challengerPrompt, '## Predecessor Cycle Context'), ['round ≥ 2', 'corrective plan', 'all axes'],
    'a corrective plan after a failed verification is a first review, not a re-check');
  assert.match(challengeLoop, /`\{prior_challenge_concerns\}`/);
  assertRule(redGate, ['setup repair', '`warnings`'], 'each test-setup repair is noted in the fix log warnings');
  assertRule(redGate, ['setup repair', 'fresh hashes', 'stale-intent'], 'a repaired test intent is re-hashed and re-checked before it is written');
  assertRule(recheck, ['earlier verdict', 'alternative'], 'the re-check is given the earlier verdict instead of inferring it');
  // Issue #26 owner decisions, 2026-11-18.
  assertRule(reference('fix-log-contract.md'), ['reproduction test', 'not generated verification', '`generated_verification.present`'],
    'a failing reproduction test is not generated verification');
  assertRule(reference('verifier-dispatch.md'), ['test-backed', 'one non-test file', 'APPROVE', '`content_sha`', '"prevention"', 'Hard approval rule'],
    'a one-file test-backed fix with an approved plan may use a same-agent after-fix check');
  const gates = reference('apply-policy-and-gates.md');
  assertRule(gates, ['second `aivv:investigator`', 'Disagree only by naming', 'evidence', 'agree'],
    'the second-opinion investigator disagrees only with a named alternative and evidence');
  assertRule(gates, ['without both', 'does not stop the run'], 'an unsupported disagreement does not stop the run');
  assertRule(gates, ['`authors_new_verification_code`', 'reproduction test', 'never matches'],
    'a reproduction test does not demote confidence as new verification code');
  assert.match(challengerPrompt, /setup error/, 'the challenger must check the test fails for the right reason');
  const pluginRoot = path.join(REPO_ROOT, 'plugin');
  const pluginText = readdirSync(pluginRoot, { recursive: true })
    .filter((file) => /\.(md|json|mjs|toml)$/.test(file))
    .map((file) => [file, readFileSync(path.join(pluginRoot, file), 'utf8')]);
  assert.deepEqual(pluginText.filter(([, text]) => /Step 4\.6/.test(text)).map(([file]) => file), [],
    'nothing may point at the removed Step 4.6');
  assert.deepEqual(pluginText.filter(([file, text]) => file.endsWith('.md') && /max_rework_retries`?\s*[:=]\s*`?\d/.test(text))
    .map(([file]) => file), [], 'no instruction may hard-code the retry limit; it is the resolved setting');

  // The references must give one answer on when the investigator or the verifier may be skipped.
  assertRule(reference('investigation-dispatch.md'), ['fast-path.md', 'only', 'skip', 'investigator'],
    'the fast path is the only investigator skip route');
  assertRule(reference('triage.md'), ['`skip-permitted`', 'fast-path.md', 'investigator'],
    'triage permits skipping the investigator only through the fast path');
  assertRule(reference('fast-path.md'), ['verifier', 'verifier-dispatch.md', 'only'],
    'the fast path may not carry its own verifier exemption');

  assertRule(challengeLoop, ['uncertainty', 'investigation', 'retry', /\b(does not|never)\b/i],
    'uncertainty-only challenger output neither re-investigates nor consumes a retry');
  assertRule(challengeLoop, ['max_rework_retries', '`beyond_limit_reason`', 'justified', /do not re-?investigate/i, 'unresolved'],
    'past the retry limit, continue only with a recorded reason; otherwise report unresolved');
  assertRule(challengeLoop, ['`max_rework_retries`', 'setting', /default\W{0,3}3\b/], 'the retry limit is a setting with default 3');
  assertRule(redGate, ['setup repair', 'rework', 'fix plan', 'write intents', 'production code'],
    'a test-setup repair is free only while nothing else moves');

  const reviewId = '2026-11-07T12-01-00-a002';
  const reviewRelative = `review-${reviewId}.json`;
  const legacyReview = {
    schema_version: 2,
    id: reviewId,
    command: 'aivv',
    status: 'completed',
    invoked_at: '2026-11-07T12:01:00Z',
    target_project: TARGET,
    findings: [{ ref: 'F001', summary: 'Legacy finding without modern evidence fields.' }],
  };
  // Seed historical data that predates the strict producer. The same storage
  // read and backfill validator still exercise it through the fixture context.
  writeFileSync(path.join(context.state_dir, reviewRelative), `${JSON.stringify(legacyReview)}\n`, { flag: 'wx', mode: 0o600 });
  const reviewPlanLog = {
    ...baseLog(),
    id: '2026-11-07T12-03-00-a004',
    source: 'review_id',
    source_review_id: reviewId,
    source_review_relative_path: reviewRelative,
    authorized_scope: { ...scope(), source: 'review_id' },
  };
  // The same sequence through the command an agent runs: the plan at Step 4.4, then
  // the early test path and the red run at Step 4.4.5.
  const cliLog = { ...reviewPlanLog, storage_context: baseline.storage_context };
  const receipt = (log) => ({ id: log.id, relative: `fix-${log.id}.json` });
  assert.deepEqual(publishFixLog(cliLog), receipt(cliLog), 'a review-sourced run can persist its plan before the first change');
  const cliRed = structuredClone(cliLog);
  cliRed.files_created = ['src/change.test.js'];
  cliRed.decision_ledger = [{ finding_id: 'F001', red_run: { status: 'failed-right-reason', test_intent_id: 'WI-1' } }];
  assert.deepEqual(publishFixLog(cliRed), receipt(cliRed),
    'a review-sourced run can record its early test write and red run before any fix change');
  assert.deepEqual(publishFixLog({ ...cliRed, lifecycle_context: { selector_type: 'issue', selector: 'ISS-1', record_kind: 'issue', record_id: 'ISS-1', record_path: 'issues/x.json', source_mode: 'review-sourced' } }), {
    code: 'STORAGE_FIX_LOG_INVALID', reason: 'fix-log-lifecycle-context-mutated',
    detail: '$.lifecycle_context: must stay as it was in the first save',
  }, 'identity fields must be in the first write; adding them later is rejected');
  // A later decision on a stored completed log, through the command an agent runs.
  const storedFinished = { ...finishedLog(), id: '2026-11-07T12-05-00-a005', storage_context: cliLog.storage_context };
  assert.equal(publishFixLog(storedFinished).reason, 'fix-log-initial-baseline-invalid', 'the first save of a run is its plan');
  const { completed_at: _, ...storedGoing } = { ...storedFinished, status: 'in-progress' };
  for (const log of [storedGoing, storedFinished]) assert.deepEqual(publishFixLog(log), receipt(log));
  const storedLater = { ...structuredClone(later), id: storedFinished.id, storage_context: cliLog.storage_context };
  assert.deepEqual(publishFixLog(storedLater), receipt(storedLater), 'a completed log accepts a later decision on its deferred finding');
  assert.equal(publishFixLog({ ...storedLater, status: 'in-progress' }).reason, 'fix-log-later-decision-invalid',
    'a completed log cannot be reopened');

  const readReview = { read: (relative) => JSON.parse(readFileSync(path.join(context.state_dir, relative), 'utf8')) };
  assert.equal(validateFixLogNewWrite({ ...reviewPlanLog, status: 'completed' }, readReview).reason,
    'fix-log-findings-addressed-invalid',
    'a completed review-sourced log still has to join findings to changes');
  assert.equal(validateFixLogNewWrite({ ...reviewPlanLog, findings_addressed: ['F001'] }, readReview).reason,
    'fix-log-changes-summary-invalid',
    'a finding cannot be recorded as addressed without a change');
  const linkedFix = {
    id: '2026-11-07T12-02-00-a003',
    source: 'review_id',
    source_review_id: reviewId,
    source_review_relative_path: reviewRelative,
  };
  writeFileSync(path.join(context.state_dir, `fix-${linkedFix.id}.json`), JSON.stringify(linkedFix), { flag: 'wx', mode: 0o600 });
  assert.deepEqual(publish('backfill-review', { ...legacyReview, fix_invocation_id: linkedFix.id }, ['--relative', reviewRelative]),
    { id: reviewId, relative: reviewRelative },
    'backfill may link an unchanged legacy review without new-write finding fields');
} finally {
  for (const [name, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  rmSync(TEMP_ROOT, { recursive: true, force: true });
}

process.stdout.write('AIVV fix scope: persisted scope, path boundaries, symlink checks, shared retries, and legacy backfill passed\n');
