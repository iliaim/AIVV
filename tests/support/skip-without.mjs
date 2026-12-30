// For checks that need another program. Where it is missing the check is skipped and says why,
// except in CI: the runners have these programs, so a missing one means nobody ran the check.
import { spawnSync } from 'node:child_process';

export function skipWithout(...programs) {
  const missing = programs.filter((program) => spawnSync(program, ['--version'], { stdio: 'ignore' }).error);
  if (missing.length === 0) return false;
  const reason = `${missing.join(' and ')} is not installed`;
  if (process.env.CI) throw new Error(`${reason}, and CI must run this check`);
  return reason;
}
