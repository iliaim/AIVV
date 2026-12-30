// Incident evidence can end up in a public issue.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { redactText, validateIncidentRecord, validateLocalIssueRecord } from '../plugin/tools/incident-state.mjs';
import { incident } from './support/incident.mjs';

const tool = fileURLToPath(new URL('../plugin/tools/incident-state.mjs', import.meta.url));

test('an incident hides no secret, and is closed only when every gate has been met', () => {
  const verdict = (change) => {
    const record = incident();
    change(record);
    const { status, reason, detail } = validateIncidentRecord(record);
    return status === 'valid' ? status : `${reason}: ${detail}`;
  };
  assert.equal(verdict(() => {}), 'valid');
  assert.equal(verdict((record) => { record.evidence[0].redacted_excerpt = 'GITHUB_TOKEN=abc123'; }),
    'raw-secret-in-evidence: evidence[0].redacted_excerpt contains unredacted sensitive content');
  assert.equal(verdict((record) => { record.sensitive = false; }), 'sensitive-flag-inconsistent: sensitive must be true for current evidence');

  const close = (record) => {
    record.status = 'closed';
    record.closure_decision = { closed_by: 'user', closed_at: at, rationale: 'The report opens again.', evidence_links: [] };
  };
  assert.match(verdict(close), /^closed-gate-not-terminal: \w+ status is pending$/);
});

test('evidence loses secrets and personal details', async (t) => {
  for (const [input, expected] of [
    ['password: hunter2', 'password: [REDACTED:assigned-secret]'],
    ['mail dana@example.test', 'mail [REDACTED:email-address]'],
    ['open /Users/dana/app/x.js', 'open [REDACTED:home-directory-path]'],
    ['open /home/dana/app/x.js', 'open [REDACTED:home-directory-path]'],
    ['open C:\\Users\\dana\\app\\x.js', 'open [REDACTED:home-directory-path]'],
  ]) {
    await t.test(input, () => {
      const result = redactText(input);
      assert.equal(result.redacted_excerpt, expected);
      assert.equal(result.sensitive, true);
    });
  }
  assert.equal(redactText('exit code 5').sensitive, false);
});

const at = '2026-11-18T00:00:00Z';
function returnedIssue() {
  const steps = ['drafted', 'rca-pending', 'rca-reviewed', 'fix-planned', 'fix-implemented', 'rca-pending'];
  return {
    schema_version: 1, id: 'ISS-1', external_id: 'aivv:issue:ISS-1', status: 'rca-pending', title: 'Retry the upload', body_hash: `sha256:${'0'.repeat(64)}`,
    rca_status: 'reviewed', accepted_unverified_rationale: null, evidence: [], owner: null, due_at: null, labels: [], closure_criteria: [],
    sync: { mode: 'local-only', status: 'local-only', github: null, last_synced_at: null, last_checked_at: null, stale_after: 'P1D', sync_hash: null },
    acceptance_criteria: ['An interrupted upload resumes'], links: [{ type: 'fix_log', role: 'fixes', id: '2026-11-18T00-00-00-a001', sync_status: 'local-only' }],
    closure_gates: { verification_evidence: { status: 'accepted-exception', evidence_links: [], accepted_by: 'dana', accepted_at: at, rationale: 'reproduced by hand' } },
    timeline: steps.map((to, index) => ({
      ts: at, kind: 'transition', summary: to, from_status: steps[index - 1] ?? null, to_status: to, transitioned_at: at, transitioned_by: 'agent', transition_source: 'auto',
    })),
  };
}

test('a fix that failed verification sends its issue back to investigation', () => {
  assert.deepEqual(validateLocalIssueRecord(returnedIssue()), { status: 'valid' });
});

test('a record that does not fit its schema names every problem', () => {
  const record = returnedIssue();
  record.closure_gates.verification_evidence.status = 'done';
  record.due_at = 'tomorrow';
  const result = validateLocalIssueRecord(record);
  assert.equal(result.reason, 'schema-shape-invalid');
  assert.deepEqual(result.detail.split('\n').sort(), [
    '$.closure_gates.verification_evidence.status: must be one of "pending", "satisfied", "accepted-exception", "failed", got "done"',
    '$.due_at: must be a date-time such as 2026-11-07T12:00:00Z or must be null, got "tomorrow"',
  ]);
});

test('the command for the agent says whether a saved record is valid', (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'aivv-incident-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'incident.json');
  const validate = (record) => {
    writeFileSync(file, record);
    const { status, stdout } = spawnSync(process.execPath, [tool, 'validate', '--file', file, '--state-dir', root, '--kind', 'incident'], { encoding: 'utf8' });
    return [status, JSON.parse(stdout).reason];
  };
  assert.deepEqual(validate(JSON.stringify(incident())), [0, undefined]);
  assert.deepEqual(validate(JSON.stringify(incident({ sensitive: false }))), [2, 'sensitive-flag-inconsistent']);
  assert.deepEqual(validate('{"id":'), [2, 'json-parse-failed']);
});
