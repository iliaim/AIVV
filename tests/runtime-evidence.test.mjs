// Runtime evidence changes how much a finding is trusted, so a result may only confirm or
// refute it when the probe really checked it. The reports below copy the structure and the
// messages of Playwright's JSON reporter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../plugin/tools/runtime-evidence.mjs', import.meta.url));

const REFUTED = 'Error: finding condition: rendered boxes overlap\n\n\u001b[2mexpect(\u001b[22m\u001b[31mreceived\u001b[39m\u001b[2m).\u001b[22mtoBeGreaterThan(0)\n\nReceived: 0';
const NO_ELEMENT = 'Error: AIVV probe selector must resolve before checking the runtime finding condition.\n\nexpect(locator).toBeVisible() failed\n\n> 20 |   await expect(subject)';
const NO_PAGE = 'Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:3000/\n\n  30 |   expect(overlap, "finding condition: rendered boxes overlap").toBeGreaterThan(0);';

function playwrightTest({ status = 'passed', message, skip, projectName = '', failedFirst = false }) {
  const annotations = skip ? [{ type: 'skip', description: skip }] : [];
  const result = (status, retry, message) => ({
    workerIndex: 0, status, duration: 10, error: message && { message }, errors: message ? [{ message }] : [], retry, startTime: '2026-11-05T20:45:00.000Z', annotations,
  });
  return {
    timeout: 30000, annotations, expectedStatus: skip ? 'skipped' : 'passed', projectId: projectName, projectName,
    results: failedFirst ? [result('failed', 0, REFUTED), result(status, 1, message)] : [result(status, 0, message)],
    status: failedFirst ? 'flaky' : { passed: 'expected', skipped: 'skipped', failed: 'unexpected' }[status],
  };
}

function project(t) {
  const target = mkdtempSync(path.join(os.tmpdir(), 'aivv-runtime-'));
  t.after(() => rmSync(target, { recursive: true, force: true }));
  const at = (...names) => path.join(target, ...names);
  const attempt = (...args) => spawnSync(process.execPath, [tool, ...args], { cwd: target, encoding: 'utf8' });
  const run = (...args) => {
    const done = attempt(...args);
    assert.equal(done.status, 0, done.stderr);
    return JSON.parse(done.stdout);
  };
  const review = (id, finding = {}, lens = 'visual') => {
    const file = at(`${id}.json`);
    writeFileSync(file, JSON.stringify({
      id, target_project: target, lens,
      findings: [{ id: 'F001', fingerprint: 'a'.repeat(40), severity: 'MAJOR', category: 'code-bug', summary: 'Two boxes overlap in the viewport', ...finding }],
    }));
    return file;
  };
  // Writes the report of a run of this review's probe.
  const play = (reviewFile, result, file = 'F001-overlap.spec.ts') => {
    const [probe] = JSON.parse(readFileSync(run('emit', '--review', reviewFile).manifest_path, 'utf8')).probes;
    writeFileSync(at('results.json'), JSON.stringify({
      suites: [{ title: file, file, specs: [{ title: probe.test_title, file, tests: [playwrightTest(result)] }] }],
    }));
    return at('results.json');
  };
  return { at, attempt, run, review, play };
}

