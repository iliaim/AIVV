#!/usr/bin/env node
/**
 * AIVV Multi-Model Dispatch Script (tools/dispatch.mjs)
 *
 * Receives a fully-assembled cold prompt via stdin.
 * Calls the specified AI provider and returns findings as NDJSON.
 * Requires Node 22+ (the version CI tests; Node 20 EOL 2026-04-30). Zero external npm dependencies.
 *
 * Usage:
 *   printf '%s' "$prompt" | node <AIVV_ROOT>/tools/dispatch.mjs \
 *     --provider <provider-id> --model <model-id> --reviewer-id alpha \
 *     --timeout 300
 *
 *   node <AIVV_ROOT>/tools/dispatch.mjs --probe --provider <provider-id> --provider-egress-consent
 *   node <AIVV_ROOT>/tools/dispatch.mjs --assert-provider-registry
 *
 * Exit codes:
 *   0  Success
 *   1  Missing API key (--auth-mode api_key and env var not set)
 *   2  Auth failure (401/403 from provider)
 *   3  No auth found (--auth-mode auto: CLI unavailable or unauthenticated, no API key set)
 *   4  Unsupported provider / not yet implemented
 *   5  Node version < 22
 *   9  Dispatch failed after all retries / provider egress consent missing
 *
 * Authentication precedence and supported routes are defined by each provider adapter.
 */

import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessProviderTrust, redactProviderDiagnostic } from './provider-trust.mjs';
import { assertProviderAdapterParity, providerIds, validateProviderCatalog } from './provider-registry.mjs';

// Run the CLI only when executed directly, so tests can import helpers without reading
// stdin or dispatching. Compare real paths: Node resolves symlinks in import.meta.url but
// not in process.argv[1], and a symlinked install must still run.
function invokedAsScript() {
  try { return realpathSync(process.argv[1] ?? '') === realpathSync(fileURLToPath(import.meta.url)); }
  catch (_) { return false; }
}
const IS_CLI = invokedAsScript();

// ── Node version guard ─────────────────────────────────────────────────────
// Require Node 22+, the version CI tests. Node 20 reached EOL 2026-04-30.
const [nodeMajor] = process.versions.node.split('.').map(Number);
if (nodeMajor < 22) {
  process.stderr.write('[AIVV] Node 22+ required for multi-model dispatch. Current: ' + process.versions.node + '\n');
  process.exit(5);
}

// ── Arg parsing ───────────────────────────────────────────────────────────
function parseArgs(argv) {
  const args = {
    probe: false,
    provider: null,
    model: null,
    reviewerId: 'solo',
    timeout: 300,
    authMode: 'auto',
    assertProviderRegistry: false,
    modelSource: 'request',
    renderPromptOnly: false,
    providerEgressConsent: false,
    evidenceClasses: [],
    sourceList: [],
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--probe') { args.probe = true; continue; }
    if (arg === '--assert-provider-registry') { args.assertProviderRegistry = true; continue; }
    if (arg === '--render-prompt-only') { args.renderPromptOnly = true; continue; }
    if (arg === '--provider-egress-consent') { args.providerEgressConsent = true; continue; }
    if (arg === '--help' || arg === '-h') { args.help = true; continue; }
    const eq = arg.indexOf('=');
    const [key, val] = eq >= 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [arg, argv[++i]];
    switch (key) {
      case '--provider':    args.provider = val; break;
      case '--model':       args.model = val; break;
      case '--model-source': args.modelSource = val; break;
      case '--reviewer-id': args.reviewerId = val; break;
      case '--timeout':     args.timeout = parseInt(val, 10); break;
      case '--auth-mode':   args.authMode = val; break;
      case '--evidence-classes': args.evidenceClasses = splitListArg(val); break;
      case '--source-list': args.sourceList = splitListArg(val); break;
      default: process.stderr.write('[AIVV] Unknown arg: ' + key + '\n');
    }
  }
  return args;
}

function splitListArg(value) {
  if (!value) return [];
  return value.split(',').map(item => item.trim()).filter(Boolean);
}

const args = parseArgs(IS_CLI ? process.argv.slice(2) : []);

// Post-parse arg validation: guard against NaN from missing-value args (e.g., --timeout with no value)
if (!Number.isFinite(args.timeout) || args.timeout <= 0) {
  process.stderr.write('[AIVV] --timeout requires a positive integer (seconds). Got: ' + args.timeout + '\n');
  process.exit(4);
}

if (args.help) {
  process.stdout.write([
    'AIVV dispatch.mjs — multi-model reviewer dispatch',
    '',
    'Usage:',
    '  printf "%s" "$prompt" | node <AIVV_ROOT>/tools/dispatch.mjs --provider <p> --model <m> --reviewer-id <id> [--timeout <s>] [--auth-mode auto|cli|api_key]',
    '  printf "%s" "$prompt" | node <AIVV_ROOT>/tools/dispatch.mjs --provider <p> --model <m> --reviewer-id <id> --render-prompt-only',
    '  node <AIVV_ROOT>/tools/dispatch.mjs --probe --provider <p> --provider-egress-consent',
    '  node <AIVV_ROOT>/tools/dispatch.mjs --assert-provider-registry',
    '',
    'Registered providers: ' + providerIds.join(', '),
    '',
    'Auth: provider-specific authentication routes and precedence are defined by the provider adapter.',
    '',
    'Provider egress:',
    '  Dispatch requires --provider-egress-consent. Use --render-prompt-only to inspect the packed prompt locally.',
    '',
    'Exit codes: 0=ok 1=missing-key 2=auth-fail 3=no-auth-found 4=not-impl 5=node-version 9=dispatch-fail',
  ].join('\n') + '\n');
  process.exit(0);
}

