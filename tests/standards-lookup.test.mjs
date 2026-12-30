// Reviewers search the rule catalogue in their own words. A search must find the rule that covers
// the words, and must say so when nothing does, or "no such rule" looks like "wrong word".
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = fileURLToPath(new URL('../plugin/tools/standards-lookup.mjs', import.meta.url));
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aivv-standards-lookup-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));

const file = '.aivv/standards/sample.md';
const index = path.join(root, '.aivv', 'standards', 'index.json');
fs.mkdirSync(path.dirname(index), { recursive: true });
fs.writeFileSync(path.join(root, file), [
  '### UX-001: Forms must guard against double-submit',
  'The button is disabled while the request runs.',
  '',
  '```css',
  '## not a heading',
  '```',
  '',
  '---',
  '',
  '### UX-002: Icon buttons need an `aria-label`',
  'Applies to a control without visible text, such as a Close-Button.',
  '## Other rules',
  'Closed captions are out of scope.',
].join('\r\n'));
fs.writeFileSync(index, JSON.stringify({ rules: [
  { rule_id: 'UX-001', title: 'Forms must guard against double-submit', file, line: 1, family: 'sample' },
  { rule_id: 'UX-002', title: 'Icon buttons need an `aria-label`', file, line: 10, family: 'sample' },
] }));

const lookup = (...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' });
  return { status, stderr, ids: stdout.split('\n').filter(Boolean).map((line) => line.split('\t')[0]) };
};
const sample = (...args) => lookup('--index', index, ...args);

test('finds a title whatever its hyphens, code marks and word order', () => {
  for (const [words, id] of [['double submit', 'UX-001'], ['Submit double', 'UX-001'], ['aria label', 'UX-002']]) {
    assert.deepEqual(sample('--grep-title', words), { status: 0, stderr: '', ids: [id] }, words);
  }
});

test('searches the rule text when no title matches, and says so', () => {
  assert.deepEqual(sample('--grep-title', 'close button'), {
    status: 0,
    stderr: 'no title matches "close button"; showing rules whose text mentions it\n',
    ids: ['UX-002'],
  });
});

test('says that nothing was found', () => {
  for (const [args, message] of [
    [['--grep-title', 'closed captions'], 'no rule mentions "closed captions"'],
    [['--family', 'forms'], 'no rule has family "forms"'],
    [['--prefix', 'ZZ'], 'no rule has prefix "ZZ"'],
  ]) {
    assert.deepEqual(sample(...args), { status: 0, stderr: `${message}\n`, ids: [] }, args.join(' '));
  }
});

test('prints the whole rule for an ID, so that nobody has to open its file', () => {
  const print = (id) => spawnSync(process.execPath, [tool, '--index', index, '--id', id], { encoding: 'utf8' }).stdout;
  assert.equal(print('UX-001'), [
    'UX-001\tsample\t.aivv/standards/sample.md:1\tForms must guard against double-submit',
    '',
    'The button is disabled while the request runs.',
    '',
    '```css',
    '## not a heading',
    '```',
    '',
  ].join('\n'));
  assert.equal(print('ux-002'), [
    'UX-002\tsample\t.aivv/standards/sample.md:10\tIcon buttons need an `aria-label`',
    '',
    'Applies to a control without visible text, such as a Close-Button.',
    '',
  ].join('\n'));
});

test('fails on an unknown ID', () => {
  assert.deepEqual(sample('--id', 'UX-999'), {
    status: 1, stderr: 'standards-lookup error: unknown standards rule id: UX-999\n', ids: [],
  });
});

test('the shipped catalogue answers ordinary questions', () => {
  for (const [words, id] of Object.entries({
    'target size': 'A11Y-040',
    'icon button': 'A11Y-009',
    'double submit': 'UX-003',
    'double click': 'UX-003',
    '100vh': 'VD-LAYOUT-08',
    'duplicate code': 'CQ-021',
    'too many parameters': 'CQ-011',
    'import cycle': 'AS-005',
  })) {
    assert.ok(lookup('--grep-title', words).ids.includes(id), `"${words}" should find ${id}`);
  }
});
