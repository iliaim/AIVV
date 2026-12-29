// The local page on which a user picks findings for /aivv-fix: who can read it, who can queue a
// request, and what a queued request is still worth later.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { skipWithout } from './support/skip-without.mjs';

const plugin = fileURLToPath(new URL('../plugin/', import.meta.url));
const posix = { skip: process.platform === 'win32' ? 'the page is built with POSIX Bash' : skipWithout('bash', 'jq') };
const findings = Array.from({ length: 50 }, (_, index) => ({
  ref: `F${String(index + 1).padStart(3, '0')}`, severity: 'MAJOR', summary: 'The total is wrong', file: 'a.txt',
}));

// A project with one saved review of 50 findings.
function project(t) {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-inbox-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, "it's a project");
  mkdirSync(target);
  const change = (name, text) => writeFileSync(path.join(target, name), text);
  const git = (...args) => assert.equal(spawnSync('git', ['-C', target, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args]).status, 0);
  git('init', '-q');
  change('a.txt', 'a\n');
  git('add', '.');
  git('commit', '-qm', 'start');

  const env = { ...process.env, HOME: root, XDG_STATE_HOME: path.join(root, 'state'), XDG_CACHE_HOME: path.join(root, 'cache') };
  const run = (tool, ...args) => spawnSync(process.execPath, [path.join(plugin, 'tools', tool), ...args], { encoding: 'utf8', env });
  const { state_dir: state } = JSON.parse(run('storage-paths.mjs', 'ensure', '--target', target).stdout);
  const review = path.join(state, 'review-r1.json');
  writeFileSync(review, JSON.stringify({ schema_version: 1, id: 'r1', target_project: target, findings }), { mode: 0o600 });

  const receive = (command, id) => run('aivv-action-inbox.mjs', command, '--request-id', id, '--state-dir', state, '--target', target);
  return { t, env, target, state, review, change, receive, saved: (id) => path.join(state, 'action-inbox', `${id}.json`) };
}

const send = (port, method, address, headers = {}, body = undefined) => new Promise((resolve, reject) => {
  const request = http.request({ hostname: '127.0.0.1', port, method, path: address, headers }, (response) => {
    let text = '';
    response.setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => resolve({ status: response.statusCode, text }));
  });
  request.on('error', reject).end(body);
});

// Opens the page the way /aivv-view --inbox does, and queues the way its script does.
async function open({ t, env, state, review }) {
  const server = spawn(process.execPath, [path.join(plugin, 'tools/aivv-action-inbox.mjs'), 'serve', '--review-file', review,
    '--state-dir', state, '--html-script', path.join(plugin, 'skills/aivv-view/scripts/view-html.sh')], { env });
  t.after(() => server.kill());
  const url = new URL(await new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    server.stderr.on('data', (part) => { err += part; });
    server.stdout.on('data', (part) => {
      out += part;
      const found = /AIVV_ACTION_INBOX_URL=(\S+)\n/.exec(out);
      if (found) resolve(found[1]);
    });
    server.on('exit', () => reject(new Error(`the Inbox stopped: ${err}`)));
  }));
  const page = await send(url.port, 'GET', url.pathname);
  const [, endpoint] = /data-action-endpoint="([^"]+)"/.exec(page.text);
  const [, token] = /data-action-token="([^"]+)"/.exec(page.text);
  const queue = async (ids, { notes = null, headers = {}, ...fields } = {}) => {
    const reply = await send(url.port, 'POST', new URL(endpoint).pathname, { Origin: url.origin, 'X-AIVV-Action-Token': token, ...headers }, JSON.stringify({
      kind: 'aivv.remediation-request.v1', review_id: 'r1', finding_ids: ids,
      decisions: ids.map((id) => ({ finding_id: id, notes })), ...fields,
    }));
    const body = JSON.parse(reply.text);
    return { ...body, status: reply.status, code: body.error?.code };
  };
  return { url, page, queue };
}

const canConnect = (host, port) => new Promise((resolve) => {
  const socket = net.connect({ host, port, timeout: 2000 });
  const done = (answer) => { socket.destroy(); resolve(answer); };
  socket.on('connect', () => done(true)).on('error', () => done(false)).on('timeout', () => done(false));
});

test('the page is shown only at its secret address, and only on this computer', posix, async (t) => {
  const { url, page } = await open(project(t));
  assert.equal(page.status, 200);
  assert.match(page.text, /The total is wrong/);
  for (const guess of ['/', '//', '/health', `/${'0'.repeat(64)}`]) {
    assert.equal((await send(url.port, 'GET', guess)).status, 404, guess);
  }
  assert.equal(url.hostname, '127.0.0.1');
  for (const { address, internal } of Object.values(os.networkInterfaces()).flat()) {
    if (!internal) assert.equal(await canConnect(address, url.port), false, address);
  }
});

