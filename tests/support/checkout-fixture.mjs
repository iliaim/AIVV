import { mkdirSync } from 'node:fs';

export function makeCheckout(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}
