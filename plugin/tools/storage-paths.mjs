#!/usr/bin/env node
/** Canonical runtime paths. Resolution and validation never create directories.
 * withStorageLock is async and non-reentrant. It waits briefly for another holder, then fails retryably.
 * roots/stat/identityPlatform/nativeCommand are internal test seams, never environment configuration.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

function fail(code, message) { throw Object.assign(new Error(`${code}: ${message}`), { code }); }
/** The environment for a Git command about a folder. Git sets these variables for hooks, and some
 * people export them. With them, Git would answer for another repository. */
export function gitEnv() {
  const env = { ...process.env };
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[name];
  return env;
}
function git(cwd, args) {
  try { return execFileSync('git', ['-C', cwd, 'rev-parse', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: gitEnv() }).replace(/\r?\n$/, ''); }
  catch { return null; }
}
/** The one spelling of an existing path: links resolved, letter case and long names as stored on disk. A
 * Windows drive letter stays, also where it stands for a network share or another folder. */
export function canonicalPath(p) {
  const given = fs.realpathSync(path.resolve(p));
  const { root } = path.parse(given);
  try {
    const stored = fs.realpathSync.native(given);
    if (path.parse(stored).root.toLowerCase() === root.toLowerCase()) return stored;
    // The letter stands for a folder or a share: the names below it are the last ones of the stored path,
    // unless a folder leads to another drive.
    const parts = stored.split(path.sep);
    const names = given.slice(root.length).split(path.sep).filter(Boolean);
    const lettered = path.join(root.toUpperCase(), ...parts.slice(parts.length - names.length));
    if (fs.realpathSync.native(lettered) === stored) return lettered;
  } catch { /* Windows cannot tell on some RAM disks. */ }
  return given;
}
/** The same for a path in a record. Before 0.7.0 it was saved as it was typed, and it may be gone. */
export function recordedPath(p) {
  try { return canonicalPath(p); } catch { return path.resolve(p); }
}
const instanceKeyOf = (identity) => crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex');
// Some Linux hosts report the change time as the creation time of everything. One folder on the
// same device where the two differ shows that this host does not.
function reportsCreationTimes(folder, stat) {
  const { dev } = stat(folder);
  for (let dir = folder; ; dir = path.dirname(dir)) {
    const stats = stat(dir);
    if (stats.dev !== dev) return false;
    if (stats.birthtimeNs > 0n && stats.birthtimeNs !== stats.ctimeNs) return true;
    if (dir === path.dirname(dir)) return false;
  }
}
function signatureOf(folder, stat, platform) {
  const stats = stat(folder);
  const value = key => String(stats[key] ?? 0);
  const birth = value('birthtimeNs');
  const reliable = value('dev') !== '0' && value('ino') !== '0' && BigInt(birth) > 0n
    && (['darwin', 'win32'].includes(platform) || (platform === 'linux' && reportsCreationTimes(folder, stat)));
  return { dev: value('dev'), ino: value('ino'), birthtime_ns: reliable ? birth : '0', reliable };
}
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// diskutil queues behind diskarbitrationd, so concurrent lookups on a busy host
// take several seconds each. The timeout only guards against a wedged daemon.
const VOLUME_LOOKUP_TIMEOUT_MS = 30000;
function observeIdentity(target, gitDir, options = {}, version) {
  const platform = options.identityPlatform ?? process.platform;
  const stat = options.stat ?? (p => fs.statSync(p, { bigint: true }));
  const paths = [...new Set([target, ...(gitDir ? [gitDir] : [])])];
  const before = new Map(paths.map(p => [p, signatureOf(p, stat, platform)]));
  const signatures = new Map(before);
  let reliable = [...before.values()].every(value => value.reliable);
  const useVolumes = version === 2 || (version === undefined && platform === 'darwin');
  if (useVolumes) {
    const command = options.nativeCommand ?? execFileSync;
    const volumes = new Map();
    try {
      for (const p of paths) {
        const run = (executable, args, input) => command(executable, args, {
          encoding: 'utf8', timeout: VOLUME_LOOKUP_TIMEOUT_MS, maxBuffer: 1024 * 1024,
          stdio: ['pipe', 'pipe', 'pipe'], ...(input === undefined ? {} : { input }),
        });
        const lines = String(run('/bin/df', ['-P', p])).trim().split(/\r?\n/);
        const device = lines.length === 2 ? lines[1].trim().split(/\s+/)[0] : '';
        if (!/^\/dev\/[a-zA-Z0-9._-]+$/.test(device)) throw new Error('invalid backing device');
        if (!volumes.has(device)) {
          const plist = run('/usr/sbin/diskutil', ['info', '-plist', device]);
          const uuid = String(run('/usr/bin/plutil', ['-extract', 'VolumeUUID', 'raw', '-o', '-', '--', '-'], plist)).trim();
          if (!uuidPattern.test(uuid)) throw new Error('invalid volume UUID');
          volumes.set(device, uuid.toLowerCase());
        }
        const value = before.get(p);
        signatures.set(p, { volume_uuid: volumes.get(device), ino: value.ino, birthtime_ns: value.birthtime_ns, reliable: value.reliable });
      }
    } catch (error) {
      // A slow lookup says the host is busy, not that the volume is untrustworthy.
      // Downgrading here would silently bind a different store (or report a
      // reliable context as no longer trustworthy), so ask for a retry.
      if (error?.code === 'ETIMEDOUT') fail('STORAGE_BUSY', 'volume identity lookup timed out; retry when the host is less busy');
      reliable = false;
    }
    // A volume lookup is not an atomic filesystem observation. Refuse replacement
    // during discovery rather than binding the UUID to a stale inode signature.
    for (const p of paths) {
      if (JSON.stringify(before.get(p)) !== JSON.stringify(signatureOf(p, stat, platform))) fail('STORAGE_IDENTITY_MISMATCH', 'filesystem instance changed during volume discovery');
    }
  }
  // Discovery failure must not silently attach the former reliable v1 store.
  const selected = useVolumes && reliable ? signatures : before;
  return {
    version: useVolumes && reliable ? 2 : 1, target, target_signature: selected.get(target),
    git_dir: gitDir ? { path: gitDir, signature: selected.get(gitDir) } : null,
    reliable,
  };
}
// Linux numbers many devices at mount time (btrfs, overlay, LVM, network), so a reboot can
// change `dev` for an untouched folder. Elsewhere the volume is part of a folder's identity.
const sameInode = (a, b, platform) => a.ino === b.ino && a.volume_uuid === b.volume_uuid && (platform === 'linux' || a.dev === b.dev);
const sameFolder = (a, b, platform) => sameInode(a, b, platform) && a.birthtime_ns === b.birthtime_ns && BigInt(a.birthtime_ns) > 0n;
/** Whether a path still leads to the folder a store was made for. Where no creation time was known then,
 * the inode number has to do, and a folder younger than the store is another one. */
