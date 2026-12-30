import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildRequestSettings } from '../plugin/tools/model-selection.mjs';

const plugin = fileURLToPath(new URL('../plugin', import.meta.url));

test('Anthropic probe and dispatch honor the selected transport', { skip: process.platform === 'win32' }, async t => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'aivv-cli-auth-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runtime = path.join(dir, 'plugin');
  cpSync(plugin, runtime, { recursive: true });
  const dispatch = path.join(runtime, 'tools', 'dispatch.mjs');
  const trace = path.join(dir, 'trace');
  const spy = path.join(dir, 'fetch.cjs');
  writeFileSync(path.join(dir, 'claude'), [
    '#!/bin/sh',
    'if [ "$1" = "--version" ]; then',
    '  printf "version\\n" >> "$TRACE"',
    '  [ "$CLI_STATE" != unavailable ]; exit $?',
    'fi',
    'printf "cli\\n" >> "$TRACE"',
    'if [ -n "${ANTHROPIC_API_KEY+x}" ]; then printf "inherited-key\\n" >> "$TRACE"; fi',
    'if [ "$CLI_STATE" = refused-early ]; then echo "Not logged in" >&2; exit 1; fi',
    'while IFS= read -r line; do :; done',
    'if [ "$CLI_STATE" = refused ]; then echo "Not logged in" >&2; exit 1; fi',
    'printf \'{"findings":[]}\\n\'',
    '',
  ].join('\n'), { mode: 0o700 });
  writeFileSync(spy, [
    'const {appendFileSync} = require("node:fs");',
    'global.fetch = async (url) => {',
    '  appendFileSync(process.env.TRACE, "api\\n");',
    '  const data = url.endsWith("/models") ? {data: [{id: "fixture"}]}',
    '    : {content: [{type: "text", text: JSON.stringify({findings: []})}]};',
    '  return {ok: true, status: 200, json: async () => data};',
    '};',
  ].join('\n'));

  function run(mode, { probe = false, state = 'ok', key = '', native = false, input = 'Review this disposable fixture.' } = {}) {
    writeFileSync(trace, '');
    const args = probe ? ['--probe'] : ['--model', 'claude-sonnet-4-6', '--reviewer-id', 'fixture'];
    const result = spawnSync(process.execPath, ['--require', spy, dispatch, '--provider', 'anthropic',
      '--auth-mode', mode, '--provider-egress-consent', ...args], {
      cwd: dir, input, encoding: 'utf8', timeout: 15000,
      env: { ...process.env, PATH: dir, HOME: dir, TRACE: trace, CLI_STATE: state, ANTHROPIC_API_KEY: key,
        CLAUDECODE: native ? '1' : '', CLAUDE_CODE_SESSION_ID: '', AIVV_FORCE_CLI_DISPATCH: '', NODE_OPTIONS: '' },
    });
    assert.ifError(result.error);
    return { ...result, transport: readFileSync(trace, 'utf8').trim().split('\n').filter(Boolean) };
  }

  for (const probe of [true, false]) await t.test(probe ? 'probe' : 'dispatch', () => {
    const cli = run('cli', { probe });
    assert.equal(cli.status, 0, cli.stderr);
    assert.deepEqual(cli.transport, probe ? ['version'] : ['version', 'cli']);

    const missing = run('cli', { probe, state: 'unavailable', key: 'fixture-key' });
    assert.equal(missing.status, 3, missing.stderr);
    assert.match(missing.stderr, /No program to reach Anthropic was found/);
    assert.deepEqual(missing.transport, ['version']);

    const automatic = run('auto', { probe, state: 'unavailable', key: 'fixture-key' });
    assert.equal(automatic.status, 0, automatic.stderr);
    assert.deepEqual(automatic.transport, ['version', 'api']);

    const api = run('api_key', { probe, key: 'fixture-key', native: true });
    assert.equal(api.status, 0, api.stderr);
    assert.deepEqual(api.transport, ['api']);

    const native = run('auto', { probe, native: true });
    assert.equal(native.status, probe ? 0 : 4, native.stderr);
    assert.match(native.stdout + native.stderr, /Agent tool/);
    assert.deepEqual(native.transport, []);

    const nested = run('cli', { probe, key: 'fixture-key', native: true });
    assert.equal(nested.status, 4, nested.stderr);
    assert.match(nested.stderr, /Agent tool/);
    assert.deepEqual(nested.transport, []);
  });

  await t.test('the check before a dispatch uses the same sign-in as the dispatch', () => {
    const doc = readFileSync(path.join(runtime, 'skills/aivv/references/multi-model-dispatch.md'), 'utf8');
    assert.match(doc, /dispatch\.mjs" --probe --provider "\$provider" --auth-mode "\$provider_auth_mode"/);
    const mode = buildRequestSettings({
      provider_auth_modes: { anthropic: 'cli' },
      auth_mode: 'api_key',
    }).effective_auth_modes.anthropic;
    const probe = run(mode, { probe: true, state: 'unavailable', key: 'fixture-key' });
    const dispatch = run(mode, { state: 'unavailable', key: 'fixture-key' });
    for (const result of [probe, dispatch]) {
      assert.equal(result.status, 3, result.stderr);
      assert.deepEqual(result.transport, ['version']);
    }
    assert.equal(buildRequestSettings({ auth_mode_anthropic: 'cli' }).effective_auth_modes.anthropic, 'cli');
    const apiMode = buildRequestSettings({ auth_mode: 'api_key' }).effective_auth_modes.anthropic;
    assert.equal(apiMode, 'api_key');
    for (const probe of [true, false]) {
      const result = run(apiMode, { probe, key: 'fixture-key', native: true });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(result.transport, ['api']);
    }
    assert.equal(buildRequestSettings().effective_auth_modes.anthropic, 'auto');
  });

  const configuredKey = run('cli', { key: 'fixture-key' });
  assert.equal(configuredKey.status, 0, configuredKey.stderr);
  assert.deepEqual(configuredKey.transport, ['version', 'cli']);
  const earlyRefusal = run('cli', {
    state: 'refused-early', key: 'fixture-key', input: 'Synthetic fixture text. '.repeat(50000),
  });
  assert.equal(earlyRefusal.status, 3, earlyRefusal.stderr);
  assert.match(earlyRefusal.stderr, /`claude` failed/);
  assert.deepEqual(earlyRefusal.transport, ['version', 'cli']);
  const refused = run('cli', { state: 'refused', key: 'fixture-key' });
  assert.equal(refused.status, 3, refused.stderr);
  assert.match(refused.stderr, /`claude` failed/);
  assert.deepEqual(refused.transport, ['version', 'cli']);
  const fallback = run('auto', { state: 'refused', key: 'fixture-key' });
  assert.equal(fallback.status, 0, fallback.stderr);
  assert.deepEqual(fallback.transport, ['version', 'cli', 'inherited-key', 'api']);
});
