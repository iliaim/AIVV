import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const runtime = fileURLToPath(new URL('../plugin', import.meta.url));
const viewer = path.join(runtime, 'skills/aivv-view/scripts/view.sh');
const findShellTools = spawnSync('bash', ['-c', 'command -v jq >/dev/null'], {
  env: { PATH: process.env.PATH }, stdio: 'ignore',
});

test('viewer CLI binds an explicit review to its source store', {
  skip: process.platform === 'win32' || findShellTools.status !== 0 ? 'requires POSIX Bash and jq' : false,
}, async (t) => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-view-source-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const target = path.join(root, 'archive', 'target');
  const historical = path.join(target, '.aivv/state');
  const other = path.join(root, 'other store');
  const bin = path.join(root, 'bin');
  const tmp = path.join(root, 'tmp');
  for (const dir of [home, historical, other, bin, tmp]) mkdirSync(dir, { recursive: true });
  const env = {
    PATH: bin + path.delimiter + process.env.PATH,
    HOME: home,
    XDG_STATE_HOME: path.join(home, 'state'),
    XDG_CACHE_HOME: path.join(home, 'cache'),
    TMPDIR: tmp,
    AIVV_ROOT: runtime,
    AIVV_HEADLESS: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CEILING_DIRECTORIES: root,
  };
  const id = 'collision';
  const findingId = 'F-1';
  const fingerprint = 'fixture-shared-fingerprint';
  const reviewName = `review-${id}.json`;
  const archivedReview = path.join(historical, 'archive', reviewName);
  const activeReview = path.join(historical, reviewName);
  const save = (dir, name, value) => writeFileSync(path.join(dir, name), JSON.stringify(value));
  const saveReview = (dir, summary, invoked_at) => save(dir, reviewName, {
    id, invoked_at, findings: [{ id: findingId, severity: 'MAJOR', summary, fingerprint }],
  });
  const saveCompanions = (dir, label, decision) => {
    save(dir, `decisions-${id}.json`, { schema_version: 1, review_id: id, decisions: [{ finding_id: findingId, decision }] });
    save(dir, 'wont-fix-registry.json', [{ fingerprint, reason: `${label} registry` }]);
    mkdirSync(path.join(dir, 'archive'));
    save(path.join(dir, 'archive'), 'fix-fixture.json', { invocation_id: `${label}-fix`, source_review_id: id });
  };
  saveCompanions(historical, 'historical', 'defer');
  saveCompanions(other, 'other', 'fix');
  saveReview(path.dirname(archivedReview), 'archived review excerpt', '2026-01-01T00:00:00Z');
  const nestedArchive = path.join(historical, 'archive', 'older');
  mkdirSync(nestedArchive);
  saveReview(nestedArchive, 'nested review excerpt', '2025-12-01T00:00:00Z');
  saveReview(historical, 'active review excerpt', '2026-02-01T00:00:00Z');
  saveReview(other, 'other review excerpt', '2026-03-01T00:00:00Z');
  symlinkSync(historical, path.join(target, 'store alias'), 'dir');
  symlinkSync(path.join(historical, 'archive'), path.join(target, 'archive alias'), 'dir');
  symlinkSync(archivedReview, path.join(target, 'review alias.json'));
  // State should remain byte-for-byte and entry-for-entry unchanged by the viewer.
  function snapshot(dir) {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
      .map((entry) => [entry.name, entry.isDirectory() ? snapshot(path.join(dir, entry.name)) : readFileSync(path.join(dir, entry.name))]);
  }
  const before = [snapshot(historical), snapshot(other)];

  function run(args, extraEnv = {}) {
    const result = spawnSync('bash', [viewer, ...args], { cwd: target, env: { ...env, ...extraEnv }, encoding: 'utf8', timeout: 30_000 });
    assert.ifError(result.error);
    return result;
  }
  function loaded(result, { summary, decision, label }) {
    assert.equal(result.status, 0, result.stderr);
    const envelope = JSON.parse(result.stdout);
    assert.equal(envelope.review_id, id);
    assert.equal(envelope.findings.length, 1);
    const finding = envelope.findings[0];
    assert.equal(finding.id, findingId);
    assert.equal(finding.summary, summary);
    assert.equal(finding.decision?.decision, decision);
    assert.equal(finding.wont_fix?.reason, `${label} registry`);
    assert.equal(finding.resolution?.fix_invocation_id, `${label}-fix`);
  }
  const archived = { summary: 'archived review excerpt', decision: 'defer', label: 'historical' };

  await t.test('infers a copied nested archive owner without a registry', () => {
    for (const kind of ['decision', 'fix', 'archived fix']) {
      const copied = path.join(root, 'copied ' + kind);
      const nested = path.join(copied, 'archive', 'older');
      mkdirSync(nested, { recursive: true });
      const selected = path.join(nested, reviewName);
      saveReview(nested, 'copied archive excerpt', '2025-12-01T00:00:00Z');
      if (kind === 'decision') {
        save(copied, `decisions-${id}.json`, { schema_version: 1, review_id: id, decisions: [{ finding_id: findingId, decision: 'defer' }] });
      } else {
        const fixDir = kind === 'archived fix' ? path.join(copied, 'archive', 'sibling') : copied;
        mkdirSync(fixDir, { recursive: true });
        save(fixDir, 'fix-copied.json', { invocation_id: 'copied-fix', source_review_id: id });
      }
      for (const selector of [[], ['--state-dir', copied]]) {
        const result = run(['--json', '--review-file', selected, ...selector]);
        assert.equal(result.status, 0, result.stderr);
        const [finding] = JSON.parse(result.stdout).findings;
        assert.equal(finding.summary, 'copied archive excerpt');
        if (kind === 'decision') assert.equal(finding.decision?.decision, 'defer');
        else assert.equal(finding.resolution?.fix_invocation_id, 'copied-fix');
      }
      assert.equal(run(['--json', '--review-file', selected, '--state-dir', other]).status, 64);
    }
  });

  await t.test('prefers a matching decision over a nearer unrelated registry', () => {
    const copied = path.join(root, 'copy with nested archive boundary');
    const inner = path.join(copied, 'archive', 'inner');
    const nested = path.join(inner, 'archive', 'older');
    mkdirSync(nested, { recursive: true });
    saveReview(nested, 'competing archive excerpt', '2025-12-01T00:00:00Z');
    save(inner, 'wont-fix-registry.json', []);
    save(copied, `decisions-${id}.json`, { schema_version: 1, review_id: id, decisions: [{ finding_id: findingId, decision: 'defer' }] });
    const selected = path.join(nested, reviewName);
    const result = run(['--json', '--review-file', selected]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).findings[0].decision?.decision, 'defer');
    assert.equal(run(['--json', '--review-file', selected, '--state-dir', inner]).status, 64);
  });

  await t.test('rejects conflicting --state-dir even when both IDs match', () => {
    const result = run(['--review-file', archivedReview, '--json', '--state-dir', other]);
    const mixedDecision = result.status === 0 ? JSON.parse(result.stdout).findings[0].decision?.decision : null;
    assert.equal(result.status, 64, `expected conflict; if loaded, the decision was ${mixedDecision}`);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /--state-dir.*--review-file/);
  });

  await t.test('loads own companions for direct, archived and aliased paths', () => {
    loaded(run(['--json', '--review-file', activeReview]), { ...archived, summary: 'active review excerpt' });
    loaded(run(['--json', '--review-file', activeReview, '--state-dir', historical]), { ...archived, summary: 'active review excerpt' });
    loaded(run(['--json', '--review-file', archivedReview, '--state-dir', historical]), archived);
    const nested = { ...archived, summary: 'nested review excerpt' };
    loaded(run(['--json', '--review-file', path.join(nestedArchive, reviewName)]), nested);
    loaded(run(['--json', '--review-file', path.join(nestedArchive, reviewName), '--state-dir', historical]), nested);
    loaded(run(['--json', '--review-file', './archive alias/./' + reviewName, '--state-dir', './store alias/.']), archived);
    loaded(run(['--json', '--review-file', './review alias.json', '--state-dir', './archive alias/..']), archived);
    const invalid = run(['--json', '--review-file', archivedReview, '--state-dir', path.dirname(archivedReview)]);
    assert.equal(invalid.status, 64, invalid.stderr);
    const html = run(['--html', '--review-file', archivedReview]);
    assert.equal(html.status, 0, html.stderr);
    assert.match(html.stdout, /archived review excerpt/);
    assert.doesNotMatch(html.stdout, /active review excerpt|other review excerpt/);
  });

  await t.test('rejects incompatible selectors and multi-review modes', () => {
    // Sentinel instead of the real Inbox helper: never start a server, even on RED.
    const inboxSentinel = path.join(root, 'no-inbox.mjs');
    writeFileSync(inboxSentinel, 'throw new Error("Inbox helper must not run");\n');
    for (const args of [[id, '--json'], ['--review-id', id, '--json'], ['--list'], ['--browser'], ['--inbox']]) {
      const result = run(['--review-file', archivedReview, ...args], { AIVV_ACTION_INBOX_SCRIPT: inboxSentinel });
      assert.equal(result.status, 64, args.join(' ') + '\n' + result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /--review-file/);
    }
  });

  for (const [name, args, diagnostic] of [
    ['duplicate state selectors', ['--review-file', archivedReview, '--state-dir', other, '--state-dir', historical, '--json'], /--state-dir.*(?:once|duplicate)/],
    ['duplicate explicit files', ['--review-file', activeReview, '--review-file', archivedReview, '--json'], /--review-file.*(?:once|duplicate)/],
    ['duplicate named IDs', ['--review-id', 'missing', '--review-id', id, '--state-dir', other, '--json'], /review ID.*(?:once|duplicate)/],
    ['positional then named ID', ['missing', '--review-id', id, '--state-dir', other, '--json'], /review ID.*(?:once|duplicate)/],
    ['overridden list mode', ['--review-file', archivedReview, '--list', '--json'], /--review-file.*--list/],
    ['overridden browser mode', ['--browser', '--summary', '--review-file', archivedReview], /--review-file.*--browser/],
  ]) {
    await t.test(`rejects ${name}`, () => {
      const result = run(args);
      assert.equal(result.status, 64, `expected usage error; stdout: ${result.stdout.slice(0, 400)}; stderr: ${result.stderr}`);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, diagnostic);
    });
  }

  await t.test('keeps the selected file through TUI delegation and fallback', () => {
    const fzf = path.join(bin, 'fzf');
    writeFileSync(fzf, '#!/bin/bash\nif [ "$1" = --version ]; then echo 0.99; else jq -r \'.findings[0] | [.summary, .decision.decision] | @tsv\' "$AIVV_TUI_TMPDIR/findings.json"; cat >/dev/null; fi\n', { mode: 0o700 });
    const tui = run(['--tui', '--review-file', archivedReview, '--state-dir', historical]);
    assert.equal(tui.status, 0, tui.stderr);
    assert.equal(tui.stdout.trim(), 'archived review excerpt\tdefer');
    writeFileSync(fzf, '#!/bin/bash\necho 0.20\n');
    const fallback = run(['--tui', '--review-file', archivedReview, '--state-dir', historical]);
    const summary = run(['--summary', '--review-file', archivedReview, '--state-dir', historical]);
    assert.equal(fallback.status, 0, fallback.stderr);
    assert.equal(summary.status, 0, summary.stderr);
    assert.match(fallback.stderr, /falling back to --summary/);
    assert.equal(fallback.stdout, summary.stdout);
  });

  await t.test('rejects newline paths before using a truncated review or source store', async (t) => {
    const plainStore = path.join(root, 'newline store');
    const newlineStore = `${plainStore}\n`;
    for (const [dir, label] of [[plainStore, 'sibling'], [newlineStore, 'intended']]) {
      mkdirSync(dir);
      saveCompanions(dir, label, 'defer');
      saveReview(path.join(dir, 'archive'), `${label} archived review`, '2026-01-01T00:00:00Z');
    }
    const plainFile = path.join(plainStore, 'archive', reviewName);
    const newlineFile = `${plainFile}\n`;
    save(path.dirname(newlineFile), path.basename(newlineFile), {
      id, findings: [{ id: findingId, severity: 'MAJOR', summary: 'intended newline review', fingerprint }],
    });
    const archiveAlias = path.join(target, 'newline-store archive alias');
    symlinkSync(path.join(newlineStore, 'archive'), archiveAlias, 'dir');
    const tBefore = [snapshot(plainStore), snapshot(newlineStore)];
    for (const [name, file] of [['filename', newlineFile], ['physical archive source directory', path.join(archiveAlias, reviewName)]]) {
      for (const mode of ['default', '--json', '--summary', '--html', '--tui']) {
        await t.test(`${name}: ${mode}`, () => {
          const result = run(['--review-file', file, ...(mode === 'default' ? [] : [mode])]);
          assert.equal(result.status, 64, `expected usage error; stdout: ${result.stdout.slice(0, 400)}; stderr: ${result.stderr}`);
          assert.equal(result.stdout, '');
          assert.match(result.stderr, /--review-file.*newline.*(?:copy|rename)/i);
        });
      }
    }
    assert.deepEqual([snapshot(plainStore), snapshot(newlineStore)], tBefore);
  });

  await t.test('keeps discovered history, explicit ID selection and the automatic HTML hook working', () => {
    loaded(run(['--json', 'collis']), { ...archived, summary: 'active review excerpt' });
    loaded(run(['--json']), { ...archived, summary: 'active review excerpt' });
    loaded(run(['--json', '--review-id', id, '--state-dir', other]), {
      summary: 'other review excerpt', decision: 'fix', label: 'other',
    });
    const storageHelper = path.join(runtime, 'tools/storage-paths.mjs');
    const resolved = spawnSync(process.execPath, [storageHelper, 'resolve', '--target', target], {
      cwd: target, env, encoding: 'utf8', timeout: 30_000,
    });
    assert.ifError(resolved.error);
    assert.equal(resolved.status, 0, resolved.stderr);
    const contextFile = path.join(root, 'context.json');
    writeFileSync(contextFile, resolved.stdout);
    const context = JSON.parse(resolved.stdout);
    // Populate only disposable records; no store initialization or writer lock.
    assert.ok(context.state_dir.startsWith(home + path.sep));
    assert.ok(context.reports_dir.startsWith(home + path.sep));
    mkdirSync(context.state_dir, { recursive: true });
    saveCompanions(context.state_dir, 'hook', 'needs_info');
    saveReview(context.state_dir, 'hook review excerpt', '2026-04-01T00:00:00Z');
    const hookBefore = snapshot(context.state_dir);
    const output = path.join(context.reports_dir, `review-${id}.html`);
    const html = run(['--state-dir', context.state_dir, '--storage-context', contextFile, '--review-id', id, '--html', '-o', output]);
    assert.equal(html.status, 0, html.stderr);
    assert.match(readFileSync(output, 'utf8'), /hook review excerpt/);
    assert.deepEqual(snapshot(context.state_dir), hookBefore);
  });
  assert.deepEqual([snapshot(historical), snapshot(other)], before);
  await t.test('loads nested external archived review and fix from the locked snapshot', () => {
    const helper = path.join(runtime, 'tools/storage-paths.mjs');
    const externalHome = path.join(root, 'external-home');
    mkdirSync(externalHome);
    const externalEnv = { HOME: externalHome, XDG_STATE_HOME: path.join(externalHome, 'state'), XDG_CACHE_HOME: path.join(externalHome, 'cache') };
    const ensured = spawnSync(process.execPath, [helper, 'ensure', '--target', target],
      { env: { ...env, ...externalEnv }, encoding: 'utf8' });
    assert.equal(ensured.status, 0, ensured.stderr);
    const { state_dir: state } = JSON.parse(ensured.stdout);
    const nested = path.join(state, 'archive', 'older');
    mkdirSync(nested, { recursive: true });
    saveReview(nested, 'external archived review', '2025-12-01T00:00:00Z');
    const newestFix = '2026-12-12T01-00-00-0001';
    save(nested, `fix-${newestFix}.json`, { invocation_id: newestFix, source_review_id: id, invoked_at: '2026-12-12T01:00:00.900Z' });
    const lastArchive = path.join(state, 'archive', 'z-last');
    mkdirSync(lastArchive);
    save(lastArchive, 'fix-2026-12-12T01-00-00-ffff.json', {
      invocation_id: '2026-12-12T01-00-00-ffff', source_review_id: id, invoked_at: '2026-12-12T01:00:00.100Z',
    });
    save(lastArchive, 'fix-2025-01-01T01-00-00-0001.json', {
      invocation_id: '2025-01-01T01-00-00-0001', source_review_id: id,
    });
    save(state, `decisions-${id}.json`, { schema_version: 1, review_id: id, decisions: [{ finding_id: findingId, decision: 'defer' }] });
    const command = run(['--json', '--review-file', path.join(nested, reviewName), '--state-dir', state], externalEnv);
    assert.equal(command.status, 0, command.stderr);
    const [finding] = JSON.parse(command.stdout).findings;
    assert.equal(finding.summary, 'external archived review');
    assert.equal(finding.decision?.decision, 'defer');
    assert.equal(finding.resolution?.fix_invocation_id, newestFix);
    save(state, 'fix-2024-01-01T01-00-00-0001.json', {
      invocation_id: '2024-01-01T01-00-00-0001', source_review_id: id,
    });
    const again = run(['--json', '--review-file', path.join(nested, reviewName)], externalEnv);
    assert.equal(again.status, 0, again.stderr);
    assert.equal(JSON.parse(again.stdout).findings[0].resolution?.fix_invocation_id, '2024-01-01T01-00-00-0001');
  });


});
