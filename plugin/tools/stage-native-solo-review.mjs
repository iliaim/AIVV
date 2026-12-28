// Project an explicit native solo sidecar into a candidate, never into durable state.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderBoundReviewMethodDisplay, validateReviewLogNewWrite } from './pre-write-validator.mjs';
import { reviewFindingFingerprint } from './aivv-review-log.mjs';
import { readStorageContext } from './storage-paths.mjs';

const object = value => value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const gitSpawnUnavailable = code => ['ENOENT', 'EACCES', 'EPERM'].includes(code);
const readText = file => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
const readJson = file => JSON.parse(readText(file));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
const root = path.resolve(path.dirname(process.argv[1]), '..');
const schemaPath = path.join(root, '.aivv/schemas/finding.json');
const sidecarHeading = '## Findings (machine-readable)';
const intentFields = ['id', 'invoked_at', 'review_scope', 'capability_degradations', 'target_project', 'policy_target',
  'workspace_drift_policy'];
const completionFields = ['completed_at', 'message_sha256', 'trust_summary', 'decision_checkpoint', 'assurance_plan',
  'warnings', 'plan_review', 'reviewer_evidence_packet', 'lens_detection', 'severity_calibration',
  'predecessor_review_id', 'predecessor_detection_method', 'review_prompt_profile'];

class ReviewerOutputError extends Error {}
const reviewerError = (field, reason) => { throw new ReviewerOutputError(`${field}: ${reason}`); };

function checkKeys(value, fields, label) {
  if (!object(value)) throw new Error(`${label} must be an object`);
  const extra = Object.keys(value).find(field => !fields.includes(field));
  if (extra) throw new Error(`${label} cannot set ${extra}`);
}

function checkReview(candidate, context) {
  const verdict = validateReviewLogNewWrite(candidate, { requireBoundScopeConfirmation: true, storageContext: context });
  if (verdict.status !== 'pass') throw new Error(verdict.reason);
}

function nativeMethod(header) {
  const method = header?.review_scope?.scope_confirmation?.resolved_method;
  if (method?.review_mode !== 'cold_single_review' || method.reviewer_count !== 1 ||
      !Array.isArray(method.reviewers) || method.reviewers.length !== 1 ||
      !Array.isArray(method.lenses) || method.lenses.length !== 1 ||
      !text(method.reviewers[0]?.label) || !['native', 'agent-tool', 'subagent'].includes(method.reviewers[0].dispatch_path)) {
    throw new Error('expected the resolved Case A native solo method');
  }
  return method;
}

function readBinding(file) {
  const contextPath = path.resolve(file);
  if (!fs.lstatSync(contextPath).isFile()) throw new Error('cached context is not a regular file');
  const bytes = fs.readFileSync(contextPath);
  const before = digest(bytes);
  let context;
  try { context = readStorageContext(contextPath); }
  catch (error) {
    if (error.message === 'STORAGE_IDENTITY_MISMATCH: Git directory changed since context resolution' &&
        digest(fs.readFileSync(contextPath)) === before) {
      const { identity } = JSON.parse(bytes.toString('utf8'));
      if (identity.git_dir) {
        // Storage's Git lookup collapses spawn failures and missing Git dirs.
        // Diagnose a denied lookup, but never accept or replace the binding.
        const probe = spawnSync('git', ['-C', identity.target, 'rev-parse', '--absolute-git-dir'], { stdio: 'ignore' });
        if (gitSpawnUnavailable(probe.error?.code)) {
          throw new Error(`STORAGE_IDENTITY_MISMATCH: cannot verify cached Git-bound storage context: Git spawn unavailable (${probe.error.code})`, { cause: error });
        }
      }
    }
    throw error;
  }
  if (digest(fs.readFileSync(contextPath)) !== before) throw new Error('cached context changed while validating');
  return { context, context_path: contextPath, context_sha256: before };
}

// What a reviewed file holds. The name may be a link, but it must lead to a file of this project.
function fileState(target, name) {
  const file = fs.realpathSync(path.resolve(target, name));
  if (!projectPath(target, file)) throw new Error('workspace snapshot requires included_files inside the bound target');
  const stat = fs.statSync(file);
  if (!stat.isFile()) throw new Error('workspace snapshot requires regular included_files');
  return stat.size > 50 * 1024 * 1024 ? `${stat.size} bytes, modified ${stat.mtimeMs}` : digest(fs.readFileSync(file));
}