test('only the page can queue findings, only those of its review, and each only once', posix, async (t) => {
  const { queue } = await open(project(t));
  assert.equal((await queue(['F001'], { headers: { 'X-AIVV-Action-Token': '0'.repeat(64) } })).status, 403);
  assert.equal((await queue(['F001'], { headers: { Origin: 'http://evil.example' } })).status, 403);
  assert.equal((await queue(['F999'])).code, 'ACTION_INBOX_FINDING_NOT_IN_REVIEW');
  assert.equal((await queue(['F001'], { review_id: 'r2' })).code, 'ACTION_INBOX_REVIEW_MISMATCH');
  assert.equal((await queue(['F001'], { command: 'rm x' })).code, 'ACTION_INBOX_INVALID_REQUEST');
  for (const decision of [{ finding_id: 'F001', notes: null, command: 'rm x' }, { finding_id: 'F002', notes: null }, { finding_id: 'F001', notes: 7 }, null]) {
    assert.equal((await queue(['F001'], { decisions: [decision] })).code, 'ACTION_INBOX_INVALID_DECISIONS', JSON.stringify(decision));
  }
  const first = await queue(['F001', 'F002']);
  assert.equal(first.status, 201);
  assert.equal((await queue(['F003', 'F002'])).error.message, `F002 already waits for your agent. Give it this command: ${first.command}`);
  assert.equal((await queue(['F003'])).status, 201);
});

test('the reply to the page has the whole command for the agent', posix, async (t) => {
  const inbox = project(t);
  const { command, request_id } = await (await open(inbox)).queue(['F001']);
  const { stdout } = spawnSync('bash', ['-c', `printf '%s\n' ${command}`], { encoding: 'utf8' });
  assert.equal(stdout, `/aivv-fix\n--action-request=${request_id}\n--target=${inbox.target}\n`);
});

test('a request lasts an hour from the moment it is queued', posix, async (t) => {
  const inbox = project(t);
  const { queue } = await open(inbox);
  const reply = await queue(['F001']);
  const { requested_at, expires_at } = JSON.parse(readFileSync(inbox.saved(reply.request_id), 'utf8'));
  assert.equal(Date.parse(expires_at) - Date.parse(requested_at), 60 * 60 * 1000);
  assert.equal(reply.expires_at, expires_at);
});

test('a request that was used, or that no longer fits the project, does not block a new one', posix, async (t) => {
  const inbox = project(t);
  const first = await open(inbox);
  const used = await first.queue(['F001']);
  assert.equal(inbox.receive('claim', used.request_id).status, 0);
  assert.equal((await first.queue(['F001'])).status, 201, 'after it was used');

  inbox.change('a.txt', 'changed\n');
  assert.deepEqual((await first.queue(['F002'])).error, {
    code: 'ACTION_INBOX_STALE', message: 'The project changed after this page was made. Run /aivv-view r1 --inbox again.',
  });
  const second = await open(inbox);
  assert.equal((await second.queue(['F001'])).status, 201, 'after the project changed');
});

test('every finding with a long note fits into one request, and a larger one gets an answer', posix, async (t) => {
  const { queue } = await open(project(t));
  const ids = findings.map(({ ref }) => ref);
  assert.equal((await queue(ids, { notes: 'n'.repeat(2_000_000) })).error.message, 'The notes are too long. One note can have 2000 characters.');
  assert.equal((await queue(ids, { notes: 'n'.repeat(2001) })).error.message, 'The note on F001 is too long. It can have 2000 characters.');
  assert.equal((await queue([...ids, 'F051'])).error.message, 'Select 1 to 50 findings.');
  assert.equal((await queue(ids, { notes: '€'.repeat(2000) })).status, 201);
});

test('a request is good for one fix run on the unchanged project', posix, async (t) => {
  const inbox = project(t);
  const { queue } = await open(inbox);
  const { request_id: id } = await queue(['F001']);
  inbox.change('a.txt', 'changed\n');
  assert.match(inbox.receive('claim', id).stderr, /^ACTION_REQUEST_STALE/);
  inbox.change('a.txt', 'a\n');
  assert.deepEqual(JSON.parse(inbox.receive('inspect', id).stdout).finding_ids, ['F001']);
  assert.equal(inbox.receive('claim', id).status, 0, 'looking at it does not use it up');
  for (const again of ['claim', 'inspect']) assert.match(inbox.receive(again, id).stderr, /^ACTION_REQUEST_ALREADY_CLAIMED/, again);

  const { request_id: old } = await queue(['F002']);
  const request = JSON.parse(readFileSync(inbox.saved(old), 'utf8'));
  writeFileSync(inbox.saved(old), JSON.stringify({ ...request, expires_at: '2026-01-01T00:00:00Z' }));
  assert.match(inbox.receive('claim', old).stderr, /^ACTION_REQUEST_EXPIRED/);
});
