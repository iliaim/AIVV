// Project an explicit native solo sidecar into a candidate, never into durable state.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderBoundReviewMethodDisplay, validateReviewLogNewWrite } from './pre-write-validator.mjs';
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
  'workspace_drift_policy', 'session_scope_files'];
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
      method.reviewers[0]?.label !== 'solo' || !['native', 'agent-tool'].includes(method.reviewers[0].dispatch_path)) {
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

const outside = relative => !relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative);
const matchesScope = (file, scope) => file === scope || (scope === '.aivv/state' && file.startsWith(`${scope}/`));
const outsideScope = (files, scope) => files.filter(([named, actual]) =>
  ![named, actual].every(file => scope.some(entry => matchesScope(file, entry))));

function captureFiles(header, allowMissing) {
  const target = header.target_project;
  return (header.review_scope.included_files ?? []).map(file => {
    const absolute = path.resolve(target, file);
    const named = path.relative(target, absolute);
    if (outside(named)) throw new Error('workspace snapshot requires included_files inside the bound target');
    const boundRelative = actual => {
      const relative = path.relative(target, actual);
      if (outside(relative)) throw new Error('workspace snapshot requires included_files inside the bound target');
      return relative;
    };
    try {
      const actual = fs.realpathSync(absolute);
      const relative = boundRelative(actual);
      const stat = fs.lstatSync(actual);
      if (!stat.isFile()) throw new Error('workspace snapshot requires regular included_files');
      return [named, relative, stat.mode, digest(fs.readFileSync(actual))];
    } catch (error) {
      if (!allowMissing || error.code !== 'ENOENT' || fs.lstatSync(absolute, { throwIfNoEntry: false })) throw error;
      // Verify the missing name is still inside the target. A dangling link
      // or a parent redirected outside it is not evidence of an in-target deletion.
      let parent = path.dirname(absolute);
      while (parent !== target && !fs.lstatSync(parent, { throwIfNoEntry: false })) parent = path.dirname(parent);
      const actual = path.join(fs.realpathSync(parent), path.relative(parent, absolute));
      return [named, boundRelative(actual), null];
    }
  });
}

