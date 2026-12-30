#!/usr/bin/env node

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './support/no-outer-git.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pluginRoot = path.join(repoRoot, 'plugin');

function readJson(relativePath) {
  return JSON.parse(readFileSync(path.join(repoRoot, relativePath), 'utf8'));
}

const codexPlugin = readJson('plugin/plugin.json');
const codexMarketplace = readJson('.agents/plugins/marketplace.json');
const claudePlugin = readJson('plugin/.claude-plugin/plugin.json');
const claudeMarketplace = readJson('.claude-plugin/marketplace.json');

assert.equal(codexMarketplace.plugins.length, 1);
assert.equal(codexMarketplace.plugins[0].name, codexPlugin.name);
assert.equal(codexMarketplace.plugins[0].source.path, './plugin');
assert.equal(claudeMarketplace.plugins.length, 1);
assert.equal(claudeMarketplace.plugins[0].name, claudePlugin.name);
assert.equal(claudeMarketplace.plugins[0].source, './plugin');
assert.equal(claudePlugin.version, undefined, 'relative Claude plugins take their version from the marketplace');
assert.equal(claudeMarketplace.plugins[0].version, codexPlugin.version);
assert.equal(codexPlugin.extensions['com.openai'].hooks, undefined, 'the command check knows only Claude Code agents; Codex users would be asked to trust a hook that does nothing');

for (const relativePath of [
  codexPlugin.extensions['com.openai'].interface.composerIcon,
  codexPlugin.extensions['com.openai'].interface.logo,
  claudePlugin.icon,
  'skills/aivv/SKILL.md',
  '.aivv/runtime-contract.md',
]) {
  assert.ok(existsSync(path.join(pluginRoot, relativePath.replace(/^\.\//, ''))), `missing packaged path: ${relativePath}`);
}

for (const host of ['antigravity', 'claude-code', 'codex', 'hermes-agent']) {
  assert.ok(existsSync(path.join(pluginRoot, `.aivv/platform-adapters/${host}.md`)), `missing ${host} adapter`);
}

for (const skill of ['aivv', 'aivv-fix', 'aivv-view', 'aivv-calibrate', 'methodology']) {
  assert.ok(existsSync(path.join(pluginRoot, `skills/${skill}/SKILL.md`)), `missing canonical ${skill} skill`);
}

const antigravityAdapter = readFileSync(path.join(pluginRoot, '.aivv/platform-adapters/antigravity.md'), 'utf8');
assert.match(antigravityAdapter, /invoke_subagent/, 'Antigravity adapter must map subagent dispatch to invoke_subagent');
assert.match(antigravityAdapter, /TypeName:\s*"research"/, 'Antigravity adapter must use built-in research subagent for read-only roles');
assert.match(antigravityAdapter, /\| `can_enforce_readonly` \| `partial` \|/, 'Antigravity adapter must not claim an independently verified denial boundary');

const hermesAdapter = readFileSync(path.join(pluginRoot, '.aivv/platform-adapters/hermes-agent.md'), 'utf8');
assert.match(hermesAdapter, /\$\{HERMES_SKILL_DIR\}/, 'Hermes adapter must use Hermes skill-dir substitution');
assert.match(hermesAdapter, /skill_view[\s\S]*read_file/, 'Hermes adapter must distinguish in-skill and cross-root references');
assert.match(hermesAdapter, /\| `can_enforce_readonly` \| `unsupported` \|/, 'agents of Hermes have tools that write');

const installGuide = readFileSync(path.join(repoRoot, 'INSTALL.md'), 'utf8');
assert.match(installGuide, /agy plugin install/, 'installation guide should document Antigravity plugin install');
assert.match(hermesAdapter, /skills:\n +external_dirs:\n +- \/absolute\/path\/to\/AIVV\/plugin\/skills\n/,
  'the setup must write a list: `hermes config set` stores one as plain text, and Hermes then finds no skills');
assert.ok(hermesAdapter.split('\n').some((line) => line.includes('git clone') && line.includes('github.com/iliaim/AIVV')
  && /--branch main\b/.test(line)), 'Hermes setup should clone the canonical public repository at its main branch');

for (const skill of ['aivv', 'aivv-fix', 'aivv-view', 'aivv-calibrate']) {
  const content = readFileSync(path.join(pluginRoot, `skills/${skill}/SKILL.md`), 'utf8');
  assert.match(content, /HERMES-AGENT-SPECIFIC[\s\S]*(\$\{HERMES_SKILL_DIR\}|hermes-agent\.md)/, `${skill} must say where its files are on Hermes`);
  if (skill === 'aivv' || skill === 'aivv-fix') {
    assert.match(content, /ANTIGRAVITY-SPECIFIC[\s\S]*antigravity\.md/, `${skill} must send Antigravity to its page`);
  }
}

const settingsPage = readFileSync(path.join(pluginRoot, '.aivv/configuration.md'), 'utf8');
for (const setting of Object.keys(readJson('plugin/.aivv/schemas/config.schema.json').properties)) {
  const name = setting.startsWith('auth_mode_') ? 'auth_mode_<provider ID>' : setting;
  assert.ok(settingsPage.includes(`\`${name}\``), `${setting} is missing on the settings page (.aivv/configuration.md)`);
}

console.log('plugin package: host-adapter assets and canonical skills are present; Claude/Codex marketplaces resolve the shared package');

// Git for Windows writes text files with Windows line ends unless the repository says otherwise. Bash,
// jq and some of the tools cannot read them then.
const clone = mkdtempSync(path.join(tmpdir(), 'aivv-line-ends-'));
try {
  copyFileSync(path.join(repoRoot, '.gitattributes'), path.join(clone, '.gitattributes'));
  copyFileSync(path.join(pluginRoot, 'skills/aivv-view/scripts/view.sh'), path.join(clone, 'view.sh'));
  for (const command of [['init', '-q'], ['add', '.'], ['checkout-index', '--prefix=clone/', 'view.sh']]) {
    const { status, stderr } = spawnSync('git', ['-c', 'core.autocrlf=true', ...command], { cwd: clone, encoding: 'utf8' });
    assert.equal(status, 0, stderr);
  }
  assert.ok(!readFileSync(path.join(clone, 'clone/view.sh'), 'utf8').includes('\r'), 'a clone on Windows keeps the line ends');
} finally {
  rmSync(clone, { recursive: true, force: true });
}
