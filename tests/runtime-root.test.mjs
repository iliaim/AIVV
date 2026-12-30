#!/usr/bin/env node

import assert from 'node:assert/strict';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resolverSource = path.join(root, 'plugin/.aivv/runtime-root.mjs');
// The resolver reports symlink-free paths, so compare against the real temp
// directory (macOS links /var to /private/var).
const temporaryRoot = realpathSync(mkdtempSync(path.join(tmpdir(), 'aivv-runtime-root-')));

function makeRuntimeRoot(runtimeRoot) {
  mkdirSync(path.join(runtimeRoot, '.aivv'), { recursive: true });
  mkdirSync(path.join(runtimeRoot, 'tools'), { recursive: true });
  writeFileSync(path.join(runtimeRoot, 'tools/pre-write-validator.mjs'), '');
  const resolver = path.join(runtimeRoot, '.aivv/runtime-root.mjs');
  copyFileSync(resolverSource, resolver);
  return resolver;
}

function resolve(resolver, { skillDir = '', ...env }) {
  const result = spawnSync(process.execPath, [resolver, '--print', skillDir], {
    encoding: 'utf8',
    env: {
      ...process.env,
      AIVV_ROOT: '',
      CLAUDE_PLUGIN_ROOT: '',
      PLUGIN_ROOT: '',
      SKILL_BASE_DIR: '',
      ...env,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function preflight(resolver, profile, { skillDir = '', ...env }) {
  return spawnSync(process.execPath, [resolver, '--preflight', profile, skillDir], {
    encoding: 'utf8',
    env: {
      ...process.env,
      AIVV_ROOT: '',
      CLAUDE_PLUGIN_ROOT: '',
      PLUGIN_ROOT: '',
      SKILL_BASE_DIR: '',
      ...env,
    },
  });
}

try {
  const codexHome = path.join(temporaryRoot, 'codex-home');
  const legacyRuntime = path.join(codexHome, 'aivv-runtime');
  makeRuntimeRoot(legacyRuntime);

  const pluginRoot = path.join(temporaryRoot, 'plugin-cache', 'aivv', '0.2.2');
  const pluginResolver = makeRuntimeRoot(pluginRoot);
  const pluginSkill = path.join(pluginRoot, 'skills', 'aivv');
  mkdirSync(pluginSkill, { recursive: true });

  assert.equal(
    resolve(pluginResolver, { CODEX_HOME: codexHome, skillDir: pluginSkill }),
    pluginRoot,
    'a plugin skill should use its packaged runtime before a legacy user runtime',
  );
  assert.equal(
    resolve(pluginResolver, { CODEX_HOME: codexHome, PLUGIN_ROOT: pluginRoot }),
    pluginRoot,
    'PLUGIN_ROOT should identify the active plugin package before a legacy user runtime',
  );
  // Other tools use these names too, and a project can have its own .aivv folder.
  const unrelatedRoot = path.join(temporaryRoot, 'unrelated');
  mkdirSync(path.join(unrelatedRoot, '.aivv'), { recursive: true });
  for (const name of ['CLAUDE_PLUGIN_ROOT', 'PLUGIN_ROOT']) {
    assert.equal(
      resolve(pluginResolver, { [name]: unrelatedRoot, skillDir: pluginSkill }),
      pluginRoot,
      `${name} must not select a folder that is not an AIVV package`,
    );
  }

  const installedSkill = path.join(codexHome, 'skills', 'aivv');
  mkdirSync(installedSkill, { recursive: true });
  assert.equal(
    resolve(path.join(legacyRuntime, '.aivv/runtime-root.mjs'), { CODEX_HOME: codexHome, skillDir: installedSkill }),
    legacyRuntime,
    'the existing Codex installer layout should continue to resolve its external runtime',
  );

  const standaloneBase = path.join(temporaryRoot, 'standalone home');
  const standaloneSkill = path.join(standaloneBase, 'skills', 'aivv');
  mkdirSync(path.join(standaloneSkill, '.aivv'), { recursive: true });
  writeFileSync(path.join(standaloneSkill, 'SKILL.md'), '# standalone skill\n');
  copyFileSync(resolverSource, path.join(standaloneSkill, '.aivv/runtime-root.mjs'));
  const standaloneRuntime = path.join(standaloneBase, 'aivv-runtime');
  makeRuntimeRoot(standaloneRuntime);
  assert.equal(
    resolve(path.join(standaloneSkill, '.aivv/runtime-root.mjs'), { skillDir: standaloneSkill }),
    standaloneRuntime,
    'a standalone skill bootstrap must select its documented sibling runtime',
  );
  const bootstrapDir = path.join(standaloneSkill, '.aivv');
  const misplaced = preflight(path.join(bootstrapDir, 'runtime-root.mjs'), 'aivv', {
    AIVV_ROOT: bootstrapDir, skillDir: standaloneSkill,
  });
  assert.equal(misplaced.status, 3);
  assert.equal(misplaced.stdout, '');
  assert.match(misplaced.stderr, /AIVV_INSTALLATION_INCOMPLETE.*AIVV_ROOT.*\.aivv.*No alternate runtime root was used/);
  assert.equal(misplaced.stderr.trim().split(/\r?\n/).length, 1);

  const incompleteRoot = path.join(temporaryRoot, 'incomplete-selected-root');
  const incompleteResolver = makeRuntimeRoot(incompleteRoot);
  const incompletePreflight = preflight(incompleteResolver, 'aivv', {
    AIVV_ROOT: incompleteRoot,
    CODEX_HOME: codexHome,
  });
  assert.equal(incompletePreflight.status, 3);
  assert.match(incompletePreflight.stderr, /AIVV_INSTALLATION_INCOMPLETE/);
  assert.match(incompletePreflight.stderr, /platform-adapters\/hermes-agent\.md/,
    'an incomplete package should fail closed when the shared Hermes adapter is absent');
  assert.ok(incompletePreflight.stderr.length < 8192,
    'an installation diagnostic should fit within the host capture limit');
  assert.match(incompletePreflight.stderr, /No alternate runtime root was used/);
  assert.equal(incompletePreflight.stderr.trim().split(/\r?\n/).length, 1,
    'an incomplete selected root should stop once with one installation diagnostic');

  // A consumer that vendors AIVV under .agents/ and exposes it to Claude Code
  // through a symlinked skills folder must resolve the vendored copy, not a
  // separate (possibly stale) CODEX_HOME runtime (issue #34).
  const vendoredProject = path.join(temporaryRoot, 'vendored-project');
  const vendoredRoot = path.join(vendoredProject, '.agents');
  cpSync(path.join(root, 'plugin'), vendoredRoot, { recursive: true });
  mkdirSync(path.join(vendoredProject, '.claude'), { recursive: true });
  symlinkSync('../.agents/skills', path.join(vendoredProject, '.claude', 'skills'), 'dir');
  const staleCodexHome = path.join(temporaryRoot, 'stale-codex-home');
  const staleRuntime = path.join(staleCodexHome, 'aivv-runtime');
  cpSync(path.join(root, 'plugin'), staleRuntime, { recursive: true });
  rmSync(path.join(staleRuntime, 'tools', 'aivv-fix-records.mjs'));
  const symlinkedPreflight = preflight(path.join(vendoredRoot, '.aivv/runtime-root.mjs'), 'aivv-fix', {
    CODEX_HOME: staleCodexHome,
    skillDir: path.join(vendoredProject, '.claude', 'skills', 'aivv-fix'),
  });
  assert.equal(symlinkedPreflight.status, 0,
    `a skill loaded through a symlinked skills folder failed preflight: ${symlinkedPreflight.stderr}`);
  assert.equal(symlinkedPreflight.stdout.trim(), vendoredRoot,
    'a symlinked skills folder should resolve the installation the skill belongs to before CODEX_HOME');

  // Codex gets each skill with only the two files that find the runtime, which is beside it.
  cpSync(vendoredRoot, standaloneRuntime, { recursive: true });
  for (const skill of ['aivv', 'aivv-fix', 'aivv-view', 'aivv-calibrate']) {
    const installed = path.join(standaloneBase, 'skills', skill);
    cpSync(path.join(vendoredRoot, 'skills', skill), installed, { recursive: true });
    mkdirSync(path.join(installed, '.aivv'), { recursive: true });
    for (const file of ['runtime-root.md', 'runtime-root.mjs']) {
      copyFileSync(path.join(vendoredRoot, '.aivv', file), path.join(installed, '.aivv', file));
    }
  }
  const env = { ...process.env, LC_ALL: '', AIVV_ROOT: '', CLAUDE_PLUGIN_ROOT: '', PLUGIN_ROOT: '', SKILL_BASE_DIR: '', CODEX_HOME: staleCodexHome };
  const linked = path.join(vendoredProject, '.claude', 'skills');
  const standalone = path.join(standaloneBase, 'skills');

  // Run the commands of each page as an agent would, from an unrelated folder.
  function find(page, skillDir, changed = {}) {
    const [, block] = readFileSync(path.join(root, 'plugin', page), 'utf8').match(/```bash\n([\s\S]*?--preflight[^\n]*)/);
    const commands = block.replace('<folder of SKILL.md>', skillDir).replace('<profile>', path.basename(skillDir));
    assert.doesNotMatch(commands, /<[a-z]/, `${page}: every placeholder is filled in`);
    return spawnSync('bash', ['-c', `${commands}\nprintf %s "$AIVV_ROOT"`], { cwd: temporaryRoot, encoding: 'utf8', env: { ...env, ...changed } });
  }
  const pages = {
    aivv: 'skills/aivv/references/native-solo.md',
    'aivv-fix': 'skills/aivv-fix/SKILL.md',
    'aivv-calibrate': 'skills/aivv-calibrate/SKILL.md',
  };
  for (const [skill, page] of Object.entries(pages)) {
    const otherTools = { CLAUDE_PLUGIN_ROOT: unrelatedRoot, PLUGIN_ROOT: unrelatedRoot };
    for (const [skills, changed, expected] of [[linked, {}, vendoredRoot], [standalone, {}, standaloneRuntime], [standalone, otherTools, standaloneRuntime]]) {
      const result = find(page, path.join(skills, skill), changed);
      assert.equal(result.status, 0, `${page}: ${result.stderr}`);
      assert.equal(result.stdout, expected, page);
    }
    for (const [override, diagnostic] of [[bootstrapDir, /AIVV_ROOT.*\.aivv/], [incompleteRoot, /missing required files/]]) {
      const failed = find(page, path.join(standalone, skill), { AIVV_ROOT: override });
      assert.equal(failed.status, 3);
      assert.equal(failed.stdout, '', 'a failed check must stop before the next command');
      assert.match(failed.stderr, /AIVV_INSTALLATION_INCOMPLETE/);
      assert.match(failed.stderr, diagnostic);
      assert.equal(failed.stderr.trim().split(/\r?\n/).length, 1);
    }
  }
  const missingHelper = find(pages['aivv-fix'], path.join(linked, 'aivv-fix'), { AIVV_ROOT: staleRuntime });
  assert.equal(missingHelper.status, 3);
  assert.equal(missingHelper.stdout, '');
  assert.match(missingHelper.stderr, /aivv-fix-records\.mjs/);

  // The viewer needs no such commands: its own script finds the rest, the Inbox included.
  const saved = path.join(temporaryRoot, 'saved');
  const id = '2026-12-04T10-00-00-abcd';
  mkdirSync(saved);
  writeFileSync(path.join(saved, `review-${id}.json`), JSON.stringify({ schema_version: 2, id, status: 'completed', findings: [] }));
  const [, viewCommand] = readFileSync(path.join(root, 'plugin/skills/aivv-view/SKILL.md'), 'utf8').match(/```bash\n(bash [^\n]*)/);
  for (const [skills, expected] of [[linked, vendoredRoot], [standalone, standaloneRuntime]]) {
    const inbox = path.join(expected, 'tools/aivv-action-inbox.mjs');
    writeFileSync(inbox, 'console.log(process.argv[1]);\n');
    const command = viewCommand.replace('<folder of SKILL.md>', path.join(skills, 'aivv-view')).replace('<arguments>', `--inbox --state-dir "${saved}"`);
    const shown = spawnSync('bash', ['-c', command], { cwd: temporaryRoot, encoding: 'utf8', env });
    assert.equal(shown.status, 0, shown.stderr);
    assert.equal(shown.stdout.trim(), inbox);
  }

  const viewerResult = spawnSync('bash', ['-c', 'source "$1/_lib.sh" && aivv_view_runtime_root "$1"', 'bash',
    path.join(linked, 'aivv-view', 'scripts')], { encoding: 'utf8', env });
  assert.equal(viewerResult.status, 0, `aivv-view runtime lookup failed through a symlinked skills folder: ${viewerResult.stderr}`);
  assert.equal(viewerResult.stdout.trim(), vendoredRoot);

  for (const [profile, skillName] of [
    ['aivv', 'aivv'],
    ['aivv-fix', 'aivv-fix'],
    ['aivv-view', 'aivv-view'],
    ['aivv-calibrate', 'aivv-calibrate'],
  ]) {
    const skillDir = path.join(root, 'plugin', 'skills', skillName);
    const result = preflight(resolverSource, profile, { skillDir });
    assert.equal(result.status, 0, `${profile} source preflight failed: ${result.stderr}`);
    assert.equal(result.stdout.trim(), path.join(root, 'plugin'),
      `${profile} should resolve the canonical package from its loaded skill directory`);
  }
} finally {
  rmSync(temporaryRoot, { recursive: true, force: true });
}

console.log('runtime root: prefers the active plugin package and preserves legacy Codex installs');