function captureGit(target, files, excluded) {
  const env = { ...process.env, LC_ALL: 'C' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete env[key];
  const git = (...args) => spawnSync('git', ['-C', target, '--no-optional-locks', '-c', 'core.fsmonitor=false', ...args],
    { env, maxBuffer: 16 * 1024 * 1024 });
  const requireGit = result => {
    if (result.status !== 0) throw Object.assign(new Error('workspace snapshot Git command failed: ' +
      (result.error?.message || result.stderr?.toString().trim() || `exit ${result.status}`)), { code: result.error?.code });
    return result.stdout;
  };
  const probe = git('rev-parse', '--is-inside-work-tree');
  if (/^fatal: not a git repository\b/.test(probe.stderr?.toString() ?? '')) return { reason: 'non-Git target' };
  if (requireGit(probe).toString().trim() !== 'true') return { reason: 'target has no Git worktree' };
  const head = git('rev-parse', '--verify', '--quiet', 'HEAD');
  // A quiet exit 1 without output is normal before the first commit.
  const revision = head.status === 1 && !head.stdout.length && !head.stderr.length ? null : requireGit(head).toString().trim();
  // Hash the committed entries *under the target*, not the containing commit.
  // latin1 preserves arbitrary Git filename bytes through NUL splitting.
  const entries = revision ? requireGit(git('ls-tree', '-r', '-z', revision, '--', '.')).toString('latin1') : '';
  const diff = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--binary'];
  const snapshot = omit => {
    // Force a glob match even for plain filenames so Git does not also
    // exclude the descendants of a directory that takes the file's place.
    const glob = file => file.replace(/[\\*?\[]|.$/gsu, '\\$&');
    const paths = ['--', '.', ...omit.map(file => file === '.aivv/state' ? `:(exclude,literal)${file}` :
      `:(exclude,glob)${glob(file)}`)];
    const omitted = omit.map(file => Buffer.from(file).toString('latin1'));
    const committed = omit.length ? entries.split('\0').filter(entry => {
      const file = entry.slice(entry.indexOf('\t') + 1);
      return !omitted.some(skip => matchesScope(file, skip));
    }).join('\0') : entries;
    const snapshots = [
      git('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', ...paths),
      git('diff', ...diff, '--cached', ...(revision ? [revision] : []), ...paths),
      git('diff', ...diff, ...paths),
    ].map(result => digest(requireGit(result)));
    return digest(JSON.stringify([committed, snapshots, outsideScope(files, omit)]));
  };
  return { kind: 'git', sha256: snapshot([]), ...(excluded.length ? { outside_scope: snapshot(excluded) } : {}) };
}

function captureWorkspace(header, policy, sessionFiles, baseline) {
  // Pin the measurement selected at prepare; never upgrade or silently lose it.
  if (baseline?.kind === 'unavailable') return baseline;
  const files = captureFiles(header, Boolean(baseline));
  const excluded = policy === 'investigate' ? ['.aivv/state', ...sessionFiles] : [];
  if (!baseline || baseline.kind === 'git') {
    let git;
    try { git = captureGit(header.target_project, files, excluded); }
    catch (error) {
      if (baseline || !gitSpawnUnavailable(error.code)) throw error;
      git = { reason: `Git spawn unavailable (${error.code})` };
    }
    if (git.kind) return git;
    if (baseline) throw new Error(`workspace snapshot Git comparison unavailable: ${git.reason}`);
    if (!files.length) return { kind: 'unavailable', reason: `${git.reason}; no explicit files to compare` };
    baseline = git;
  }
  const snapshot = records => digest(JSON.stringify(records));
  return { kind: 'scoped-files', reason: baseline.reason, sha256: snapshot(files),
    ...(excluded.length ? { outside_scope: snapshot(outsideScope(files, excluded)) } : {}) };
}

function compareWorkspace(start, current, policy) {
  if (current.kind === 'unavailable') return { status: 'unverified', reason: current.reason };
  if (current.sha256 === start.sha256) return { status: 'unchanged' };
  if (policy === 'warn') return { status: 'drift', warning: 'workspace_drift_detected_warn_mode' };
  if (policy === 'investigate' && current.outside_scope && current.outside_scope === start.outside_scope) {
    return { status: 'drift', warning: 'workspace_drift_detected_in_scope' };
  }
  throw new Error('WORKSPACE_DRIFT_VOIDED_REVIEW: prepared workspace and current snapshot differ');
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
  if (!Array.isArray(sidecar)) throw new Error('expected an explicit findings array');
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
    const location = relative ?? `${scope_ref.kind.trim()}:${scope_ref.ref.trim()}`;
    // Git SHA-1 blob framing, with the contract's final LF; no Git subprocess
    // required in a native sandbox where the Git shim may be unavailable.
    const bytes = Buffer.from(`${location}:${summary.toLowerCase()}\n`);
    const fingerprint = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    const finding = { ref: id, description: summary, fingerprint, agreement: 'solo',
      ...(relative === undefined ? { scope_ref } : { file: relative, ...(line === undefined ? {} : { line }) }) };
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
  if (row.reviewer !== undefined && row.reviewer !== 'solo') reviewerError('reviewer', 'must match the dispatched solo label');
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

function finalize(header, parsed, completion, context, workspace, guard) {
  const { message_sha256, ...audit } = completion;
  if (message_sha256 !== parsed.message_sha256) throw new Error('completion does not match the parsed reviewer message');
  const trust = audit.trust_summary;
  if (trust?.agreement !== (parsed.findings.length ? 'single' : 'clean') ||
      !Array.isArray(trust.reviewers?.labels) || trust.reviewers.labels.length !== 1 || trust.reviewers.labels[0] !== 'solo') {
    throw new Error('trust_summary disagrees with the actual solo result');
  }
  if (trust.capability_degradations !== undefined && !Array.isArray(trust.capability_degradations)) {
    throw new Error('trust_summary.capability_degradations must be an array');
  }
  if (guard.warning && audit.warnings !== undefined && !Array.isArray(audit.warnings)) throw new Error('warnings must be an array');
  const candidate = project({ ...header, ...audit, status: 'completed',
    ...(workspace.sha256 ? { workspace_sha_end: workspace.sha256 } : {}),
    ...(guard.warning ? { warnings: [...new Set([...(audit.warnings ?? []), guard.warning])] } : {}),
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
    const { workspace_drift_policy = 'investigate', session_scope_files = [], ...reviewIntent } = intent;
    if (!['void', 'warn', 'investigate'].includes(workspace_drift_policy)) throw new Error('invalid workspace_drift_policy');
    if (!Array.isArray(session_scope_files) || session_scope_files.some(file => !text(file) || file.includes('\0') ||
      path.win32.isAbsolute(file) || file.split('/').some(part => ['', '.', '..'].includes(part)))) {
      throw new Error('session_scope_files must contain literal target-relative file paths');
    }
    const header = prepare(reviewIntent, context);
    const workspace = captureWorkspace(header, workspace_drift_policy, session_scope_files);
    if (workspace.sha256) header.workspace_sha_start = workspace.sha256;
    if (workspace.kind === 'scoped-files') header.capability_degradations.push(`WORKSPACE_DRIFT_SCOPED: compared included_files only (${workspace.reason})`);
    if (workspace.kind === 'unavailable') header.capability_degradations.push(`WORKSPACE_DRIFT_UNVERIFIED: ${workspace.reason}`);
    const dispatch_suffix = dispatchSuffix(header, readJson(schemaPath));
    const { final_scope, scope_confirmation } = header.review_scope;
    const prepared = { ...binding, workspace, workspace_drift_policy, session_scope_files, header };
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
    const { header, workspace, workspace_drift_policy, session_scope_files } = prepared;
    checkPrepared(header, context);
    const current = captureWorkspace(header, workspace_drift_policy, session_scope_files, workspace);
    const workspace_guard = compareWorkspace(workspace, current, workspace_drift_policy);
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
      writeJson(candidateFile, finalize(header, parsed, completion, context, current, workspace_guard));
      console.log(JSON.stringify({ workspace_guard }));
    }
    return;
  }
  // Earlier local array callers retain the old staging interface. Case A must
  // use the context-bound raw-message route above.
  if (!['prepare', 'parse', 'stage'].includes(command) && command && args.length === 2) {
    const header = readJson(command);
    const method = header.review_scope?.scope_confirmation?.resolved_method;
    if (method?.review_mode !== 'cold_single_review' || method.reviewer_count !== 1 ||
        method.reviewers?.length !== 1 || method.lenses?.length !== 1 || header.status !== 'completed') {
      throw new Error('expected a completed review with the announced native solo method');
    }
    const candidate = project(header, projectFindings(header, readJson(args[0])));
    checkReview(candidate);
    writeJson(args[1], candidate);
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
