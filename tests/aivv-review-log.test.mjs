#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { buildReviewLog, reviewFindingFingerprint } from '../plugin/tools/aivv-review-log.mjs';
import { validateReviewLogNewWrite } from '../plugin/tools/pre-write-validator.mjs';

const helper = fileURLToPath(new URL('../plugin/tools/aivv-review-log.mjs', import.meta.url));
const PASS = { status: 'pass', reason: 'pass' };

// A request with one reviewer for each entry of lenses.
function request(lenses, more = {}) {
  const reviewers = lenses.map((lens, index) => ({ label: `reviewer-${index + 1}`, lens, dispatch_path: 'subagent', provider: null, model: 'inherited', reasoning: null }));
  return {
    target_project: '/tmp/project',
    lens: new Set(lenses).size > 1 ? lenses : lenses[0],
    reviewers: lenses.length,
    review_scope: {
      subject_type: 'session',
      final_scope: 'The session work.',
      included_files: ['src/index.js'],
      excluded_or_dropped_scope: 'Unrelated files.',
      scope_confirmation: {
        mode: 'announce',
        was_trivial: false,
        classification_reason: 'Explicit /aivv review',
        proposed_scope: 'The session work.',
        options_offered: [],
        user_choice: 'announced',
        resolved_method: { reviewers },
      },
    },
    reviewer_roster: reviewers.map((reviewer) => ({ ...reviewer, display_name: reviewer.label, model_source: 'host-inherited-unreported', status: 'completed', finding_refs: [] })),
    ...more,
  };
}

const finding = {
  severity: 'MINOR',
  confidence: 'HIGH',
  category: 'code-bug',
  file: 'css/a.css',
  line: 12,
  summary: 'Missing .live-dot rule.',
  agreement: 'solo',
  evidence: [{ kind: 'internal-repo', ref: 'css/a.css:12' }],
  impact: 'Dot is hidden.',
  severity_rationale: 'Bounded visual issue.',
  recommended_next_step: 'fix-now',
  verification_path: 'Run styles lint test.',
  proportional_remediation: {
    present_problem: 'Missing rule.',
    simplest_viable_correction: 'Move rule.',
    net_complexity: 'Zero net added complexity across CSS profiles.',
    why_current_shape_insufficient: 'Omitted from profile.',
  },
};
const assuring = (ref) => ({
  scope: 'Verify CSS parity.',
  criticality: 'low',
  required_evidence: [{ id: 'EV-01', kind: 'test-output', required: true, applies_to_finding_refs: [ref] }],
  acceptance_criteria: [{ id: 'AC-01', applies_to_finding_refs: [ref], statement: 'CSS test passes.' }],
});

test('generated finding fingerprints use the canonical Git blob bytes', () => {
  const rows = [
    [{ file: 'C:\\repo\\src\\app.mjs', description: 'Résumé\r\nChanged' }, 'C:\\repo', 'src/app.mjs:résumé changed\n'],
    [{ scope_ref: { kind: ' plan ', ref: ' step 2 ' }, description: 'Test Finding.' }, '/repo', 'plan:step 2:test finding.\n'],
  ];
  for (const [value, target, canonical] of rows) {
    const expected = spawnSync('git', ['hash-object', '--stdin', '--no-filters'], { input: canonical, encoding: 'utf8' });
    assert.equal(expected.status, 0, expected.stderr);
    assert.equal(reviewFindingFingerprint(value, target), expected.stdout.trim());
  }
});

