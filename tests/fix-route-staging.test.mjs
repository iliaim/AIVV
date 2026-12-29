import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
const fix = 'skills/aivv-fix';
const assets = [
  `${fix}/references/fix-flags.md`,
  '.aivv/target-resolution.md',
  '.aivv/platform-adapters/hermes-agent.md',
  'skills/aivv/SKILL.md',
];

function assertOrdered(doc, markers) {
  let previous = -1;
  for (const marker of markers) {
    const index = doc.indexOf(marker);
    assert.ok(index > previous, `${marker} must appear in order`);
    previous = index;
  }
}

test('fix native and standalone read contract uses only the preflighted runtime from unrelated cwd', (t) => {
  const sandbox = realpathSync(mkdtempSync(path.join(tmpdir(), 'aivv-fix-route-')));
  t.after(() => rmSync(sandbox, { recursive: true, force: true }));
  const unrelated = path.join(sandbox, 'unrelated');
  const native = path.join(sandbox, 'native');
  const codex = path.join(sandbox, 'custom-codex');
  const runtime = path.join(codex, 'aivv-runtime');
  const standalone = path.join(codex, fix);
  mkdirSync(unrelated);
  cpSync(plugin, native, { recursive: true });
  cpSync(plugin, runtime, { recursive: true });
  cpSync(path.join(plugin, fix), standalone, { recursive: true });
  cpSync(path.join(plugin, '.aivv/runtime-root.mjs'), path.join(standalone, '.aivv/runtime-root.mjs'));
  const stale = 'stale standalone copy\n';
  writeFileSync(path.join(standalone, 'references/fix-flags.md'), stale);
  writeFileSync(path.join(standalone, '.aivv/target-resolution.md'), stale);
  assert.equal(existsSync(path.resolve(standalone, '../../.aivv/target-resolution.md')), false,
    'the native Markdown link is not a standalone lookup');

  function preflight(helper, skillDir) {
    return spawnSync(process.execPath, [helper, '--preflight', 'aivv-fix', skillDir], {
      cwd: unrelated,
      encoding: 'utf8',
      env: {
        ...process.env,
        AIVV_ROOT: '', CLAUDE_PLUGIN_ROOT: '', PLUGIN_ROOT: '',
        SKILL_BASE_DIR: '', CODEX_HOME: '',
      },
    });
  }

  const linkedSkills = path.join(unrelated, 'skills link');
  symlinkSync(path.join(native, 'skills'), linkedSkills, 'junction');
  const nativeSkill = path.join(linkedSkills, 'aivv-fix');
  const nativeRoot = path.resolve(realpathSync(nativeSkill), '../..');
  const nativeResult = preflight(path.join(nativeRoot, '.aivv/runtime-root.mjs'), nativeSkill);
  const standaloneHelper = path.join(standalone, '.aivv/runtime-root.mjs');
  const standaloneResult = preflight(standaloneHelper, standalone);
  for (const [result, expected] of [[nativeResult, native], [standaloneResult, runtime]]) {
    assert.equal(result.status, 0, result.stderr);
    const pinned = result.stdout.trim();
    assert.equal(pinned, expected);
    for (const asset of assets) {
      assert.equal(readFileSync(path.join(pinned, asset), 'utf8'), readFileSync(path.join(plugin, asset), 'utf8'));
    }
  }

  for (const asset of assets.slice(0, 2)) {
    const missing = path.join(runtime, asset);
    rmSync(missing);
    const failed = preflight(standaloneHelper, standalone);
    assert.equal(failed.status, 3);
    assert.equal(failed.stdout, '', 'do not pin a root that lacks a required asset');
    assert.ok(failed.stderr.includes(missing), failed.stderr);
    assert.match(failed.stderr, /AIVV_INSTALLATION_INCOMPLETE.*No alternate runtime root was used\./);
    assert.equal(failed.stderr.trim().split('\n').length, 1);
    cpSync(path.join(plugin, asset), missing);
  }
});

test('prepare review decisions before publishing; clean up and preserve handoff boundaries', () => {
  const readReview = file => readFileSync(path.join(plugin, 'skills/aivv/references', file), 'utf8');
  const workflow = readReview('orchestration-workflow.md').split('## Step 7.5: Review Log')[1];
  assertOrdered(workflow, ['record `decision_checkpoint`', 'storage-paths.mjs publish-review', '## Step 7.5.5: Cleanup', '## Step 8: Auto-Chain']);
  assert.match(workflow, /Do not open the viewer or chain to fix on a lock-cleanup warning/);
  const handoff = readReview('auto-chain-handoff.md');
  assert.match(handoff, /no fix handoff requested, record\n`required: false`/);
  const command = handoff.split('## Durable Handoff')[1].split('## Stale-Cache Canary')[0];
  for (const flag of ['--review-id', '--target', '--dry-run', '--root-review-id', '--outer-cycle']) assert.ok(command.includes(flag), flag);
  assert.match(command, /Permission to change files is never handed over/);
  const solo = readReview('review-dispatch-lifecycle.md').split('## Case A: N = 1')[1].split('## Case B')[0];
  assertOrdered(solo, ['Set `output_consumed:true` when the result is integrated', 'publication attempt, including on halt']);
});
