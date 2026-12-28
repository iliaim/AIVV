// The provider gate decides what may leave this machine for an outside model.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { assessProviderTrust, redactProviderDiagnostic, writeProviderTrustMemory } from '../plugin/tools/provider-trust.mjs';

const assess = (source, options = {}) => assessProviderTrust({ sourceList: [source], prompt: 'safe', memoryPath: path.join(os.tmpdir(), 'aivv-no-such-trust-memory.json'), ...options }).report;

test('credential files are blocked wherever they are and however their path is written', async (t) => {
  for (const source of [
    '.env', '.env.local', 'sub/.env.production', '/work/app/.env', 'certs/client.pem', '/work/app/tls/Server.KEY', 'store.p12',
    '.git/config', 'vendor/lib/.git/config', '/work/app/.git/config', '/home/dana/.ssh/id_ed25519', '/home/dana/.aws/credentials',
    'credentials.json', '/work/app/.aivv/state/review-1.json',
  ]) {
    await t.test(source, () => {
      const report = assess(source);
      assert.equal(report.allowed, false);
      assert.equal(report.blocked_paths[0].reason, 'default-denylist');
    });
  }
});

test('ordinary files are allowed', async (t) => {
  for (const source of ['docs/release.v1.md', 'src/keyboard.ts', '.gitignore', '.github/workflows/ci.yml', 'docs/environment.md', '/work/app/src/token.ts']) {
    await t.test(source, () => assert.equal(assess(source).allowed, true));
  }
});

test('a user denylist entry covers a folder in every usual spelling', async (t) => {
  for (const entry of ['docs/private', 'docs/private/', 'docs/private/**']) {
    for (const source of ['docs/private/design.md', '/work/app/docs/private/2026/design.md']) {
      await t.test(`${entry} blocks ${source}`, () => {
        const report = assess(source, { denylist: [entry] });
        assert.equal(report.allowed, false);
        assert.equal(report.blocked_paths[0].reason, 'user-denylist');
      });
    }
    await t.test(`${entry} leaves docs/public.md alone`, () => assert.equal(assess('docs/public.md', { denylist: [entry] }).allowed, true));
  }
});

test('the prompt loses its secrets, and the report says how many without describing them', () => {
  const { prompt, report } = assessProviderTrust({ sourceList: ['app.js'], prompt: 'const password = "hunter2";\nconst token = getToken();' });
  assert.equal(prompt, 'const password = "[REDACTED:assigned-secret]";\nconst token = getToken();');
  assert.deepEqual(report.redactions, [{ kind: 'assigned-secret' }]);
});

test('provider diagnostics are redacted, escaped and kept within their byte limit', () => {
  assert.equal(redactProviderDiagnostic('GEMINI_API_KEY: provider-key-12345678'), 'GEMINI_API_KEY: [REDACTED:assigned-secret]');
  assert.equal(redactProviderDiagnostic('first\n\u001b[31mred\u001b[0m'), 'first\\n\\x1B[31mred\\x1B[0m');
  assert.equal(redactProviderDiagnostic('first\u009B31mred\u009D'), 'first\\x9B31mred\\x9D');
  assert.equal(redactProviderDiagnostic('é'.repeat(200), 101), 'é'.repeat(50));
});

test('sending to a different provider is reported as a change', (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'aivv-trust-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const memoryPath = path.join(folder, 'memory.json');
  writeProviderTrustMemory(assess('docs/a.md', { provider: 'google', memoryPath }), memoryPath);
  assert.deepEqual(assess('docs/a.md', { provider: 'google', memoryPath }).warnings, []);
  assert.equal(assess('docs/a.md', { provider: 'openai', memoryPath }).warnings[0].code, 'PROVIDER_TRUST_CHANGED');
});
