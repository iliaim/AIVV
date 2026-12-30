import { spawnSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Puts a jq into the folder `bin` that writes CR LF for every line end, as jq does on Windows. */
export function addWindowsJq(bin) {
  const jq = path.join(bin, 'jq');
  writeFileSync(jq, `#!/usr/bin/env bash
set -o pipefail
'${spawnSync('bash', ['-c', 'command -v jq'], { encoding: 'utf8' }).stdout.trim()}' "$@" |
  node -e 'process.stdout.write(require("fs").readFileSync(0, "utf8").replaceAll("\\n", "\\r\\n"))'
`);
  chmodSync(jq, 0o755);
}
