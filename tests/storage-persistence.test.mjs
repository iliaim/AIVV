#!/usr/bin/env node

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeCheckout } from './support/checkout-fixture.mjs';
import { readStorageContext, resolveStorage } from '../plugin/tools/storage-paths.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storageHelper = path.join(repoRoot, 'plugin/tools/storage-paths.mjs');
const temporaryRoot = mkdtempSync(path.join(os.tmpdir(), 'aivv-storage-persistence-'));
const home = path.join(temporaryRoot, 'home');
const target = path.join(temporaryRoot, 'target');
const contextFile = path.join(temporaryRoot, 'context.json');
const candidate = path.join(temporaryRoot, 'state-candidate.json');
const observed = path.join(temporaryRoot, 'observed.json');

mkdirSync(home, { recursive: true });
makeCheckout(target);
const env = {
  ...process.env,
  HOME: home,
  LOCALAPPDATA: path.join(home, 'AppData/Local'),
  XDG_STATE_HOME: path.join(home, 'state'),
  XDG_CACHE_HOME: path.join(home, 'cache'),
};

function run(args) {
  const result = spawnSync(process.execPath, [storageHelper, ...args], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout;
}

try {
  const context = JSON.parse(run(['ensure', '--target', target]));
  writeFileSync(contextFile, `${JSON.stringify(context)}\n`);
  writeFileSync(candidate, '{"smoke":"codex-persistence","findings":[]}\n');

  const storedPath = JSON.parse(run([
    'write', '--context', contextFile, '--area', 'state', '--relative', 'fix-smoke.json', '--source', candidate,
  ])).path;
  const readResult = spawnSync(process.execPath, [storageHelper, 'read', '--context', contextFile, '--area', 'state', '--relative', 'fix-smoke.json'], { encoding: 'utf8', env });
  assert.equal(readResult.status, 0, readResult.stderr);
  writeFileSync(observed, readResult.stdout);

  assert.equal(readFileSync(observed, 'utf8'), readFileSync(candidate, 'utf8'));
  assert.deepEqual(JSON.parse(run(['list', '--context', contextFile, '--area', 'state', '--prefix', 'fix-'])), ['fix-smoke.json']);
  assert.ok(storedPath.startsWith(context.state_dir + path.sep), 'state must be stored under the resolved external state directory');
  assert.equal(existsSync(path.join(target, '.aivv')), false, 'state writes must not create project-local AIVV history');

  // Issue #26 item 4: a lookup that finds no store must say where it looked.
  // State is keyed per checkout, so another worktree or clone has its own store.
  const otherTarget = path.join(temporaryRoot, 'other-checkout');
  makeCheckout(otherTarget);
  const other = JSON.parse(run(['resolve', '--target', otherTarget]));
  const emptyList = spawnSync(process.execPath, [storageHelper, 'list', '--target', otherTarget, '--area', 'state', '--prefix', 'review-'], { encoding: 'utf8', env });
  assert.equal(emptyList.status, 0, emptyList.stderr);
  assert.deepEqual(JSON.parse(emptyList.stdout), [], 'an empty lookup stays a parseable empty list');
  assert.match(emptyList.stderr, /STORAGE_EMPTY/);
  assert.ok(emptyList.stderr.includes(other.target) && emptyList.stderr.includes(other.target_dir),
    'the notice must name the target and the directory that was searched');
  const populatedList = spawnSync(process.execPath, [storageHelper, 'list', '--context', contextFile, '--area', 'state', '--prefix', 'fix-'], { encoding: 'utf8', env });
  assert.equal(populatedList.stderr, '', 'a lookup that finds records prints no notice');
  const missingRead = spawnSync(process.execPath, [storageHelper, 'read', '--context', contextFile, '--area', 'state', '--relative', 'review-absent.json'], { encoding: 'utf8', env });
  assert.equal(missingRead.status, 1);
  assert.ok(missingRead.stderr.includes('STORAGE_NOT_FOUND') && missingRead.stderr.includes(path.join(context.state_dir, 'review-absent.json')),
    'a missing file error must name the path that was read');

  // Where the file system ignores letter case, every spelling of a folder names one store.
  const shouted = path.join(temporaryRoot, 'TARGET');
  if (existsSync(shouted)) {
    assert.equal(JSON.parse(run(['resolve', '--target', shouted])).target_dir, context.target_dir);
    assert.deepEqual(JSON.parse(run(['list', '--context', contextFile, '--target', shouted, '--area', 'state', '--prefix', 'fix-'])), ['fix-smoke.json']);
  }

  // A volume lookup that times out on a busy host must not silently bind a
  // different (invocation-only) store; it is a retryable STORAGE_BUSY instead.
  const volumeLookup = (error) => ({ target, home, identityPlatform: 'darwin', nativeCommand: () => { throw error; } });
  assert.throws(() => resolveStorage(volumeLookup(Object.assign(new Error('spawnSync diskutil ETIMEDOUT'), { code: 'ETIMEDOUT' }))),
    (error) => error.code === 'STORAGE_BUSY', 'a timed-out volume lookup is retryable, not a weaker identity');
  const unavailable = resolveStorage(volumeLookup(new Error('invalid volume UUID')));
  assert.equal(unavailable.identity.reliable, false, 'a volume that cannot be identified still degrades to an invocation-bound identity');

  // On Linux a directory created and never changed reports birth time == change
  // time, so its identity is unreliable and bound to one invocation by design. Its
  // context must still round-trip, also after the target changes; a context resolved
  // as reliable must refuse a target that later reads as unreliable.
  const identityContext = path.join(temporaryRoot, 'identity-context.json');
  const linux = (ctimeNs) => ({ home, env, platform: 'linux', identityPlatform: 'linux',
    stat: () => ({ dev: 1n, ino: 2n, birthtimeNs: 5n, ctimeNs }) });
  const invocationBound = resolveStorage({ target, ...linux(5n) });
  assert.equal(invocationBound.identity.reliable, false);
  writeFileSync(identityContext, JSON.stringify(invocationBound));
  assert.equal(readStorageContext(identityContext, linux(5n)).instance_key, invocationBound.instance_key);
  assert.equal(readStorageContext(identityContext, linux(6n)).instance_key, invocationBound.instance_key,
    'a later change to the target does not orphan an invocation-bound context');
  writeFileSync(identityContext, JSON.stringify(resolveStorage({ target, ...linux(6n) })));
  assert.throws(() => readStorageContext(identityContext, linux(5n)), (error) => error.code === 'STORAGE_IDENTITY_MISMATCH');

  if (process.platform !== 'win32') {
    assert.equal(statSync(storedPath).mode & 0o777, 0o600, 'state records must be private files');
  }
} finally {
  rmSync(temporaryRoot, { recursive: true, force: true });
}

console.log('storage persistence: external state writes round-trip without creating project-local history');
