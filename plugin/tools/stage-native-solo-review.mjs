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
const completionFields = ['message_sha256', 'decision_checkpoint', 'warnings', 'plan_review',
  'reviewer_evidence_packet', 'lens_detection', 'severity_calibration', 'predecessor_review_id',
  'predecessor_detection_method', 'review_prompt_profile'];

class ReviewerOutputError extends Error {}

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
  summary: 'The total excludes the final item',
  evidence: [{ kind: 'internal-repo', ref: 'src/totals.js:12', excerpt: 'i < items.length - 1' }],
  impact: 'Totals omit the final item in nonempty lists.', severity_rationale: 'Ordinary inputs yield incorrect totals.',
  recommended_next_step: 'fix-now', verification_path: 'Check the total for a one-item list.',
  proportional_remediation: { present_problem: 'The loop skips the final item.',
    simplest_viable_correction: 'Iterate through items.length.', net_complexity: 'One bound change.',
    why_current_shape_insufficient: 'A one-item list always totals zero.' },
};
const requiredFields = Object.keys(example).filter(field => !['file', 'line', 'quality_profile'].includes(field));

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
    `Every JSONL line is a single finding object. Required fields: ${requiredFields.join(', ')}. Unique id must match ^F[0-9]{3,}$ (F001, not F-001). Summary is one line.`,
    ...['severity', 'confidence', 'category', 'recommended_next_step', 'effort', 'impact_tier', 'likelihood', 'value'].map(field => enums(field)),
    `For POLISH or improvement, effort is required. Use one real repo-relative file (optional positive integer line) OR scope_ref:{kind,ref} with no file or line. ${enums('scope_ref.kind', props.scope_ref.properties.kind)}.`,
    `evidence is a nonempty array of objects {kind,ref,excerpt?}, never a string. ${enums('evidence[].kind', props.evidence.items.properties.kind)}. Use concrete evidence and a nonblank ref; do not guess evidence, location or severity.`,
    'Use nonblank impact and severity_rationale strings (minimum 12 characters each), and one-line summary and concrete verification_path strings (minimum eight characters each).',
    'proportional_remediation requires present_problem, simplest_viable_correction, net_complexity, why_current_shape_insufficient (concrete strings, minimum eight characters each).',
    'Literal sidecar example (format only; replace it with your own grounded findings):',
    sidecarHeading, '', '```jsonl', JSON.stringify(example), '```',
    'If you found nothing to report, the whole message is this one block. Name what you checked and what you could not check:',
    '```jsonl', '{"clean":true,"summary":"…","checked":["…"],"not_checked":["…"]}', '```',
  ].join('\n');
}

const storedFields = ['severity', 'category', 'confidence', 'evidence', 'impact', 'severity_rationale',
  'recommended_next_step', 'verification_path', 'proportional_remediation', 'impact_tier', 'likelihood', 'value', 'effort',
  'grounded_by', 'rule_id', 'devils_advocate'];

