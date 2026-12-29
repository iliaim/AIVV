import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildIndex, serialize } from '../scripts/standards-index.mjs';

test('the committed index matches the rule headings', () => {
  const committed = fs.readFileSync(new URL('../plugin/.aivv/standards/index.json', import.meta.url), 'utf8');
  assert.equal(committed, serialize(buildIndex()),
    'plugin/.aivv/standards/index.json is stale: run `node scripts/standards-index.mjs write`');
});

test('a heading that is almost a rule is reported, because a rule left out can never be found', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aivv-standards-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const index = (...headings) => {
    fs.writeFileSync(path.join(dir, 'rules.md'), headings.join('\n\n'));
    return buildIndex(dir).rules.map(({ rule_id }) => rule_id);
  };
  assert.deepEqual(index('## UX-NAV-* — a group', '### UX-900: Good', '### HEU-COG-good: Good', '### UTF-8 everywhere'), ['UX-900', 'HEU-COG-good']);
  for (const heading of ['#### UX-901: Wrong level', '###UX-901: No space', '### UX-901 No colon', '### HEU-COG-new', '### SEC-001: Unknown prefix']) {
    assert.throws(() => index('### UX-900: Good', heading), /rules\.md:3: write a rule heading as "### PREFIX-ID: title"/, heading);
  }
  assert.throws(() => index('### UX-900: Good', '### UX-900: Again'), /rules\.md:3: UX-900 is already used in .*rules\.md:1/);
});
