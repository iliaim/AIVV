// The pages send an agent from one to the other, often to a section. A link that leads nowhere stops it there.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const skipDirs = new Set(['.git', '.claude', 'node_modules']);
const markdownFiles = (dir) => readdirSync(dir).filter((entry) => !skipDirs.has(entry)).flatMap((entry) => {
  const full = path.join(dir, entry);
  return statSync(full).isDirectory() ? markdownFiles(full) : entry.endsWith('.md') ? [full] : [];
});
const withoutCode = (text) => text.replace(/^[ \t]*```[\s\S]*?^[ \t]*```/gm, '');

// The anchors that GitHub makes from the headings of a page, and those that the page sets itself.
function anchorsOf(text) {
  const anchors = new Set();
  const seen = new Map();
  for (const [, heading] of withoutCode(text).matchAll(/^#{1,6}[ \t]+(.*?)[ \t]*#*$/gm)) {
    const plain = heading.replace(/`([^`]*)`/g, (_, code) => code.replace(/[<>]/g, '')).replace(/<[^>]+>/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
    const slug = plain.toLowerCase().replace(/[^\p{L}\p{N}\p{M}\p{Pc} -]/gu, '').replace(/ /g, '-');
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    anchors.add(count === 0 ? slug : `${slug}-${count}`);
  }
  for (const [, id] of text.matchAll(/<a (?:id|name)="([^"]+)"/g)) anchors.add(id);
  return anchors;
}

test('every relative link leads to a file, and to a section that is there', () => {
  const broken = [];
  for (const file of markdownFiles(repoRoot)) {
    for (const [, target] of withoutCode(readFileSync(file, 'utf8')).replace(/`[^`\n]*`/g, '').matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      const [page, anchor] = target.split('#').map(decodeURIComponent);
      const resolved = page ? path.resolve(path.dirname(file), page) : file;
      if (!existsSync(resolved) || (anchor && resolved.endsWith('.md') && !anchorsOf(readFileSync(resolved, 'utf8')).has(anchor))) {
        broken.push(`${path.relative(repoRoot, file)} -> ${target}`);
      }
    }
  }
  assert.deepEqual(broken, []);
});

test('a heading gives the anchor that GitHub gives it', () => {
  const page = '# Impact × likelihood, and `<id>`\n## Twice\n## Twice\n```bash\n# a comment\n```\n### See [the page](x.md) #\n<a id="own"></a>\n';
  assert.deepEqual([...anchorsOf(page)], ['impact--likelihood-and-id', 'twice', 'twice-1', 'see-the-page', 'own']);
});
