import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../plugin/tools/aivv-calibrate.mjs', import.meta.url));

// Runs the report over a project whose only calibration records are the ones given.
function report(t, records) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'aivv-calibrate-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'project');
  mkdirSync(path.join(target, '.aivv/calibration'), { recursive: true });
  writeFileSync(path.join(target, '.aivv/calibration/code.jsonl'), records.map((record) => `${JSON.stringify(record)}\n`).join(''));
  const env = { ...process.env, HOME: root, XDG_STATE_HOME: path.join(root, 'state'), XDG_DATA_HOME: path.join(root, 'data'), XDG_CACHE_HOME: path.join(root, 'cache'), LOCALAPPDATA: path.join(root, 'local') };
  const done = spawnSync(process.execPath, [tool, '--target', target], { encoding: 'utf8', env });
  assert.equal(done.status, 0, done.stderr);
  return done.stdout;
}

test('percentages in the report match the counts behind them', (t) => {
  const many = (count, record) => Array.from({ length: count }, () => record);
  const output = report(t, [
    ...many(29, { kind: 'false_positive', likelihood: 'PROBABLE', manifestation: 'not_observed' }),
    ...many(14, { kind: 'true_positive', likelihood: 'PROBABLE', manifestation: 'not_observed' }),
    ...many(57, { kind: 'true_positive', likelihood: 'PROBABLE', manifestation: 'observed' }),
  ]);
  assert.match(output, /FP rate .*: 29% \(N=100\)/);
  assert.match(output, /TP rate .*: 71% \(N=100\)/);
  assert.match(output, /PROBABLE: 57\/100 manifestation observed \(57%\)/);
});
