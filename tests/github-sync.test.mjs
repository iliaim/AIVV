// The sync tool writes to GitHub, where other people work and read. These tests run it
// against a stand-in for `gh` that keeps the issues of one public repository in a file.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const tool = (name) => fileURLToPath(new URL(`../plugin/tools/${name}.mjs`, import.meta.url));
const skip = process.platform === 'win32' && 'the stand-in for gh is a script';

const FAKE_GH = `#!${process.execPath}
const fs = require('node:fs');
const [area, action, ...rest] = process.argv.slice(2);
const file = process.env.FAKE_GH_STATE;
const issues = JSON.parse(fs.readFileSync(file, 'utf8'));
const option = (name) => rest[rest.indexOf(name) + 1];
const save = () => fs.writeFileSync(file, JSON.stringify(issues));
if (area === 'auth') process.exit(0);
if (area === 'repo') process.stdout.write('{"visibility":"PUBLIC"}');
else if (action === 'list') process.stdout.write(JSON.stringify(issues));
else if (action === 'view') process.stdout.write(JSON.stringify(issues[rest[0] - 1]));
else if (action === 'create' || action === 'edit') {
  const labels = rest.filter((_, index) => rest[index - 1] === '--label');
  if (labels.includes(process.env.FAKE_GH_MISSING_LABEL)) {
    process.stderr.write("could not add label: '" + process.env.FAKE_GH_MISSING_LABEL + "' not found\\n");
    process.exit(1);
  }
  const issue = action === 'create' ? { number: issues.length + 1, comments: [] } : issues[rest[0] - 1];
  Object.assign(issue, { title: option('--title'), body: fs.readFileSync(option('--body-file'), 'utf8'), labels });
  issues[issue.number - 1] = issue;
  save();
  process.stdout.write('https://github.com/acme/widgets/issues/' + issue.number + '\\n');
} else if (action === 'comment') {
  issues[rest[0] - 1].comments.push({ body: fs.readFileSync(option('--body-file'), 'utf8') });
  save();
}
`;

function project(t, record = {}, extraEnv = {}, node = []) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-github-sync-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const at = (...names) => path.join(root, ...names);
  const env = {
    ...process.env, HOME: at('home'), USERPROFILE: at('home'), LOCALAPPDATA: at('local'), XDG_STATE_HOME: at('state'), XDG_CACHE_HOME: at('cache'),
    AIVV_GH_BIN: at('gh'), FAKE_GH_STATE: at('github.json'), ...extraEnv,
  };
  mkdirSync(at('checkout'));
  mkdirSync(at('home', '.aivv'), { recursive: true });
  writeFileSync(at('gh'), FAKE_GH);
  chmodSync(at('gh'), 0o755);
  writeFileSync(at('github.json'), '[]');

  const json = (...args) => JSON.parse(spawnSync(process.execPath, args, { cwd: at('checkout'), env, encoding: 'utf8' }).stdout);
  const issue = path.join(json(tool('storage-paths'), 'resolve', '--target', at('checkout')).state_dir, 'issues', 'ISS-1.json');
  mkdirSync(path.dirname(issue), { recursive: true, mode: 0o700 });
  writeFileSync(issue, JSON.stringify({
    schema_version: 1, id: 'ISS-1', external_id: 'aivv:issue:ISS-1', status: 'drafted', title: 'Retry the upload', body_hash: `sha256:${'0'.repeat(64)}`,
    rca_status: 'not-started', accepted_unverified_rationale: null, evidence: [],
    sync: { mode: 'github-preferred', status: 'local-only', github: null, last_synced_at: null, last_checked_at: null, stale_after: 'P1D', sync_hash: null },
    owner: null, due_at: null, acceptance_criteria: ['An interrupted upload resumes'], closure_criteria: [], closure_gates: {}, labels: [], links: [], timeline: [],
    ...record,
  }));
  return {
    at, issue,
    sync: (...args) => json(...node, tool('incident-github-sync'), ...args, '--target', at('checkout'), '--issue', issue, '--repo', 'acme/widgets'),
    github: () => JSON.parse(readFileSync(at('github.json'), 'utf8')),
    setGithub: (issues) => writeFileSync(at('github.json'), JSON.stringify(issues)),
  };
}

test('a power cut right after an issue was published does not empty its record', { skip }, (t) => {
  const { sync, issue } = project(t, {}, {}, ['--require', fileURLToPath(new URL('support/power-cut.cjs', import.meta.url))]);
  assert.equal(sync('apply', '--confirm').status, 'applied');
  assert.equal(JSON.parse(readFileSync(issue, 'utf8')).sync.github.number, 1);
});

test('an edit made on GitHub is never overwritten', { skip }, (t) => {
  const { sync, github, setGithub } = project(t);
  assert.equal(sync('apply').reason, 'confirmation-required');
  assert.deepEqual(github(), []);
  assert.equal(sync('apply', '--confirm').status, 'applied');

  const [remote] = github();
  setGithub([{ ...remote, body: `${remote.body}\nNote from a maintainer` }]);
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const result = sync('apply', '--confirm');
    assert.equal(result.reason, 'remote-body-conflict', `attempt ${attempt}`);
    assert.match(github()[0].body, /Note from a maintainer$/);
  }

  setGithub([{ ...remote, body: 'Rewritten by a maintainer' }]);
  assert.equal(sync('apply', '--confirm').reason, 'external-id-marker-missing');
  assert.deepEqual(github().map(({ body }) => body), ['Rewritten by a maintainer'], 'nothing overwritten and no second issue');
});