test('buildReviewLog fills what follows from a request without findings', () => {
  const log = buildReviewLog(request(['general'], { decision_checkpoint: { required: false, outcome: null, reason_codes: [], interactive: false, selected_finding_refs: [], recorded_at: '2026-12-06T09:01:00.000Z' } }));
  assert.match(log.id, /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9a-f]{4}$/);
  assert.equal(log.review_scope.scope_confirmation.proposal_id, `${log.id}:scope:1`);
  assert.match(log.review_scope.scope_confirmation.resolved_method.display, /^1 reviewer; mode cold_single_review;/);
  assert.deepEqual(log.review_scope.excluded_or_dropped_scope, ['Unrelated files.']);
  assert.equal(log.review_prompt_profile.reviewer_count, 1);
  assert.equal('outcome' in log.decision_checkpoint, false);
  assert.deepEqual(log.trust_summary.evidence_posture, [], 'the builder claims no evidence of its own');
  assert.deepEqual(validateReviewLogNewWrite(log, { requirePublishable: true }), PASS);
});

test('the command builds a review with two reviewers and a finding', () => {
  const built = spawnSync(process.execPath, [helper, '-'], { input: JSON.stringify(request(['general', 'general'], { findings: [finding], assurance_plan: assuring('F001') })), encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const log = JSON.parse(built.stdout);
  assert.match(log.review_scope.scope_confirmation.resolved_method.display, /^2 reviewers; mode cold_multi_review; .* 2 reviewers per lens;/);
  assert.deepEqual([log.findings[0].ref, log.findings[0].id], ['F001', 'F001']);
  assert.equal(log.findings[0].description, 'Missing .live-dot rule.');
  assert.equal(log.findings[0].fingerprint, reviewFindingFingerprint(finding, '/tmp/project'));
  assert.deepEqual(validateReviewLogNewWrite(log, { requirePublishable: true }), PASS);
});

test('lenses may have different numbers of reviewers', () => {
  for (const [lenses, applied, replication] of [[['code', 'sec'], ['code', 'sec'], 1], [['code', 'code', 'sec'], ['code', 'sec'], 2]]) {
    const method = buildReviewLog(request(lenses)).review_scope.scope_confirmation.resolved_method;
    assert.deepEqual([method.lenses, method.replication_count], [applied, replication]);
  }
});

test('a finding keeps its own ID, and fields without a value are left out', () => {
  const built = buildReviewLog(request(['general'], {
    assurance_plan: assuring('F007'),
    findings: [
      { ...finding, id: 'F007', fingerprint: 'a'.repeat(40), scope_ref: null, evidence: [{ kind: 'internal-repo', ref: 'css/a.css:12', excerpt: null }] },
      { ...finding, id: '', ref: '', fingerprint: '', line: null },
    ],
  })).findings;
  assert.deepEqual(built.map(({ ref }) => ref), ['F007', 'F002']);
  assert.deepEqual(built.map((entry) => entry.fingerprint), Array(2).fill(reviewFindingFingerprint(finding, '/tmp/project')), 'a fingerprint is always computed');
  assert.deepEqual([Object.hasOwn(built[0], 'scope_ref'), Object.hasOwn(built[0].evidence[0], 'excerpt'), Object.hasOwn(built[1], 'line')], [false, false, false]);
});

test('the provider trust record of a dispatch reaches the log', () => {
  const provider_trust = {
    allowed: true, provider: 'codex', auth_mode: 'subscription', destination_shape: 'vendor-default', evidence_classes: [], source_classes: ['code'],
    policy_sha256: 'a'.repeat(64), trust_signature: 'b'.repeat(64), blocked_paths: [], redactions: [], warnings: [],
  };
  assert.deepEqual(buildReviewLog(request(['general'], { provider_trust })).provider_trust, provider_trust);
});

test('a refusal names every problem and its field', () => {
  const refused = spawnSync(process.execPath, [helper, '-'], { input: JSON.stringify(request(['general'], { findings: [{ ...finding, line: '12-14', agreement: 'single' }], assurance_plan: assuring('F001') })), encoding: 'utf8' });
  assert.equal(refused.status, 1);
  const { reason, detail } = JSON.parse(refused.stdout);
  assert.equal(reason, 'review-log-finding-line-invalid');
  assert.match(detail, /\$\.findings\[0\]\.line: must be an integer, got "12-14"/);
  assert.match(detail, /\$\.findings\[0\]\.agreement: must be one of .*"solo".*got "single"/);
});
