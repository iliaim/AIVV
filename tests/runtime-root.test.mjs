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

  // The bootstrap an agent copies from the skill text must find the resolver
  // through the same symlinked skills folder. Node resolves "<skill>/../.."
  // without following the link, so a lexical form lands in .claude/.aivv.
  const shellEnv = {
    ...process.env,
    AIVV_ROOT: '',
    AIVV_RUNTIME_ROOT_HELPER: '',
    CLAUDE_PLUGIN_ROOT: '',
    PLUGIN_ROOT: '',
    SKILL_BASE_DIR: '',
    CODEX_HOME: staleCodexHome,
  };
  const linkedSkillDir = (skillName) => path.join(vendoredProject, '.claude', 'skills', skillName);
  const bootstrapCopies = [
    ['plugin/.aivv/platform-adapters/antigravity.md', /^(node "\$\(cd -P .*--preflight aivv .*)$/m, '<skill_dir>', 'aivv'],
    ['plugin/.aivv/platform-adapters/hermes-agent.md', /^(node "\$\(cd -P .*--preflight aivv .*)$/m, '${HERMES_SKILL_DIR}', 'aivv'],
  ];
  for (const [file, pattern, placeholder, skillName] of bootstrapCopies) {
    const match = readFileSync(path.join(root, file), 'utf8').match(pattern);
    assert.ok(match, `${file} should give a symlink-safe preflight command`);
    const command = match[1].replaceAll(placeholder, linkedSkillDir(skillName));
    const result = spawnSync('sh', ['-c', command], { encoding: 'utf8', env: shellEnv });
    assert.equal(result.status, 0, `${file} preflight failed through a symlinked skills folder: ${result.stderr}`);
    assert.equal(result.stdout.trim(), vendoredRoot, `${file} preflight should select the vendored installation`);
  }

  // Run the documented bootstrap from an unrelated cwd. Read the export in
  // a child shell so a local assignment alone cannot satisfy the check.
  function bootstrap(skillDir, contract, env = {}) {
    const skill = readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
    const profile = path.basename(skillDir);
    assert.ok(skill.includes(`\`--preflight ${profile}\``));
    assert.ok(skill.includes('SKILL_BASE_DIR') && skill.includes(contract));
    assert.ok(skill.includes('`.aivv/runtime-root.md`'));
    if (profile === 'aivv') assert.doesNotMatch(skill, /node [^\n]*runtime-root\.mjs/, 'keep one executable bootstrap in runtime-root.md');
    const snippet = readFileSync(path.join(realpathSync(skillDir), contract), 'utf8')
      .match(/```bash\n([\s\S]*?AIVV_SKILL_BASE_DIR[\s\S]*?)```/)[1]
      .replace('<profile>', profile);
    return spawnSync('bash', ['-c', `${snippet}\nsh -c 'echo "$AIVV_ROOT"'`], {
      cwd: temporaryRoot, encoding: 'utf8',
      env: { ...shellEnv, AIVV_ROOT: undefined, SKILL_BASE_DIR: skillDir, ...env },
    });
  }

  // /aivv-fix begins with a shorter block of its own, which must find the same installation or stop.
  // Every later command starts with the last line that it prints.
  function firstBlock(skillDir, env = {}) {
    const block = /```bash\n([\s\S]*?)```/.exec(readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'))[1]
      .replace('<folder of SKILL.md>', skillDir).replace('P="";', `P="${temporaryRoot}";`).replace('T=""', `T="${temporaryRoot}"`);
    const shell = (commands) => spawnSync('bash', ['-c', commands], { cwd: temporaryRoot, encoding: 'utf8', env: { ...shellEnv, AIVV_ROOT: undefined, HOME: temporaryRoot, ...env } });
    const first = shell(block);
    return first.status === 0 ? shell(`${first.stdout.trimEnd().split('\n').at(-1)}\nprintf %s "$AIVV_ROOT"`) : first;
  }

  cpSync(vendoredRoot, standaloneRuntime, { recursive: true });
  for (const profile of ['aivv', 'aivv-fix']) {
    const local = path.join(standaloneBase, 'skills', profile);
    mkdirSync(path.join(local, '.aivv'), { recursive: true });
    copyFileSync(path.join(vendoredRoot, 'skills', profile, 'SKILL.md'), path.join(local, 'SKILL.md'));
    for (const file of ['.aivv/runtime-root.md', '.aivv/runtime-root.mjs']) {
      copyFileSync(path.join(vendoredRoot, file), path.join(local, file));
    }
    const unrelated = { CLAUDE_PLUGIN_ROOT: unrelatedRoot, PLUGIN_ROOT: unrelatedRoot };
    for (const [result, expected] of [
      [bootstrap(linkedSkillDir(profile), '../../.aivv/runtime-root.md'), vendoredRoot],
      [bootstrap(local, '.aivv/runtime-root.md'), standaloneRuntime],
      [bootstrap(local, '.aivv/runtime-root.md', unrelated), standaloneRuntime],
      ...(profile === 'aivv-fix' ? [
        [firstBlock(linkedSkillDir(profile)), vendoredRoot],
        [firstBlock(local), standaloneRuntime],
        [firstBlock(local, unrelated), standaloneRuntime],
      ] : []),
    ]) {
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), expected);
    }
  }

  for (const missingFixHelper of [
    bootstrap(linkedSkillDir('aivv-fix'), '../../.aivv/runtime-root.md', { AIVV_ROOT: staleRuntime }),
    firstBlock(linkedSkillDir('aivv-fix'), { AIVV_ROOT: staleRuntime }),
  ]) {
    assert.equal(missingFixHelper.status, 3);
    assert.equal(missingFixHelper.stdout, '');
    assert.match(missingFixHelper.stderr, /aivv-fix-records\.mjs/);
  }

  for (const [override, diagnostic] of [
    [bootstrapDir, /AIVV_ROOT.*\.aivv/],
    [incompleteRoot, /missing required files/],
  ]) {
    const failed = bootstrap(standaloneSkill, '.aivv/runtime-root.md', { AIVV_ROOT: override });
    assert.equal(failed.status, 3);
    assert.equal(failed.stdout, '', 'a failed preflight must stop before the next helper');
    assert.match(failed.stderr, /AIVV_INSTALLATION_INCOMPLETE/);
    assert.match(failed.stderr, diagnostic);
    assert.equal(failed.stderr.trim().split(/\r?\n/).length, 1);
  }

  const viewerResult = spawnSync('bash', ['-c', 'source "$1/_lib.sh" && aivv_view_runtime_root "$1"', 'bash',
    path.join(linkedSkillDir('aivv-view'), 'scripts')], { encoding: 'utf8', env: shellEnv });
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
