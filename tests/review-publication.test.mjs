import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { makeCheckout } from './support/checkout-fixture.mjs';

const helper = fileURLToPath(new URL('../plugin/tools/storage-paths.mjs', import.meta.url));
const stager = fileURLToPath(new URL('../plugin/tools/stage-native-solo-review.mjs', import.meta.url));
const refUrl = new URL('../plugin/skills/aivv/references/', import.meta.url);

function fixture(t, { gitRepo = false, nested = false } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "aivv publish's-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const repo = path.join(root, 'checkout');
  const target = nested ? path.join(repo, 'bound') : repo;
  makeCheckout(target);
  const env = { ...process.env, HOME: home, LOCALAPPDATA: path.join(home, 'local'),
    XDG_STATE_HOME: path.join(home, 'state'), XDG_CACHE_HOME: path.join(home, 'cache') };
  const git = (...args) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', env });
  if (gitRepo) assert.equal(git('init', '--quiet').status, 0);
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
  const scratch = name => path.join(root, name);
  const solo = (...args) => spawnSync(process.execPath, [stager, ...args], { encoding: 'utf8', env });
  const shell = (block, vars) => spawnSync('/bin/bash', ['-c', block], { encoding: 'utf8',
    env: { ...env, ...vars, PATH: `${path.dirname(process.execPath)}${path.delimiter}${env.PATH}` } });
  return { context, contextFile, cli, ok, run, runWithCleanupFault, stage, storePath, seed, scratch, git, solo, shell, source, env, repo };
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
    schema_version: 2, id, command: 'aivv', status: 'completed', invoked_at: '2026-11-05T20:45:00Z', completed_at: '2026-11-05T20:45:01Z',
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

const cleanMessage = '```jsonl\n{"clean":true,"checked":["src/fixture.js"],"not_checked":[]}\n```';

function nativeSolo(f) {
  const { id, invoked_at, review_scope, capability_degradations } = review(f.context);
  const intent = { id, invoked_at, review_scope, capability_degradations };
  const { scope_confirmation: confirmation } = review_scope;
  delete confirmation.resolved_method.display;
  confirmation.resolved_method.reviewers[0].label = 'solo';
  confirmation.resolved_method.reviewers[0].dispatch_path = 'native';
  const { ref, description, fingerprint, agreement, ...fields } = review(f.context, 1, 2).findings[0];
  const row = { ...fields, id: ref, summary: `${description} É`, file: './src/fixture.js', confidence: 'HIGH', category: 'code-bug' };
  const completion = {};
  const write = (name, value) => {
    fs.writeFileSync(f.scratch(name), typeof value === 'string' ? value : JSON.stringify(value));
    return f.scratch(name);
  };
  const prepared = f.scratch('prepared.json');
  let preparedSha;
  const message = (...rows) => `The scoped review is complete.\n\n## Findings (machine-readable)\n\n\`\`\`jsonl\n${rows.join('\n')}\n\`\`\`\n`;
  return { id, intent, row, completion, message, prepared, write,
    prepare: () => {
      const result = f.solo('prepare', f.contextFile, write('intent.json', intent), prepared);
      if (result.status === 0) preparedSha = JSON.parse(result.stdout).prepared_sha256;
      return result;
    },
    parse: (raw, context = f.contextFile, sha = preparedSha) => f.solo('parse', context, prepared, sha, write('message.txt', raw)),
    stage: (raw, context = f.contextFile) => f.solo('stage', context, prepared, preparedSha, write('message.txt', raw),
      ...(Object.keys(completion).length ? [write('completion.json', completion)] : []), f.source) };
}

test('prepared native dispatch and raw AGY message publish with exact readback', async t => {
  for (const clean of [false, true]) await t.test(clean ? 'explicit clean' : 'modern finding', t => {
    const f = fixture(t, { gitRepo: true });
    const n = nativeSolo(f);
    const { announcement, dispatch_suffix } = f.ok(n.prepare());
    const { header } = JSON.parse(fs.readFileSync(n.prepared, 'utf8'));
    assert.equal(header.status, 'in-progress');
    for (const field of ['findings', 'trust_summary', 'completed_at', 'decision_checkpoint', 'reviewer_roster']) {
      assert.equal(Object.hasOwn(header, field), false, field);
    }
    assert.equal(announcement.method, header.review_scope.scope_confirmation.resolved_method.display);
    assert.match(announcement.method, /1 reviewer; mode cold_single_review;.*solo\/code via native.*model=inherited\/unreported/);
    assert.equal(header.review_scope.scope_confirmation.proposal_id, `${n.id}:scope:1`);
    for (const target of [header.target_project, header.review_scope.target_project, header.review_scope.state_target]) {
      assert.equal(target, f.context.target);
    }
    for (const relative of ['.aivv/prompts/reviewer-role.md', '.aivv/schemas/finding.json', '.aivv/lenses/code.md',
      'skills/methodology/references/general-review-checklist.md']) {
      const absolute = fileURLToPath(new URL(`../plugin/${relative}`, import.meta.url));
      assert.ok(dispatch_suffix.includes(absolute), relative);
      assert.ok(fs.statSync(absolute).isFile());
    }
    assert.match(dispatch_suffix, /send_message[\s\S]*"clean":true/);
    assert.match(dispatch_suffix, /"evidence":\[\{"kind":"internal-repo"/);
    const example = dispatch_suffix.match(/```jsonl\n(\{[^\n]+\})\n```/)[1];
    assert.equal(f.ok(n.parse(n.message(example))).findings[0].severity, 'MAJOR');
    if (!clean) rejected(n.parse(n.message(JSON.stringify({ ...n.row, evidence: 'wrong shape' }))), /REVIEWER_OUTPUT.*evidence/);
    const raw = clean ? cleanMessage : n.message(JSON.stringify(n.row));
    const parsed = f.ok(n.parse(raw));
    const { findings, prose } = parsed;
    assert.equal(findings.length, clean ? 0 : 1);
    assert.equal(prose, clean ? '' : 'The scoped review is complete.');
    assert.equal(fs.existsSync(f.source), false, 'parse does not create a candidate');
    assert.deepEqual(f.ok(n.stage(raw)), parsed, 'staging returns the result to show');
    const receipt = f.ok(f.run('publish-review'));
    assert.deepEqual(receipt, { id: n.id, relative: reviewName(n.id) });
    const readback = f.cli('read', '--context', f.contextFile, '--area', 'state', '--relative', receipt.relative);
    const saved = f.ok(readback);
    assert.equal(readback.stdout, fs.readFileSync(f.source, 'utf8'));
    assert.deepEqual(saved.findings, findings);
    assert.deepEqual(saved.review_scope, header.review_scope);
    assert.deepEqual(saved.trust_summary, {
      review_mode: 'cold_single_review', reviewers: { count: 1, labels: ['solo'] }, lenses: { applied: ['code'], detected: [] },
      agreement: clean ? 'clean' : 'single', filtering: { hidden_count: 0, forced_show_count: 0 },
      evidence_posture: clean ? ['Checked: src/fixture.js'] : [], capability_degradations: [],
    });
    assert.ok(Math.abs(new Date(saved.completed_at) - Date.now()) < 60_000, saved.completed_at);
    assert.deepEqual(saved.decision_checkpoint,
      { required: false, interactive: false, reason_codes: [], recorded_at: saved.completed_at });
    assert.deepEqual(saved.reviewer_roster[0].finding_refs, findings.map(({ ref }) => ref));
    if (clean) return;
    const git = spawnSync('git', ['hash-object', '--stdin', '--no-filters'], {
      input: `src/fixture.js:${n.row.summary.toLowerCase()}\n`, encoding: 'utf8',
    });
    assert.equal(git.status, 0, git.stderr);
    assert.equal(findings[0].fingerprint, git.stdout.trim());
    assert.deepEqual(findings[0].evidence, n.row.evidence);
  });
});

test('native solo uses the confirmed Codex subagent label and dispatch path', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  const method = n.intent.review_scope.scope_confirmation.resolved_method;
  method.reviewers[0].label = 'reviewer-1';
  method.reviewers[0].dispatch_path = 'subagent';
  const prepared = f.ok(n.prepare());
  assert.match(prepared.announcement.method, /reviewer-1\/code via subagent/);
  f.ok(n.stage(cleanMessage));
  assert.equal(f.ok(f.run('publish-review')).id, n.id);
  assert.equal(JSON.parse(fs.readFileSync(f.source)).reviewer_roster[0].label, 'reviewer-1');
});

test('only owned raw result fields are reviewer-correctable; invalid inputs never stage', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  const row = JSON.stringify(n.row);
  for (const [raw, field] of [
    ['Looks clean.', 'sidecar'], [n.message(''), 'sidecar'], [n.message(row) + n.message(row), 'sidecar'],
    [n.message('(no findings)', row), 'sidecar'],
    [n.message('{bad JSON}'), 'sidecar'], [n.message(row, row), 'id'],
    [n.message(row.replace('"severity":"MAJOR"', '"severity":"high","severity":"MAJOR"')), 'severity'],
    ...Object.entries({ id: 'F-001', severity: 'high', evidence: 'unstructured', line: 0,
      file: '../different-checkout/file.js', confidence: 'certain' })
      .map(([key, value]) => [n.message(JSON.stringify({ ...n.row, [key]: value })), key]),
    [n.message(JSON.stringify({ ...n.row, impact: undefined })), 'impact'],
  ]) {
    rejected(n.stage(raw), new RegExp(`REVIEWER_OUTPUT.*\\b${field}\\b`));
    assert.equal(fs.existsSync(f.source), false);
  }
  const raw = n.message(row);
  const original = JSON.parse(fs.readFileSync(n.prepared, 'utf8'));
  for (const corrupt of [
    h => { h.review_scope.final_scope = 'new scope'; },
    h => { h.review_scope.scope_confirmation.resolved_method.display = 'new method'; },
    h => { h.review_scope.state_target = f.scratch('somewhere'); },
  ]) {
    const changed = structuredClone(original);
    corrupt(changed.header);
    changed.header_sha256 = createHash('sha256').update(JSON.stringify(changed.header)).digest('hex');
    n.write('prepared.json', changed);
    rejected(n.stage('also malformed'), /PARENT_INPUT/);
  }
  n.write('prepared.json', original);
  const swapped = n.write('other-context.json', fs.readFileSync(f.contextFile, 'utf8'));
  rejected(n.stage(raw, swapped), /PARENT_INPUT.*context/);
  const contextBytes = fs.readFileSync(f.contextFile, 'utf8');
  fs.writeFileSync(f.contextFile, `${contextBytes}\n`);
  rejected(n.stage(raw), /PARENT_INPUT.*context/);
  fs.writeFileSync(f.contextFile, contextBytes);
  n.completion.workspace_sha_end = 'claimed by parent';
  rejected(n.stage(raw), /PARENT_INPUT.*workspace_sha_end/);
  delete n.completion.workspace_sha_end;
  n.completion.review_scope = { final_scope: 'different scope' };
  rejected(n.stage(raw), /PARENT_INPUT.*review_scope/);
  delete n.completion.review_scope;
  n.completion.review_prompt_profile = { lens: 'ux' };
  rejected(n.stage(raw), /PARENT_INPUT.*review_prompt_profile\.lens/);
  delete n.completion.review_prompt_profile;
  n.completion.message_sha256 = f.ok(n.parse(raw)).message_sha256;
  rejected(n.stage(`Changed prose.\n\n${raw}`), /PARENT_INPUT.*match the parsed reviewer message/);
  n.completion.trust_summary = { agreement: 'clean' };
  rejected(n.stage(raw), /PARENT_INPUT.*trust_summary/);
  assert.equal(fs.existsSync(f.source), false);
  rejected(f.run('publish-review'), /ENOENT|NOT_FOUND/);
  assert.equal(fs.existsSync(f.storePath(reviewName(n.id))), false);
});

test('native clean result accepts only the clean block, regardless of how prose describes findings', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  for (const raw of [
    `~~~~markdown\n${cleanMessage}\n~~~~`,
    cleanMessage.split('\n').map(line => `> ${line}`).join('\n'),
    ...['    ', '\t'].map(indent => `\n${cleanMessage.split('\n').map(line => indent + line).join('\n')}`),
    cleanMessage.replace(/\n```$/, '\n    ```'),
    n.message('(no findings)'),
    `${cleanMessage}\n\nA prose problem after the block.`,
    ...['### MAJOR — F001: wrong conversion', '- **F001**: wrong conversion',
      'The conversion divides before subtracting and returns an incorrect temperature.',
      'F001 from an earlier review did not reproduce.'].flatMap(prose =>
      [`${prose}\n\n${cleanMessage}`, `${prose}\n\n${n.message('(no findings)')}`]),
  ]) {
    rejected(n.parse(raw), /REVIEWER_OUTPUT.*sidecar/);
    n.completion.message_sha256 = createHash('sha256').update(raw).digest('hex');
    rejected(n.stage(raw), /REVIEWER_OUTPUT.*sidecar/);
  }
  const quotedExamples = '~~~~markdown\n## Findings (machine-readable)\n### F001: example\n```jsonl\nexample\n```\n~~~~\n';
  const findings = f.ok(n.parse(`${quotedExamples}\n${n.message(JSON.stringify(n.row))}`)).findings;
  assert.equal(findings[0].ref, n.row.id, 'nonempty prose and its trailing block still parse');
  assert.deepEqual(f.ok(n.parse(`## Findings (machine-readable)\n\n${cleanMessage}`)).findings, []);
  const padded = ` \n\t\r\n${cleanMessage.replaceAll('\n', '\r\n')} \t\n\t \n`;
  const parsed = f.ok(n.parse(padded));
  assert.deepEqual(parsed.findings, []);
  n.completion.message_sha256 = parsed.message_sha256;
  f.ok(n.stage(padded));
  fs.unlinkSync(f.source);
  rejected(f.run('publish-review'), /ENOENT|NOT_FOUND/);
  assert.equal(fs.existsSync(f.storePath(reviewName(n.id))), false);
});

test('every problem in an answer is reported at once, with the finding, the field and what is needed', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  const { evidence, verification_path, ...short } = n.row;
  const result = n.parse(n.message(
    JSON.stringify({ ...n.row, severity: 'high', impact: 'Bad.', evidence: [{ kind: 'code', ref: '' }] }),
    JSON.stringify({ ...short, id: 'F002', line: 0, scope_ref: { kind: 'project', ref: 'all' } }),
    JSON.stringify({ ...n.row, id: 'three', severity: 'POLISH' }),
    '{"id":"F004",',
  ));
  rejected(result, /REVIEWER_OUTPUT/);
  const problems = result.stderr.trim().replace(/^Native solo REVIEWER_OUTPUT: /, '').split('\n');
  for (const expected of [
    /^F001 severity: .*CRITICAL, MAJOR, MINOR, POLISH.*"high"/,
    /^F001 impact: .*at least 12 characters.*has 4/,
    /^F001 evidence\[0\]\.kind: .*internal-repo/,
    /^F001 evidence\[0\]\.ref: /,
    /^F002 evidence: missing/,
    /^F002 verification_path: missing.*at least 8 characters/,
    /^F002 line: .*1 or more/,
    /^F002 file\/scope_ref: /,
    /^finding 3 id: .*F001/,
    /^finding 3 effort: missing.*trivial, moderate, invasive/,
    /^sidecar: finding 4 is not valid JSON/,
  ]) assert.equal(problems.filter(problem => expected.test(problem)).length, 1, `${expected} in\n${result.stderr}`);
  assert.equal(problems.length, 11, result.stderr);
});