function storedFinding(row, target) {
  const { id, summary, file, line, scope_ref } = row;
  const finding = { ref: id, description: summary, agreement: 'solo', quality_profile: 'modern',
    ...(file === undefined ? { scope_ref } : { file, ...(line === undefined ? {} : { line }) }) };
  finding.fingerprint = reviewFindingFingerprint(finding, target);
  for (const field of storedFields) if (Object.hasOwn(row, field)) finding[field] = row[field];
  return finding;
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

// What a field of finding.json must hold, in words a reviewer can act on.
function needs(schema, field) {
  if (field === 'id') return 'F and at least three digits, such as F001';
  if (schema.enum) return `one of ${schema.enum.join(', ')}`;
  const [type] = [schema.type].flat();
  if (type === 'integer') return 'a whole number, 1 or more';
  if (type === 'array') return schema.items.required ? `a list of objects with ${schema.items.required.join(' and ')}` : 'a list of short texts';
  if (type === 'object') return `an object with ${schema.required.join(', ')}`;
  if (type === 'boolean') return 'true or false';
  if (schema.minLength > 1) return `text of at least ${schema.minLength} characters`;
  return schema.pattern && schema.pattern !== '\\S' ? `text that matches ${schema.pattern}` : 'text';
}

// Checks a value against its part of finding.json. Returns it without nulls and unknown fields.
function checkValue(value, schema, field, report) {
  const type = Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  const wrong = seen => report.problem(field, `needs ${needs(schema, field)}, ${seen}`);
  if (![schema.type].flat().includes(type) || (schema.enum && !schema.enum.includes(value))) {
    wrong(`not ${type === 'object' || type === 'array' ? `an ${type}` : JSON.stringify(value)}`);
  } else if (type === 'string') {
    if (value.trim().length < (schema.minLength ?? 0)) wrong(`has ${value.trim().length}`);
    else if (schema.pattern && !new RegExp(schema.pattern).test(value)) wrong(`not ${JSON.stringify(value)}`);
  } else if (type === 'integer') {
    if (value < (schema.minimum ?? value)) wrong(`not ${value}`);
  } else if (type === 'array') {
    if (value.length < (schema.minItems ?? 0)) wrong('is empty');
    return value.map((item, index) => checkValue(item, schema.items, `${field}[${index}]`, report));
  } else if (type === 'object') {
    const at = key => field ? `${field}.${key}` : key;
    const kept = Object.entries(value).filter(([key, entry]) => entry !== null &&
      (Object.hasOwn(schema.properties, key) || report.note(`ignored the unknown field ${at(key)}`)));
    for (const key of schema.required ?? []) if ((value[key] ?? null) === null) {
      report.problem(at(key), `missing, needs ${needs(schema.properties[key], at(key))}`);
    }
    return Object.fromEntries(kept.map(([key, entry]) => [key, checkValue(entry, schema.properties[key], at(key), report)]));
  }
  return value;
}

// JSON.parse keeps the last of two members with one name. Find the names given twice.
function repeatedMembers(json) {
  const members = [], repeated = [];
  for (const [token, colon] of json.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)) {
    if (token === '{') members.push(new Set());
    else if (token === '}') members.pop();
    else if (colon) {
      const key = JSON.parse(token.slice(0, -colon.length));
      if (members.at(-1).has(key)) repeated.push(key);
      members.at(-1).add(key);
    }
  }
  return repeated;
}

const headingLine = /^ {0,3}#{1,6}[ \t]+findings \(machine-readable\)[ \t#]*$/i;

// Splits an answer into its text and its findings block. A block quoted inside another fence is text.
function splitAnswer(raw, problem) {
  const lines = raw.replaceAll('\r\n', '\n').split('\n');
  const text = (from, to) => lines.slice(from, to).join('\n');
  const headings = [], blocks = [];
  let open;
  for (const [index, line] of [...lines.entries()]) {
    const [, fence, info] = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line) ?? [];
    if (open) {
      if (fence?.[0] !== open.fence[0] || fence.length < open.fence.length || info.trim()) continue;
      blocks.push({ ...open, end: index });
      open = undefined;
    } else if (fence && (fence[0] === '~' || !info.includes('`'))) open = { fence, info: info.trim().toLowerCase(), start: index };
    else if (headingLine.test(line)) headings.push(index);
  }
  if (open) blocks.push({ ...open, end: lines.length });
  const [heading] = headings;
  const found = heading !== undefined ? blocks.filter(({ start }) => start > heading).slice(0, 1) :
    blocks.filter(({ info, start, end }) => ['', 'json', 'jsonl'].includes(info) &&
      /"(?:severity|clean)"\s*:|^\s*\(no findings\)\s*$/.test(text(start + 1, end)));
  if (Math.max(headings.length, found.length) > 1) problem('sidecar', `expected one findings block, found ${Math.max(headings.length, found.length)}`);
  if (heading === undefined && !found.length) problem('sidecar', 'the answer has no findings block');
  const [block] = found;
  if (!block) return { before: text(0, heading), body: text((heading ?? lines.length) + 1), after: '', fenced: false };
  return { before: `${text(0, heading ?? block.start)}\n${heading === undefined ? '' : text(heading + 1, block.start)}`,
    body: text(block.start + 1, block.end), after: text(block.end + 1), fenced: true };
}

