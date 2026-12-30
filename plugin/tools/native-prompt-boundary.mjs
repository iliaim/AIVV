// Puts a value from the project, the user or another agent between two tags with a random number.
// Nothing in the value can know the number, so nothing in it can end the block early.
import { randomBytes } from 'node:crypto';

export function newNonce() {
  return randomBytes(16).toString('hex');
}

export function wrapUntrusted(nonce, field, value) {
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw new Error('Nonce must be 32 lowercase hexadecimal characters.');
  if (!/^[A-Z][A-Z0-9_]*$/.test(field)) throw new Error('Field must be an uppercase identifier.');
  const tag = 'AIVV_UNTRUSTED_' + nonce + '_' + field;
  return '<' + tag + '>\n' + value + (value.endsWith('\n') ? '' : '\n') + '</' + tag + '>\n';
}