test('formatting that hides nothing does not cost a finished review', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  const row = JSON.stringify(n.row);
  const { findings } = f.ok(n.parse(n.message(row)));
  const heading = '## Findings (machine-readable)';
  for (const [name, raw, closing = ''] of [
    ['json fence', `Review.\n\n${heading}\n\n\`\`\`json\n${row}\n\`\`\``],
    ['no blank line after the heading', `Review.\n\n${heading}\n\`\`\`jsonl\n${row}\n\`\`\``],
    ['blank lines in the block', `Review.\n\n${heading}\n\n\n\`\`\`jsonl\n\n${row}\n\n\`\`\``],
    ['indented JSON in a list', `Review.\n\n${heading}\n\n\`\`\`json\n${JSON.stringify([n.row], null, 2)}\n\`\`\``],
    ['no heading', `Review.\n\n\`\`\`jsonl\n${row}\n\`\`\``],
    ['no fence', `Review.\n\n${heading}\n\n${row}`],
    ['closing sentence', `Review.\n\n${heading}\n\n\`\`\`jsonl\n${row}\n\`\`\`\n\nHappy to look again.`, 'Happy to look again.'],
    ['nulls and known labels', `Review.\n\n${heading}\n\n\`\`\`jsonl\n${JSON.stringify({ ...n.row, scope_ref: null, rule_id: null, reviewer: 'reviewer', lens: 'sec' })}\n\`\`\``],
  ]) {
    const parsed = f.ok(n.parse(raw));
    assert.deepEqual(parsed.findings, findings, name);
    assert.equal(parsed.prose, closing ? `Review.\n\n${closing}` : 'Review.', name);
  }
  const extra = f.ok(n.parse(n.message(JSON.stringify({ ...n.row, title: 'Not a field' }))));
  assert.deepEqual(extra.findings, findings);
  assert.ok(extra.notes.some(note => /^F001: .*title/.test(note)), extra.notes.join());
});

