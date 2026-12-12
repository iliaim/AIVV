#!/usr/bin/env node

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildReviewLog, reviewFindingFingerprint } from '../plugin/tools/aivv-review-log.mjs';
import { validateReviewLogNewWrite } from '../plugin/tools/pre-write-validator.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const helper = path.join(root, 'plugin/tools/aivv-review-log.mjs');
const validator = path.join(root, 'plugin/tools/pre-write-validator.mjs');
const schemaDoc = path.join(root, 'plugin/skills/aivv/references/review-log-schema.md');

test('generated finding fingerprints use the canonical Git blob bytes', () => {
  const rows = [
    [{ file: 'C:\\repo\\src\\app.mjs', description: 'Résumé\r\nChanged' }, 'C:\\repo', 'src/app.mjs:résumé changed\n'],
    [{ scope_ref: { kind: ' plan ', ref: ' step 2 ' }, description: 'Test Finding.' }, '/repo', 'plan:step 2:test finding.\n'],
  ];
  for (const [finding, target, canonical] of rows) {
    const expected = spawnSync('git', ['hash-object', '--stdin', '--no-filters'], { input: canonical, encoding: 'utf8' });
    assert.equal(expected.status, 0, expected.stderr);
    assert.equal(reviewFindingFingerprint(finding, target), expected.stdout.trim());
  }
});

test('buildReviewLog produces a validator-passing clean review', () => {
  const log = buildReviewLog({
    target_project: '/tmp/project',
    lens: 'general',
    reviewers: 1,
    review_scope: {
      subject_type: 'session',
      final_scope: 'Clean session work.',
      included_files: ['src/index.js'],
      excluded_or_dropped_scope: 'Unrelated files.',
      scope_confirmation: {
        mode: 'announce',
        was_trivial: false,
        classification_reason: 'Explicit /aivv review',
        proposed_scope: 'Clean session work.',
        options_offered: [],
        user_choice: 'announced',
        resolved_method: {
          reviewers: [
            { label: 'reviewer-1', lens: 'general', dispatch_path: 'subagent', provider: null, model: 'inherited', reasoning: null },
          ],
        },
      },
    },
    review_prompt_profile: {},
    reviewer_roster: [
      { label: 'reviewer-1', display_name: 'Reviewer 1', dispatch_path: 'subagent', provider: null, model: 'inherited', model_source: 'host-inherited-unreported', reasoning: null, lens: 'general', status: 'completed', finding_refs: [] },
    ],
  });
  assert.match(log.id, /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}-[0-9]{2}-[0-9]{2}-[0-9a-f]{4}$/);
  assert.equal(log.review_scope.scope_confirmation.proposal_id, `${log.id}:scope:1`);
  assert.match(log.review_scope.scope_confirmation.resolved_method.display, /^1 reviewer; mode cold_single_review;/);
  assert.deepEqual(log.review_scope.excluded_or_dropped_scope, ['Unrelated files.']);
  assert.deepEqual(validateReviewLogNewWrite(log, { requireBoundScopeConfirmation: true }), { status: 'pass', reason: 'pass' });
});