// One object per line, indented objects and a list all hold the same findings.
function jsonObjects(body) {
  const lines = body.split('\n').map(line => line.trim().replace(/,$/, '')).filter(Boolean);
  if (lines.every(line => line.startsWith('{"'))) return { objects: lines, rest: '' };
  const objects = [];
  let rest = '', depth = 0, quoted = false, start;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (quoted) {
      if (char === '\\') index += 1;
      else if (char === '"') quoted = false;
    } else if (depth && char === '"') quoted = true;
    else if (char === '{') { if (!depth) start = index; depth += 1; }
    else if (depth && char === '}') { depth -= 1; if (!depth) objects.push(body.slice(start, index + 1)); }
    else if (!depth) rest += char;
  }
  if (depth) objects.push(body.slice(start));
  return { objects, rest: rest.replace(/^[\s[\],]+|[\s[\],]+$/g, '') };
}

const stringList = { type: 'array', items: { type: 'string' } };
const cleanSchema = { type: 'object', properties: { clean: { type: 'boolean' }, summary: { type: 'string' },
  checked: stringList, not_checked: stringList } };

// Reads the whole answer in one pass, so that one correction can fix everything.
function parseAnswer(raw, header, schema) {
  const target = header.target_project;
  const problems = [], notes = [];
  const problem = (field, reason) => { problems.push(`${field}: ${reason}`); };
  const { before, body, after, fenced } = splitAnswer(raw, problem);
  const { objects, rest } = body.trim() === '(no findings)' ? { objects: ['{"clean":true}'], rest: '' } : jsonObjects(body);
  if (fenced && rest) problem('sidecar', `the findings block has text that is not a finding: ${JSON.stringify(rest.slice(0, 60))}`);
  if (!objects.length && !problems.length) problem('sidecar', 'the findings block is empty');
  const prose = [before, after, fenced ? '' : rest].map(part => part.trim()).filter(Boolean).join('\n\n');
  const rows = [], ids = new Set();
  let clean;
  for (const [index, json] of objects.entries()) {
    let value;
    try { value = JSON.parse(json); }
    catch (error) { problem('sidecar', `finding ${index + 1} is not valid JSON: ${error.message}`); continue; }
    if (value.clean === true) {
      clean = checkValue(value, cleanSchema, '', { problem, note: () => false });
      continue;
    }
    const name = /^F[0-9]{3,}$/.test(value.id) ? value.id : `finding ${index + 1}`;
    const report = { problem: (field, reason) => problem(`${name} ${field}`, reason),
      note: text => { notes.push(`${name}: ${text}`); } };
    for (const key of repeatedMembers(json)) report.problem(key, 'given twice');
    const row = checkValue(value, { type: 'object', required: requiredFields, properties: schema.properties }, '', report);
    if ((row.severity === 'POLISH' || row.category === 'improvement') && !row.effort) {
      report.problem('effort', `missing, needs ${needs(schema.properties.effort)} for POLISH and improvement`);
    }
    if ((row.file === undefined) === (row.scope_ref === undefined)) report.problem('file/scope_ref', 'needs exactly one of the two');
    if (row.line !== undefined && row.file === undefined) report.problem('line', 'needs a file');
    if (typeof row.file === 'string') {
      const file = projectPath(target, path.resolve(target, row.file.replaceAll('\\', '/')));
      if (!file || /[\r\n\0]/.test(file) || path.win32.isAbsolute(file)) report.problem('file', 'needs the path of a file in the project');
      row.file = file;
    }
    if (typeof row.summary === 'string') row.summary = row.summary.replace(/\s*[\r\n]+\s*/g, ' ');
    if (ids.has(row.id)) report.problem('id', 'used for two findings');
    ids.add(row.id);
    rows.push(row);
  }
  if (clean && objects.length > 1) problem('sidecar', 'the block says there are no findings, but it has more entries');
  else if (clean && prose) problem('sidecar', 'the block says there are no findings, but the answer has other text. ' +
    'Report a problem it describes as a finding, or send only the block and put remarks in its summary');
  if (problems.length) throw new ReviewerOutputError(problems.join('\n'));
  if (!clean) return { prose, findings: rows.map(row => storedFinding(row, target)), notes };
  const { summary = '', checked = [], not_checked } = clean;
  if (!checked.length) notes.push('The reviewer found nothing, but did not say what it checked.');
  else if (!not_checked) notes.push('The reviewer did not say what it could not check.');
  return { prose, findings: [], clean: { summary, checked, not_checked: not_checked ?? [] }, notes };
}

