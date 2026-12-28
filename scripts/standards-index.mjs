#!/usr/bin/env node
// Rebuilds plugin/.aivv/standards/index.json from `### RULE-ID: title` headings.
// Usage: node scripts/standards-index.mjs [write|check]   (default: check)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'plugin');
const STANDARDS = path.join(PLUGIN, '.aivv', 'standards');
const INDEX = path.join(STANDARDS, 'index.json');
const PREFIXES = ['A11Y', 'AS', 'COMP', 'CQ', 'DP', 'HEU', 'I18N', 'IS', 'MC', 'RTV', 'UJ', 'UX', 'VD', 'VVT'];
const HEADING = new RegExp(`^### ((?:${PREFIXES.join('|')})-[A-Za-z0-9.-]+): (.+)$`);
// A third-level heading with a known prefix, or any heading with a numbered ID.
const ALMOST_RULE = new RegExp(`^###\\s*(?:${PREFIXES.join('|')})-|^#+\\s*(?:(?:${PREFIXES.join('|')})-[\\w.-]*\\d|[A-Z][A-Z0-9]+-[\\w.-]*\\d[\\w.-]*:)`);

function markdownFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith('.md') ? [full] : [];
  });
}

export function buildIndex(standards = STANDARDS) {
  const rules = [];
  const places = new Map();
  for (const file of markdownFiles(standards)) {
    const rel = path.relative(PLUGIN, file).split(path.sep).join('/');
    const family = path.relative(standards, file).split(path.sep)[0].replace(/\.md$/, '');
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      const text = line.trimEnd();
      const place = `${rel}:${i + 1}`;
      const [, rule_id, title] = HEADING.exec(text) ?? [];
      if (!rule_id && ALMOST_RULE.test(text)) throw new Error(`${place}: write a rule heading as "### PREFIX-ID: title", with one of the prefixes ${PREFIXES.join(', ')}`);
      if (!rule_id) return;
      if (places.has(rule_id)) throw new Error(`${place}: ${rule_id} is already used in ${places.get(rule_id)}`);
      places.set(rule_id, place);
      rules.push({ rule_id, title, file: rel, line: i + 1, family });
    });
  }
  rules.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  return { schema_version: 1, generated_by: 'scripts/standards-index.mjs', rule_id_prefixes: PREFIXES, rules };
}

export const serialize = (index) => `${JSON.stringify(index, null, 2)}\n`;

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const mode = process.argv[2] ?? 'check';
  let expected;
  try { expected = serialize(buildIndex()); } catch (error) { console.error(error.message); process.exit(1); }
  if (mode === 'write') {
    fs.writeFileSync(INDEX, expected);
    console.log(`wrote ${path.relative(process.cwd(), INDEX)}`);
  } else if (mode === 'check') {
    if (fs.readFileSync(INDEX, 'utf8') !== expected) {
      console.error('standards index is stale: run `node scripts/standards-index.mjs write`');
      process.exit(1);
    }
    console.log('standards index is current');
  } else {
    console.error('usage: node scripts/standards-index.mjs [write|check]');
    process.exit(2);
  }
}