const stillFolder = (saved, now, platform, storeMade) => sameFolder(saved, now, platform)
  || (sameInode(saved, now, platform) && saved.birthtime_ns === '0' && BigInt(now.birthtime_ns) <= storeMade);
/** Stores made for this path (`here`) or for this very folder (`same`). `current` ones belong to both. */
function relatedStores(root, identity, platform) {
  const dir = path.join(root, 'targets');
  const target = recordedPath(identity.target);
  const git = identity.git_dir;
  return (fs.existsSync(dir) ? fs.readdirSync(dir) : []).flatMap((name) => {
    try {
      const store = path.join(dir, name);
      const metadata = path.join(store, 'target.json');
      const { identity: saved } = JSON.parse(fs.readFileSync(metadata, 'utf8'));
      if (!validIdentity(saved) || instanceKeyOf(saved) !== name) return [];
      const made = fs.statSync(metadata, { bigint: true }).mtimeNs;
      const unmoved = sameFolder(saved.target_signature, identity.target_signature, platform);
      // This path typed another way, but not a link that was left where the folder was before. The paths of
      // other projects are not looked up: that can hang where a network drive is gone.
      const here = saved.target === target
        || (unmoved && recordedPath(saved.target) === target && fs.realpathSync(saved.target) === saved.target);
      const same = unmoved || (here && stillFolder(saved.target_signature, identity.target_signature, platform, made));
      if (!same && !here) return [];
      // A folder keeps its store when it gets a Git folder, and where Git cannot run.
      const current = same && here && saved.version === identity.version
        && (!git || !saved.git_dir || (recordedPath(saved.git_dir.path) === recordedPath(git.path) && stillFolder(saved.git_dir.signature, git.signature, platform, made)));
      return [{ store, identity: saved, same, here, current, used: fs.statSync(path.join(store, 'state')).mtimeMs }];
    } catch { return []; } // Not a readable store.
  });
}
/** The other stores with `area` records of this folder, until they are imported: from before it was moved,
 * and those that a version before 0.7.0 made each time it did not recognize the folder.
 * With `earlier`, also those made at this path, but for another folder or another Git folder. */