// ── Signal handler — clean up tracked children on SIGINT/SIGTERM ──────────
const activeChildren = new Set();
function cleanup(signal) {
  process.stderr.write('[AIVV] ' + signal + ' received — aborting active requests\n');
  for (const child of activeChildren) child.kill('SIGTERM');
  process.exit(signal === 'SIGINT' ? 130 : 143);
}
if (IS_CLI) {
  process.on('SIGINT', () => cleanup('SIGINT'));
  process.on('SIGTERM', () => cleanup('SIGTERM'));
}

// ── Stdin reader ──────────────────────────────────────────────────────────
function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on('data', d => chunks.push(d));
    process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    process.stdin.on('error', reject);
  });
}

// ── Retry with exponential backoff + jitter ───────────────────────────────
async function withRetry(fn, { maxRetries = 3, baseMs = 500, capMs = 60000 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      if (err.fatal) throw err;
      if (attempt < maxRetries) {
        const delay = Math.min(capMs, baseMs * Math.pow(2, attempt)) * (0.5 + Math.random() * 0.5);
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
}

// ── Structural validator (no external JSON Schema lib) ────────────────────
const SEVERITY_ENUM = new Set(['CRITICAL', 'MAJOR', 'MINOR', 'POLISH']);
const CONFIDENCE_ENUM = new Set(['HIGH', 'MEDIUM', 'LOW']);
const LENS_ENUM = new Set(['general', 'code', 'sec', 'visual', 'ux', 'polish', 'compliance', 'i18n', 'user-journey', 'perf', 'a11y']);
const CATEGORY_ENUM_VALUES = ['code-bug', 'design-flaw', 'process-violation', 'documentation-gap', 'clarification-needed', 'improvement'];
const CATEGORY_ENUM = new Set(CATEGORY_ENUM_VALUES);
const MODERN_FINDING_FIELDS = ['quality_profile', 'scope_ref', 'evidence', 'impact', 'severity_rationale', 'recommended_next_step', 'verification_path', 'proportional_remediation'];
const IMPROVEMENT_EFFORT_ENUM = ['trivial', 'moderate', 'invasive'];
const PROVIDER_NULL_OPTIONAL_FINDING_FIELDS = [
  ...MODERN_FINDING_FIELDS,
  'file',
  'line',
  'lens',
  'rule_id',
  'grounded_by',
  'value',
  'effort',
];
const PROVIDER_MODERN_REQUIRED_FIELDS = [
  'evidence',
  'impact',
  'severity_rationale',
  'recommended_next_step',
  'verification_path',
  'proportional_remediation',
];
const PROPORTIONAL_REMEDIATION_FIELDS = ['present_problem', 'simplest_viable_correction', 'net_complexity', 'why_current_shape_insufficient'];
function isCompleteProportionalRemediation(value) {
  return Boolean(
    value
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.keys(value).length === PROPORTIONAL_REMEDIATION_FIELDS.length
    && PROPORTIONAL_REMEDIATION_FIELDS.every(field =>
      typeof value[field] === 'string' && value[field].trim()
    )
  );
}
function validateFinding(f, idx) {
  const errs = [];
  if (!f || typeof f !== 'object') return ['not an object'];
  if (typeof f.id !== 'string' || !/^F[0-9]{3,}$/.test(f.id)) errs.push('id: must match F[0-9]{3,}');
  if (!SEVERITY_ENUM.has(f.severity)) errs.push('severity: must be CRITICAL/MAJOR/MINOR/POLISH, got: ' + f.severity);
  if (!CONFIDENCE_ENUM.has(f.confidence)) errs.push('confidence: must be HIGH/MEDIUM/LOW, got: ' + f.confidence);
  if (!CATEGORY_ENUM.has(f.category)) errs.push('category: invalid, got: ' + f.category);
  if (typeof f.summary !== 'string' || !f.summary.trim()) errs.push('summary: must be text');
  if (f.lens != null && !LENS_ENUM.has(f.lens)) {
    process.stderr.write('[AIVV WARN] Finding ' + providerDiagnostic(f.id, 100) + ': unknown lens "' + providerDiagnostic(f.lens, 100) + '" — defaulting to code\n');
    f.lens = 'code';
  }
  if (f.quality_profile === 'modern') {
    const proportionality = f.proportional_remediation;
    if (!isCompleteProportionalRemediation(proportionality)) {
      errs.push('proportional_remediation: all four minimum-sufficient-remediation fields are required');
    }
    if (
      (f.severity === 'POLISH' || f.category === 'improvement') &&
      !IMPROVEMENT_EFFORT_ENUM.includes(f.effort)
    ) {
      errs.push('effort: modern POLISH/improvement findings require trivial/moderate/invasive');
    }
  }
  return errs;
}

// second: whether the provider was already told once what is wrong.
function validateResponse(parsed, reviewerId, second = false) {
  if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'Response is not an object' };
  if (!Array.isArray(parsed.findings)) return { ok: false, error: 'Response missing findings array' };
  const errs = [];
  // Each part of an answer can begin with F001. Then all findings get new numbers. Two with one number in one file
  // can also be a draft and its final version, so the provider is asked once.
  const earlier = (f, i) => parsed.findings.slice(0, i).filter(other => f?.id && other?.id === f.id);
  const repeated = parsed.findings.some((f, i) => earlier(f, i).length);
  const unclear = parsed.findings.find((f, i) => earlier(f, i).some(other => other.file === f.file));
  if (unclear && !second) errs.push(unclear.id + ' stands for two findings in ' + (unclear.file ?? 'the same place') + '. Return one JSON object with the final findings only, each with its own id');
  parsed.findings.forEach((f, i) => {
    if (repeated && f?.id) f.id = 'F' + String(i + 1).padStart(3, '0');
    const ferrs = validateFinding(f, i);
    if (ferrs.length) errs.push('findings[' + i + ']: ' + ferrs.join('; '));
    else if (!f.reviewer) f.reviewer = reviewerId; // backfill if omitted
  });
  if (errs.length) return { ok: false, error: errs.join('\n') };
  return { ok: true };
}

function normalizeProviderCitationArrayForDurableOutput(citations) {
  if (!Array.isArray(citations)) return citations;
  return citations.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    const normalized = {};
    for (const [key, value] of Object.entries(item)) {
      if (key === 'excerpt' && value === null) continue;
      normalized[key] = value;
    }
    return normalized;
  });
}