const readableState = (target, name) => { try { return fileState(target, name); } catch { return null; } };

function projectPath(target, file) {
  const relative = path.relative(target, file);
  return relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative) &&
    relative.split(path.sep).join('/');
}

function runGit(target, ...args) {
  const env = { ...process.env, LC_ALL: 'C' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key];
  return spawnSync('git', ['-C', target, '--no-optional-locks', '-c', 'core.fsmonitor=false', ...args],
    { env, encoding: 'utf8', input: '', maxBuffer: Infinity });
}

function gitOutput(result) {
  if (result.status !== 0) throw Object.assign(new Error('workspace snapshot Git command failed: ' +
    (result.error?.message || result.stderr?.trim() || `exit ${result.status}`)), { code: result.error?.code });
  return result.stdout;
}

const git = (...args) => gitOutput(runGit(...args));
const changedNames = (target, ...args) => git(target, 'diff', '--name-only', '-z', '--no-ext-diff', '--no-textconv',
  '--no-renames', ...args).split('\0').filter(Boolean);

// The committed content under the target, and the names of the files that differ from `base`.
// A commit elsewhere in the repository changes neither.
function captureGit(target, base) {
  const probe = runGit(target, 'rev-parse', '--is-inside-work-tree');
  if (/^fatal: not a git repository\b/.test(probe.stderr ?? '')) return { reason: 'non-Git target' };
  if (gitOutput(probe).trim() !== 'true') return { reason: 'target has no Git worktree' };
  const resolve = revision => {
    const result = runGit(target, 'rev-parse', '--verify', '--quiet', revision);
    // Quiet exit 1: no commit yet, or none that has this folder. Compare with an empty tree.
    return (result.status === 1 && !result.stdout && !result.stderr ? git(target, 'hash-object', '-t', 'tree', '--stdin') :
      gitOutput(result)).trim();
  };
  const start = base ?? resolve('HEAD');
  return { kind: 'git', base: start, tree: resolve('HEAD:./'), names: [
    ...changedNames(target, '--relative', start, '--', '.'),
    ...git(target, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean)] };
}

const shorten = list => list.length > 20 ? [...list.slice(0, 20), `and ${list.length - 20} more`] : list;

function captureWorkspace(header) {
  const target = header.target_project;
  const included = (header.review_scope.included_files ?? []).map(name => {
    const file = projectPath(target, path.resolve(target, name));
    if (!file) throw new Error('workspace snapshot requires included_files inside the bound target');
    return [file, fileState(target, file)];
  });
  let found;
  try { found = captureGit(target); }
  catch (error) {
    if (!gitSpawnUnavailable(error.code)) throw error;
    found = { reason: `Git spawn unavailable (${error.code})` };
  }
  if (!found.kind && !included.length) return { kind: 'unavailable', reason: `${found.reason}; no explicit files to compare` };
  const { names = [], ...source } = found;
  const files = new Map([...names.map(name => [name, readableState(target, name)]), ...included]);
  const workspace = { kind: 'scoped-files', ...source, files: [...files],
    reviewed: included.length ? included.map(([name]) => name) : names };
  return { ...workspace, sha256: workspaceDigest(workspace) };
}

const workspaceDigest = ({ tree, files }) => digest(JSON.stringify([tree, files]));