test('a clean answer says what was checked and what was not, and leaving that out is reported', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  const block = value => `\`\`\`jsonl\n${JSON.stringify(value)}\n\`\`\``;
  const answer = { clean: true, summary: 'The conversion is right.', checked: ['temperature.js'], not_checked: ['negative kelvin'] };
  const parsed = f.ok(n.parse(block(answer)));
  assert.deepEqual(parsed.findings, []);
  assert.deepEqual(parsed.clean, { summary: 'The conversion is right.', checked: ['temperature.js'], not_checked: ['negative kelvin'] });
  assert.deepEqual(parsed.notes, []);
  assert.equal(f.ok(n.parse(block({ ...answer, not_checked: [] }))).notes.length, 0, 'nothing left unchecked is an answer');
  for (const raw of ['```jsonl\n(no findings)\n```', block({ clean: true }), block({ clean: true, checked: [] })]) {
    const { notes } = f.ok(n.parse(raw));
    assert.equal(notes.length, 1, raw);
    assert.match(notes[0], /did not say what it checked/);
  }
  assert.match(f.ok(n.parse(block({ clean: true, checked: ['temperature.js'] }))).notes[0], /did not say what it could not check/);
  rejected(n.parse(`The rounding is wrong.\n\n${block(answer)}`), /REVIEWER_OUTPUT.*sidecar.*other text/);
  rejected(n.parse(`\`\`\`jsonl\n${JSON.stringify(answer)}\n${JSON.stringify(n.row)}\n\`\`\``), /REVIEWER_OUTPUT.*sidecar/);
  rejected(n.parse(block({ ...answer, checked: 'temperature.js' })), /REVIEWER_OUTPUT.*checked/);
});