function isCompleteModernEvidenceArray(value) {
  return Array.isArray(value)
    && value.length > 0
    && value.every(item =>
      item
      && typeof item === 'object'
      && !Array.isArray(item)
      && typeof item.kind === 'string'
      && item.kind.length > 0
      && typeof item.ref === 'string'
      && item.ref.length > 0
    );
}

function normalizeProviderFindingForDurableOutput(finding) {
  const normalized = {};
  for (const [key, value] of Object.entries(finding || {})) {
    if (PROVIDER_NULL_OPTIONAL_FINDING_FIELDS.includes(key) && value === null) continue;
    if (key === 'evidence') {
      normalized[key] = normalizeProviderCitationArrayForDurableOutput(value);
      continue;
    }
    if (key === 'grounded_by') {
      normalized[key] = normalizeProviderCitationArrayForDurableOutput(value);
      continue;
    }
    normalized[key] = value;
  }
  if (normalized.quality_profile === 'modern') {
    const hasModernEnvelope = PROVIDER_MODERN_REQUIRED_FIELDS.every(field => {
      const value = normalized[field];
      if (value === undefined || value === null) return false;
      if (field === 'evidence') return isCompleteModernEvidenceArray(value);
      if (field === 'proportional_remediation') {
        return isCompleteProportionalRemediation(value);
      }
      return true;
    });
    const hasFileLocation = typeof normalized.file === 'string' && normalized.file.length > 0 && normalized.scope_ref === undefined;
    const hasScopeLocation = normalized.file === undefined && normalized.scope_ref && typeof normalized.scope_ref.ref === 'string' && normalized.scope_ref.kind !== 'file';
    if (!hasModernEnvelope || (!hasFileLocation && !hasScopeLocation)) {
      delete normalized.quality_profile;
    }
  }
  return normalized;
}

function normalizeProviderResponseForDurableOutput(response) {
  return {
    ...response,
    findings: (response.findings || []).map(normalizeProviderFindingForDurableOutput),
  };
}