// Compare what the reviewer could read before and after, file by file. A finished review is kept:
// findings on a reviewed file that changed may be stale, and every other change is only a note.
function compareWorkspace(start, target, policy) {
  if (start.kind === 'unavailable') return { guard: { status: 'unverified', reason: start.reason } };
  const before = new Map(start.files);
  const names = new Set(before.keys());
  let tree;
  if (start.kind === 'git') {
    const now = captureGit(target, start.base);
    if (!now.kind) throw new Error(`workspace snapshot Git comparison unavailable: ${now.reason}`);
    tree = now.tree;
    for (const name of now.names) names.add(name);
    if (tree !== start.tree) for (const name of changedNames(target, '--no-relative', start.tree, tree)) names.add(name);
  }
  const files = [...names].map(name => [name, readableState(target, name)]);
  const changed = files.filter(([name, state]) => state !== before.get(name)).map(([name]) => name).sort();
  if (!changed.length) return { sha256: start.sha256, guard: { status: 'unchanged' } };
  if (policy === 'void') throw new Error('WORKSPACE_DRIFT_VOIDED_REVIEW: files changed while the review ran, and workspace_drift_policy is void');
  const changed_files = changed.filter(name => start.reviewed.includes(name));
  return { sha256: workspaceDigest({ tree, files }), guard: { status: 'drift', changed_files: shorten(changed_files),
    other_changed_files: shorten(changed.filter(name => !changed_files.includes(name))),
    warning: policy === 'warn' ? 'workspace_drift_detected_warn_mode' :
      `workspace_drift_detected_${changed_files.length ? 'in' : 'out_of'}_scope` } };
}

function checkPrepared(header, context) {
  nativeMethod(header);
  if (header.status !== 'in-progress' || (header.workspace_sha_start !== undefined &&
      !text(header.workspace_sha_start))) throw new Error('invalid prepared header or workspace_sha_start');
  // Validate the announced scope and method using the existing strict checks.
  // The internal projection is unfilled; it is never written as a review.
  checkReview(project(header, [], 'unfilled'), context);
}

function prepare(intent, context) {
  const { review_scope: scope, id, policy_target = context.target, ...invocation } = intent;
  const confirmation = scope?.scope_confirmation;
  const method = nativeMethod(intent);
  const display = renderBoundReviewMethodDisplay(method);
  const bound = (actual, expected, field) => {
    if (actual !== undefined && actual !== expected) throw new Error(`conflicting ${field}`);
    return expected;
  };
  const header = { id, ...invocation, status: 'in-progress',
    target_project: bound(intent.target_project, context.target, 'target_project'),
    storage_context: { instance_key: context.instance_key, target_project: context.target, policy_target },
    review_scope: { ...scope,
      target_project: bound(scope.target_project, context.target, 'review_scope.target_project'),
      state_target: bound(scope.state_target, context.target, 'review_scope.state_target'),
      scope_confirmation: { ...confirmation,
        invocation_id: bound(confirmation.invocation_id, id, 'invocation_id'),
        proposal_id: bound(confirmation.proposal_id, `${id}:scope:${confirmation.proposal_revision}`, 'proposal_id'),
        confirmed_scope: bound(confirmation.confirmed_scope, scope.final_scope, 'confirmed_scope'),
        resolved_method: { ...method, display: bound(method.display, display, 'resolved_method.display') },
      },
    },
  };
  checkPrepared(header, context);
  return header;
}

const example = {
  id: 'F001', severity: 'MAJOR', confidence: 'HIGH', category: 'code-bug', file: 'src/totals.js', line: 12,
  summary: 'The total excludes the final item', quality_profile: 'modern',
  evidence: [{ kind: 'internal-repo', ref: 'src/totals.js:12', excerpt: 'i < items.length - 1' }],
  impact: 'Totals omit the final item in nonempty lists.', severity_rationale: 'Ordinary inputs yield incorrect totals.',
  recommended_next_step: 'fix-now', verification_path: 'Check the total for a one-item list.',
  proportional_remediation: { present_problem: 'The loop skips the final item.',
    simplest_viable_correction: 'Iterate through items.length.', net_complexity: 'One bound change.',
    why_current_shape_insufficient: 'A one-item list always totals zero.' },
};
const modernFields = Object.keys(example).filter(field => field !== 'file' && field !== 'line');

