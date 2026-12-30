// The preflight promises that an installation can run a skill. That holds only when it checks
// every module the skill's tools load.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
const read = (file) => readFileSync(path.join(plugin, file), 'utf8');
const [, manifest] = read('.aivv/runtime-root.mjs').match(/const PREFLIGHT_FILES = (\{[\s\S]*?\n\});/);

for (const [profile, files] of Object.entries(new Function(`return ${manifest}`)())) {
  test(`the ${profile} preflight covers every module its tools import`, () => {
    const listed = new Set(files);
    const missing = files.filter((file) => file.endsWith('.mjs')).flatMap((file) => (
      [...read(file).matchAll(/^import .* from ['"](\.[^'"]+)['"]/gm)]
        .map(([, target]) => path.posix.join(path.posix.dirname(file), target))
        .filter((target) => !listed.has(target))
        .map((target) => `${file} imports ${target}`)
    ));
    assert.deepEqual(missing, []);
  });
}
