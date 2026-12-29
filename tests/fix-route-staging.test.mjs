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
        AIVV_ROOT: '', CLAUDE_PLUGIN_ROOT: '', PLUGIN_ROOT: '', AIVV_RUNTIME_ROOT_HELPER: '',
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
  const manual = handoff.split('<!-- ANTIGRAVITY-SPECIFIC -->')[1].split('## Stale-Cache Canary')[0];
  for (const flag of ['--target', '--dry-run', '--root-review-id', '--outer-cycle']) assert.ok(manual.includes(flag));
  assert.match(manual, /withhold\nthe command/);
  const solo = readReview('review-dispatch-lifecycle.md').split('## Case A: N = 1')[1].split('## Case B')[0];
  assertOrdered(solo, ['Set `output_consumed:true` when the result is integrated', 'publication attempt, including on halt']);
});

test('Antigravity manual fix and viewer outputs share the independent fresh-session gate', () => {
  const read = file => readFileSync(path.join(plugin, file), 'utf8');
  const adapter = read('.aivv/platform-adapters/antigravity.md');
  const gate = adapter.split('### Fresh-session command gate')[1].split('## Tool name mapping')[0];
  assert.match(gate, /independent evidence\s+that the proposed command's normal fresh-session routing/);
  assert.match(gate, /same target and `instance_key` and can read the\s+exact saved review/);
  assert.match(gate, /Do not run remediation\s+just to establish that proof/);
  assert.match(gate, /preserves policy\s+lookup provenance; never carry over write approval/);
  assert.match(gate, /context in the current session is not that evidence/);
  assert.match(gate, /If any required proof is missing, withhold the\s+command/);
  assert.match(gate, /Do not offer an internal context handle or\s+`target\.json` as a supported portable handoff/);

  const handoff = read('skills/aivv/references/auto-chain-handoff.md');
  const viewer = read('skills/aivv/references/viewer-hook.md').split('### Manual viewer command')[1];
  const gateLink = '(../../../.aivv/platform-adapters/antigravity.md#fresh-session-command-gate)';
  assert.ok(handoff.split('<!-- ANTIGRAVITY-SPECIFIC -->')[1].split('## Stale-Cache Canary')[0].includes(gateLink));
  assert.match(handoff, /Suggest manual `\/aivv-fix` only if the host's handoff rules allow it/);
  assert.ok(handoff.includes('[manual viewer command rules](viewer-hook.md#manual-viewer-command)'));
  assert.ok(viewer.includes(gateLink));
  assert.ok(read('skills/aivv/references/review-log-schema.md')
    .includes('[manual viewer command rules](viewer-hook.md#manual-viewer-command) also allow it.'));
  assert.match(viewer, /withhold the command;\s+show the saved review ID and blocker, plus the report path if one already exists/);
});

test('the storage contract says that reading takes a transient lock', () => {
  const reads = readFileSync(path.join(plugin, '.aivv/target-resolution.md'), 'utf8')
    .split('## Executable read boundary')[1].split('## Executable mutation boundary')[0];
  assert.match(reads, /`list` and `read` create a transient\s+`\.storage-lock\/` directory and `owner\.json` and remove them on normal exit/);
  assert.match(reads, /wont-fix registry matching view must retain their locked import\s+visibility checks/);
});
