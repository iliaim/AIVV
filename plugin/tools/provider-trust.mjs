import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { redactSecrets } from './redact-secrets.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SCRIPT_DIR, '..');

// A pattern matches at any depth and covers everything below it. `*` stays within one name.
const DEFAULT_DENYLIST = [
  '.git',
  '.env',
  '.env.*',
  '*.pem',
  '*.key',
  '*.p12',
  '*.pfx',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
  '.ssh',
  '.aws/credentials',
  '.aws/config',
  '.kube/config',
  'credentials.json',
  'token.json',
  '.aivv/runtime',
  '.aivv/state',
  '.aivv/provider-trust',
];

function sha256Text(text) {
  return createHash('sha256').update(text || '').digest('hex');
}

function stableJson(value) {
  if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function splitList(value) {
  if (!value) return [];
  return String(value).split(',').map(item => item.trim()).filter(Boolean);
}

function normalizeRelPath(pathValue, root = ROOT) {
  const raw = String(pathValue || '').trim();
  if (!raw) return '';
  const abs = isAbsolute(raw) ? resolve(raw) : resolve(root, raw);
  const rel = relative(root, abs).replace(/\\/g, '/');
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return raw.replace(/\\/g, '/');
  return rel;
}

function patternRegex(pattern) {
  const names = pattern.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/(?:\*\*)?$/, '');
  const source = names.split(/(\*\*\/|\*\*|\*)/).map(part => (
    { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' }[part] ?? part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
  )).join('');
  return new RegExp('^(?:.*/)?' + source + '(?:/.*)?$', 'i');
}

function classifyPath(inputPath, denylist, root = ROOT) {
  const relPath = normalizeRelPath(inputPath, root);
  for (const pattern of denylist) {
    if (patternRegex(pattern).test(relPath)) {
      const source = DEFAULT_DENYLIST.includes(pattern) ? 'default-denylist' : 'user-denylist';
      return { path: relPath, allowed: false, reason: source, pattern };
    }
  }
  return { path: relPath, allowed: true, reason: 'allowed' };
}

function truncateUtf8(text, maxBytes) {
  if (!Number.isFinite(maxBytes) || maxBytes < 0) return '';
  let bytes = 0;
  let truncated = '';
  for (const character of text) {
    const characterBytes = Buffer.byteLength(character, 'utf8');
    if (bytes + characterBytes > maxBytes) break;
    truncated += character;
    bytes += characterBytes;
  }
  return truncated;
}

function escapeTerminalControls(text) {
  const escapes = {
    8: '\\b',
    9: '\\t',
    10: '\\n',
    11: '\\v',
    12: '\\f',
    13: '\\r',
  };
  return text.replace(/[\u0000-\u001F\u007F-\u009F]/g, character => {
    const code = character.charCodeAt(0);
    return escapes[code] || '\\x' + code.toString(16).padStart(2, '0').toUpperCase();
  });
}

// Provider CLIs may echo credentials in their diagnostics.
export function redactProviderDiagnostic(text, maxBytes = 1000) {
  return truncateUtf8(escapeTerminalControls(redactSecrets(text).text), maxBytes);
}

function evidenceClassForPath(pathValue) {
  const relPath = normalizeRelPath(pathValue).replace(/^plugin\//, '');
  if (relPath.startsWith('.aivv/prompts/') || relPath.startsWith('skills/methodology/')) return 'role-methodology';
  if (relPath.startsWith('skills/')) return 'skill';
  if (relPath.startsWith('.aivv/platform-adapters/')) return 'platform-adapter';
  if (relPath.startsWith('tools/tests/fixtures/')) return 'fixture';
  if (relPath.startsWith('docs/')) return 'target-doc';
  return 'repo-source';
}

export function providerTrustMemoryPath() {
  if (process.env.AIVV_PROVIDER_TRUST_MEMORY) return process.env.AIVV_PROVIDER_TRUST_MEMORY;
  // Dual-path: prefer the sibling `.aivv/provider-trust/` under ROOT (correct when this
  // script lives at `<ship-root>/tools/`), else the legacy repo-root layout under ROOT.
  const base = existsSync(resolve(ROOT, '.aivv'))
    ? resolve(ROOT, '.aivv/provider-trust')
    : resolve(ROOT, 'plugin/.aivv/provider-trust');
  return resolve(base, 'last-approved.json');
}

export function assessProviderTrust(input = {}) {
  const root = input.root || ROOT;
  const provider = input.provider || 'unknown';
  const model = input.model || null;
  const authMode = input.authMode || 'auto';
  const destinationShape = input.destinationShape || 'provider-cli-or-api-auto';
  const evidenceClasses = Array.isArray(input.evidenceClasses) ? input.evidenceClasses.filter(Boolean) : [];
  const sourceList = Array.isArray(input.sourceList) ? input.sourceList.filter(Boolean) : [];
  const userDenylist = [...splitList(process.env.AIVV_PROVIDER_TRUST_DENYLIST), ...(input.denylist || [])];
  const denylist = [...DEFAULT_DENYLIST, ...userDenylist];
  const policy = {
    version: 2,
    default_denylist: DEFAULT_DENYLIST,
    user_denylist: userDenylist,
  };
  const policySha256 = sha256Text(stableJson(policy));
  const blockedPaths = sourceList
    .map(source => classifyPath(source, denylist, root))
    .filter(result => !result.allowed);
  const redacted = redactSecrets(input.prompt);
  const evidenceClassSet = [...new Set([
    ...evidenceClasses,
    ...sourceList.map(evidenceClassForPath),
  ].filter(Boolean))].sort();
  const sourceClasses = [...new Set(sourceList.map(evidenceClassForPath))].sort();
  const signaturePayload = {
    provider,
    model,
    auth_mode: authMode,
    destination_shape: destinationShape,
    evidence_classes: evidenceClassSet,
    source_classes: sourceClasses,
    policy_sha256: policySha256,
  };
  const trustSignature = sha256Text(stableJson(signaturePayload));
  const report = {
    allowed: blockedPaths.length === 0,
    provider,
    model,
    auth_mode: authMode,
    destination_shape: destinationShape,
    evidence_classes: evidenceClassSet,
    source_classes: sourceClasses,
    policy_sha256: policySha256,
    trust_signature: trustSignature,
    blocked_paths: blockedPaths,
    redactions: redacted.kinds.map(kind => ({ kind })),
    warnings: [],
  };

  const memoryPath = input.memoryPath || providerTrustMemoryPath();
  if (memoryPath && existsSync(memoryPath)) {
    try {
      const previous = JSON.parse(readFileSync(memoryPath, 'utf8'));
      if (previous.trust_signature && previous.trust_signature !== trustSignature) {
        report.warnings.push({
          code: 'PROVIDER_TRUST_CHANGED',
          previous_trust_signature: previous.trust_signature,
          current_trust_signature: trustSignature,
        });
      }
    } catch (err) {
      report.warnings.push({ code: 'PROVIDER_TRUST_MEMORY_UNREADABLE', message: err.message });
    }
  }

  return { report, prompt: redacted.text };
}

export function writeProviderTrustMemory(report, memoryPath = providerTrustMemoryPath()) {
  if (!memoryPath) return;
  mkdirSync(dirname(memoryPath), { recursive: true });
  writeFileSync(memoryPath, JSON.stringify({
    updated_at: new Date().toISOString(),
    trust_signature: report.trust_signature,
    provider: report.provider,
    model: report.model,
    auth_mode: report.auth_mode,
    destination_shape: report.destination_shape,
    evidence_classes: report.evidence_classes,
    source_classes: report.source_classes,
    policy_sha256: report.policy_sha256,
  }, null, 2) + '\n');
}