function dispatchSuffix(header, schema) {
  const pinned = [schemaPath, path.join(root, '.aivv/prompts/reviewer-role.md'),
    path.join(root, 'skills/methodology/SKILL.md'),
    path.join(root, 'skills/methodology/references/general-review-checklist.md'),
    path.join(root, `.aivv/lenses/${nativeMethod(header).lenses[0]}.md`)];
  for (const file of pinned) {
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw new Error(`missing pinned source: ${file}`);
  }
  const props = schema.properties;
  const enums = (field, definition = props[field]) => `${field}: ${definition.enum.join(' | ')}`;
  return [
    'Case A native solo reviewer: read these pinned sources; review only the confirmed evidence, read-only:',
    ...pinned.map(file => `- ${file}`),
    'If reporting findings, return the complete prose review followed by exactly one trailing sidecar. On Antigravity send the entire result to the parent in one send_message. Do not write a file, split the result, or put any text after the closing fence.',
    'Put the sidecar at the Markdown top level, never inside a fence, quote, list, or indentation. Keep prose finding labels consistent with the sidecar.',
    `Every JSONL line is a single finding object. Required fields: ${modernFields.join(', ')}. Set quality_profile to "modern". Unique id must match ^F[0-9]{3,}$ (F001, not F-001). Summary is one line.`,
    ...['severity', 'confidence', 'category', 'recommended_next_step', 'effort', 'impact_tier', 'likelihood', 'value'].map(field => enums(field)),
    `For POLISH or improvement, effort is required. Use one real repo-relative file (optional positive integer line) OR scope_ref:{kind,ref} with no file or line. ${enums('scope_ref.kind', props.scope_ref.properties.kind)}.`,
    `evidence is a nonempty array of objects {kind,ref,excerpt?}, never a string. ${enums('evidence[].kind', props.evidence.items.properties.kind)}. Use concrete evidence and a nonblank ref; do not guess evidence, location or severity.`,
    'Use nonblank impact and severity_rationale strings (minimum 12 characters each), and one-line summary and concrete verification_path strings (minimum eight characters each).',
    'proportional_remediation requires present_problem, simplest_viable_correction, net_complexity, why_current_shape_insufficient (concrete strings, minimum eight characters each).',
    'Literal sidecar example (format only; replace it with your own grounded findings):',
    sidecarHeading, '', '```jsonl', JSON.stringify(example), '```',
    'If and only if the review is clean, the following fenced block is the entire message: no heading, prose, or other blocks.',
    '```jsonl', '(no findings)', '```',
  ].join('\n');
}

function projectFindings(header, sidecar) {
  const refs = new Set();
  return sidecar.map(row => {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string' ||
        !/^F[0-9]{3,}$/.test(row.id) || refs.has(row.id)) reviewerError('id', 'finding ID invalid or duplicated');
    refs.add(row.id);
    if (typeof row.summary !== 'string' || !row.summary.trim() || /[\r\n]/.test(row.summary)) {
      reviewerError('summary', `${row.id}: expected a one-line summary`);
    }
    const { id, summary, file, line, scope_ref, ...fields } = row;
    if (file !== undefined && (scope_ref !== undefined || typeof file !== 'string')) {
      reviewerError('file', `${id}: expected one file or scope location`);
    }
    if (file === undefined && (line !== undefined || typeof scope_ref?.kind !== 'string' ||
        typeof scope_ref?.ref !== 'string')) reviewerError('scope_ref', `${id}: expected a scope location`);
    const normalized = file?.replaceAll('\\', '/');
    const relative = normalized === undefined ? undefined : (
      path.isAbsolute(normalized) ? path.relative(header.target_project, normalized) : normalized
    ).replaceAll('\\', '/').replace(/^\.\//, '');
    if (relative !== undefined && (!relative || relative === '.' || relative.split('/').includes('..') ||
        path.win32.isAbsolute(relative))) reviewerError('file', `${id}: expected a file inside the bound target`);
    const finding = { ref: id, description: summary, agreement: 'solo',
      ...(relative === undefined ? { scope_ref } : { file: relative, ...(line === undefined ? {} : { line }) }) };
    finding.fingerprint = reviewFindingFingerprint(finding, header.target_project);
    for (const field of ['severity', 'category', 'confidence', 'quality_profile', 'evidence', 'impact',
      'severity_rationale', 'recommended_next_step', 'verification_path', 'proportional_remediation',
      'impact_tier', 'likelihood', 'value', 'effort', 'grounded_by', 'runtime_evidence_refs', 'rule_id', 'devils_advocate']) {
      if (Object.hasOwn(fields, field)) finding[field] = fields[field];
    }
    return finding;
  });
}