test('buildReviewLog CLI builds a 2-reviewer review with findings and passes pre-write-validator CLI', () => {
  const request = {
    id: '2026-12-06T08-00-00-c3d4',
    target_project: '/tmp/project',
    lens: 'general',
    reviewers: 2,
    review_scope: {
      subject_type: 'session',
      final_scope: 'CSS parity changes.',
      included_files: ['css/a.css'],
      excluded_or_dropped_scope: [],
      scope_confirmation: {
        mode: 'announce',
        was_trivial: false,
        classification_reason: 'Explicit /aivv 2 review',
        proposed_scope: 'CSS parity changes.',
        options_offered: [],
        user_choice: 'announced',
        resolved_method: {
          reviewers: [
            { label: 'reviewer-1', lens: 'general', dispatch_path: 'subagent', provider: null, model: 'inherited', reasoning: null },
            { label: 'reviewer-2', lens: 'general', dispatch_path: 'subagent', provider: null, model: 'inherited', reasoning: null },
          ],
        },
      },
    },
    review_prompt_profile: {},
    reviewer_roster: [
      { label: 'reviewer-1', display_name: 'Reviewer 1', dispatch_path: 'subagent', provider: null, model: 'inherited', model_source: 'host-inherited-unreported', reasoning: null, lens: 'general', status: 'completed', finding_refs: ['F001'] },
      { label: 'reviewer-2', display_name: 'Reviewer 2', dispatch_path: 'subagent', provider: null, model: 'inherited', model_source: 'host-inherited-unreported', reasoning: null, lens: 'general', status: 'completed', finding_refs: [] },
    ],
    assurance_plan: {
      scope: 'Verify CSS parity.',
      criticality: 'low',
      required_evidence: [{ id: 'EV-01', kind: 'test-output', required: true, applies_to_finding_refs: ['F001'] }],
      acceptance_criteria: [{ id: 'AC-01', applies_to_finding_refs: ['F001'], statement: 'CSS test passes.' }],
    },
    findings: [
      {
        severity: 'MINOR',
        confidence: 'HIGH',
        category: 'code-bug',
        file: 'css/a.css',
        line: 12,
        summary: 'Missing .live-dot rule.',
        description: 'Missing .live-dot rule.',
        agreement: 'unique',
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
      },
    ],
  };

  const built = spawnSync(process.execPath, [helper, '-'], { input: JSON.stringify(request), encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const parsed = JSON.parse(built.stdout);
  assert.match(parsed.review_scope.scope_confirmation.resolved_method.display, /^2 reviewers; mode cold_multi_review; .* 2 reviewers per lens;/);
  assert.equal(parsed.findings[0].ref, 'F001');
  assert.match(parsed.findings[0].fingerprint, /^[0-9a-f]{40}$/);

  const tmp = mkdtempSync(path.join(os.tmpdir(), 'aivv-review-log-test-'));
  try {
    const outFile = path.join(tmp, 'review.json');
    writeFileSync(outFile, built.stdout);
    const check = spawnSync(process.execPath, [validator, '--review-log', outFile], { encoding: 'utf8' });
    assert.equal(check.status, 0, check.stderr || check.stdout);
    assert.deepEqual(JSON.parse(check.stdout), { status: 'pass', reason: 'pass' });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('review-log-schema.md canonical JSON example passes pre-write-validator', () => {
  const md = readFileSync(schemaDoc, 'utf8');
  const sectionIdx = md.indexOf('## Canonical Example (Validator-Verified)');
  assert.ok(sectionIdx >= 0, 'Canonical Example section must exist');
  const match = md.slice(sectionIdx).match(/```json\n([\s\S]*?)\n```/);
  assert.ok(match, 'Canonical Example section must contain a fenced json block');
  const doc = JSON.parse(match[1]);
  assert.deepEqual(validateReviewLogNewWrite(doc, { requireBoundScopeConfirmation: true }), { status: 'pass', reason: 'pass' });
});


test('buildReviewLog deduplicates lenses, computes replication_count, defaults promptProfile, strips null outcome, and preserves computed finding fields', () => {
  const request = {
    id: '2026-12-06T09-00-00-abcd',
    invoked_at: '2026-12-06T09:00:00.000Z',
    completed_at: '2026-12-06T09:01:00.000Z',
    target_project: '/tmp/example',
    lens: ['code', 'sec'],
    reviewers: 2,
    decision_checkpoint: {
      required: false,
      outcome: null,
      reason_codes: [],
      interactive: false,
      selected_finding_refs: [],
      recorded_at: '2026-12-06T09:01:00.000Z',
    },
    review_scope: {
      subject_type: 'session',
      final_scope: 'Check multi-lens defaults.',
      included_files: ['src/app.mjs'],
      excluded_or_dropped_scope: [],
      scope_confirmation: {
        mode: 'announce',
        was_trivial: false,
        classification_reason: 'Explicit multi-lens review',
        proposed_scope: 'Check multi-lens defaults.',
        options_offered: [],
        user_choice: 'announced',
        resolved_method: {
          reviewers: [
            { label: 'code-1', lens: 'code', dispatch_path: 'subagent', provider: 'codex', model: 'gpt-5', reasoning: 'high' },
            { label: 'sec-1', lens: 'sec', dispatch_path: 'subagent', provider: 'codex', model: 'gpt-5', reasoning: 'high' },
          ],
        },
      },
    },
    reviewer_roster: [
      { label: 'code-1', display_name: 'Code 1', dispatch_path: 'subagent', provider: 'codex', model: 'gpt-5', model_source: 'reported', reasoning: 'high', lens: 'code', status: 'completed', finding_refs: ['F001'] },
      { label: 'sec-1', display_name: 'Sec 1', dispatch_path: 'subagent', provider: 'codex', model: 'gpt-5', model_source: 'reported', reasoning: 'high', lens: 'sec', status: 'completed', finding_refs: [] },
    ],
    assurance_plan: {
      scope: 'Verify multi-lens defaults.',
      criticality: 'low',
      required_evidence: [{ id: 'EV-01', kind: 'test-output', required: true, applies_to_finding_refs: ['F001'] }],
      acceptance_criteria: [{ id: 'AC-01', applies_to_finding_refs: ['F001'], statement: 'Tests pass.' }],
    },
    findings: [
      {
        id: '',
        ref: '',
        fingerprint: '',
        severity: 'MINOR',
        confidence: 'HIGH',
        category: 'code-bug',
        file: 'src/app.mjs',
        line: 10,
        summary: 'Test finding.',
        description: 'Test finding.',
        agreement: 'unique',
        evidence: [{ kind: 'internal-repo', ref: 'src/app.mjs:10' }],
        impact: 'Minor.',
        severity_rationale: 'Minor.',
        recommended_next_step: 'fix-now',
        verification_path: 'Run test.',
        proportional_remediation: {
          present_problem: 'Duplicate logic across files.',
          simplest_viable_correction: 'Reuse the shared helper.',
          net_complexity: 'Reduces net complexity by deleting duplicate helper.',
          why_current_shape_insufficient: 'Current helper is unexported.',
        },
      },
    ],
  };

  const built = spawnSync(process.execPath, [helper, '-'], { input: JSON.stringify(request), encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const parsed = JSON.parse(built.stdout);
  assert.deepEqual(parsed.review_scope.scope_confirmation.resolved_method.lenses, ['code', 'sec']);
  assert.equal(parsed.review_scope.scope_confirmation.resolved_method.replication_count, 1);
  assert.ok(parsed.review_prompt_profile, 'review_prompt_profile should be defaulted when scope_confirmation is present');
  assert.equal('outcome' in parsed.decision_checkpoint, false);
  assert.equal(parsed.findings[0].ref, 'F001');
  assert.equal(parsed.findings[0].id, 'F001');
  assert.match(parsed.findings[0].fingerprint, /^[0-9a-f]{40}$/);
  assert.deepEqual(validateReviewLogNewWrite(parsed, { requireBoundScopeConfirmation: true }), { status: 'pass', reason: 'pass' });
});