test('only labels from the fixed list are published', { skip }, (t) => {
  const { sync, github } = project(t, { labels: ['incident-followup', 'customer-northwind'] });
  assert.equal(sync('apply', '--confirm').status, 'invalid-issue');
  assert.deepEqual(github(), []);
});

test('a label that the repository does not have is named', { skip }, (t) => {
  const { sync, github } = project(t, { labels: ['incident-followup'] }, { FAKE_GH_MISSING_LABEL: 'incident-followup' });
  const result = sync('apply', '--confirm');
  assert.equal(result.reason, 'gh-create-failed');
  assert.match(result.detail, /could not add label: 'incident-followup' not found/);
  assert.deepEqual(github(), []);
});

test('the saved setting decides whether anything goes to GitHub', { skip }, (t) => {
  const { at, sync, github } = project(t);
  const save = (dir, config) => {
    mkdirSync(path.join(dir, '.aivv'), { recursive: true });
    writeFileSync(path.join(dir, '.aivv/config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  };
  save(at('home'), { issue_sync_mode: 'draft-local' });
  assert.equal(sync('apply', '--confirm').operation, 'none');

  save(at('checkout'), { issue_sync_mode: 'off' });
  save(at('home'), { issue_sync_mode: 'confirm-github' });
  assert.equal(sync('apply', '--confirm').operation, 'none', 'the project setting comes before the user setting');

  // A project can come from somebody else, so its file cannot permit what the user has not.
  save(at('checkout'), { issue_sync_mode: 'auto-github', issue_sync_public_repo_policy: 'allow' });
  save(at('home'), { issue_sync_mode: 'draft-local' });
  assert.equal(sync('apply').operation, 'none', 'a project cannot turn on what the user turned off');
  save(at('home'), {});
  assert.equal(sync('apply').reason, 'confirmation-required', 'a project cannot take away the question');

  save(at('checkout'), '{ "issue_sync_mode": "off", ');
  assert.equal(sync('apply', '--confirm').status, 'error', 'an unreadable setting is not a permission');
  assert.deepEqual(github(), []);
});

test('only the user can permit private evidence in a public repository', { skip }, (t) => {
  const { at, sync } = project(t, { evidence: [{
    id: 'EVID-1', kind: 'state-log', source_ref: 'customer.log', redacted_excerpt: 'timeout', sha256: `sha256:${'0'.repeat(64)}`,
    redactions_applied: [], publishable: false, local_only: true, captured_at: '2026-11-18T00:00:00Z',
  }] });
  const save = (dir, config) => {
    mkdirSync(path.join(dir, '.aivv'), { recursive: true });
    writeFileSync(path.join(dir, '.aivv/config.json'), JSON.stringify(config));
  };
  save(at('checkout'), { issue_sync_public_repo_policy: 'allow' });
  assert.equal(sync('plan').reason, 'sensitive-publication-blocked');
  save(at('home'), { issue_sync_public_repo_policy: 'allow' });
  assert.equal(sync('plan').operation, 'create');
  save(at('checkout'), { issue_sync_public_repo_policy: 'block-sensitive' });
  assert.equal(sync('plan').reason, 'sensitive-publication-blocked');

  // This one asks twice: about the issue, and about private evidence in a public repository.
  save(at('checkout'), {});
  save(at('home'), { issue_sync_public_repo_policy: 'confirm-sensitive' });
  assert.equal(sync('apply', '--confirm').reason, 'sensitive-confirmation-required');
  assert.equal(sync('apply', '--confirm-sensitive').reason, 'confirmation-required');
  assert.equal(sync('apply', '--confirm', '--confirm-sensitive').status, 'applied');
});

test('secrets and personal details stay out of the issue', { skip }, (t) => {
  const token = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_');
  const { sync, github } = project(t, {
    title: 'Upload fails in /home/dana/app', acceptance_criteria: [`Works without ${token}`], closure_criteria: ['dana@example.test agrees'],
  });
  assert.equal(sync('apply', '--confirm').status, 'applied');
  const [{ title, body }] = github();
  assert.equal(title, 'Upload fails in [REDACTED:home-directory-path]');
  assert.doesNotMatch(body, /dana|ghp_/);
  assert.match(body, /^AIVV-External-ID: aivv:issue:ISS-1$/m);
  assert.equal(sync('plan').operation, 'update', 'the issue is found again');
});

test('the local record is replaced as a whole, so an interrupted save cannot empty it', { skip }, (t) => {
  const { at, issue, sync } = project(t);
  const before = readFileSync(issue, 'utf8');
  linkSync(issue, at('same-file.json'));
  assert.equal(sync('apply', '--confirm').status, 'applied');
  assert.equal(JSON.parse(readFileSync(issue, 'utf8')).sync.status, 'synced');
  assert.equal(readFileSync(at('same-file.json'), 'utf8'), before, 'the old file was not written to');
});