function project(header, findings, status) {
  const method = header.review_scope.scope_confirmation.resolved_method;
  const [reviewer] = method.reviewers;
  const [lens] = method.lenses;
  return { ...header, schema_version: 2, command: 'aivv', lens, reviewers: 1,
    review_mode: method.review_mode, findings,
    reviewer_roster: [{ ...header.reviewer_roster?.[0], ...reviewer, ...(status ? {
      display_name: reviewer.label, status, model_source: reviewer.model === 'inherited' ? 'host-inherited-unreported' : null,
    } : {}), finding_refs: findings.map(finding => finding.ref) }],
    review_prompt_profile: { prompt_name: 'aivv-review', full_prompt_available: false, ...header.review_prompt_profile, lens, reviewer_count: 1,
      thoroughness: method.thoroughness, direction_enabled: method.direction_enabled,
      severity_model: method.severity_model },
  };
}

// Only the field vocabulary used by the shipped envelope; scope/file XOR and
// modern-only requirements are explicit below. No generic schema dependency.
function checkField(value, schema, field) {
  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : Number.isInteger(value) ? 'integer' : typeof value;
  if (![schema.type].flat().includes(actual) || (schema.enum && !schema.enum.includes(value))) {
    reviewerError(field, schema.enum ? `use one of ${schema.enum.join(', ')}` : `expected ${schema.type}`);
  }
  if ((actual === 'string' && ((schema.minLength && value.trim().length < schema.minLength) ||
      (schema.pattern && !new RegExp(schema.pattern).test(value)))) ||
      (actual === 'integer' && schema.minimum !== undefined && value < schema.minimum) ||
      (actual === 'array' && schema.minItems && value.length < schema.minItems)) reviewerError(field, 'invalid value');
  if (actual === 'array') value.forEach((item, index) => checkField(item, schema.items, `${field}[${index}]`));
  if (actual === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) reviewerError(`${field}.${key}`, 'required');
    for (const [key, entry] of Object.entries(value)) {
      if (!Object.hasOwn(schema.properties, key)) reviewerError(field, 'unexpected field');
      checkField(entry, schema.properties[key], `${field}.${key}`);
    }
  }
}

function parseRow(line, index, schema, header) {
  let row;
  try { row = JSON.parse(line); } catch { reviewerError('sidecar', `line ${index + 1} is not a JSON object`); }
  if (!object(row)) reviewerError('sidecar', `line ${index + 1} is not a JSON object`);
  // JSON.parse accepts duplicate member names (last wins). Detect them in the
  // already syntax-checked row, including escaped names and nested objects.
  const members = [];
  for (const [token, colon] of line.matchAll(/"(?:[^"\\]|\\.)*"([ \t]*:)?|[{}]/g)) {
    if (token === '{') members.push(new Set());
    else if (token === '}') members.pop();
    else if (colon) {
      const key = JSON.parse(token.slice(0, -colon.length));
      if (members.at(-1).has(key)) reviewerError(/^[a-z_]+$/.test(key) ? key : 'sidecar', `duplicate member on sidecar line ${index + 1}`);
      members.at(-1).add(key);
    }
  }
  for (const field of modernFields) if (!Object.hasOwn(row, field)) reviewerError(field, `required on sidecar line ${index + 1}`);
  for (const [field, value] of Object.entries(row)) {
    if (!Object.hasOwn(schema.properties, field)) reviewerError('sidecar', `unexpected field on line ${index + 1}`);
    checkField(value, schema.properties[field], field);
  }
  if ((row.severity === 'POLISH' || row.category === 'improvement') && !row.effort) reviewerError('effort', 'required for POLISH/improvement');
  if (Object.hasOwn(row, 'file') === Object.hasOwn(row, 'scope_ref')) reviewerError('file/scope_ref', 'use exactly one location');
  if (Object.hasOwn(row, 'file') && (!text(row.file) || /[\r\n\0]/.test(row.file))) reviewerError('file', 'expected a real path');
  if (Object.hasOwn(row, 'line') && (!row.file || !Number.isSafeInteger(row.line))) reviewerError('line', 'use a positive integer with a file');
  if (row.reviewer !== undefined && row.reviewer !== nativeMethod(header).reviewers[0].label) reviewerError('reviewer', 'must match the dispatched solo label');
  if (row.lens !== undefined && row.lens !== nativeMethod(header).lenses[0]) reviewerError('lens', 'must match the assigned lens');
  return row;
}