// A quote or line that does not match the project is shown with the finding. The reviewer may have
// quoted the version before the change, shortened the text with dots or copied a diff line.
function quoteNotes({ ref, file, line, evidence }, target, base) {
  const now = name => {
    const real = fs.realpathSync(path.resolve(target, name));
    return projectPath(target, real) && fs.statSync(real).isFile() ? fs.readFileSync(real, 'utf8') : null;
  };
  const before = name => {
    const { status, stdout } = base ? runGit(target, 'show', '--no-textconv', `${base}:./${name}`) : {};
    return status === 0 ? stdout : null;
  };
  const versions = name => [now, before].map(read => { try { return read(name); } catch { return null; } })
    .filter(version => version !== null);
  const plain = value => value.replace(/^[ \t]*[+-](?=\s)/gm, ' ').replace(/\s+/g, ' ').trim();
  const notes = [];
  if (file !== undefined) {
    const [content] = versions(file);
    if (content === undefined) return [`${ref}: ${file} is not a file in this project`];
    const lines = content.replace(/\n$/, '').split('\n').length;
    if (line > lines) notes.push(`${ref}: line ${line} is past the end of ${file}, which has ${lines} lines`);
  }
  for (const { kind, ref: source, excerpt } of evidence) {
    if (kind !== 'internal-repo' || !excerpt) continue;
    const cited = source.replace(/(?::\d+(?:[-:]\d+)*|#L\d+(?:-L?\d+)?)$/, '');
    const name = versions(cited).length ? cited : file;
    const parts = plain(excerpt).split(/\s*(?:…|\.{3})\s*/);
    if (name !== undefined && !versions(name).some(version => parts.every(part => plain(version).includes(part)))) {
      notes.push(`${ref}: the quote ${JSON.stringify(excerpt.slice(0, 80))} is not in ${name}`);
    }
  }
  return notes;
}

function parseMessage(file, { header, workspace }, context, schema) {
  // An unreadable parent scratch path is not a reviewer format error.
  const bytes = fs.readFileSync(file);
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new ReviewerOutputError('sidecar: the answer is not valid UTF-8'); }
  const { notes, ...answer } = parseAnswer(raw, header, schema);
  const verdict = validateReviewLogNewWrite(project(header, answer.findings, 'unfilled'),
    { requireBoundScopeConfirmation: true, storageContext: context });
  if (verdict.status !== 'pass') throw new ReviewerOutputError(`findings: ${verdict.reason}`);
  return { message_sha256: digest(bytes), ...answer,
    notes: [...notes, ...answer.findings.flatMap(finding => quoteNotes(finding, context.target, workspace.base))] };
}

// What a saved review says about its result, taken from the answer itself.
function resultFields({ findings, clean }, header, completed_at) {
  const { review_mode, lenses, reviewers } = nativeMethod(header);
  const refs = findings.map(({ ref }) => ref);
  const severities = new Set(findings.map(({ severity }) => severity));
  return { completed_at,
    trust_summary: { review_mode, reviewers: { count: reviewers.length, labels: reviewers.map(({ label }) => label) },
      lenses: { applied: lenses, detected: [] }, agreement: refs.length ? 'single' : 'clean',
      filtering: { hidden_count: 0, forced_show_count: 0 },
      evidence_posture: [...(clean?.checked ?? []).map(item => `Checked: ${item}`),
        ...(clean?.not_checked ?? []).map(item => `Not checked: ${item}`)],
      capability_degradations: [...new Set(header.capability_degradations)] },
    decision_checkpoint: { required: false, interactive: false, reason_codes: [], recorded_at: completed_at },
    ...(refs.length ? { assurance_plan: { scope: header.review_scope.final_scope,
      criticality: severities.has('CRITICAL') ? 'high' : severities.has('MAJOR') ? 'medium' : 'low',
      required_evidence: [{ id: 'E001', kind: 'verifier-result', required: true, applies_to_finding_refs: refs }],
      acceptance_criteria: findings.map(({ ref, verification_path }) => (
        { id: ref.replace('F', 'C'), statement: verification_path, applies_to_finding_refs: [ref] })) } } : {}),
  };
}

function finalize(header, parsed, completion, context, workspace_sha_end, guard) {
  const { message_sha256 = parsed.message_sha256, warnings = [], ...audit } = completion;
  if (message_sha256 !== parsed.message_sha256) throw new Error('completion does not match the parsed reviewer message');
  if (!Array.isArray(warnings)) throw new Error('warnings must be an array');
  const allWarnings = [...warnings, ...(guard.warning ? [`${guard.warning}: ${
    (guard.changed_files.length ? guard.changed_files : guard.other_changed_files).join(', ')}`] : []), ...parsed.notes];
  const candidate = project({ ...header, ...resultFields(parsed, header, new Date().toISOString()), ...audit, status: 'completed',
    ...(workspace_sha_end ? { workspace_sha_end } : {}),
    ...(allWarnings.length ? { warnings: allWarnings } : {}),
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
  if ((command === 'parse' && args.length === 4) || (command === 'stage' && [5, 6].includes(args.length))) {
    const [contextFile, preparedFile, expectedDigest, messageFile] = args;
    const { context, context_path, context_sha256 } = readBinding(contextFile);
    const prepared = readJson(preparedFile);
    if (prepared?.context_path !== context_path || prepared.context_sha256 !== context_sha256) throw new Error('prepared context mismatch');
    if (expectedDigest !== digest(JSON.stringify(prepared))) throw new Error('prepared proposal does not match the original prepare digest');
    const { header, workspace, workspace_drift_policy } = prepared;
    checkPrepared(header, context);
    const { sha256, guard: workspace_guard } = compareWorkspace(workspace, context.target, workspace_drift_policy);
    const completion = args.length === 6 ? readJson(args[4]) : {};
    checkKeys(completion, completionFields, 'completion');
    const parsed = parseMessage(messageFile, prepared, context, readJson(schemaPath));
    if (command === 'stage') writeJson(args.at(-1), finalize(header, parsed, completion, context, sha256, workspace_guard));
    console.log(JSON.stringify({ ...parsed, workspace_guard }));
    return;
  }
  throw new Error('usage: stage-native-solo-review.mjs prepare CONTEXT INTENT PREPARED | parse CONTEXT PREPARED PREPARED_SHA256 MESSAGE | stage CONTEXT PREPARED PREPARED_SHA256 MESSAGE [COMPLETION] CANDIDATE');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  const kind = error instanceof ReviewerOutputError ? 'REVIEWER_OUTPUT' : 'PARENT_INPUT';
  console.error(`Native solo ${kind}: ${error.message}`);
  process.exitCode = 1;
}