test('what was not checked and what does not match is saved with the review', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  f.ok(n.stage('```json\n{"clean":true,"checked":["the conversion"],"not_checked":["live traffic"]}\n```'));
  const clean = JSON.parse(fs.readFileSync(f.source, 'utf8'));
  assert.deepEqual(clean.trust_summary.evidence_posture, ['Checked: the conversion', 'Not checked: live traffic']);
  assert.deepEqual([clean.warnings, clean.assurance_plan], [undefined, undefined]);
  fs.unlinkSync(f.source);
  n.completion.warnings = ['The host reported no model.'];
  const { notes } = f.ok(n.stage(n.message(JSON.stringify({ ...n.row, file: 'gone.js' }),
    JSON.stringify({ ...n.row, id: 'F002', severity: 'CRITICAL', file: 'gone.js' }))));
  const saved = JSON.parse(fs.readFileSync(f.source, 'utf8'));
  assert.equal(notes.length, 2);
  assert.deepEqual(saved.warnings, ['The host reported no model.', ...notes]);
  assert.deepEqual(saved.assurance_plan, { scope: 'Inspect the fixture source for correctness.', criticality: 'high',
    required_evidence: [{ id: 'E001', kind: 'verifier-result', required: true, applies_to_finding_refs: ['F001', 'F002'] }],
    acceptance_criteria: [{ id: 'C001', statement: 'Add an invalid-input case.', applies_to_finding_refs: ['F001'] },
      { id: 'C002', statement: 'Add an invalid-input case.', applies_to_finding_refs: ['F002'] }] });
  f.ok(f.run('publish-review'));
});

test('a quote or line that does not match the project is a note on the finding, not a refusal', t => {
  const f = fixture(t, { gitRepo: true });
  const file = path.join(f.context.target, 'temperature.js');
  fs.writeFileSync(file, 'export function toC(f) {\n  return f - 32 / 1.8;\n}\n');
  assert.equal(f.git('add', '--', 'temperature.js').status, 0);
  assert.equal(f.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'c').status, 0);
  fs.writeFileSync(file, 'export function toC(f) {\n  return (f - 32) / 1.8;\n}\n');
  const n = nativeSolo(f);
  f.ok(n.prepare());
  const notes = ({ line, ref = 'temperature.js:2', excerpt, kind = 'internal-repo', name = 'temperature.js' }) => {
    const parsed = f.ok(n.parse(n.message(JSON.stringify({ ...n.row, file: name, line, evidence: [{ kind, ref, excerpt }] }))));
    assert.equal(parsed.findings.length, 1);
    return parsed.notes;
  };
  for (const [name, evidence] of Object.entries({
    exact: { line: 2, excerpt: 'return (f - 32) / 1.8;' },
    'other spacing': { line: 3, excerpt: 'export function toC(f) { return (f - 32)' },
    'shortened with dots': { line: 1, excerpt: 'export function … / 1.8;' },
    'from a diff': { line: 2, excerpt: '+  return (f - 32) / 1.8;' },
    'removed line': { line: 2, excerpt: 'return f - 32 / 1.8;' },
    'not a quote from the project': { line: 2, kind: 'command', ref: 'npm test', excerpt: '1 failing' },
    'ref is not a file': { line: 2, ref: 'the conversion', excerpt: '(f - 32) / 1.8' },
  })) assert.deepEqual(notes(evidence), [], name);
  assert.match(notes({ line: 2, excerpt: 'return f * 1.8 + 32;' }).join('|'), /^F001: the quote "return f \* 1\.8 \+ 32;" is not in temperature\.js$/);
  assert.match(notes({ line: 40, excerpt: 'return (f - 32)' }).join('|'), /^F001: line 40 is past the end of temperature\.js, which has 3 lines$/);
  assert.match(notes({ name: 'gone.js', ref: 'gone.js', excerpt: 'x' }).join('|'), /^F001: gone\.js is not a file in this project$/);
  fs.unlinkSync(file);
  assert.deepEqual(notes({ line: 2, excerpt: 'return f - 32 / 1.8;' }), [], 'a deleted file still has its earlier version');
});

test('native parse and stage reject a coherently replaced scope and the wrong cached context', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  f.ok(n.prepare());
  const raw = cleanMessage;
  rejected(n.parse(raw, f.contextFile, ''), /PARENT_INPUT.*prepared/);
  const prepared = fs.readFileSync(n.prepared, 'utf8');
  const replacement = JSON.parse(prepared);
  const scope = replacement.header.review_scope;
  scope.final_scope = scope.scope_confirmation.proposed_scope = scope.scope_confirmation.confirmed_scope = 'Review a different subject.';
  replacement.header_sha256 = createHash('sha256').update(JSON.stringify(replacement.header)).digest('hex');
  n.write('prepared.json', replacement);
  rejected(n.parse(raw), /PARENT_INPUT.*prepared/);
  rejected(n.stage(raw), /PARENT_INPUT.*prepared/);
  n.write('prepared.json', prepared);
  const otherContext = n.write('other-context.json', fs.readFileSync(f.contextFile, 'utf8'));
  rejected(n.parse(raw, otherContext), /PARENT_INPUT.*context/);
  rejected(n.stage(raw, otherContext), /PARENT_INPUT.*context/);
  assert.equal(fs.existsSync(f.source), false);
});