// ── NDJSON emitter ────────────────────────────────────────────────────────
function emitNDJSON(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

function providerDiagnostic(message, maxBytes = 1000) {
  return redactProviderDiagnostic(message, maxBytes);
}

function classifyProviderFailure(message) {
  const text = String(message || '');
  if (/json parse|unexpected token|unexpected end of json|not valid json|no complete json|missing 'findings'|schema validation|valid json but missing/i.test(text)) return 'parse';
  if (/eagain|emfile|enfile|resource temporarily unavailable|spawn/i.test(text)) return 'local-spawn-exhaustion';
  if (/quota|hit your [a-z ]*limit|rate limit|too many requests|429|token limit|max tokens|context token/i.test(text)) return 'quota';
  if (/auth|unauth|not logged in|login|api key|401|403|no .*auth|missing .*key/i.test(text)) return 'auth';
  // After the sign-in: without one, agy says "authentication failed or timed out".
  if (/timed out|timeout/i.test(text)) return 'timeout';
  return 'unknown';
}

function emitFailureMeta({ provider, model, reviewerId, message, exitCode, failureClass }) {
  const resolvedFailureClass = failureClass || classifyProviderFailure(message);
  const diagnostic = providerDiagnostic(message);
  emitNDJSON({
    _meta: true,
    status: 'failed',
    reviewer_id: reviewerId,
    provider,
    model,
    failure_class: resolvedFailureClass,
    exit_code: exitCode,
    stderr_sha256: sha256Text(message || ''),
    remediation: remediationForFailureClass(resolvedFailureClass),
    error: diagnostic,
  });
}

function remediationForFailureClass(failureClass) {
  if (failureClass === 'auth') return 'Authenticate the provider CLI or configure the matching API key.';
  if (failureClass === 'timeout') return 'Review a smaller scope, give it more time (--timeout <seconds>), or ask another provider.';
  if (failureClass === 'parse') return 'Retry; if repeated, inspect provider output and prompt schema instructions.';
  if (failureClass === 'local-spawn-exhaustion') return 'Retry after local process/resource pressure clears.';
  if (failureClass === 'quota') return 'Retry after quota resets or switch provider/model.';
  return 'Inspect provider stderr and retry after resolving the underlying provider failure.';
}

// ── What is sent, and where ───────────────────────────────────────────────
function sha256Text(text) {
  return createHash('sha256').update(text || '').digest('hex');
}

function buildProviderDisclosure({ prompt, consented }) {
  return {
    provider: args.provider,
    model: args.model,
    model_source: args.modelSource,
    reviewer_id: args.reviewerId,
    evidence_classes: args.evidenceClasses,
    destination_shape: destinationShapeForArgs(),
    auth_mode: args.authMode,
    prompt_sha256: sha256Text(prompt),
    prompt_bytes: Buffer.byteLength(prompt, 'utf8'),
    source_list: args.sourceList,
    consent_source: consented ? 'cli-flag:--provider-egress-consent' : 'absent',
  };
}

function destinationShapeForArgs() {
  if (args.authMode === 'api_key') return 'provider-api';
  if (args.authMode === 'test') return 'local-test-double';
  return 'provider-cli-or-api-auto';
}

function printProviderTrustBlock(report) {
  process.stderr.write('[AIVV] PROVIDER_TRUST_BLOCKED: refusing to invoke provider ' + args.provider + ' because provider trust policy blocked prompt sources.\n');
  process.stderr.write('[AIVV PROVIDER_TRUST] ' + JSON.stringify(report) + '\n');
}

// ── Log entry (content hashed, never verbatim) ────────────────────────────
async function makeLogEntry(fields) {
  return {
    ...fields,
    prompt_sha256: sha256Text(fields._prompt || ''),
    response_sha256: sha256Text(fields._response || ''),
    prompt_bytes: Buffer.byteLength(fields._prompt || '', 'utf8'),
    _prompt: undefined,
    _response: undefined,
  };
}

// ── Provider CLI subprocess ───────────────────────────────────────────────
// Whether the CLI starts at all. Sign-in, quota and model access only show on dispatch.
function isCLIAvailable(command) {
  return new Promise(resolve => {
    const child = spawn(command, ['--version'], { stdio: 'ignore' });
    // Not spawn's own timeout option: when the CLI is missing, its timer keeps running and
    // this process waits for it.
    const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
    const done = available => { clearTimeout(timer); resolve(available); };
    child.on('error', () => done(false));
    child.on('close', code => done(code === 0));
  });
}

// Sends input on stdin and resolves with what the CLI printed. Every provider CLI
// goes through here, so timeouts, early exits and signals behave the same for all.
//
// These CLIs are agents: they load instructions, and some start tools, from the project they
// are started in, and may act on what the reviewed text tells them. So each run gets a new,
// empty folder as its project and as its temp folder, which agy may write to without asking.
function runProviderCLI(label, command, cliArgs, input, timeoutSecs, env = process.env) {
  const folder = mkdtempSync(join(tmpdir(), 'aivv-provider-'));
  process.on('exit', () => {
    try { rmSync(folder, { recursive: true, force: true }); } catch (_) { /* still open elsewhere; it is only a temp folder */ }
  });
  return new Promise((resolve, reject) => {
    const child = spawn(command, cliArgs, {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd: folder,
      env: { ...env, TMPDIR: folder, TMP: folder, TEMP: folder },
    });
    activeChildren.add(child);
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(Object.assign(new Error(label + ' timed out after ' + timeoutSecs + 's'), { timedOut: true }));
    }, timeoutSecs * 1000);

    let stdout = '', stderr = '', stdinError;
    child.stdout.setEncoding('utf8').on('data', text => { stdout += text; });
    child.stderr.setEncoding('utf8').on('data', text => { stderr += text; });
    // A CLI that exits before reading its input breaks the pipe. Without a listener that
    // crashes this process; with one, the exit status below reports the real cause.
    child.stdin.on('error', error => { stdinError = error; });
    child.stdin.end(input);

    child.on('error', error => { clearTimeout(timer); activeChildren.delete(child); reject(error); });
    child.on('close', code => {
      clearTimeout(timer);
      activeChildren.delete(child);
      // gemini prints its answer piece by piece. What came before it broke off is not the reason.
      const brokeOff = stderr.trim() && /"(summary|findings)"/.test(stdout);
      if (code !== 0) reject(new Error(label + ' exited ' + code + ': ' + lastWords(stderr, brokeOff ? '' : stdout)));
      else if (stdinError) reject(new Error(label + ' input failed: ' + stdinError.message));
      else resolve({ stdout, stderr, folder });
    });
  });
}

// The end of what a program printed. Programs give the reason for a failure last: codex after the
// prompt, gemini after a stack trace. claude prints it on stdout.
function lastWords(...outputs) {
  return outputs.map(text => text.trim().slice(-300)).filter(Boolean).join('\n');
}

// The catalog holds API model names. `claude` knows them, but the other programs may refuse
// them (agy exits, for one), so those get only a model that the user chose. With null the
// program uses the default set in it, and the result says so.
function modelForCLI(program, model) {
  return args.modelSource === 'model-catalog' && program !== 'claude' ? null : model;
}

// Reads the findings object out of a CLI's text, with enough of the text to diagnose a miss.
function parseCLIOutput(label, { stdout, stderr = '' }) {
  if (!stdout.trim()) throw new Error(label + ' empty output. stderr: ' + lastWords(stderr));
  try { return extractJSONFromOutput(stdout); }
  catch (e) {
    const tail = stdout.length > 500 ? '\n...(tail): ' + stdout.slice(-300) : '';
    throw new Error('JSON parse failed from ' + label + ': ' + e.message + '\nOutput (head): ' + stdout.slice(0, 500) + tail);
  }
}

// The CLI route ended and no API key may or can take over. Only a sign-in problem is an
// authentication failure (exit 3); a timeout or crash keeps its own class (exit 9).
function endCLIRoute(message, cliErr) {
  const failureClass = cliErr ? classifyProviderFailure(cliErr.message) : 'auth';
  const err = new Error(message + (cliErr ? ' CLI error: ' + cliErr.message : ''));
  err.fatal = true;
  err.failureClass = failureClass;
  err.exitCode = failureClass === 'auth' ? 3 : 9;
  return err;
}

// The API key, for when no program answered. Throws if the sign-in is set to the programs only,
// or if there is no key.
function apiKeyAfter(failure) {
  const { name, programs, signIn, variable, keys } = PROVIDERS[args.provider];
  const useProgram = 'install `' + Object.keys(programs)[0] + '` and sign in with `' + signIn + '`';
  const failed = failure && '`' + failure.program + '` failed';
  if (args.authMode === 'cli') {
    throw endCLIRoute((failed || 'No program to reach ' + name + ' was found: ' + useProgram)
      + '. The API key is not used, because the sign-in is set to "cli".', failure);
  }
  const key = process.env[variable]?.trim();
  if (key) {
    if (failure) process.stderr.write('[AIVV] Using ' + variable + ' instead.\n');
    return key;
  }
  if (args.authMode === 'auto') {
    throw endCLIRoute(failed ? failed + ', and ' + variable + ' is not set.'
      : 'No access to ' + name + ': ' + useProgram + ', or set ' + variable + ' (' + keys + ').', failure);
  }
  const err = new Error(variable + ' is not set (' + keys + ').');
  err.fatal = true;
  err.failureClass = 'auth';
  err.exitCode = 1;
  throw err;
}

