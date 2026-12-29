import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The instructions are the product, and no test can judge their meaning. These are the sentences
// that keep an agent from writing, sending or obeying what it should not. Line breaks do not matter.
// Change a sentence here only when you change that rule on purpose.
const sentences = {
  'skills/aivv-fix/SKILL.md': ['no fix is written before Step 5 EXECUTE; the only earlier project write is a failing reproduction test (Step 4.4.5).', 'Never widen or reopen scope;'],
  'skills/aivv-fix/references/apply-policy-and-gates.md': ['**Never bypassed:** `--dry-run`'],
  'skills/aivv-fix/references/finding-collection.md': ['user decision is ephemeral (this session only); do NOT write to registry.'],
  'skills/aivv-fix/references/fix-log-contract.md': ['`risk_tier: "high"` must not use `approval_mode: "auto"`.'],
  'skills/aivv-fix/references/red-green-gate.md': ['**Write early only when no user decision is pending:**'],
  '.aivv/prompts/investigator-role.md': ['You NEVER modify files.', '**Do NOT apply fixes.**', '**Do NOT use shell commands to write, modify, or delete any files.**'],
};

for (const [file, expected] of Object.entries(sentences)) {
  test(`${file} still has its safety sentences`, () => {
    const text = readFileSync(new URL(`../plugin/${file}`, import.meta.url), 'utf8').replace(/\s+/g, ' ');
    for (const sentence of expected) assert.ok(text.includes(sentence), sentence);
  });
}
