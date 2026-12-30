import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Builds the store that an earlier boot, an earlier version or another folder left behind.
export function storeFrom(context, change, name, changeIdentity = () => {}) {
  const identity = structuredClone(context.identity);
  for (const signature of [identity.target_signature, identity.git_dir?.signature]) if (signature) change(signature);
  changeIdentity(identity);
  const key = crypto.createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  const dir = path.join(context.root, 'targets', key);
  fs.mkdirSync(path.join(dir, 'state'), { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(dir, 'calibration'), { mode: 0o700 });
  fs.writeFileSync(path.join(dir, 'target.json'), JSON.stringify({ instance_key: key, identity }), { mode: 0o600 });
  fs.writeFileSync(path.join(dir, 'state', name), '{"id":"old","findings":[]}\n', { mode: 0o600 });
  return dir;
}

// A version before 0.7.0 made such a store in every run where the drive has no creation times.
export const oneTimeStore = (context, name) => storeFrom(context, (signature) => Object.assign(signature, { birthtime_ns: '0', reliable: false }), name,
  (identity) => Object.assign(identity, { reliable: false, session_nonce: crypto.randomUUID() }));
export const skipOneTimeStore = process.platform !== 'linux' && 'the older store is written in the form that Linux uses';