const drift = (changed_files, other_changed_files = [], warning = 'workspace_drift_detected_in_scope') =>
  ({ status: 'drift', changed_files, other_changed_files, warning });

test('a file of an unborn repository that changes during the review is named and the review is kept', t => {
  const f = fixture(t, { gitRepo: true });
  const file = path.join(f.context.target, 'temperature.js');
  fs.writeFileSync(file, 'const temperature = 1;\n');
  assert.equal(f.git('add', '--', 'temperature.js').status, 0);
  const n = nativeSolo(f);
  const raw = cleanMessage;
  assert.equal(f.ok(n.prepare()).workspace_guard.kind, 'git');
  fs.writeFileSync(file, 'const temperature = 2;\n');
  assert.deepEqual(f.ok(n.parse(raw)).workspace_guard, drift(['temperature.js']));
  assert.equal(f.git('add', '--', 'temperature.js').status, 0);
  assert.deepEqual(f.ok(n.parse(raw)).workspace_guard, drift(['temperature.js']), 'staging the change does not hide it');
  fs.writeFileSync(file, 'const temperature = 1;\n');
  assert.equal(f.git('add', '--', 'temperature.js').status, 0);
  assert.deepEqual(f.ok(n.stage(raw)).workspace_guard, { status: 'unchanged' });
  const saved = JSON.parse(fs.readFileSync(f.source, 'utf8'));
  assert.match(saved.workspace_sha_start, /^[a-f0-9]{64}$/);
  assert.equal(saved.workspace_sha_start, saved.workspace_sha_end);
});

test('native non-Git scope checks explicit files or records a visible degradation', async t => {
  for (const scoped of [true, false]) await t.test(scoped ? 'explicit files' : 'unavailable', t => {
    const f = fixture(t);
    const n = nativeSolo(f);
    const file = path.join(f.context.target, 'temperature.js');
    fs.writeFileSync(file, 'first');
    if (scoped) n.intent.review_scope.included_files = ['temperature.js'];
    const raw = cleanMessage;
    const result = f.ok(n.prepare());
    assert.equal(result.workspace_guard.kind, scoped ? 'scoped-files' : 'unavailable');
    const parsed = f.ok(n.parse(raw));
    assert.equal(parsed.workspace_guard.status, scoped ? 'unchanged' : 'unverified');
    n.completion.message_sha256 = parsed.message_sha256;
    if (scoped) {
      fs.writeFileSync(file, 'changed');
      assert.deepEqual(f.ok(n.parse(raw)).workspace_guard, drift(['temperature.js']));
      fs.writeFileSync(file, 'first');
    }
    assert.equal(n.stage(raw).status, 0);
    const saved = JSON.parse(fs.readFileSync(f.source, 'utf8'));
    if (scoped) {
      assert.match(saved.workspace_sha_start, /^[a-f0-9]{64}$/);
      assert.equal(saved.workspace_sha_start, saved.workspace_sha_end);
      assert.match(saved.trust_summary.capability_degradations.join(' '), /WORKSPACE_DRIFT_SCOPED/);
    } else {
      assert.equal(Object.hasOwn(saved, 'workspace_sha_start'), false);
      assert.equal(Object.hasOwn(saved, 'workspace_sha_end'), false);
      assert.match(result.workspace_guard.reason, /non-Git/);
      for (const audit of [saved, saved.trust_summary]) {
        assert.match(audit.capability_degradations.join(' '), /WORKSPACE_DRIFT_UNVERIFIED/);
      }
    }
  });
});

test('native drift policy uses the bound subtree, not the enclosing HEAD', async t => {
  for (const policy of ['warn', 'investigate', 'void']) await t.test(policy, t => {
    const f = fixture(t, { gitRepo: true, nested: true });
    const n = nativeSolo(f);
    n.intent.workspace_drift_policy = policy;
    n.intent.review_scope.included_files = ['src/in[scope].js'];
    const reviewed = 'bound/src/in[scope].js';
    const other = 'bound/src/inx.js';
    const put = (file, value) => fs.writeFileSync(path.join(f.repo, file), value);
    fs.mkdirSync(path.join(f.repo, 'bound/src'), { recursive: true });
    for (const file of ['sibling.js', reviewed, other]) put(file, 'original\n');
    const commit = (...files) => {
      const added = f.git('add', '--', ...files);
      assert.equal(added.status, 0, added.stderr);
      const result = f.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        'commit', '--quiet', '-m', 'fixture commit');
      assert.equal(result.status, 0, result.stderr);
    };
    commit('sibling.js', reviewed, other);
    assert.equal(f.context.target, path.join(f.repo, 'bound'));
    f.ok(n.prepare());
    put('sibling.js', 'sibling change\n');
    commit('sibling.js');
    const baseline = f.ok(n.parse(cleanMessage));
    assert.equal(baseline.workspace_guard.status, 'unchanged');
    n.completion.message_sha256 = baseline.message_sha256;
    const checkDrift = (files, others, warning) => {
      if (policy === 'void') return rejected(n.parse(cleanMessage), /WORKSPACE_DRIFT_VOIDED_REVIEW/);
      assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard,
        drift(files, others, policy === 'warn' ? 'workspace_drift_detected_warn_mode' : warning));
    };
    put(other, 'other change\n');
    put('bound/new.js', 'new file\n');
    checkDrift([], ['new.js', 'src/inx.js'], 'workspace_drift_detected_out_of_scope');
    put(reviewed, 'reviewed change\n');
    checkDrift(['src/in[scope].js'], ['new.js', 'src/inx.js'], 'workspace_drift_detected_in_scope'); // not committed
    commit(reviewed, other);
    checkDrift(['src/in[scope].js'], ['new.js', 'src/inx.js'], 'workspace_drift_detected_in_scope'); // committed
    if (policy === 'void') {
      rejected(n.stage(cleanMessage), /WORKSPACE_DRIFT_VOIDED_REVIEW/);
      assert.equal(fs.existsSync(f.source), false);
      return;
    }
    const warning = policy === 'warn' ? 'workspace_drift_detected_warn_mode' : 'workspace_drift_detected_in_scope';
    assert.equal(f.ok(n.stage(cleanMessage)).workspace_guard.warning, warning);
    const receipt = f.ok(f.run('publish-review'));
    const saved = f.ok(f.cli('read', '--context', f.contextFile, '--area', 'state', '--relative', receipt.relative));
    assert.deepEqual(saved.warnings, [`${warning}: src/in[scope].js`]);
    assert.notEqual(saved.workspace_sha_start, saved.workspace_sha_end);
  });
});

