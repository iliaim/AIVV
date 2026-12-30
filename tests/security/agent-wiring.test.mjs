// The Bash guard has its own tests. These check that the shipped hook reaches it and that
// the read-only agents have no other way to change a file.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../../plugin', import.meta.url));

test('the shipped hook puts the Bash calls of read-only agents through the guard', () => {
  const { hooks } = JSON.parse(readFileSync(path.join(plugin, 'hooks/hooks.json'), 'utf8'));
  const entry = hooks.PreToolUse.find(({ matcher }) => new RegExp(`^(?:${matcher})$`).test('Bash'));
  assert.ok(entry, 'no PreToolUse hook matches Bash');
  const run = (command) => spawnSync(entry.hooks[0].command, {
    shell: true, encoding: 'utf8', env: { ...process.env, CLAUDE_PLUGIN_ROOT: plugin },
    input: JSON.stringify({ cwd: plugin, tool_name: 'Bash', agent_type: 'aivv:reviewer', tool_input: { command } }),
  });
  assert.equal(run('git reset --hard').status, 2);
  assert.equal(run('git --no-pager log --no-ext-diff --no-textconv -1').status, 0);
});

test('read-only agents get no editing tool and no unrestricted Bash', () => {
  const agents = readdirSync(path.join(plugin, 'agents')).filter((name) => name.endsWith('.md'));
  assert.ok(agents.length >= 2);
  for (const file of agents) {
    const [frontMatter] = readFileSync(path.join(plugin, 'agents', file), 'utf8').split('\n---');
    for (const tool of /^tools: (.+)$/m.exec(frontMatter)[1].split(/,\s*(?![^(]*\))/)) {
      assert.match(tool, /^(?:Read|Glob|Grep|WebSearch|WebFetch|Bash\(.+\))$/, `${file}: ${tool}`);
    }
  }
});