// ── Model output JSON extraction ──────────────────────────────────────────
// Where the JSON object that starts at `start` ends. Braces in its strings do not count.
function objectEnd(text, start) {
  let depth = 0, quoted = false;
  for (let i = start; i < text.length; i++) {
    if (quoted && text[i] === '\\') i++;
    else if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === '{') depth++;
    else if (!quoted && text[i] === '}' && --depth === 0) return i + 1;
  }
  return text.length;
}

// What a damaged answer leaves over when the findings that could be read are replaced by {}: a
// finding, a list that begins with one, or an object that breaks off.
const DAMAGED = /"id"\s*:\s*"F\d{3,}"|"findings"\s*:\s*\[\s*\{\}|\{\s*"[^{}]*$/;

// The answer is the object with a findings array: alone, in a code fence or in prose. Several of
// them are one answer in parts, which are put together. Without any, the first object is passed on,
// so that the provider can be told what is missing. cutOff: the provider says that text is missing.
export function extractJSONFromOutput(output, cutOff = false) {
  const parts = [], alone = [], objectStart = /\{\s*["}]/g;
  let other, failed = false, rest = '', end = 0;
  for (let found; (found = objectStart.exec(output));) {
    const json = output.slice(found.index, objectEnd(output, found.index));
    let value;
    try { value = JSON.parse(json); } catch (_) { failed = true; continue; }
    objectStart.lastIndex = found.index + json.length;
    // After an object that cannot be read, this can be a piece of it.
    if (!failed) other ??= value;
    if (Array.isArray(value.findings)) parts.push(value);
    else if (/^F\d{3,}$/.test(value.id)) alone.push(value);
    else continue;
    rest += output.slice(end, found.index) + '{}';
    end = objectStart.lastIndex;
  }
  const last = output.slice(end);
  if (parts.length) {
    // A draft that can be read must not pass for the answer when that one is damaged.
    if (DAMAGED.test(rest + last) || (cutOff && last.trim())) throw new Error('A part of the answer could not be read');
    const ids = new Set(parts.flatMap(part => part.findings.map(finding => finding?.id)));
    const missing = alone.filter(({ id }) => !ids.has(id));
    if (missing.length) parts.push({ findings: missing });
  }
  if (parts.length > 1) {
    const answer = Object.assign({}, ...parts);
    // A draft and the final answer have much in common. That counts once.
    const all = key => [...new Map(parts.flatMap(part => part[key] ?? []).map(value => [JSON.stringify(value), value])).values()];
    answer.findings = all('findings');
    if (answer.not_checked) answer.not_checked = all('not_checked');
    if (answer.summary) answer.summary = all('summary').join(' ');
    return answer;
  }
  if (parts.length || other) return parts[0] ?? other;
  throw new Error('No complete JSON object found in provider output');
}

// Inside a Claude Code session, `claude --print` hangs for minutes or answers in the wrong form.
// The session can start a separate reviewer itself, so the program is not used there. A shell
// or a CI job can have these variables without a session: AIVV_FORCE_CLI_DISPATCH=1 ignores them.
function isInsideClaudeCodeSession() {
  if (process.env.AIVV_FORCE_CLI_DISPATCH === '1') return false;
  return Boolean(process.env.CLAUDECODE || process.env.CLAUDE_CODE_SESSION_ID);
}

// ── What every provider is told about the form of the answer ──────────────
const MODERN_FINDING_FILE_EXAMPLE = '{"id":"F001","severity":"CRITICAL|MAJOR|MINOR|POLISH","confidence":"HIGH|MEDIUM|LOW","category":"code-bug|design-flaw|process-violation|documentation-gap|clarification-needed|improvement","summary":"description","value":null,"effort":null,"quality_profile":"modern","file":"path/to/file","evidence":[{"kind":"internal-repo|websearch|webfetch|runtime|command|state-log|thread|unverified|unverifiable","ref":"source reference","excerpt":"short excerpt or null"}],"impact":"user or maintenance impact","severity_rationale":"why this severity is justified","recommended_next_step":"fix-now|investigate-first|document|defer-with-rationale|accept-risk","verification_path":"deterministic way to verify the fix","proportional_remediation":{"present_problem":"current evidenced problem","simplest_viable_correction":"minimum sufficient change","net_complexity":"moving pieces added or removed","why_current_shape_insufficient":"why no change or a smaller correction is insufficient"}}';
const MODERN_FINDING_SCOPED_EXAMPLE = '{"id":"F002","severity":"CRITICAL|MAJOR|MINOR|POLISH","confidence":"HIGH|MEDIUM|LOW","category":"code-bug|design-flaw|process-violation|documentation-gap|clarification-needed|improvement","summary":"description","value":null,"effort":null,"quality_profile":"modern","scope_ref":{"kind":"process|session|artifact|user-journey|project","ref":"stable scope reference"},"evidence":[{"kind":"internal-repo|websearch|webfetch|runtime|command|state-log|thread|unverified|unverifiable","ref":"source reference","excerpt":"short excerpt or null"}],"impact":"user or maintenance impact","severity_rationale":"why this severity is justified","recommended_next_step":"fix-now|investigate-first|document|defer-with-rationale|accept-risk","verification_path":"deterministic way to verify the fix","proportional_remediation":{"present_problem":"current evidenced problem","simplest_viable_correction":"minimum sufficient change","net_complexity":"moving pieces added or removed","why_current_shape_insufficient":"why no change or a smaller correction is insufficient"}}';
const MODERN_FINDING_FORMAT = '{"summary":"one to three sentences: the answer to the question, or what you found and whether the approach is right","findings":[' +
  MODERN_FINDING_FILE_EXAMPLE + ',' + MODERN_FINDING_SCOPED_EXAMPLE + '],"not_checked":["what you could not check"]}';

const ANTHROPIC_CLI_SYSTEM_PROMPT = 'You are an AIVV independent reviewer. Follow the role/methodology prompt pack supplied on stdin, then return findings ONLY as a JSON object matching this structure: ' + MODERN_FINDING_FORMAT + '. Use exactly one location field: for file-backed findings use file and omit scope_ref; for non-file findings omit file and use scope_ref. No markdown, no explanation outside the JSON object. No issues: an empty findings array.';

// Response format appended to every prompt that has no system prompt to carry it.
const JSON_RESPONSE_SUFFIX = '\n\nRESPONSE FORMAT: Return ONLY a valid JSON object — no markdown fences, no text before or after. Structure: ' + MODERN_FINDING_FORMAT + '. Use exactly one location field: for file-backed findings use file and omit scope_ref; for non-file findings omit file and use scope_ref. No issues: an empty findings array.';

// ── The programs of the providers ─────────────────────────────────────────
async function askClaude(model, prompt, timeoutSecs) {
  const cliArgs = [
    '--print',
    '--output-format', 'text',
    // Replaces the instructions for a coding agent. --json-schema is not used: with --print
    // and --output-format text, claude then printed nothing.
    '--system-prompt', ANTHROPIC_CLI_SYSTEM_PROMPT,
    '--tools', '',
    '--no-session-persistence',
    '--model', model,
  ];
  const env = { ...process.env };
  // claude --print prefers an API key in the environment to its own sign-in.
  if (args.authMode === 'cli') delete env.ANTHROPIC_API_KEY;
  return parseCLIOutput('claude', await runProviderCLI('claude', 'claude', cliArgs, prompt, timeoutSecs, env));
}

async function askCodex(model, prompt, timeoutSecs) {
  const cliArgs = ['exec',
    // The sandbox otherwise comes from the user's Codex configuration, which may allow
    // writes. A read-only run is also safe outside a Git repository, which exec refuses.
    '--sandbox', 'read-only', '--skip-git-repo-check',
    // A review of the text in the prompt needs no commands, web access or saved session.
    '--disable', 'shell_tool', '-c', 'web_search="disabled"', '--ephemeral',
    // Only the final message, without the progress that stdout carries.
    '--output-last-message', 'answer.txt'];
  if (model) cliArgs.push('--model', model);
  const { folder } = await runProviderCLI('codex', 'codex', [...cliArgs, '-'], prompt + JSON_RESPONSE_SUFFIX, timeoutSecs);
  let answer;
  try { answer = readFileSync(join(folder, 'answer.txt'), 'utf8'); }
  catch (e) { throw new Error('codex did not write its last message: ' + e.message); }
  return parseCLIOutput('codex', { stdout: answer });
}

async function askAgy(model, prompt, timeoutSecs) {
  // No --print: with a prompt on the command line agy (since 1.1.1) does not read stdin, so
  // the review would never reach it. The mode is set because "auto", its usual default,
  // reads files anywhere on the computer without asking.
  const cliArgs = ['--print-timeout', `${timeoutSecs}s`, '--mode', 'accept-edits'];
  if (model) cliArgs.push('--model', model);
  return parseCLIOutput('agy', await runProviderCLI('agy', 'agy', cliArgs, prompt + JSON_RESPONSE_SUFFIX, timeoutSecs));
}

async function askGemini(model, prompt, timeoutSecs) {
  const cliArgs = ['-p', JSON_RESPONSE_SUFFIX, '-o', 'text'];
  if (model) cliArgs.push('--model', model);
  // It refuses to run unattended in a folder nobody trusted. This one is new and empty.
  const env = { ...process.env, GEMINI_CLI_TRUST_WORKSPACE: 'true' };
  return parseCLIOutput('gemini', await runProviderCLI('gemini', 'gemini', cliArgs, prompt, timeoutSecs, env));
}

// ── Providers ─────────────────────────────────────────────────────────────
// programs: tried in this order. signIn: from the help of the first one. request: what to
// send to the API, and to which path. answer: the text in its reply, and whether it was cut off.
const PROVIDERS = {
  anthropic: {
    name: 'Anthropic', programs: { claude: askClaude }, signIn: 'claude auth login',
    variable: 'ANTHROPIC_API_KEY', keys: 'https://platform.claude.com/',
    url: 'https://api.anthropic.com/v1/',
    headers: key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01' }),
    request: (model, prompt) => ['messages', { model, max_tokens: 16000, messages: [{ role: 'user', content: prompt }] }],
    answer: data => [data.content?.filter(block => block.type === 'text').map(block => block.text).join(''), data.stop_reason === 'max_tokens'],
  },
  openai: {
    name: 'OpenAI', programs: { codex: askCodex }, signIn: 'codex login',
    variable: 'OPENAI_API_KEY', keys: 'https://platform.openai.com/api-keys',
    url: 'https://api.openai.com/v1/',
    headers: key => ({ Authorization: 'Bearer ' + key }),
    request: (model, prompt) => ['chat/completions', { model, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: prompt }] }],
    answer: ({ choices: [choice] = [] }) => [choice?.message?.content, choice?.finish_reason === 'length'],
  },
  gemini: {
    name: 'Google', programs: { agy: askAgy, gemini: askGemini }, signIn: 'agy login',
    variable: 'GEMINI_API_KEY', keys: 'https://aistudio.google.com/apikey',
    url: 'https://generativelanguage.googleapis.com/v1beta/',
    headers: key => ({ 'x-goog-api-key': key }),
    request: (model, prompt) => [`models/${model}:generateContent`, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }],
    answer: ({ candidates: [candidate] = [] }) => [candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text).join(''), candidate?.finishReason === 'MAX_TOKENS'],
  },
};