function parseMessage(file, header, context, schema) {
  // An unreadable parent scratch path is not a reviewer format error.
  const bytes = fs.readFileSync(file);
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { reviewerError('sidecar', 'message is not valid UTF-8'); }
  const normalized = raw.replaceAll('\r\n', '\n');
  if (/^(?:[ \t]*\n)* {0,3}```jsonl[ \t]*\n(?:[ \t]*\n)*[ \t]*\(no findings\)[ \t]*\n(?:[ \t]*\n)* {0,3}```[ \t]*(?:\n[ \t]*)*$/.test(normalized)) {
    return { message_sha256: digest(bytes), prose: '', findings: [] };
  }
  const lines = normalized.split('\n');
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  // Recognize the nonempty envelope, not arbitrary prose claims.
  const headingPattern = /^ {0,3}##[ \t]+Findings \(machine-readable\)(?:[ \t]+#+)?[ \t]*$/;
  const headings = [];
  let fence;
  for (const [index, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && /^[ \t]*$/.test(marker[2])) fence = undefined;
      continue;
    }
    if (marker && (marker[1][0] === '~' || !marker[2].includes('`'))) { fence = marker[1]; continue; }
    if (headingPattern.test(line)) headings.push(index);
  }
  const [heading] = headings;
  if (headings.length !== 1 || heading < 1 || lines[heading] !== sidecarHeading ||
      !lines.slice(0, heading).some(text) || lines[heading + 1] !== '' || lines[heading + 2] !== '```jsonl' ||
      lines.at(-1) !== '```' || lines.length < heading + 5) reviewerError('sidecar', 'expected prose and exactly one trailing Findings JSONL block');
  const payload = lines.slice(heading + 3, -1);
  if (payload.some(line => !text(line))) reviewerError('sidecar', 'blank or empty JSONL payload');
  if (payload.includes('(no findings)')) reviewerError('sidecar', 'a clean result must be only the clean JSONL block, with no heading or prose');
  const rows = payload.map((line, index) => parseRow(line, index, schema, header));
  const findings = projectFindings(header, rows);
  const verdict = validateReviewLogNewWrite(project(header, findings, 'unfilled'),
    { requireBoundScopeConfirmation: true, storageContext: context });
  if (verdict.status !== 'pass') reviewerError('findings', verdict.reason);
  return { message_sha256: digest(bytes), prose: lines.slice(0, heading).join('\n').trimEnd(), findings };
}

function finalize(header, parsed, completion, context, workspace_sha_end, guard) {
  const { message_sha256, ...audit } = completion;
  if (message_sha256 !== parsed.message_sha256) throw new Error('completion does not match the parsed reviewer message');
  const trust = audit.trust_summary;
  if (trust?.agreement !== (parsed.findings.length ? 'single' : 'clean') ||
      !Array.isArray(trust.reviewers?.labels) || trust.reviewers.labels.length !== 1 || trust.reviewers.labels[0] !== nativeMethod(header).reviewers[0].label) {
    throw new Error('trust_summary disagrees with the actual solo result');
  }
  if (trust.capability_degradations !== undefined && !Array.isArray(trust.capability_degradations)) {
    throw new Error('trust_summary.capability_degradations must be an array');
  }
  if (guard.warning && audit.warnings !== undefined && !Array.isArray(audit.warnings)) throw new Error('warnings must be an array');
  const candidate = project({ ...header, ...audit, status: 'completed',
    ...(workspace_sha_end ? { workspace_sha_end } : {}),
    ...(guard.warning ? { warnings: [...(audit.warnings ?? []), `${guard.warning}: ${
      (guard.changed_files.length ? guard.changed_files : guard.other_changed_files).join(', ')}`] } : {}),
    trust_summary: { ...trust, capability_degradations: [...new Set([
      ...(trust.capability_degradations ?? []), ...header.capability_degradations,
    ])] },
  }, parsed.findings, 'completed');
  if (audit.review_prompt_profile !== undefined) {
    if (!object(audit.review_prompt_profile)) throw new Error('review_prompt_profile must be an object');
    for (const field of ['lens', 'reviewer_count', 'thoroughness', 'direction_enabled', 'severity_model']) {
      if (Object.hasOwn(audit.review_prompt_profile, field) && audit.review_prompt_profile[field] !== candidate.review_prompt_profile[field]) {
        throw new Error(`review_prompt_profile.${field} conflicts with prepared method`);
      }
    }
  }
  checkReview(candidate, context);
  return candidate;
}