test('a long list of changed files is cut short', t => {
  const f = fixture(t, { gitRepo: true });
  const n = nativeSolo(f);
  f.ok(n.prepare());
  for (let index = 100; index < 125; index += 1) fs.writeFileSync(path.join(f.context.target, `built-${index}.js`), '');
  const { workspace_guard } = f.ok(n.parse(cleanMessage));
  assert.equal(workspace_guard.other_changed_files.length, 21);
  assert.equal(workspace_guard.other_changed_files[0], 'built-100.js');
  assert.equal(workspace_guard.other_changed_files[20], 'and 5 more');
});

test('committing reviewed work during the review is not a change', t => {
  const f = fixture(t, { gitRepo: true });
  const n = nativeSolo(f);
  fs.writeFileSync(path.join(f.context.target, 'temperature.js'), 'finished work\n');
  f.ok(n.prepare());
  assert.equal(f.git('add', '--', 'temperature.js').status, 0);
  assert.equal(f.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '--quiet', '-m', 'fixture commit').status, 0);
  assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard, { status: 'unchanged' });
});

test('a reviewed link is measured by the file it points to, and must stay inside the project', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  const link = path.join(f.context.target, 'alias.js');
  const target = path.join(f.context.target, 'actual.js');
  const external = n.write('external.js', 'before');
  fs.writeFileSync(target, 'before');
  fs.symlinkSync(external, link, 'file');
  n.intent.review_scope.included_files = ['alias.js'];
  rejected(n.prepare(), /PARENT_INPUT.*inside the bound target/);
  fs.unlinkSync(link);
  fs.symlinkSync('actual.js', link, 'file');
  assert.equal(f.ok(n.prepare()).workspace_guard.kind, 'scoped-files');
  assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard, { status: 'unchanged' });
  fs.writeFileSync(target, 'after');
  assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard, drift(['alias.js']));
  fs.writeFileSync(target, 'before');
  fs.unlinkSync(link);
  fs.symlinkSync(external, link, 'file');
  assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard, drift(['alias.js']), 'the same bytes from outside the project');
});

test('native explicit file disappearance is drift under the prepared policy', async t => {
  for (const gitRepo of [false, true]) {
    for (const policy of ['warn', 'investigate', 'void']) await t.test(`${gitRepo ? 'git' : 'scoped-files'} ${policy}`, t => {
      const f = fixture(t, { gitRepo });
      const n = nativeSolo(f);
      const name = 'src/temperature.js';
      const file = path.join(f.context.target, name);
      n.intent.review_scope.included_files = [name];
      n.intent.workspace_drift_policy = policy;
      rejected(n.prepare(), /PARENT_INPUT.*ENOENT/);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, 'initial\n');
      if (gitRepo) assert.equal(f.git('add', '--', name).status, 0);
      f.ok(n.prepare());
      fs.unlinkSync(file);
      fs.rmdirSync(path.dirname(file));
      if (policy === 'void') {
        rejected(n.parse(cleanMessage), /WORKSPACE_DRIFT_VOIDED_REVIEW/);
        rejected(n.stage(cleanMessage), /WORKSPACE_DRIFT_VOIDED_REVIEW/);
        assert.equal(fs.existsSync(f.source), false);
        return;
      }
      const warning = policy === 'warn' ? 'workspace_drift_detected_warn_mode' : 'workspace_drift_detected_in_scope';
      assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard, drift([name], [], warning));
      assert.deepEqual(f.ok(n.stage(cleanMessage)).workspace_guard, drift([name], [], warning));
      const saved = JSON.parse(fs.readFileSync(f.source, 'utf8'));
      assert.deepEqual(saved.warnings, [`${warning}: ${name}`]);
      assert.notEqual(saved.workspace_sha_start, saved.workspace_sha_end);
    });
  }
});

test('a reviewed file that cannot be read again keeps the review and is named', t => {
  const f = fixture(t);
  const n = nativeSolo(f);
  const file = path.join(f.context.target, 'temperature.js');
  fs.writeFileSync(file, 'initial');
  n.intent.review_scope.included_files = ['temperature.js'];
  f.ok(n.prepare());
  const preload = n.write('fs-fault.cjs', `const fs = require('node:fs');
const realpath = fs.realpathSync;
fs.realpathSync = Object.assign((file, ...args) => {
  if (file === ${JSON.stringify(file)}) throw Object.assign(new Error('fixture realpath EACCES'), { code: 'EACCES' });
  return realpath(file, ...args);
}, { native: realpath.native });`);
  f.solo = (...args) => spawnSync(process.execPath, ['--require', preload, stager, ...args], { encoding: 'utf8', env: f.env });
  assert.deepEqual(f.ok(n.parse(cleanMessage)).workspace_guard, drift(['temperature.js']));
});