validateProviderCatalog();
assertProviderAdapterParity(Object.keys(PROVIDERS));

// Sends one request to the API, again if the provider is busy, and returns the parsed reply.
async function callAPI(key, path, body, timeoutSecs) {
  const { name, url, headers } = PROVIDERS[args.provider];
  const signal = AbortSignal.timeout(timeoutSecs * 1000);
  const options = body && { method: 'POST', body: JSON.stringify(body) };
  return withRetry(async () => {
    let response;
    try {
      response = await fetch(url + path, { ...options, signal, headers: { 'Content-Type': 'application/json', ...headers(key) } });
      if (response.ok) return await response.json();
    } catch (error) {
      if (!signal.aborted) throw error;
      throw Object.assign(new Error(name + ' timed out after ' + timeoutSecs + ' s'), { fatal: true });
    }
    const { status } = response;
    const refused = status === 401 || status === 403;
    throw Object.assign(new Error(name + ' answered HTTP ' + status + ': ' + (await response.text()).slice(0, 300)), {
      fatal: status !== 429 && status < 500,
      failureClass: refused ? 'auth' : status === 429 ? 'quota' : 'unknown',
      exitCode: refused ? 2 : 9,
    });
  });
}

function refuseNestedClaude() {
  if (args.provider !== 'anthropic' || args.authMode === 'api_key' || !isInsideClaudeCodeSession()) return;
  throw Object.assign(new Error('`claude` does not work inside a Claude Code session. Use the Agent tool with subagent_type: aivv:reviewer.'), { exitCode: 4 });
}

