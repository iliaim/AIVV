// Runtime evidence changes how much a finding is trusted, so a result may only confirm or
// refute it when the probe really checked it. The reports below copy the structure and the
// messages of Playwright's JSON reporter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../plugin/tools/runtime-evidence.mjs', import.meta.url));

const REFUTED = 'Error: finding condition: rendered boxes overlap\n\n\u001b[2mexpect(\u001b[22m\u001b[31mreceived\u001b[39m\u001b[2m).\u001b[22mtoBeGreaterThan(0)\n\nReceived: 0';
const NO_ELEMENT = 'Error: AIVV probe selector must resolve before checking the runtime finding condition.\n\nexpect(locator).toBeVisible() failed\n\n> 20 |   await expect(subject)';
const NO_PAGE = 'Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:3000/\n\n  30 |   expect(overlap, "finding condition: rendered boxes overlap").toBeGreaterThan(0);';

function playwrightTest({ status = 'passed', message, skip, projectName = '' }) {
  const annotations = skip ? [{ type: 'skip', description: skip }] : [];
  const error = message ? { message } : undefined;
  return {
    timeout: 30000, annotations, expectedStatus: skip ? 'skipped' : 'passed', projectId: projectName, projectName,
    results: [{ workerIndex: 0, status, duration: 10, error, errors: error ? [error] : [], retry: 0, startTime: '2026-11-05T20:45:00.000Z', annotations }],
    status: { passed: 'expected', skipped: 'skipped', failed: 'unexpected' }[status],
  };
}

function ingest(t, result, { file = 'F001-overlap.spec.ts' } = {}) {
  const target = mkdtempSync(path.join(os.tmpdir(), 'aivv-runtime-'));
  t.after(() => rmSync(target, { recursive: true, force: true }));
  const at = (name) => path.join(target, name);
  const run = (...args) => {
    const done = spawnSync(process.execPath, [tool, ...args], { cwd: target, encoding: 'utf8' });
    assert.equal(done.status, 0, done.stderr);
  };
  writeFileSync(at('review.json'), JSON.stringify({
    id: '2026-11-05T20-45-00', target_project: target,
    findings: [{ id: 'F001', fingerprint: 'a'.repeat(40), severity: 'MAJOR', category: 'code-bug', summary: 'Two boxes overlap in the viewport' }],
  }));
  run('emit', '--review', at('review.json'));
  const [probe] = JSON.parse(readFileSync(at('.aivv/runtime-probes/manifest.json'), 'utf8')).probes;
  writeFileSync(at('results.json'), JSON.stringify({
    suites: [{ title: file, file, specs: [{ title: probe.test_title, file, tests: [playwrightTest(result)] }] }],
  }));
  run('ingest', '--review', at('review.json'), '--results', at('results.json'));
  const review = JSON.parse(readFileSync(at('review.json'), 'utf8'));
  return { finding: review.findings[0], warnings: review.warnings };
}

test('a passing probe confirms the finding and a failed finding condition refutes it', (t) => {
  const confirmed = ingest(t, { status: 'passed' }).finding;
  assert.equal(confirmed.runtime_evidence.outcome, 'confirmed');
  assert.deepEqual(confirmed.epistemic_modes, ['runtime-probe']);
  assert.equal(confirmed.evidence_modes_diversity, 'multi-mode');

  const refuted = ingest(t, { status: 'failed', message: REFUTED }).finding;
  assert.equal(refuted.runtime_evidence.outcome, 'refuted');
  assert.equal(refuted.evidence_modes_diversity, 'multi-mode');
});

test('a probe that never reached its check neither confirms nor refutes', async (t) => {
  for (const [name, message] of [['the page did not load', NO_PAGE], ['the element was not found', NO_ELEMENT]]) {
    await t.test(name, (t) => {
      const { finding } = ingest(t, { status: 'failed', message });
      assert.equal(finding.runtime_evidence.outcome, 'error');
      assert.equal(finding.evidence_modes_diversity, undefined);
      assert.equal(finding.epistemic_modes, undefined);
    });
  }
});

test('an unconfigured probe is recorded as skipped, with the reason it gave', (t) => {
  const reason = 'Set AIVV_DEV_URL to the target development URL before running this probe.';
  const { finding } = ingest(t, { status: 'skipped', skip: reason });
  assert.equal(finding.runtime_evidence.outcome, 'skipped');
  assert.match(finding.runtime_evidence.assertion_message, /Set AIVV_DEV_URL/);
  assert.equal(finding.evidence_modes_diversity, undefined);
});

test('a probe is recognized by its title after its file is renamed or run in a named project', (t) => {
  const { finding, warnings } = ingest(t, { status: 'passed', projectName: 'chromium' }, { file: 'layout-regressions.spec.ts' });
  assert.equal(finding.runtime_evidence.outcome, 'confirmed');
  assert.deepEqual(warnings, []);
});

test('recorded messages carry no terminal color codes', (t) => {
  const { finding } = ingest(t, { status: 'failed', message: REFUTED });
  assert.doesNotMatch(finding.runtime_evidence.assertion_message, /\u001b/);
});