function ingest(t, result, { file } = {}) {
  const { run, review, play } = project(t);
  const reviewFile = review('2026-11-05T20-45-00');
  run('ingest', '--review', reviewFile, '--results', play(reviewFile, result, file));
  const { findings, warnings } = JSON.parse(readFileSync(reviewFile, 'utf8'));
  return { finding: findings[0], warnings };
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

test('a probe that failed and then passed proves nothing', (t) => {
  const { finding } = ingest(t, { status: 'passed', failedFirst: true });
  assert.equal(finding.runtime_evidence.outcome, 'error');
  assert.equal(finding.epistemic_modes, undefined);
});

test('a result is not recorded for a finding that changed since its probe was written', (t) => {
  const { attempt, review, play } = project(t);
  const id = '2026-11-05T20-45-00';
  const results = play(review(id), { status: 'passed' });
  const changed = review(id, { fingerprint: 'b'.repeat(40) });
  const before = readFileSync(changed, 'utf8');
  assert.match(attempt('ingest', '--review', changed, '--results', results).stderr, /fingerprint mismatch/);
  assert.equal(readFileSync(changed, 'utf8'), before);
});

test('a result is not written through a link', { skip: process.platform === 'win32' }, (t) => {
  const { at, attempt, review, play } = project(t);
  const file = review('2026-11-05T20-45-00');
  const results = play(file, { status: 'passed' });
  symlinkSync(file, at('link.json'));
  const before = readFileSync(file, 'utf8');
  assert.match(attempt('ingest', '--review', at('link.json'), '--results', results).stderr, /symlinked review file/);
  assert.equal(readFileSync(file, 'utf8'), before);
});

test('a power cut right after the results are recorded does not empty the review', (t) => {
  const { at, review, play } = project(t);
  const reviewFile = review('2026-11-05T20-45-00');
  const results = play(reviewFile, { status: 'passed' });
  const powerCut = fileURLToPath(new URL('support/power-cut.cjs', import.meta.url));
  const done = spawnSync(process.execPath, ['--require', powerCut, tool, 'ingest', '--review', reviewFile, '--results', results], { cwd: at(), encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  assert.match(readFileSync(reviewFile, 'utf8'), /"outcome": "confirmed"/);
});

test('a run that could not load the tests is an error, and one without this test skipped it', (t) => {
  const outcomeOf = (report) => {
    const { at, run, review, play } = project(t);
    const file = review('2026-11-05T20-45-00');
    play(file, { status: 'passed' });
    writeFileSync(at('results.json'), JSON.stringify(report));
    run('ingest', '--review', file, '--results', at('results.json'));
    const { outcome, assertion_message: message } = JSON.parse(readFileSync(file, 'utf8')).findings[0].runtime_evidence;
    return [outcome, message];
  };
  const missing = "Error: Cannot find module '@playwright/test'\nRequire stack:\n- /x/F001-overlap.spec.ts\n- /x/node_modules/playwright/cli.js";
  assert.deepEqual(outcomeOf({ suites: [], errors: [{ message: missing }, { message: 'Error: No tests found' }] }),
    ['error', "Error: Cannot find module '@playwright/test'; Error: No tests found"]);
  assert.deepEqual(outcomeOf({ suites: [], errors: [] }), ['skipped', 'The results have no entry for this test']);
});

test('a later run that did not check the finding leaves its earlier result', (t) => {
  const { at, run, review, play } = project(t);
  const file = review('2026-11-05T20-45-00');
  const result = (results) => {
    run('ingest', '--review', file, '--results', results);
    return JSON.parse(readFileSync(file, 'utf8')).findings[0].runtime_evidence;
  };
  const confirmed = result(play(file, { status: 'passed' }));
  assert.equal(confirmed.outcome, 'confirmed');
  for (const report of [{ suites: [] }, { suites: [], errors: [{ message: "Error: Cannot find module '@playwright/test'" }] }]) {
    writeFileSync(at('other-run.json'), JSON.stringify(report));
    assert.deepEqual(result(at('other-run.json')), confirmed);
  }
  assert.deepEqual(result(play(file, { status: 'failed', message: NO_PAGE })), confirmed);
  assert.equal(result(play(file, { status: 'failed', message: REFUTED })).outcome, 'refuted');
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

test('a probe is offered for what a browser shows, and checks what the finding claims', (t) => {
  const { run, review } = project(t);
  const probeFor = (summary, lens) => {
    const { manifest_path: manifest } = run('emit', '--review', review('2026-11-05T20-45-00', { summary }, lens));
    return JSON.parse(readFileSync(manifest, 'utf8')).probes[0]?.probe_type ?? 'none';
  };
  for (const [lens, summary, expected] of [
    ['visual', 'The modal overlaps the header', 'overlap'],
    ['code', 'Overlapping buttons in a narrow viewport', 'overlap'],
    ['a11y', 'Helper text has a contrast of 2.9:1', 'contrast'],
    ['visual', 'The accent theme token is undefined in dark mode', 'scope-token'],
    // Whether two boxes overlap says nothing about these.
    ['visual', 'The layout breaks at a viewport of 320 px', 'manual-runtime'],
    ['visual', 'The end of the title is clipped', 'manual-runtime'],
    ['code', 'Background job retries forever', 'none'],
    ['code', 'Two overlapping uploads corrupt the file', 'none'],
    ['code', 'In contrast to its comment, the cache is never cleared', 'none'],
    ['code', 'Deleting a user does not cascade to the sessions', 'none'],
    ['sec', 'The session token is written to the log at runtime', 'none'],
    [['code', 'visual'], 'The modal overlaps the header', 'overlap'],
  ]) assert.equal(probeFor(summary, lens), expected, `${lens}: ${summary}`);
});

test('results are recorded for the probes of the manifest, whatever a later version would offer', (t) => {
  const { at, run, review, play } = project(t);
  const id = '2026-11-05T20-45-00';
  const results = play(review(id), { status: 'passed' });
  const file = review(id, { summary: 'Background job retries forever' }, 'code');
  run('ingest', '--review', file, '--results', results);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).findings[0].runtime_evidence.outcome, 'confirmed');

  writeFileSync(at('.aivv/runtime-probes', id, 'manifest.json'), JSON.stringify({ schema_version: 1, review_id: id, probes: [] }));
  assert.deepEqual(run('ingest', '--review', review(id), '--results', results).counts, { confirmed: 0, refuted: 0, skipped: 0, error: 0 });
});

test('a probe the user has filled in survives another review and a second run', (t) => {
  const { at, run, review } = project(t);
  const probe = at('.aivv/runtime-probes/2026-11-05T20-45-00/F001-overlap.spec.ts');
  const first = review('2026-11-05T20-45-00');
  assert.deepEqual(run('emit', '--review', first).kept, []);
  writeFileSync(probe, '// edited by the user\n');

  run('emit', '--review', review('2026-11-06T08-00-00'));
  assert.equal(readFileSync(probe, 'utf8'), '// edited by the user\n');

  assert.deepEqual(run('emit', '--review', first).kept, [probe]);
  assert.equal(readFileSync(probe, 'utf8'), '// edited by the user\n');
});

test('emit names the folder to run, because a project test folder never contains the probes', (t) => {
  const { run, review } = project(t);
  const { run: command } = run('emit', '--review', review('2026-11-05T20-45-00'));
  assert.match(command, /npx playwright test --config "?\.aivv\/runtime-probes\/2026-11-05T20-45-00"? --reporter=json/);
});