function main([command, ...args]) {
  if (command === 'prepare' && args.length === 3) {
    const [contextFile, intentFile, preparedFile] = args;
    const { context, ...binding } = readBinding(contextFile);
    const intent = readJson(intentFile);
    checkKeys(intent, intentFields, 'intent');
    const { workspace_drift_policy = 'investigate', ...reviewIntent } = intent;
    if (!['void', 'warn', 'investigate'].includes(workspace_drift_policy)) throw new Error('invalid workspace_drift_policy');
    const header = prepare(reviewIntent, context);
    const workspace = captureWorkspace(header);
    if (workspace.sha256) header.workspace_sha_start = workspace.sha256;
    if (workspace.kind === 'scoped-files') header.capability_degradations.push(`WORKSPACE_DRIFT_SCOPED: compared included_files only (${workspace.reason})`);
    if (workspace.kind === 'unavailable') header.capability_degradations.push(`WORKSPACE_DRIFT_UNVERIFIED: ${workspace.reason}`);
    const dispatch_suffix = dispatchSuffix(header, readJson(schemaPath));
    const { final_scope, scope_confirmation } = header.review_scope;
    const prepared = { ...binding, workspace, workspace_drift_policy, header };
    const prepared_sha256 = digest(JSON.stringify(prepared));
    writeJson(preparedFile, prepared);
    console.log(JSON.stringify({ announcement: { final_scope, proposal_id: scope_confirmation.proposal_id,
      method: scope_confirmation.resolved_method.display }, prepared_sha256,
      workspace_guard: { kind: workspace.kind, reason: workspace.reason }, dispatch_suffix }));
    return;
  }
  if ((command === 'parse' && args.length === 4) || (command === 'stage' && args.length === 6)) {
    const [contextFile, preparedFile, expectedDigest, messageFile, completionFile, candidateFile] = args;
    const { context, context_path, context_sha256 } = readBinding(contextFile);
    const prepared = readJson(preparedFile);
    if (prepared?.context_path !== context_path || prepared.context_sha256 !== context_sha256) throw new Error('prepared context mismatch');
    if (expectedDigest !== digest(JSON.stringify(prepared))) throw new Error('prepared proposal does not match the original prepare digest');
    const { header, workspace, workspace_drift_policy } = prepared;
    checkPrepared(header, context);
    const { sha256, guard: workspace_guard } = compareWorkspace(workspace, context.target, workspace_drift_policy);
    let completion;
    if (command === 'stage') {
      completion = readJson(completionFile);
      checkKeys(completion, completionFields, 'completion');
      const at = new Date(completion.completed_at);
      if (typeof completion.completed_at !== 'string' || !Number.isFinite(+at) ||
          at < new Date(header.invoked_at) || ![at.toISOString(), at.toISOString().replace('.000Z', 'Z')].includes(completion.completed_at)) {
        throw new Error('expected actual UTC completed_at at or after invoked_at');
      }
    }
    const parsed = parseMessage(messageFile, header, context, readJson(schemaPath));
    if (command === 'parse') console.log(JSON.stringify({ ...parsed, workspace_guard }));
    else {
      writeJson(candidateFile, finalize(header, parsed, completion, context, sha256, workspace_guard));
      console.log(JSON.stringify({ workspace_guard }));
    }
    return;
  }
  throw new Error('usage: stage-native-solo-review.mjs prepare CONTEXT INTENT PREPARED | parse CONTEXT PREPARED PREPARED_SHA256 MESSAGE | stage CONTEXT PREPARED PREPARED_SHA256 MESSAGE COMPLETION CANDIDATE');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  const kind = error instanceof ReviewerOutputError ? 'REVIEWER_OUTPUT' : 'PARENT_INPUT';
  console.error(`Native solo ${kind}: ${error.message}`);
  process.exitCode = 1;
}