export function otherStores(context, area, { earlier = false } = {}) {
  const imports = path.join(context.target_dir, 'imports');
  const imported = (fs.existsSync(imports) ? fs.readdirSync(imports) : []).map((name) => {
    try { return recordedPath(JSON.parse(fs.readFileSync(path.join(imports, name, 'manifest.json'), 'utf8')).source); } catch { return null; }
  });
  return relatedStores(context.root, context.identity, process.platform).filter(({ store, here, current }) => {
    const folder = path.join(store, area);
    return store !== context.target_dir && (earlier || current || !here)
      && fs.existsSync(folder) && fs.readdirSync(folder).some((name) => !name.startsWith('.')) && !imported.includes(canonicalPath(folder));
  });
}
function rootPaths(platform, home, env) {
  if (platform === 'darwin') return { root: path.join(home, 'Library', 'Application Support', 'AIVV'), cache_root: path.join(home, 'Library', 'Caches', 'AIVV') };
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA;
    if (!local || !path.win32.isAbsolute(local)) fail('STORAGE_ROOT_UNAVAILABLE', 'LOCALAPPDATA must be an absolute per-user path');
    const root = path.win32.join(local, 'AIVV');
    return { root, cache_root: path.win32.join(root, 'cache') };
  }
  if (platform !== 'linux') fail('STORAGE_PLATFORM_UNSUPPORTED', `no storage root defined for ${platform}`);
  const state = env.XDG_STATE_HOME && path.isAbsolute(env.XDG_STATE_HOME) ? env.XDG_STATE_HOME : path.join(home, '.local', 'state');
  const cache = env.XDG_CACHE_HOME && path.isAbsolute(env.XDG_CACHE_HOME) ? env.XDG_CACHE_HOME : path.join(home, '.cache');
  return { root: path.join(state, 'aivv'), cache_root: path.join(cache, 'aivv') };
}
function ancestors(cwd, target) {
  const result = [target];
  let current = cwd;
  if (current === target || current.startsWith(`${target}${path.sep}`)) {
    while (current !== target) { result.push(current); current = path.dirname(current); }
  }
  return [...new Set(result)];
}
export function resolveStorage(options = {}) {
  const cwd = canonicalPath(options.cwd ?? process.cwd());
  const target = canonicalPath(options.target ?? git(cwd, ['--show-toplevel']) ?? cwd);
  if (!fs.statSync(target).isDirectory()) fail('STORAGE_TARGET_INVALID', 'target must be an existing directory');
  const platform = options.platform ?? process.platform;
  const roots = options.roots ?? rootPaths(platform, options.home ?? os.homedir(), options.env ?? process.env);
  const gitPath = git(target, ['--absolute-git-dir']);
  const gitDir = gitPath ? canonicalPath(gitPath) : null;
  const observed = observeIdentity(target, gitDir, options);
  // This folder may have looked different last time: another device number, no Git folder yet. Continue the store it used then.
  const last = relatedStores(roots.root, observed, platform).filter(({ current }) => current).sort((a, b) => b.used - a.used)[0];
  const identity = last?.identity ?? observed;
  const instanceKey = instanceKeyOf(identity);
  const join = platform === 'win32' ? path.win32.join : path.join;
  const targetDir = join(roots.root, 'targets', instanceKey);
  const legacy = ancestors(cwd, target);
  return {
    target, instance_key: instanceKey, root: roots.root, cache_root: roots.cache_root,
    target_dir: targetDir, metadata_path: join(targetDir, 'target.json'),
    state_dir: join(targetDir, 'state'), calibration_dir: join(targetDir, 'calibration'),
    reports_dir: join(roots.cache_root, 'targets', instanceKey, 'reports'), identity,
    legacy_state_dirs: legacy.flatMap(p => [path.join(p, '.aivv', 'state'), path.join(p, '.claude', 'sessions')]),
    legacy_calibration_dirs: legacy.map(p => path.join(p, '.aivv', 'calibration')),
  };
}

/** Reject symlinks at/within an owned root. Existing ancestor aliases (/var on
 * macOS, for example) are outside our ownership and are resolved by the OS. */