test('native Git EPERM at prepare degrades explicitly; EPERM after prepare stops', async t => {
  for (const phase of ['prepare-files', 'prepare-unavailable', 'stage']) await t.test(phase, t => {
    const f = fixture(t, { gitRepo: true });
    const preload = f.scratch('git-fault.cjs');
    fs.writeFileSync(preload, `const cp = require('node:child_process');
const spawn = cp.spawnSync;
cp.spawnSync = (file, ...args) => file === 'git'
  ? { status: null, error: Object.assign(new Error('spawnSync git EPERM'), { code: 'EPERM' }) }
  : spawn(file, ...args);
require('node:module').syncBuiltinESMExports();`);
    const realSolo = f.solo;
    const deniedSolo = (...args) => spawnSync(process.execPath, ['--require', preload, stager, ...args],
      { encoding: 'utf8', env: f.env });
    if (phase !== 'stage') f.solo = deniedSolo;
    const n = nativeSolo(f);
    n.intent.workspace_drift_policy = 'warn';
    const file = path.join(f.context.target, 'temperature.js');
    fs.writeFileSync(file, 'initial');
    if (phase !== 'prepare-unavailable') n.intent.review_scope.included_files = ['temperature.js'];
    const { workspace_guard } = f.ok(n.prepare());
    if (phase === 'stage') {
      assert.equal(workspace_guard.kind, 'git');
      f.solo = deniedSolo;
      const failed = n.stage(cleanMessage);
      rejected(failed, /PARENT_INPUT.*spawnSync git EPERM/);
      assert.doesNotMatch(failed.stderr, /WORKSPACE_DRIFT_VOIDED_REVIEW/);
      assert.equal(fs.existsSync(f.source), false);
      return;
    }
    assert.match(workspace_guard.reason, /EPERM/);
    assert.equal(workspace_guard.kind, phase === 'prepare-files' ? 'scoped-files' : 'unavailable');
    const parsed = f.ok(n.parse(cleanMessage));
    n.completion.message_sha256 = parsed.message_sha256;
    f.solo = realSolo; // a later Git recovery is not a comparable baseline
    fs.writeFileSync(file, 'modified');
    assert.equal(f.ok(n.stage(cleanMessage)).workspace_guard.status, phase === 'prepare-files' ? 'drift' : 'unverified');
    const saved = JSON.parse(fs.readFileSync(f.source, 'utf8'));
    assert.match(saved.trust_summary.capability_degradations.join(' '), /EPERM/);
  });
});

test('native storage binding fails closed on real Git exec denial, but consistent denial supports scoped files',
  { skip: process.platform !== 'darwin' }, t => {
    const f = fixture(t, { gitRepo: true });
    const profile = '(version 1) (allow default) (deny process-exec (literal "/usr/bin/git"))';
    const denied = (...args) => spawnSync('/usr/bin/sandbox-exec', ['-p', profile, process.execPath, ...args],
      { encoding: 'utf8', env: { ...f.env, PATH: '/usr/bin:/bin' } });
    const probe = denied('-e', `const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
assert.throws(() => execFileSync('git', ['--version']), { code: 'EPERM' });
assert.equal(spawnSync('git', ['--version']).error?.code, 'EPERM');`);
    if (probe.stderr.includes('sandbox_apply: Operation not permitted')) return t.skip('host does not allow an additional sandbox');
    assert.equal(probe.status, 0, probe.stderr);
    const n = nativeSolo(f);
    n.intent.review_scope.included_files = ['temperature.js'];
    n.intent.workspace_drift_policy = 'warn';
    fs.writeFileSync(path.join(f.context.target, 'temperature.js'), 'initial');
    assert.equal(f.ok(n.prepare()).workspace_guard.kind, 'git');
    const prepared = fs.readFileSync(n.prepared);
    const context = fs.readFileSync(f.contextFile);
    f.solo = (...args) => denied(stager, ...args);
    const reason = /PARENT_INPUT.*STORAGE_IDENTITY_MISMATCH.*cannot verify cached Git-bound storage context.*EPERM/;
    rejected(n.parse(cleanMessage), reason);
    rejected(n.stage(cleanMessage), reason);
    rejected(n.prepare(), reason);
    assert.deepEqual(fs.readFileSync(n.prepared), prepared);
    assert.deepEqual(fs.readFileSync(f.contextFile), context);
    assert.equal(fs.existsSync(f.source), false);
    assert.deepEqual(fs.readdirSync(f.context.state_dir), []);
    // A fresh context obtained with the same denial is not Git-bound.
    const scoped = f.ok(denied(helper, 'ensure', '--target', f.context.target));
    assert.equal(scoped.identity.git_dir, null);
    assert.notEqual(scoped.instance_key, f.context.instance_key);
    fs.writeFileSync(f.contextFile, JSON.stringify(scoped));
    fs.unlinkSync(n.prepared);
    const result = f.ok(n.prepare());
    assert.deepEqual(result.workspace_guard, { kind: 'scoped-files', reason: 'Git spawn unavailable (EPERM)' });
    assert.deepEqual(f.ok(n.stage(cleanMessage)).workspace_guard, { status: 'unchanged' });
    const receipt = f.ok(denied(helper, 'publish-review', '--context', f.contextFile, '--source', f.source));
    assert.equal(receipt.id, n.id);
    assert.deepEqual(fs.readdirSync(f.context.state_dir), []);
  });