// Whether the provider can be reached. A program is only started, so its sign-in shows later.
async function probe() {
  const { name, programs, variable } = PROVIDERS[args.provider];
  if (args.provider === 'anthropic' && args.authMode === 'auto' && isInsideClaudeCodeSession()) {
    return 'Anthropic can be reached: use the Agent tool with subagent_type: aivv:reviewer.';
  }
  refuseNestedClaude();
  if (args.authMode !== 'api_key') {
    for (const program of Object.keys(programs)) {
      if (await isCLIAvailable(program)) return name + ' can be reached with `' + program + '`, if it is signed in.';
    }
  }
  await callAPI(apiKeyAfter(), 'models', null, 5);
  return name + ' can be reached with ' + variable + '.';
}

// Resolves to the JSON value in the answer, and the model that was asked for (null if a
// program used its own default). main() checks the value.
async function call(model, prompt, timeoutSecs) {
  refuseNestedClaude();
  const { name, programs, request, answer } = PROVIDERS[args.provider];
  let failure;
  if (args.authMode !== 'api_key') {
    for (const [program, ask] of Object.entries(programs)) {
      if (!await isCLIAvailable(program)) continue;
      const cliModel = modelForCLI(program, model);
      try { return { value: await ask(cliModel, prompt, timeoutSecs), model: cliModel }; }
      catch (error) {
        failure = Object.assign(error, { program });
        process.stderr.write('[AIVV] ' + program + ' failed: ' + providerDiagnostic(error.message) + '\n');
        // Without a sign-in a program ends within seconds, so this one was at work on the review.
        // Another way would take as long again, and a key costs money.
        if (error.timedOut) throw error;
      }
    }
  }
  const key = apiKeyAfter(failure);
  const [text, cutOff] = answer(await callAPI(key, ...request(model, prompt + JSON_RESPONSE_SUFFIX), timeoutSecs));
  if (!text) throw new Error(name + ' answered without any text');
  return { value: parseAPIText(text, cutOff), model };
}

// Reads the findings object out of an API reply. A reply that hit the output limit is
// incomplete JSON, so say that instead of reporting a parse error.
function parseAPIText(text, cutOff) {
  try { return extractJSONFromOutput(text, cutOff); }
  catch (e) {
    if (cutOff) throw new Error('JSON parse failed: the provider reply was cut off at its output limit. Review a smaller scope.');
    throw new Error('JSON parse failed: ' + e.message);
  }
}