export function validateContainedPath(candidate, boundary) {
  const root = path.resolve(boundary); const resolved = path.resolve(candidate);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) fail('STORAGE_PATH_ESCAPE', 'path escapes selected storage root');
  const relative = path.relative(root, resolved);
  let current = root;
  for (const part of ['', ...relative.split(path.sep).filter(Boolean)]) {
    if (part) current = path.join(current, part);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) fail('STORAGE_SYMLINK', `refusing redirected storage path: ${current}`);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return resolved;
}
function privateWindows(dir) {
  // A fresh DACL avoids inheriting broad grants from a custom LOCALAPPDATA.
  // Use the Windows system tool so this also works when PowerShell's ACL module
  // is unavailable (for example, on some hosted PowerShell 7 runners).
  const sid = execFileSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    .trim().match(/\"(S-1-[0-9-]+)\"\s*$/)?.[1];
  if (!sid) fail('STORAGE_PERMISSIONS', 'could not resolve the current Windows user SID');
  execFileSync('icacls.exe', [dir, '/inheritance:r', '/grant:r', `*${sid}:(OI)(CI)F`], { stdio: 'pipe', windowsHide: true });
  execFileSync('icacls.exe', [dir, '/setowner', `*${sid}`], { stdio: 'pipe', windowsHide: true });
}
export function ensurePrivateDirectory(dir, boundary = dir) {
  validateContainedPath(dir, boundary);
  const root = path.resolve(boundary); const destination = path.resolve(dir);
  // mkdir ancestors privately too, without changing pre-existing home parents.
  const missing = []; let current = root;
  while (!fs.existsSync(current)) { missing.unshift(current); const parent = path.dirname(current); if (parent === current) break; current = parent; }
  for (const item of missing) {
    try { fs.mkdirSync(item, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
  const dirs = [root];
  for (const part of path.relative(root, destination).split(path.sep).filter(Boolean)) dirs.push(path.join(dirs.at(-1), part));
  for (const item of dirs) {
    validateContainedPath(item, root);
    try { fs.mkdirSync(item, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    const info = fs.lstatSync(item);
    if (!info.isDirectory() || info.isSymbolicLink()) fail('STORAGE_SYMLINK', `not a private storage directory: ${item}`);
    if (process.platform === 'win32') privateWindows(item);
    else if ((typeof process.getuid === 'function' && info.uid !== process.getuid()) || (info.mode & 0o077)) fail('STORAGE_PERMISSIONS', `storage directory must be owned by current user with mode 0700: ${item}`);
  }
  return destination;
}
function compareObservedSignature(expected, observed, platform) {
  for (const key of [...(platform === 'linux' ? [] : ['dev']), 'volume_uuid', 'ino', 'birthtime_ns']) {
    if (expected[key] && expected[key] !== '0' && expected[key] !== observed[key]) fail('STORAGE_IDENTITY_MISMATCH', 'target filesystem instance changed since context resolution');
  }
  if (expected.reliable && !observed.reliable) fail('STORAGE_IDENTITY_MISMATCH', 'target instance signals are no longer trustworthy');
}
function validIdentity(identity) {
  if (!identity || ![1, 2].includes(identity.version) || typeof identity.target !== 'string' || typeof identity.reliable !== 'boolean') return false;
  const signatures = [identity.target_signature, ...(identity.git_dir ? [identity.git_dir.signature] : [])];
  if (identity.git_dir && typeof identity.git_dir.path !== 'string') return false;
  return signatures.every(signature => signature && typeof signature.reliable === 'boolean'
    && ['ino', 'birthtime_ns', ...(identity.version === 1 ? ['dev'] : [])].every(key => typeof signature[key] === 'string' && /^\d+$/.test(signature[key]))
    && (!identity.reliable || (signature.reliable && BigInt(signature.ino) > 0n && BigInt(signature.birthtime_ns) > 0n))
    && (identity.version !== 2 || (identity.reliable && uuidPattern.test(signature.volume_uuid ?? '') && !('dev' in signature))));
}
function validateObservedIdentity(identity, options = {}) {
  if (!validIdentity(identity)) fail('STORAGE_CONTEXT_INVALID', 'invalid invocation identity');
  let target;
  // This finds links that are new, and leaves the spelling of an older version alone.
  try { target = fs.realpathSync(identity.target); }
  catch (error) { if (error.code !== 'ENOENT') throw error; fail('STORAGE_IDENTITY_MISMATCH', `${identity.target} is not there any more`); }
  if (target !== identity.target) fail('STORAGE_IDENTITY_MISMATCH', 'target path changed since context resolution');
  const observedGit = git(identity.target, ['--absolute-git-dir']);
  const gitDir = observedGit ? canonicalPath(observedGit) : null;
  if (gitDir && identity.git_dir && gitDir !== recordedPath(identity.git_dir.path)) fail('STORAGE_IDENTITY_MISMATCH', 'Git directory changed since context resolution');
  const observed = observeIdentity(identity.target, gitDir, options, identity.version);
  if (identity.version === 2 && observed.version !== 2) fail('STORAGE_IDENTITY_MISMATCH', 'volume identity is no longer trustworthy');
  const platform = options.identityPlatform ?? process.platform;
  compareObservedSignature(identity.target_signature, observed.target_signature, platform);
  if (identity.git_dir && observed.git_dir) compareObservedSignature(identity.git_dir.signature, observed.git_dir.signature, platform);
}
/** Carry one invocation's context across CLI child processes. Standard roots are
 * recomputed, never trusted from the file. */
export function readStorageContext(file, options = {}) {
  if (fs.lstatSync(file).isSymbolicLink()) fail('STORAGE_SYMLINK', 'context file must not be a symlink');
  let saved;
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  const identity = saved?.identity;
  if (!validIdentity(identity)) fail('STORAGE_CONTEXT_INVALID', `${file} is not a storage context; the first step of a run writes it`);
  validateObservedIdentity(identity, options);
  const current = resolveStorage({ ...options, target: identity.target });
  const instanceKey = instanceKeyOf(identity);
  if (instanceKey !== saved.instance_key) fail('STORAGE_CONTEXT_INVALID', 'context digest does not match its identity');
  const targetDir = path.join(current.root, 'targets', instanceKey);
  const context = { ...current, identity, instance_key: instanceKey, target_dir: targetDir,
    metadata_path: path.join(targetDir, 'target.json'), state_dir: path.join(targetDir, 'state'), calibration_dir: path.join(targetDir, 'calibration'), reports_dir: path.join(current.cache_root, 'targets', instanceKey, 'reports') };
  return validateStorage(context, options);
}
// Older versions could be interrupted between creating target.json and filling it.
const hasMetadata = (file) => Boolean(fs.lstatSync(file, { throwIfNoEntry: false })?.size);
export function validateStorage(context, options = {}) {
  validateObservedIdentity(context.identity, options);
  // Where the system refuses to show the store there is nothing to check, and every use of it fails.
  try { fs.accessSync(context.target_dir); } catch ({ code }) { if (code !== 'ENOENT') return context; }
  for (const item of [context.target_dir, context.state_dir, context.calibration_dir]) validateContainedPath(item, context.root);
  if (hasMetadata(context.metadata_path)) {
    validateContainedPath(context.metadata_path, context.root);
    let existing;
    try { existing = JSON.parse(fs.readFileSync(context.metadata_path, 'utf8')); } catch { fail('STORAGE_IDENTITY_INVALID', 'target metadata cannot be read'); }
    if (JSON.stringify(existing.identity) !== JSON.stringify(context.identity) || existing.instance_key !== context.instance_key) fail('STORAGE_IDENTITY_MISMATCH', 'target metadata differs from resolved filesystem instance');
  }
  return context;
}
/** Fails where AIVV cannot write to one of its folders. A sandbox may then also hide the folder, so
 * "nothing is saved here" would be a guess. */
export function requireWritable(folder, root) {
  for (let nearest = folder; ; nearest = path.dirname(nearest)) {
    try { fs.accessSync(nearest, fs.constants.W_OK); return; }
    catch ({ code }) {
      if (code !== 'ENOENT' || nearest === path.dirname(nearest)) {
        fail('STORAGE_NOT_WRITABLE', `AIVV cannot write to ${root} (${code}). A sandbox may block or hide this folder. Approve this command outside the sandbox, or let the sandbox use AIVV's folders: https://github.com/iliaim/AIVV/blob/main/INSTALL.md#when-a-sandbox-blocks-aivv`);
      }
    }
  }
}
export function ensureReportCache(context) {
  requireWritable(context.reports_dir, context.cache_root);
  if (context.cache_root.startsWith(`${context.root}${path.sep}`)) validateContainedPath(context.cache_root, context.root);
  ensurePrivateDirectory(context.reports_dir, context.cache_root); return context;
}
export function ensureStorage(context) {
  requireWritable(context.target_dir, context.root);
  validateStorage(context);
  ensurePrivateDirectory(context.state_dir, context.root);
  ensurePrivateDirectory(context.calibration_dir, context.root);
  if (!hasMetadata(context.metadata_path)) atomicStorageWrite(context.metadata_path, `${JSON.stringify({ instance_key: context.instance_key, identity: context.identity }, null, 2)}\n`);
  validateStorage(context); return context;
}
function pendingImports(context) {
  const dir = path.join(context.target_dir, 'imports'); validateContainedPath(dir, context.root);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(name => {
    const item = path.join(dir, name); validateContainedPath(item, context.root);
    return fs.existsSync(path.join(item, 'pending.json')) && !fs.existsSync(path.join(item, 'manifest.json')) && !fs.existsSync(path.join(item, 'rolled-back.json'));
  });
}
const LOCK_WAIT_MS = 2000;
/** Who holds the lock: { pid, running }, or null when nobody signed it. */
function lockOwner(lock) {
  let pid;
  try { ({ pid } = JSON.parse(fs.readFileSync(path.join(lock, 'owner.json'), 'utf8'))); } catch { return null; }
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  try { process.kill(pid, 0); return { pid, running: true }; }
  catch (error) { return { pid, running: error.code !== 'ESRCH' }; }
}
function failBusy(lock) {
  const owner = lockOwner(lock);
  fail('STORAGE_BUSY', owner?.running
    ? `target storage is locked by process ${owner.pid}, which is still running; retry when it has finished. If that process is not an AIVV command, remove ${lock}`
    : `target storage was left locked by an interrupted command; run storage-paths.mjs recover-lock with the same --context or --target, then retry: ${lock}`);
}
/** Rename once the new name is free. Windows also refuses while another program has a file inside open. */
function renameWhenFree(from, to) {
  for (const deadline = Date.now() + LOCK_WAIT_MS; ;) {
    let refused;
    if (!fs.existsSync(to)) { // A rename replaces an empty directory, so look first.
      try { fs.renameSync(from, to); return true; }
      catch (error) { if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error; refused = error; }
    }
    if (Date.now() >= deadline) { if (refused && !fs.existsSync(to)) throw refused; return false; }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
}
function acquireStorageLock(context) {
  const lock = path.join(context.target_dir, '.storage-lock');
  validateContainedPath(lock, context.root ?? context.target_dir);
  // One rename publishes the signed lock and one retires it, so a process killed at any point
  // leaves either no lock or a lock that names its owner.
  const staged = path.join(context.target_dir, `.lock-${crypto.randomUUID()}`);
  try {
    fs.mkdirSync(staged, { mode: 0o700 });
    fs.writeFileSync(path.join(staged, 'owner.json'), `${JSON.stringify({ pid: process.pid, created_at: new Date().toISOString() })}\n`, { flag: 'wx', mode: 0o600 });
    if (lockOwner(lock)?.running === false || !renameWhenFree(staged, lock)) failBusy(lock); // Nobody frees a dead owner's lock.
  } catch (error) { fs.rmSync(staged, { recursive: true, force: true }); throw error; }
  return () => { renameWhenFree(lock, staged); fs.unlinkSync(path.join(staged, 'owner.json')); fs.rmdirSync(staged); };
}
export async function withStorageLock(context, fn, { allowPendingImport = false, onReleaseError } = {}) {
  ensureStorage(context);
  const release = acquireStorageLock(context);
  try {
    if (!allowPendingImport && pendingImports(context).length) fail('STORAGE_IMPORT_PENDING', 'an interrupted import needs explicit retry/recovery before dependent mutation');
    return await fn();
  } finally {
    try { release(); }
    catch (error) {
      if (!onReleaseError) throw error;
      onReleaseError(error);
    }
  }
}
/** Atomically snapshot existing external state against import publication.
 * Returns undefined without calling fn when no namespace exists. Historical
 * external contexts may use {target_dir, state_dir, root}; this is read-only
 * coordination, never a claim of current target/mutation authority.
 * Callback must synchronously read all data it returns; do not return a Promise.
 */
export function withExistingStorageReadLock(context, fn) {
  requireWritable(context.target_dir, context.root ?? context.target_dir); // Reading takes a lock.
  validateContainedPath(context.target_dir, context.root ?? context.target_dir);
  if (!fs.existsSync(context.target_dir)) return undefined;
  const metadata = path.join(context.target_dir, 'target.json');
  validateContainedPath(metadata, context.root ?? context.target_dir);
  if (context.identity && !hasMetadata(metadata)) ensureStorage(context);
  let saved;
  try { saved = JSON.parse(fs.readFileSync(metadata, 'utf8')); }
  catch { fail('STORAGE_IDENTITY_INVALID', 'external read namespace has no valid target metadata'); }
  if (!/^[a-f0-9]{64}$/.test(saved.instance_key ?? '') || path.basename(context.target_dir) !== saved.instance_key || !validIdentity(saved.identity)) fail('STORAGE_IDENTITY_INVALID', 'external read namespace metadata is invalid');
  const release = acquireStorageLock(context);
  try {
    const result = fn();
    if (result && typeof result.then === 'function') fail('STORAGE_READ_ASYNC', 'read lock callback must synchronously snapshot its result');
    return result;
  } finally { release(); }
}

/** The place of a record, also after it was tidied away into the archive. */
function recordFile(boundary, relative) {
  const file = validateContainedPath(path.resolve(boundary, relative), boundary);
  const name = path.basename(file);
  const archived = !fs.existsSync(file) && listStorageFiles(boundary, name, true).find(other => path.basename(other) === name);
  return archived ? path.join(boundary, archived) : file;
}

function readStorageFile(boundary, relative) {
  if (!relative || path.isAbsolute(relative)) fail('STORAGE_PATH_ESCAPE', 'read requires a relative file path');
  const file = recordFile(boundary, relative);
  if (file === boundary || !fs.existsSync(file) || !fs.statSync(file).isFile()) fail('STORAGE_NOT_FOUND', `selected runtime file does not exist: ${file}`);
  return fs.readFileSync(file);
}

function listStorageFiles(boundary, prefix, archive) {
  const names = [];
  function collect(dir, recurse) {
    validateContainedPath(dir, boundary);
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue; // What an interrupted write or import left behind.
      const file = validateContainedPath(path.join(dir, entry.name), boundary);
      if (entry.isFile() && entry.name.startsWith(prefix)) names.push(path.relative(boundary, file));
      else if (recurse && entry.isDirectory()) collect(file, true);
    }
  }
  collect(boundary, false);
  if (archive) collect(path.join(boundary, 'archive'), true);
  return names.sort();
}

/** REVIEW or FIX_LOG when a state file is one of the logs that are checked before they are saved. */
function logKind(relative) {
  const parts = relative.toLowerCase().split(path.sep);
  if (parts.length > 1 && parts[0] !== 'archive') return undefined;
  return { review: 'REVIEW', fix: 'FIX_LOG' }[/^(review|fix)-.*\.json$/.exec(parts.at(-1))?.[1]];
}

/** Write a new file and wait until it is on the disk. Without that, a power cut can leave it empty
 * although it already has its final name. */
export function writePrivateFile(file, bytes) {
  const fd = fs.openSync(file, 'wx', 0o600);
  try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function atomicStorageWrite(destination, bytes, { createOnly = false, onCleanupError } = {}) {
  const temporary = path.join(path.dirname(destination), `.write-${crypto.randomUUID()}`);
  try {
    writePrivateFile(temporary, bytes);
    // A hard link publishes the complete staged file without replacing an
    // existing entry even if another writer does not cooperate with the lock.
    if (createOnly) fs.linkSync(temporary, destination);
    else fs.renameSync(temporary, destination);
  } finally {
    try { fs.unlinkSync(temporary); }
    catch (error) {
      if (error.code !== 'ENOENT') {
        if (!onCleanupError) throw error;
        onCleanupError(error);
      }
    }
  }
}

const decodeText = bytes => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
const decodeJson = bytes => JSON.parse(decodeText(bytes));

/** Refuse a record that nothing could read back, and end every JSONL record with a newline. */
function checkedRecord(name, bytes) {
  try {
    if (name.endsWith('.json')) decodeJson(bytes);
    if (!name.endsWith('.jsonl')) return bytes;
    const records = decodeText(bytes).split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
    if (!records.length || records.some((record) => !record || typeof record !== 'object' || Array.isArray(record))) throw new Error('expected one JSON object per line');
    return bytes.at(-1) === 10 ? bytes : Buffer.concat([bytes, Buffer.from('\n')]);
  } catch (error) { fail('STORAGE_RECORD_INVALID', `${name} was not written: ${error.message}`); }
}

async function publishLog(command, context, source, relative) {
  const kind = command === 'publish-fix-log' ? 'FIX_LOG' : 'REVIEW';
  const accept = ({ status, reason, detail }) => { if (status !== 'pass') fail(`STORAGE_${kind}_INVALID`, detail ? `${reason}\n${detail}` : reason); };
  const bytes = fs.readFileSync(source);
  let candidate;
  try { candidate = decodeJson(bytes); }
  catch (error) { accept({ reason: kind === 'REVIEW' ? 'review-log-json-invalid' : 'fix-log-json-invalid', detail: error.message }); }
  // The validator also uses storage helpers; load it only when a log is saved.
  const { validateFixLogTransition, validateReviewLogNewWrite, verifyReviewLogBackfill } = await import('./pre-write-validator.mjs');
  const boundary = context.state_dir;
  const read = selected => decodeJson(readStorageFile(boundary, selected));
  let createOnly = command !== 'backfill-review';
  if (command === 'publish-review') accept(validateReviewLogNewWrite(candidate, { requirePublishable: true, storageContext: context }));
  if (createOnly) relative = `${kind === 'REVIEW' ? 'review' : 'fix'}-${candidate?.id}.json`;
  else {
    const nativeRelative = process.platform === 'win32' ? relative.replaceAll('/', path.sep) : relative;
    if (path.isAbsolute(relative) || path.relative(boundary, path.resolve(boundary, relative)) !== nativeRelative ||
        logKind(nativeRelative) !== 'REVIEW') fail('STORAGE_REVIEW_INVALID', 'review-log-backfill-location-invalid');
  }
  // Once link/rename succeeds, failed cleanup must not turn the saved record
  // into a failed publication. Warnings are included only on a success receipt.
  const warnings = [];
  const onCleanupError = () => warnings.push(`STORAGE_${kind}_STAGING_CLEANUP_FAILED`);
  const onReleaseError = () => warnings.push(`STORAGE_${kind}_LOCK_CLEANUP_FAILED`);
  await withStorageLock(context, () => {
    relative = path.relative(boundary, recordFile(boundary, relative));
    if (command === 'backfill-review') {
      accept(verifyReviewLogBackfill(candidate, relative, { read, listFixes: () => listStorageFiles(boundary, 'fix-', true) }));
    } else if (command === 'publish-fix-log') {
      let previous;
      createOnly = !listStorageFiles(boundary, 'fix-', true).includes(relative);
      if (!createOnly) {
        // Object(): a saved null must not look like a run without a log.
        try { previous = Object(read(relative)); }
        catch (error) { fail('STORAGE_RECORD_INVALID', `the saved ${relative} cannot be read: ${error.message}`); }
      }
      accept(validateFixLogTransition(candidate, previous, { read, storageContext: context }));
    }
    const destination = validateContainedPath(path.join(boundary, relative), boundary);
    const duplicate = () => fail(`STORAGE_${kind}_EXISTS`, `${relative} already exists`);
    if (createOnly && (fs.lstatSync(destination, { throwIfNoEntry: false }) || listStorageFiles(boundary, '', true)
      .some(file => path.basename(file).toLowerCase() === relative.toLowerCase()))) duplicate();
    try { atomicStorageWrite(destination, bytes, { createOnly, onCleanupError }); }
    catch (error) { if (error.code === 'EEXIST') duplicate(); throw error; }
  }, { onReleaseError });
  console.log(JSON.stringify({ id: candidate.id, relative, ...(warnings.length ? { warnings } : {}) }));
}

const COMMANDS = ['resolve', 'ensure', 'ensure-cache', 'read', 'list', 'write', 'publish-review', 'backfill-review', 'publish-fix-log', 'lock', 'recover-lock'];
const USAGE = `usage: storage-paths.mjs ${COMMANDS.join('|')} [--target directory|--context invocation.json] [--area state|calibration --relative path --source file] [-- command args...]`;

async function main(argv) {
  const command = argv.shift() ?? 'resolve'; let target; let child = []; let area = 'state'; let relative; let source; let contextFile; let append = false; let prefix = ''; let archive = false;
  const publishes = ['publish-review', 'backfill-review', 'publish-fix-log'].includes(command);
  const publishFlags = new Set(['--context', '--source', ...(command === 'backfill-review' ? ['--relative'] : [])]);
  while (argv.length) {
    const arg = argv.shift();
    if (publishes && !publishFlags.delete(arg)) fail('STORAGE_USAGE', `unexpected option for ${command}: ${arg}`);
    if (arg === '--target' && argv.length) target = argv.shift();
    else if (arg === '--context' && argv.length) contextFile = argv.shift();
    else if (arg === '--area' && argv.length) area = argv.shift();
    else if (arg === '--relative' && argv.length) relative = argv.shift();
    else if (arg === '--source' && argv.length) source = argv.shift();
    else if (arg === '--append') append = true;
    else if (arg === '--prefix' && argv.length) prefix = argv.shift();
    else if (arg === '--archive') archive = true;
    else if (arg === '--') { child = argv; break; }
    else fail('STORAGE_USAGE', `unknown option or missing value: ${arg}\n${USAGE}`);
  }
  if (!COMMANDS.includes(command)) fail('STORAGE_USAGE', `unknown command: ${command}\n${USAGE}`);
  if (!['state', 'calibration'].includes(area)) fail('STORAGE_USAGE', `--area is state or calibration, not ${area}`);
  if (command === 'read' && !relative) fail('STORAGE_USAGE', 'read needs --relative');
  if (command === 'write' && !(relative && source)) fail('STORAGE_USAGE', 'write needs --relative and --source');
  if (command === 'lock' && !child.length) fail('STORAGE_USAGE', 'lock needs a command after --');
  if (publishes && (publishFlags.size || !contextFile || !source || (command === 'backfill-review' && !relative))) {
    fail('STORAGE_USAGE', `usage: storage-paths.mjs ${command} --context invocation.json --source file${command === 'backfill-review' ? ' --relative stored-review-path' : ''}`);
  }
  const context = contextFile ? readStorageContext(contextFile) : resolveStorage({ ...(target ? { target } : {}) });
  if (target && canonicalPath(target) !== context.target) fail('STORAGE_CONTEXT_INVALID', 'target conflicts with supplied invocation context');
  if (command === 'resolve') { validateStorage(context); console.log(JSON.stringify(context)); }
  else if (command === 'ensure') { ensureStorage(context); ensureReportCache(context); console.log(JSON.stringify(context)); }
  else if (command === 'ensure-cache') { ensureReportCache(context); console.log(JSON.stringify(context)); }
  else if (['read', 'list'].includes(command)) {
    validateStorage(context);
    const result = withExistingStorageReadLock(context, () => {
      if (pendingImports(context).length) fail('STORAGE_IMPORT_PENDING', 'an interrupted import needs explicit retry/recovery before active reads');
      const boundary = area === 'state' ? context.state_dir : context.calibration_dir;
      return command === 'read' ? readStorageFile(boundary, relative) : listStorageFiles(boundary, prefix, archive);
    });
    const looked = `target ${context.target}, looked in ${area === 'state' ? context.state_dir : context.calibration_dir}; storage is keyed per checkout, so another worktree or clone has its own store`;
    if (command === 'list') {
      if (!result?.length) console.error(`STORAGE_EMPTY: no matching ${area} records (${looked})`);
      for (const { store, identity, same } of otherStores(context, area, { earlier: !result?.length })) {
        console.error(`STORAGE_RELATED: ${store} holds ${area} records made for ${same ? 'this folder' : 'an earlier folder'} at ${identity.target}; import them to use them here (see state-maintenance.md)`);
      }
      console.log(JSON.stringify(result ?? []));
    }
    else if (result === undefined) fail('STORAGE_NOT_FOUND', `selected target has no runtime store (${looked})`);
    else process.stdout.write(result);
  }
  else if (command === 'recover-lock') {
    validateStorage(context);
    const lock = path.join(context.target_dir, '.storage-lock');
    validateContainedPath(lock, context.root);
    if (!fs.existsSync(lock)) { console.log(JSON.stringify({ preserved: null })); return; }
    if (lockOwner(lock)?.running) failBusy(lock);
    // Preserve the whole abandoned lock rather than deleting history.
    const preserved = path.join(context.target_dir, `.abandoned-lock-${crypto.randomUUID()}`);
    fs.renameSync(lock, preserved); console.log(JSON.stringify({ preserved }));
  }
  else if (publishes) await publishLog(command, context, source, relative);
  else if (command === 'write') {
    if (path.isAbsolute(relative)) fail('STORAGE_PATH_ESCAPE', 'write path must be relative');
    const boundary = area === 'state' ? context.state_dir : context.calibration_dir;
    const resolved = path.resolve(boundary, relative);
    const kind = area === 'state' && logKind(path.relative(boundary, resolved));
    if (kind === 'REVIEW') fail('STORAGE_REVIEW_WRITE_REQUIRED', 'use publish-review for new reviews or backfill-review for predecessor links');
    if (kind) fail('STORAGE_FIX_LOG_WRITE_REQUIRED', 'use publish-fix-log, for a new fix log and for every change to it');
    if (append && !relative.endsWith('.jsonl')) fail('STORAGE_USAGE', '--append adds lines to a .jsonl file; write any other record whole');
    await withStorageLock(context, async () => {
      const destination = validateContainedPath(resolved, boundary);
      if (destination === boundary) fail('STORAGE_PATH_ESCAPE', 'write requires a file path');
      let bytes = checkedRecord(path.basename(destination), fs.readFileSync(source));
      ensurePrivateDirectory(path.dirname(destination), boundary);
      if (append && fs.existsSync(destination)) {
        const existing = fs.readFileSync(destination);
        const open = existing.length > 0 && existing.at(-1) !== 10; // An interrupted append left its last line open.
        bytes = Buffer.concat([existing, Buffer.from(open ? '\n' : ''), bytes]);
      }
      atomicStorageWrite(destination, bytes);
      console.log(JSON.stringify({ path: destination }));
    });
  }
  else {
    const code = await withStorageLock(context, () => new Promise((resolve, reject) => {
      const proc = spawn(child[0], child.slice(1), { stdio: 'inherit' });
      // Stop the child too, and keep the lock until it has gone.
      for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => proc.kill(signal));
      proc.once('error', reject); proc.once('exit', (status, signal) => signal ? reject(new Error(`child terminated by ${signal}`)) : resolve(status));
    })); process.exitCode = code;
  }
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1; });
}
