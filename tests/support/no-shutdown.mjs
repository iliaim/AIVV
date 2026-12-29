// Runs a tool as Codex's sandbox on Linux does: it refuses the system call shutdown(2). Node ends
// the piped input of a synchronous child with that call, so a child that reads its input to the
// end would wait forever.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { skipWithout } from './skip-without.mjs';

const wrapper = fileURLToPath(new URL('no-shutdown.py', import.meta.url));

export const skipNoShutdown = process.platform === 'linux' ? skipWithout('python3') : 'only a sandbox on Linux does this';

// Takes the same arguments as spawnSync(process.execPath, …).
export const runWithoutShutdown = (args, options) => spawnSync('python3', [wrapper, process.execPath, ...args],
  { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'], ...options });