// ── Main entry ────────────────────────────────────────────────────────────
async function main() {
  if (args.assertProviderRegistry) {
    process.stdout.write('[AIVV] Provider registry and runtime adapter map are consistent (' + providerIds.length + ' providers).\n');
    return;
  }

  if (!args.provider) {
    process.stderr.write('[AIVV] --provider is required\n');
    process.exit(4);
  }
  if (!Object.hasOwn(PROVIDERS, args.provider)) {
    process.stderr.write('[AIVV] Unknown provider: ' + args.provider + '. Supported: ' + Object.keys(PROVIDERS).join(', ') + '\n');
    process.exit(4);
  }

  if (args.probe) {
    const disclosure = buildProviderDisclosure({
      prompt: '',
      consented: args.providerEgressConsent,
    });
    disclosure.evidence_classes = disclosure.evidence_classes.length ? disclosure.evidence_classes : ['provider-probe'];
    if (!args.providerEgressConsent) {
      process.stderr.write('[AIVV] PROVIDER_EGRESS_CONSENT_REQUIRED: refusing to probe provider ' + args.provider + '. Pass --provider-egress-consent after reviewing the disclosure.\n');
      process.stderr.write('[AIVV DISCLOSURE] ' + JSON.stringify(disclosure) + '\n');
      process.exit(9);
    }
    try { process.stdout.write('[AIVV] ' + await probe() + '\n'); }
    catch (error) {
      process.stderr.write('[AIVV] ' + providerDiagnostic(error.message) + '\n');
      process.exitCode = error.exitCode || 9;
    }
    return;
  }

  // Dispatch path
  if (!args.model) {
    process.stderr.write('[AIVV] --model is required for dispatch\n');
    process.exit(4);
  }

  const startMs = Date.now();
  const providerPrompt = await readStdin();
  if (!providerPrompt.trim()) {
    process.stderr.write('[AIVV] Empty prompt received on stdin\n');
    process.exit(9);
  }
  const disclosure = buildProviderDisclosure({
    prompt: providerPrompt,
    consented: args.providerEgressConsent,
  });
  const trustDecision = assessProviderTrust({
    provider: args.provider,
    model: args.model,
    authMode: args.authMode,
    destinationShape: disclosure.destination_shape,
    evidenceClasses: args.evidenceClasses,
    sourceList: disclosure.source_list,
    prompt: providerPrompt,
  });
  const providerTrust = trustDecision.report;
  const trustedProviderPrompt = trustDecision.prompt;
  disclosure.prompt_sha256 = sha256Text(trustedProviderPrompt);
  disclosure.prompt_bytes = Buffer.byteLength(trustedProviderPrompt, 'utf8');
  providerTrust.prompt_sha256 = disclosure.prompt_sha256;
  providerTrust.prompt_bytes = disclosure.prompt_bytes;

  if (args.renderPromptOnly) {
    process.stdout.write(JSON.stringify({
      status: 'prompt-rendered',
      ...disclosure,
      provider_trust: providerTrust,
      prompt: trustedProviderPrompt,
    }, null, 2) + '\n');
    return;
  }

  if (!args.providerEgressConsent) {
    process.stderr.write('[AIVV] PROVIDER_EGRESS_CONSENT_REQUIRED: refusing to invoke provider ' + args.provider + '. Re-run with --render-prompt-only to inspect prompt metadata, or pass --provider-egress-consent after reviewing the disclosure.\n');
    process.stderr.write('[AIVV DISCLOSURE] ' + JSON.stringify(disclosure) + '\n');
    process.exit(9);
  }

  if (!providerTrust.allowed) {
    printProviderTrustBlock(providerTrust);
    process.exit(9);
  }

  // One request. In test mode the answer comes from the environment, not from a provider.
  const ask = async (prompt) => {
    if (args.authMode !== 'test') return call(args.model, prompt, args.timeout);
    try { return { value: JSON.parse(process.env.AIVV_TEST_PROVIDER_RESPONSE || '{"findings":[]}'), model: args.model }; }
    catch (err) { err.failureClass = 'parse'; throw err; }
  };

  let answer;
  let retried = false;
  try {
    answer = await ask(trustedProviderPrompt);
    const { error } = validateResponse(answer.value, args.reviewerId);
    if (error) {
      // One retry that tells the provider what was wrong with its answer.
      retried = true;
      process.stderr.write('[AIVV] Schema validation failed: ' + providerDiagnostic(error) + '\nRetrying with error feedback...\n');
      answer = await ask('Previous response failed schema validation:\n' + providerDiagnostic(error) + '\n\nPlease correct and re-emit.\n\n' + trustedProviderPrompt);
      const again = validateResponse(answer.value, args.reviewerId, true);
      if (!again.ok) {
        const err = new Error('Schema validation failed after retry: ' + again.error + '\nRetry response: ' + JSON.stringify(answer.value));
        err.failureClass = 'parse';
        throw err;
      }
    }
  } catch (err) {
    const exitCode = err.exitCode || 9;
    process.stderr.write('[AIVV] Dispatch failed: ' + providerDiagnostic(err.message) + '\n');
    emitFailureMeta({
      provider: args.provider,
      model: args.model,
      reviewerId: args.reviewerId,
      message: err.message,
      exitCode,
      failureClass: err.failureClass,
    });
    process.exit(exitCode);
  }

  const durableResponse = normalizeProviderResponseForDurableOutput(answer.value);
  const durationMs = Date.now() - startMs;
  // Create log entry with hashed prompt/response (never log content verbatim)
  const logEntry = await makeLogEntry({
    timestamp: new Date().toISOString(),
    reviewer_id: args.reviewerId,
    provider: args.provider,
    model: answer.model,
    duration_ms: durationMs,
    finding_count: durableResponse.findings.length,
    exit_code: 0,
    provider_egress: disclosure,
    provider_trust: providerTrust,
    _prompt: trustedProviderPrompt,
    _response: JSON.stringify(durableResponse),
  });
  process.stderr.write('[AIVV LOG] ' + JSON.stringify(logEntry) + '\n');
  // Emit each finding as a NDJSON line
  for (const finding of durableResponse.findings) {
    emitNDJSON(finding);
  }
  // Emit terminal metadata record
  const { summary, not_checked } = answer.value;
  const isText = value => typeof value === 'string' && value.trim() !== '';
  emitNDJSON({
    _meta: true,
    // The answer in words, if it has the right form.
    summary: isText(summary) ? summary : undefined,
    not_checked: Array.isArray(not_checked) && not_checked.every(isText) ? not_checked : undefined,
    reviewer_id: args.reviewerId,
    provider: args.provider,
    // Null when a CLI answered with the default model set in it.
    model: answer.model,
    model_source: answer.model === null ? 'cli-default' : args.modelSource,
    finding_count: durableResponse.findings.length,
    duration_ms: durationMs,
    provider_egress: disclosure,
    provider_trust: providerTrust,
    retried,
    status: 'complete',
  });
}

if (IS_CLI) {
  main().catch(err => {
    process.stderr.write('[AIVV] Unhandled error: ' + providerDiagnostic(err.message) + '\n');
    process.exit(9);
  });
}