test('documented native file-review JSON and shell blocks publish verbatim with exact readback', t => {
  const f = fixture(t);
  const doc = fs.readFileSync(new URL('review-log-schema.md', refUrl), 'utf8');
  const section = doc.split('### Native solo review (Case A)\n')[1].split('### Other review modes')[0];
  const [prepare, stage] = [...section.matchAll(/```bash\n([\s\S]*?)\n```/g)].map(m => m[1]);
  const [intent] = [...section.matchAll(/```json\n([\s\S]*?)\n```/g)].map(m => m[1]);
  const [clean] = section.match(/```jsonl\n[\s\S]*?\n```/);
  const [publish] = /node "\$AIVV_ROOT\/tools\/storage-paths\.mjs" publish-review[^`]+/.exec(doc);
  const vars = {
    AIVV_ROOT: fileURLToPath(new URL('../plugin', import.meta.url)), storage_context_file: f.contextFile,
    intent: f.scratch('intent.json'), prepared: f.scratch('prepared.json'), reviewer_message: f.scratch('message.txt'),
    candidate: f.source,
  };
  fs.writeFileSync(path.join(f.context.target, 'temperature.js'), 'export const toC = f => f - 32 / 1.8;\n');
  fs.writeFileSync(vars.intent, intent);
  const prepared = f.ok(f.shell(prepare, vars));
  assert.match(prepared.prepared_sha256, /^[a-f0-9]{64}$/);
  assert.equal(prepared.workspace_guard.kind, 'scoped-files');
  vars.prepared_sha256 = prepared.prepared_sha256;
  fs.writeFileSync(vars.reviewer_message, clean);
  const { findings, notes } = f.ok(f.shell(stage, vars));
  assert.deepEqual([findings, notes], [[], []]);
  fs.unlinkSync(f.source);
  const n = nativeSolo(f);
  const raw = n.message(JSON.stringify({ ...n.row, file: 'temperature.js', line: 1,
    summary: 'Division precedes subtraction in the conversion expression.',
    evidence: [{ kind: 'internal-repo', ref: 'temperature.js:1', excerpt: 'f - 32 / 1.8' }],
    impact: '32°F does not convert to 0°C.', severity_rationale: 'Ordinary inputs yield the wrong temperature.',
    verification_path: 'Check freezing and boiling points.', proportional_remediation: {
      present_problem: 'The expression divides 32 before subtracting.', simplest_viable_correction: 'Divide (f - 32) by 1.8.',
      net_complexity: 'One pair of parentheses.', why_current_shape_insufficient: 'Operator precedence changes the formula.',
    },
  }));
  fs.writeFileSync(vars.reviewer_message, raw);
  const parsed = f.ok(f.shell(stage, vars));
  const receipt = f.ok(f.shell(publish, vars));
  const readback = f.cli('read', '--context', f.contextFile, '--area', 'state', '--relative', receipt.relative);
  const saved = f.ok(readback);
  assert.equal(receipt.id, JSON.parse(intent).id);
  assert.equal(saved.review_scope.final_scope, prepared.announcement.final_scope);
  assert.equal(saved.review_scope.scope_confirmation.resolved_method.display, prepared.announcement.method);
  assert.equal(saved.findings[0].file, 'temperature.js');
  assert.deepEqual(saved.findings, parsed.findings);
  assert.equal(readback.stdout, fs.readFileSync(f.source, 'utf8'));
});

test('native solo gate is visible before a short workflow read can stop', () => {
  const skill = fs.readFileSync(new URL('../SKILL.md', refUrl), 'utf8').split('\n## Usage')[0];
  const workflow = fs.readFileSync(new URL('orchestration-workflow.md', refUrl), 'utf8').split('\n## Progress')[0];
  for (const doc of [skill, workflow]) {
    assert.match(doc, /prepare[\s\S]+announce[\s\S]+suffix[\s\S]+dispatch[\s\S]+parse the\s+owned raw message[\s\S]+stage[\s\S]+publish-review[\s\S]+clean\s+up/);
    assert.match(doc, /review-log-schema\.md#native-solo-review-case-a/);
  }
  assert.match(workflow, /success footer is exactly `Review saved: <full id>`[\s\S]+read-only reopen[\s\S]+No extra next-step offer/);
});

test('native Case A setup and first findings markers share the warning-free publish gate', () => {
  const workflow = fs.readFileSync(new URL('orchestration-workflow.md', refUrl), 'utf8');
  const hints = fs.readFileSync(new URL('setup-hint.md', refUrl), 'utf8');
  assert.match(workflow, /Queue these markers in invocation memory for native Case A/);
  assert.match(workflow, /publication without a lock-cleanup\nwarning, flush all queued Step 1\.9 and Step 6 markers/);
  assert.match(workflow, /lock-cleanup warning, discard the queue without a write/);
  for (const marker of ['_setup_hint_shown_at', 'first_findings_rendered']) {
    assert.match(hints, new RegExp(`For native Case A, after rendering queue \`${marker}\`[\\s\\S]*?shared Step 7\\.5 marker flush`));
  }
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

test('publication refuses nonterminal, voided and internally inconsistent candidates', t => {
  const { context, run, stage } = fixture(t);
  for (const [modify, reason] of [
    [record => { record.status = 'in-progress'; }, /not-publishable/],
    [record => { record.status = 'voided-workspace-drift'; }, /not-publishable/],
    [record => { delete record.completed_at; }, /completed-at-invalid/],
    [record => { record.findings.push(record.findings[0]); }, /finding-ref-duplicate/],
    [record => { record.trust_summary.agreement = 'clean'; }, /clean-with-findings/],
  ]) {
    const record = review(context, 2, 2);
    modify(record);
    stage(record);
    rejected(run('publish-review'), reason);
  }
  assert.deepEqual(fs.readdirSync(context.state_dir), []);
});

test('runtime evidence ingest shares the external review storage lock', t => {
  const { context, env, scratch, seed, storePath, run, stage, ok } = fixture(t);
  const record = review(context);
  const name = reviewName(record.id);
  stage(record);
  ok(run('publish-review'));
  const fixId = idFor(8);
  seed(`fix-${fixId}.json`, { id: fixId, source: 'review_id', source_review_id: record.id, source_review_relative_path: name });
  stage({ ...record, fix_invocation_id: fixId });
  const manifest = scratch('manifest.json');
  const results = scratch('results.json');
  fs.writeFileSync(manifest, JSON.stringify({ schema_version: 1, review_id: record.id, probes: [] }));
  fs.writeFileSync(results, JSON.stringify({ suites: [] }));
  const runner = fileURLToPath(new URL('../plugin/tools/runtime-evidence.mjs', import.meta.url));
  const ingest = file => spawnSync(process.execPath, [runner, 'ingest', '--review', file,
    '--manifest', manifest, '--results', results], { encoding: 'utf8', env });
  const lock = path.join(context.target_dir, '.storage-lock');
  fs.mkdirSync(lock);
  try {
    const busy = ingest(storePath(name));
    rejected(busy, /STORAGE_BUSY/);
    assert.deepEqual(JSON.parse(fs.readFileSync(storePath(name))), record);
  } finally {
    fs.rmdirSync(lock);
  }
  ok(run('backfill-review', '--relative', name));
  assert.equal(ok(ingest(storePath(name))).status, 'ingested');
  const saved = JSON.parse(fs.readFileSync(storePath(name)));
  assert.equal(saved.fix_invocation_id, fixId);
  assert.equal(saved.runtime_evidence_ingest.review_id, record.id);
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
      schema_version: 2, id, command: 'aivv', status: 'completed', invoked_at: '2026-11-05T20:45:00Z', completed_at: '2026-11-05T20:45:01Z',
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
