// The steps around a native review: prepare the reviewer's prompt, read its answer, build the record to save.
// Nothing here writes to the store; `storage-paths.mjs publish-review` does.
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { renderBoundReviewMethodDisplay, replicationOf, reviewFindingFingerprint, validateReviewLogNewWrite } from './pre-write-validator.mjs';
import { resolveModelSelection } from './model-selection.mjs';
import { newNonce, wrapUntrusted } from './native-prompt-boundary.mjs';
import { gitEnv, readStorageContext } from './storage-paths.mjs';

const object = value => value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && Boolean(value.trim());
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const gitSpawnUnavailable = code => ['ENOENT', 'EACCES', 'EPERM'].includes(code);
const readText = file => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
const readJson = file => JSON.parse(readText(file));
const writeJson = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
const root = path.resolve(path.dirname(process.argv[1]), '..');
const schemaPath = path.join(root, '.aivv/schemas/finding.json');
const answerPath = path.join(root, '.aivv/prompts/reviewer-answer.md');
const templatePath = path.join(root, 'skills/aivv/references/reviewer-prompt-template.md');
const intentFields = ['id', 'invoked_at', 'review_scope', 'method', 'session_context', 'base', 'project_context',
  'model_selection', 'severity_cell_map', 'capability_degradations', 'target_project', 'policy_target', 'workspace_drift_policy',
  'predecessor_review_id'];
const scopeFields = ['subject_type', 'final_scope', 'dropped_scope', 'included_files', 'scope_confirmation', 'target_project', 'state_target'];
const methodFields = ['reviewers', 'lenses', 'reviewer_count', 'review_mode', 'thoroughness', 'direction_enabled', 'severity_model',
  'dispatch_path', 'model', 'reasoning'];
const sessionParts = { goals: 'Goals & Objectives', decisions: 'Decisions Made', files_touched: 'Files Touched',
  approaches: 'Approaches Tried', problems: 'Problems Encountered', tradeoffs: 'Trade-offs & Risks',
  current_state: 'Current State' };
const completionFields = ['message_sha256', 'decision_checkpoint', 'warnings', 'plan_review',
  'reviewer_evidence_packet', 'lens_detection', 'review_prompt_profile'];

class ReviewerOutputError extends Error {}

function checkKeys(value, fields, label) {
  if (!object(value)) throw new Error(`${label} must be an object`);
  const extra = Object.keys(value).find(field => !fields.includes(field));
  if (extra) throw new Error(`${label} cannot set ${extra}`);
}

function checkReview(candidate, context, Refusal = Error) {
  const { status, reason, detail } = validateReviewLogNewWrite(candidate, { storageContext: context });
  if (status !== 'pass') throw new Refusal(`${reason}: ${detail}`);
}

const native = ['native', 'agent-tool', 'subagent'];
const dispatchPaths = { cold_single_review: native, cold_multi_review: native, cold_multi_model: [...native, 'provider'],
  same_agent_review: ['same-agent'] };

function reviewMethod(header) {
  const method = header?.review_scope?.scope_confirmation?.resolved_method;
  const paths = dispatchPaths[method?.review_mode];
  if (!paths || (method.review_mode === 'cold_multi_review' ? !(method.reviewer_count > 1) :
    method.review_mode !== 'cold_multi_model' && method.reviewer_count !== 1) || !Array.isArray(method.lenses) ||
      !Array.isArray(method.reviewers) || method.reviewers.length !== method.reviewer_count ||
      !method.reviewers.every(({ label, dispatch_path }) => text(label) && paths.includes(dispatch_path))) {
    throw new Error('expected a resolved review method');
  }
  const labels = method.reviewers.map(({ label }) => label);
  const twice = labels.find((label, index) => labels.indexOf(label) !== index);
  if (twice) throw new Error(`the label ${twice} is used twice`);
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
        const probe = spawnSync('git', ['-C', identity.target, 'rev-parse', '--absolute-git-dir'], { stdio: 'ignore', env: gitEnv() });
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
  return spawnSync('git', ['-C', target, '--no-optional-locks', '-c', 'core.fsmonitor=false', ...args],
    { env: { ...gitEnv(), LC_ALL: 'C' }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: Infinity });
}

function gitOutput(result) {
  if (result.status !== 0) throw Object.assign(new Error('workspace snapshot Git command failed: ' +
    (result.error?.message || result.stderr?.trim() || `exit ${result.status}`)), { code: result.error?.code });
  return result.stdout;
}

const git = (...args) => gitOutput(runGit(...args));
const changedNames = (target, ...args) => git(target, 'diff', '--name-only', '-z', '--no-ext-diff', '--no-textconv',
  '--no-renames', ...args).split('\0').filter(Boolean);

// The names of the files under the target that differ from `base`: at first the last commit, or an
// empty tree before the first one. A commit elsewhere in the repository changes none of them.
function captureGit(target, base) {
  const probe = runGit(target, 'rev-parse', '--is-inside-work-tree');
  if (/^fatal: not a git repository\b/.test(probe.stderr ?? '')) return { reason: 'non-Git target' };
  if (gitOutput(probe).trim() !== 'true') return { reason: 'target has no Git worktree' };
  if (!base) {
    const head = runGit(target, 'rev-parse', '--verify', '--quiet', 'HEAD');
    // Quiet exit 1: no commit yet.
    base = (head.status === 1 && !head.stdout && !head.stderr ? git(target, 'hash-object', '-t', 'tree', '--stdin') : gitOutput(head)).trim();
  }
  return { kind: 'git', base, names: [
    ...changedNames(target, '--relative', base, '--', '.'),
    ...git(target, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean)] };
}

const notBuilt = ({ subject_type }) => ['plan', 'idea'].includes(subject_type);
// A file that is not in the project. The open changes of the project have nothing to do with it.
const elsewhere = ({ subject_type, included_files = [] }) => ['file', 'plan'].includes(subject_type) && !included_files.length;

const shorten = (list, most = 20) => list.length > most ? [...list.slice(0, most), `and ${list.length - most} more`] : list;

function captureWorkspace(header, base) {
  if (elsewhere(header.review_scope)) return { kind: 'unavailable', reason: 'the reviewed file is not in the project' };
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
  const committed = base && found.kind ? changedNames(target, '--relative', base, '--', '.') : [];
  const workspace = { kind: 'scoped-files', ...source, files: [...files],
    reviewed: included.length ? included.map(([name]) => name) : [...new Set([...names, ...committed])] };
  return { ...workspace, sha256: filesDigest(workspace.files) };
}

const filesDigest = files => digest(JSON.stringify(files));

// Compare what the reviewer could read before and after, file by file. A finished review is kept:
// findings on a reviewed file that changed may be stale, and every other change is only a note.
function compareWorkspace(start, target, policy) {
  if (start.kind === 'unavailable') return { guard: { status: 'unverified', reason: start.reason } };
  const before = new Map(start.files);
  const names = new Set(before.keys());
  if (start.kind === 'git') {
    const now = captureGit(target, start.base);
    if (!now.kind) throw new Error(`workspace snapshot Git comparison unavailable: ${now.reason}`);
    for (const name of now.names) names.add(name);
  }
  const files = [...names].map(name => [name, readableState(target, name)]);
  const changed = files.filter(([name, state]) => state !== before.get(name)).map(([name]) => name).sort();
  if (!changed.length) {
    // To Git, a nested repository is one name. Its files are not compared: Git would then run with its settings.
    const nested = start.reviewed.find(name => fs.lstatSync(path.resolve(target, name), { throwIfNoEntry: false })?.isDirectory());
    return { sha256: start.sha256, guard: nested ? { status: 'unverified',
      reason: `${nested} is a repository of its own, and the files in it are not compared` } : { status: 'unchanged' } };
  }
  if (policy === 'void') throw new Error('WORKSPACE_DRIFT_VOIDED_REVIEW: files changed while the review ran, and workspace_drift_policy is void');
  const changed_files = changed.filter(name => start.reviewed.includes(name));
  return { sha256: filesDigest(files), guard: { status: 'drift', changed_files: shorten(changed_files),
    other_changed_files: shorten(changed.filter(name => !changed_files.includes(name))),
    warning: policy === 'warn' ? 'workspace_drift_detected_warn_mode' :
      `workspace_drift_detected_${changed_files.length ? 'in' : 'out_of'}_scope` } };
}

function checkPrepared(header, context) {
  reviewMethod(header);
  if (header.status !== 'in-progress' || (header.workspace_sha_start !== undefined &&
      !text(header.workspace_sha_start))) throw new Error('invalid prepared header or workspace_sha_start');
  // Validate the announced scope and method using the existing strict checks.
  // The internal projection is unfilled; it is never written as a review.
  checkReview(project(header, []), context);
}

// One reviewer with the general lens, unless the request says otherwise. It can name each reviewer,
// or give lenses and a number: the reviewers are then dealt to the lenses in turn.
function resolveMethod({ reviewers: named, lenses: given = 'general', ...rest }, settings = {}) {
  const lenses = named ? [...new Set(named.map(({ lens = 'general' }) => lens))] : [given].flat();
  const { reviewer_count = named?.length ?? lenses.length, thoroughness = 'balanced', direction_enabled = true, severity_model = 'default',
    review_mode = named?.some(({ provider }) => provider) ? 'cold_multi_model' : reviewer_count > 1 ? 'cold_multi_review' : 'cold_single_review',
    dispatch_path = review_mode === 'same_agent_review' ? 'same-agent' : 'native', model = 'inherited', reasoning = null } = rest;
  if (reviewer_count < lenses.length) throw new Error(`${reviewer_count} reviewer${reviewer_count === 1 ? '' : 's'} cannot cover ${lenses.length} lenses`);
  const dealt = () => lenses.flatMap((lens, index) => {
    const count = Math.floor(reviewer_count / lenses.length) + (index < reviewer_count % lenses.length ? 1 : 0);
    return Array.from({ length: count }, (_, number) => ({ lens,
      label: reviewer_count === 1 ? 'reviewer' : count === 1 ? lens : `${lens}-${number + 1}` }));
  });
  // Only a model that the user set for a provider is certain before it answers.
  const pinned = provider => {
    const selection = resolveModelSelection({ provider, policy: settings.policy, providerOverrides: settings.provider_overrides,
      legacySlotOverrides: settings.legacy_slot_overrides });
    return selection.model_source === 'provider-config' ? selection.model : null;
  };
  const reviewers = (named ?? dealt()).map(({ provider = null, lens = 'general', label = provider ?? lens, ...own }) => ({ label, lens,
    dispatch_path: provider ? 'provider' : dispatch_path, provider, model: own.model ?? (provider ? pinned(provider) : model), reasoning: own.reasoning ?? reasoning }));
  return { reviewer_count, lenses, review_mode, thoroughness, direction_enabled, severity_model,
    replication_count: replicationOf(reviewers.map(({ lens }) => lens)), reviewers };
}

function prepare(intent, context) {
  const now = new Date().toISOString().slice(0, 19);
  const { review_scope: scope, id = `${now.replaceAll(':', '-')}-${randomBytes(2).toString('hex')}`, invoked_at = `${now}Z`,
    capability_degradations = [], policy_target = context.target, predecessor_review_id } = intent;
  if (!text(scope?.final_scope) || !text(scope.subject_type)) throw new Error('review_scope needs subject_type and final_scope');
  const confirmation = { mode: 'announce', was_trivial: true,
    classification_reason: { file: 'explicit-file', plan: 'explicit-file', idea: 'explicit-idea' }[scope.subject_type] ?? 'single-topic-session',
    proposed_scope: scope.final_scope, options_offered: [], proposal_revision: 1, user_choice: 'explicit-request-announced',
    ...scope.scope_confirmation };
  const method = confirmation.resolved_method ?? resolveMethod(intent.method ?? {}, intent.model_selection);
  const known = fs.readdirSync(path.join(root, '.aivv/lenses')).filter(name => name !== 'README.md').map(name => path.parse(name).name);
  const unknown = method.lenses?.find(lens => !known.includes(lens));
  if (unknown !== undefined) throw new Error(`there is no lens ${unknown}; choose from ${known.join(', ')}`);
  const bound = (actual, expected, field) => {
    if (actual !== undefined && actual !== expected) throw new Error(`conflicting ${field}`);
    return expected;
  };
  const header = { id, invoked_at, capability_degradations, status: 'in-progress',
    ...(predecessor_review_id === undefined ? {} : { predecessor_review_id }),
    target_project: bound(intent.target_project, context.target, 'target_project'),
    storage_context: { instance_key: context.instance_key, target_project: context.target, policy_target },
    review_scope: { ...scope,
      target_project: bound(scope.target_project, context.target, 'review_scope.target_project'),
      state_target: bound(scope.state_target, context.target, 'review_scope.state_target'),
      scope_confirmation: { ...confirmation,
        invocation_id: bound(confirmation.invocation_id, id, 'invocation_id'),
        proposal_id: bound(confirmation.proposal_id, `${id}:scope:${confirmation.proposal_revision}`, 'proposal_id'),
        confirmed_scope: bound(confirmation.confirmed_scope, scope.final_scope, 'confirmed_scope'),
        resolved_method: { ...method, display: bound(method.display, renderBoundReviewMethodDisplay(method), 'resolved_method.display') },
      },
    },
    ...(scope.subject_type === 'plan' ? { plan_review: { plan_path: scope.included_files?.[0] ?? scope.final_scope,
      implementation_verified: false, verify_skip_reason: 'forward-looking plan review; no implementation exists or was verified' } } : {}),
  };
  checkPrepared(header, context);
  return header;
}

// What the user is told before the review starts.
function announce({ review_scope: { final_scope, dropped_scope, scope_confirmation: { resolved_method: method } } }) {
  const { reviewer_count: count, lenses, reviewers, thoroughness, direction_enabled, severity_model } = method;
  const self = method.review_mode === 'same_agent_review';
  const per = lens => count === lenses.length ? lens : `${reviewers.filter(reviewer => reviewer.lens === lens).length} ${lens}`;
  const models = [...new Set(reviewers.map(({ provider, model }) => provider ? `${provider} with ${model ?? 'its default model'}` :
    model === 'inherited' ? "this session's model" : model))];
  return [`Review: ${final_scope}`, ...(dropped_scope ? [`Left out: ${dropped_scope}`] : []),
    `By: ${[self ? 'this session itself' : `${count} separate reviewer${count === 1 ? '' : 's'}${lenses.length > 1 ? ` (${lenses.map(per).join(', ')})` : ''}`,
      ...(lenses.length > 1 ? [] : [`${lenses[0]} lens`]), `${thoroughness === 'balanced' ? 'normal' : thoroughness} depth`,
      ...(self ? [] : [models.join(' and ')]), ...(direction_enabled ? [] : ['without questioning the goal']),
      ...(severity_model === 'default' ? [] : [`severity model ${severity_model}`])].join(', ')}.${
      self ? ' No separate reviewer can be started, so this is a self-check and not an independent review.' : ''}`].join('\n');
}

function sessionText(context) {
  const parts = Object.entries(sessionParts).map(([key, title]) => {
    const value = context[key] ?? null;
    if (value !== null && !text(value) && value !== '' && !(Array.isArray(value) && value.every(text))) {
      throw new Error(`session_context.${key} must be a text or a list of texts`);
    }
    return { title, known: value !== null, content: Array.isArray(value) ? value.map(item => `- ${item}`).join('\n') : value?.trim() };
  });
  const titles = test => parts.filter(test).map(({ title }) => title).join(', ');
  const none = titles(({ known, content }) => known && !content);
  const unknown = titles(({ known }) => !known);
  return [...parts.filter(({ content }) => content).map(({ title, content }) => `### ${title}\n${content}`),
    ...(none ? [`None in this session: ${none}.`] : []), ...(unknown ? [`Not known: ${unknown}.`] : [])].join('\n\n');
}

// The files that changed since `base`, the whole diff as a file, and a command that prints it. Outside the
// checkout of the target the command would fail or print the changes of another checkout, so it is left out.
function describeChanges(target, { subject_type, included_files = [] }, base, diffFile) {
  const included = included_files.map(name => projectPath(target, path.resolve(target, name)));
  const counts = git(target, 'diff', '--numstat', '-z', '--no-ext-diff', '--no-textconv', '--no-renames', '--relative', base, '--', '.')
    .split('\0').filter(Boolean).map(line => /^(\S+)\t(\S+)\t([\s\S]*)$/.exec(line))
    .map(([, plus, minus, name]) => [name, `${name} (${plus === '-' ? 'binary' : `+${plus} -${minus}`})`]);
  const added = git(target, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean)
    .map(name => [name, `${name} (new, not in Git yet)`]);
  const [inside, outside] = [true, false].map(wanted => [...counts, ...added]
    .filter(([name]) => (!included.length || included.includes(name)) === wanted).map(([, line]) => line));
  if (!inside.length) return {};
  const prefix = git(target, 'rev-parse', '--show-prefix').trimEnd();
  const paths = (included.length && included.length <= 40 ? included : prefix ? [''] : []).map(name => `:(top,literal)${prefix}${name}`);
  const diff = ['diff', '--no-ext-diff', '--no-textconv', base, ...(paths.length ? ['--', ...paths] : [])];
  git(target, ...diff.toSpliced(1, 0, '--no-color', `--output=${diffFile}`));
  const checkout = folder => runGit(folder, 'rev-parse', '--show-toplevel').stdout;
  return { changed_files: shorten(inside, 40), other_changes: subject_type === 'file' ? [] : shorten(outside, 40), diff_file: diffFile,
    diff_command: checkout(process.cwd()) === checkout(target) && ['git --no-pager --no-optional-locks -c core.fsmonitor=false',
      ...diff.map(part => /^[\w-]+$/.test(part) ? part : `'${part.replaceAll("'", "'\\''")}'`)].join(' ') };
}

// Fills the fenced text of the template. Values go in last, so nothing in them is read as template.
function fillTemplate(values) {
  const [, body] = /^````markdown\n([\s\S]*?)\n````$/m.exec(readText(templatePath));
  const names = part => [...part.matchAll(/\{([a-z_]+)\}/g)].map(([, name]) => name);
  const given = name => Boolean(values[name]);
  return body.split(/\n(?=## )/).filter(section => !names(section).length || names(section).some(given))
    .map(section => section.split('\n').filter(line => names(line).every(given)).join('\n')).join('\n')
    .replace(/\{([a-z_]+)\}/g, (_, name) => values[name]);
}

function reviewPrompt(header, { session_context, project_context, severity_cell_map }, base, diffFile) {
  const { target_project: target, review_scope: scope } = header;
  const method = reviewMethod(header);
  const [reviewer] = method.reviewers;
  const several = method.reviewer_count > 1;
  if (scope.subject_type === 'session' && !object(session_context)) {
    throw new Error('a session review needs session_context: the reviewer cannot see the conversation');
  }
  const nonce = newNonce();
  const fence = (field, value) => {
    const content = Array.isArray(value) ? value.join('\n') : value;
    return content ? `\n${wrapUntrusted(nonce, field, content).trimEnd()}` : '';
  };
  const changes = base && !notBuilt(scope) ? describeChanges(target, scope, base, diffFile) : {};
  return `${fillTemplate({ plugin_root: root, target, label: several ? 'LABEL' : reviewer.label, lens: several ? 'LENS' : reviewer.lens,
    review_mode: method.review_mode, thoroughness: method.thoroughness, direction: method.direction_enabled ? 'on' : 'off',
    severity_model: method.severity_model === 'default' ? '' : method.severity_model,
    project_context: project_context && fence('PROJECT_CONTEXT', JSON.stringify(project_context)),
    severity_cell_map: severity_cell_map && fence('SEVERITY_CELL_MAP', JSON.stringify(severity_cell_map)),
    degradations: header.capability_degradations.join('; ') || 'none', scope: fence('SCOPE', scope.final_scope).trimStart(),
    left_out: fence('LEFT_OUT', scope.dropped_scope), files: fence('FILES', scope.included_files),
    plan: scope.subject_type === 'plan' && (scope.included_files?.length ? 'the file above' : 'the document named above'),
    plan_line: scope.subject_type === 'plan' && 'Forward-looking plan review: implementation VERIFY is skipped; evaluate plan soundness, assumptions, sequencing, scope, evidence, and simpler alternatives.',
    session: session_context && fence('SESSION', sessionText(session_context)), ...changes,
    changed_files: fence('CHANGED_FILES', changes.changed_files), other_changes: fence('OTHER_CHANGES', changes.other_changes),
  })}\n\n${readText(answerPath)}`;
}

// A reviewer of another provider sees only what is sent to it. So everything under review goes into one
// file: the reviewed file itself, or all changes and new files as one diff, or just the question. As a
// diff it names every file, and the sending tool refuses files that must not leave this computer.
function outsideMaterial(target, { subject_type, final_scope, included_files: included = [] }, names, base, file) {
  if (subject_type !== 'session' && included.length === 1) return path.resolve(target, included[0]);
  const changed = base ? changedNames(target, '--relative', base, '--', '.').filter(name => names.includes(name)) : [];
  const diff = (...args) => {
    const result = runGit(target, 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', ...args);
    return result.status === 1 ? result.stdout : gitOutput(result);
  };
  const parts = [...(changed.length ? [diff('--relative', base, '--', ...(included.length ? changed.map(name => `:(literal)${name}`) : ['.']))] : []),
    ...names.filter(name => !changed.includes(name)).map(name => diff('--no-index', '--', '/dev/null', name))];
  fs.writeFileSync(file, parts.join('') || `${final_scope}\n`, { mode: 0o600 });
  return file;
}

// The complete request of each reviewer of another provider, for aivv-prompt-bundle.mjs.
function outsideRequests(header, { method, session_context, project_context, severity_cell_map, model_selection }, workspace, base, scratch) {
  const { target_project: target, capability_degradations, review_scope: { subject_type, final_scope, dropped_scope } } = header;
  const { reviewers, review_mode, thoroughness, direction_enabled: direction, severity_model } = reviewMethod(header);
  if (!reviewers.some(({ provider }) => provider)) return {};
  const names = notBuilt(header.review_scope) && !header.review_scope.included_files?.length ? [] : workspace.reviewed ?? [];
  const shared = { target_file: outsideMaterial(target, header.review_scope, names, base, path.join(scratch, 'review-material.txt')),
    working_directory: target, what_to_review: [final_scope, ...(dropped_scope ? [`Leave out: ${dropped_scope}`] : [])].join('\n'),
    review_scope: { subject_type, final_scope, approach: announce(header).split('\n').at(-1), confirmed: true },
    session_context: session_context && sessionText(session_context), project_context, severity_model, severity_cell_map, model_selection, review_mode, thoroughness, direction, capability_degradations };
  const requests = reviewers.map(({ provider, label, lens }, index) => {
    if (!provider) return {};
    const file = path.join(scratch, `request-${index + 1}.json`);
    const { model } = method?.reviewers?.[index] ?? {};
    fs.writeFileSync(file, JSON.stringify({ ...shared, reviewer_label: label, lens, model }, null, 2), { mode: 0o600 });
    return { provider, request: file };
  });
  return { requests, sent_files: names };
}

const requiredFields = ['id', 'severity', 'confidence', 'category', 'summary', 'evidence', 'impact', 'severity_rationale',
  'recommended_next_step', 'verification_path', 'proportional_remediation'];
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

// The review record. `reported` maps each reviewer that answered to the findings it reported, `words`
// to its answer in words, `models` to the model with which a provider says it answered.
function project(header, findings, { reported, words, models } = {}) {
  const method = header.review_scope.scope_confirmation.resolved_method;
  const lens = method.lenses.length > 1 ? method.reviewers.map(reviewer => reviewer.lens) : method.lenses[0];
  return { ...header, schema_version: 2, command: 'aivv', lens, reviewers: method.reviewer_count,
    review_mode: method.review_mode, findings,
    reviewer_roster: method.reviewers.map(reviewer => ({ ...reviewer,
      display_name: models?.[reviewer.label]?.model ? `${reviewer.label} (${models[reviewer.label].model})` : reviewer.label,
      status: !reported ? 'unfilled' : reported[reviewer.label] ? 'completed' : 'failed',
      model_source: models?.[reviewer.label]?.model_source ?? (reviewer.model === 'inherited' ? 'host-inherited-unreported' : null),
      finding_refs: reported?.[reviewer.label] ?? [], ...(words?.[reviewer.label] ? { answer: words[reviewer.label] } : {}) })),
    review_prompt_profile: { prompt_name: 'aivv-review', full_prompt_available: false, ...header.review_prompt_profile, lens,
      reviewer_count: method.reviewer_count, thoroughness: method.thoroughness, direction_enabled: method.direction_enabled,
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
  return schema.pattern && schema.pattern !== '\\S' ? `text that matches ${schema.pattern}` : 'text';
}

// Checks a value against its part of finding.json. Returns it without nulls and unknown fields.
function checkValue(value, schema, field, report) {
  const type = Array.isArray(value) ? 'array' : Number.isInteger(value) ? 'integer' : typeof value;
  const wrong = seen => report.problem(field, `needs ${needs(schema, field)}, ${seen}`);
  if (![schema.type].flat().includes(type) || (schema.enum && !schema.enum.includes(value))) {
    wrong(`not ${type === 'object' || type === 'array' ? `an ${type}` : JSON.stringify(value)}`);
  } else if (type === 'string') {
    if (value.trim().length < (schema.minLength ?? 0) || (schema.pattern && !new RegExp(schema.pattern).test(value))) wrong(`not ${JSON.stringify(value)}`);
  } else if (type === 'integer') {
    if (value < (schema.minimum ?? value)) wrong(`not ${value}`);
  } else if (type === 'array') {
    if (value.length < (schema.minItems ?? 0)) wrong('is empty');
    return value.map((item, index) => checkValue(item, schema.items, `${field}[${index}]`, report));
  } else if (type === 'object') {
    const at = key => field ? `${field}.${key}` : key;
    const kept = Object.entries(value).filter(([key, entry]) => entry !== null && Object.hasOwn(schema.properties, key));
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
// After the heading there can be more blocks, for example one for each severity.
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
  const holdsFindings = ({ info, start, end }) => ['', 'json', 'jsonl'].includes(info) &&
    /"(?:severity|clean)"\s*:|^\s*\(no findings\)\s*$/.test(text(start + 1, end));
  const found = heading === undefined ? blocks.filter(holdsFindings) :
    blocks.filter(({ start }) => start > heading).filter((block, index) => index === 0 || holdsFindings(block));
  const answers = heading === undefined ? found.length : headings.length;
  if (answers > 1) problem('sidecar', `expected one findings block, found ${answers}`);
  if (!answers) problem('sidecar', 'the answer has no findings block');
  if (!found.length) return { around: [text(0, heading)], body: text((heading ?? lines.length) + 1), fenced: false };
  const [first] = found;
  const bodies = [...new Set(found.map(({ start, end }) => text(start + 1, end).trim()))];
  return { around: [text(0, heading ?? first.start), heading === undefined ? '' : text(heading + 1, first.start),
    ...found.map(({ end }, index) => text(end + 1, found[index + 1]?.start))],
    // "(no findings)" in one block, such as the one for critical findings, does not speak for the others.
    body: bodies.length > 1 ? bodies.filter(body => body !== '(no findings)').join('\n') : bodies[0], fenced: true };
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

// Reads the whole answer in one pass, so that one correction can fix everything. A reviewer that
// `sawOnlyText`, the one that was sent to it, has nothing else to name as checked.
function parseAnswer(raw, header, schema, sawOnlyText = false) {
  const target = header.target_project;
  const problems = [], notes = [];
  const problem = (field, reason) => { problems.push(`${field}: ${reason}`); };
  const { around, body, fenced } = splitAnswer(raw, problem);
  const { objects, rest } = body.trim() === '(no findings)' ? { objects: ['{"clean":true}'], rest: '' } : jsonObjects(body);
  if (fenced && rest) problem('sidecar', `the findings block has text that is not a finding: ${JSON.stringify(rest.slice(0, 60))}`);
  if (!objects.length && !problems.length) problem('sidecar', 'the findings block is empty');
  const prose = [...around, fenced ? '' : rest].map(part => part.trim()).filter(Boolean).join('\n\n');
  const rows = [], ids = new Set();
  let clean;
  for (const [index, json] of objects.entries()) {
    let value;
    try { value = JSON.parse(json); }
    catch (error) { problem('sidecar', `finding ${index + 1} is not valid JSON: ${error.message}`); continue; }
    if (value.clean === true) {
      clean = checkValue(value, cleanSchema, '', { problem });
      continue;
    }
    const name = /^F[0-9]{3,}$/.test(value.id) ? value.id : `finding ${index + 1}`;
    const report = { problem: (field, reason) => problem(`${name} ${field}`, reason) };
    for (const key of repeatedMembers(json)) report.problem(key, 'given twice');
    const row = checkValue(value, { type: 'object', required: requiredFields, properties: schema.properties }, '', report);
    if ((row.severity === 'POLISH' || row.category === 'improvement') && !row.effort) {
      report.problem('effort', `missing, needs ${needs(schema.properties.effort)} for POLISH and improvement`);
    }
    if ((row.file === undefined) === (row.scope_ref === undefined)) report.problem('file/scope_ref', 'needs exactly one of the two');
    if (row.line !== undefined && row.file === undefined) report.problem('line', 'needs a file');
    if (typeof row.file === 'string') {
      const file = projectPath(target, path.resolve(target, row.file.replaceAll('\\', '/')));
      if (!file || /[\r\n\0]/.test(file) || path.win32.isAbsolute(file)) report.problem('file', 'needs the path of a file in the project; for anything else use scope_ref');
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
  if (clean && !sawOnlyText && !(Array.isArray(clean.checked) && clean.checked.some(text))) problem('checked', 'name what you read or ran. ' +
    'If you could not read the work, say so in plain text, without a block');
  if (problems.length) throw new ReviewerOutputError(problems.join('\n'));
  if (!clean) return { prose, findings: rows.map(row => storedFinding(row, target)), notes };
  const { summary = '', checked = [], not_checked } = clean;
  if (!checked.length && !summary) notes.push('The reviewer found nothing, but did not say what it checked.');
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
    if (!projectPath(target, path.resolve(target, cited))) continue;
    const name = versions(cited).length ? cited : file;
    const parts = plain(excerpt).split(/\s*(?:…|\.{3})\s*/);
    if (name !== undefined && !versions(name).some(version => parts.every(part => plain(version).includes(part)))) {
      notes.push(`${ref}: the quote ${JSON.stringify(excerpt.slice(0, 80))} is not in ${name}`);
    }
  }
  return notes;
}

function readAnswer(file, reviewer, header, schema) {
  // An unreadable parent scratch path is not a reviewer format error.
  const bytes = fs.readFileSync(file);
  let raw;
  try { raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); }
  catch { throw new ReviewerOutputError('sidecar: the answer is not valid UTF-8'); }
  const message_sha256 = digest(bytes);
  if (reviewer.dispatch_path !== 'provider') return { message_sha256, ...parseAnswer(raw, header, schema) };
  // dispatch.mjs prints one finding per line and ends with a line about the run.
  const lines = raw.trim().split('\n');
  let run;
  try { run = JSON.parse(lines.pop()); } catch { /* cut off */ }
  if (!run?._meta || run.status !== 'complete') throw new ReviewerOutputError(`sidecar: the provider gave no answer: ${run?.error ?? 'the output is cut off'}`);
  const { summary, not_checked } = run;
  const answer = parseAnswer(['```jsonl', ...(lines.length ? lines : [JSON.stringify({ clean: true, summary, not_checked })]), '```'].join('\n'), header, schema, true);
  return { message_sha256, ...answer, prose: lines.length ? [summary, ...(not_checked ?? []).map(item => `Not checked: ${item}`)].filter(Boolean).join('\n') : '',
    answered_by: { model: run.model, model_source: run.model_source } };
}

// Several answers become one list. `same` names the findings that describe one problem. The one with the
// highest severity is kept, with everyone's evidence and the lower ratings. Who reported it decides the agreement.
function combine(answers, same, reviewers, order) {
  if (!Array.isArray(same) || !same.every(Array.isArray)) throw new Error('same is missing: list the findings that describe one problem, or [] for none');
  const left = new Map(Object.entries(answers).flatMap(([label, { findings }]) => findings.map(finding => [`${label}:${finding.ref}`, { label, finding }])));
  const take = name => {
    const found = left.get(name);
    if (!left.delete(name)) throw new Error(`same names ${name}, which is not a finding or is already used`);
    return { name, ...found };
  };
  const groups = same.map(names => names.map(take));
  groups.push(...[...left.keys()].map(name => [take(name)]));
  const rank = ({ finding }) => order.indexOf(finding.severity);
  const manyLenses = new Set(reviewers.map(({ lens }) => lens)).size > 1;
  const reported = Object.fromEntries(Object.keys(answers).map(label => [label, []]));
  const findings = groups.map(group => group.toSorted((one, other) => rank(one) - rank(other)))
    .toSorted(([one], [other]) => rank(one) - rank(other)).map((group, index) => {
      const ref = `F${String(index + 1).padStart(3, '0')}`;
      const by = reviewers.filter(({ label }) => group.some(entry => entry.label === label));
      for (const { label } of by) reported[label].push(ref);
      const lenses = [...new Set(by.map(({ lens }) => lens))];
      const all = by.length === reviewers.filter(({ lens }) => lenses.includes(lens)).length;
      const agreement = manyLenses ? lenses.length > 1 ? 'cross-lens-convergence' : by.length > 1 && all ? 'intra-lens-convergence' : 'lens-domain-catch' :
        by.length === 1 ? 'solo' : all ? 'unanimous' : by.length * 2 >= reviewers.length ? 'majority' : 'dissent';
      const [{ label: kept, finding }] = group;
      const lower = group.filter(entry => entry.label !== kept && entry.finding.severity !== finding.severity)
        .map(entry => `${entry.label} rated it ${entry.finding.severity}`).join(', ');
      const evidence = new Map(group.flatMap(({ finding }) => finding.evidence).map(item => [JSON.stringify(item), item]));
      return { ...finding, ref, agreement, evidence: [...evidence.values()],
        severity_rationale: `${finding.severity_rationale}${lower ? ` (${lower})` : ''}`,
        ...(manyLenses ? { lens: lenses.length > 1 ? lenses : lenses[0] } : {}), reported_by: group.map(({ name }) => name).toSorted() };
    });
  return { findings, reported };
}

// One reviewer: the file holds its answer. Several: a JSON file that names each reviewer's answer file and,
// once the findings have been compared, which of them describe the same problem.
function readResult(file, { header, workspace }, context, schema) {
  const { reviewers } = reviewMethod(header);
  const checked = result => {
    checkReview(project(header, result.findings.map(({ reported_by, ...finding }) => finding)), context, ReviewerOutputError);
    return { ...result, notes: [...result.notes, ...result.findings.flatMap(finding => quoteNotes(finding, context.target, workspace.base))] };
  };
  const inWords = ({ prose, clean }) => prose || clean?.summary;
  if (reviewers.length === 1) {
    const [reviewer] = reviewers;
    const { answered_by, ...answer } = readAnswer(file, reviewer, header, schema);
    return checked({ ...answer, reported: { [reviewer.label]: answer.findings.map(({ ref }) => ref) },
      words: { [reviewer.label]: inWords(answer) }, models: { [reviewer.label]: answered_by } });
  }
  const { answers: files, same } = readJson(file);
  if (!object(files) || !Object.keys(files).length) throw new Error('answers names no reviewer');
  const labels = reviewers.map(({ label }) => label);
  const stranger = Object.keys(files).find(label => !labels.includes(label));
  if (stranger) throw new Error(`answers names ${stranger}, but the reviewers are ${labels.join(', ')}`);
  const answers = {}, problems = [];
  for (const reviewer of reviewers.filter(({ label }) => Object.hasOwn(files, label))) {
    const { label } = reviewer;
    try { answers[label] = readAnswer(path.resolve(path.dirname(file), files[label]), reviewer, header, schema); }
    catch (error) {
      if (!(error instanceof ReviewerOutputError)) throw error;
      problems.push(...error.message.split('\n').map(line => `${label} ${line}`));
    }
  }
  if (problems.length) throw new ReviewerOutputError(problems.join('\n'));
  const missing = labels.filter(label => !answers[label]);
  const result = { message_sha256: digest(JSON.stringify([Object.values(answers).map(answer => answer.message_sha256), same])),
    clean: Object.fromEntries(Object.entries(answers).filter(([, { clean }]) => clean).map(([label, { clean }]) => [label, clean])), missing,
    notes: [...missing.map(label => `${label} gave no usable answer.`),
      ...Object.entries(answers).flatMap(([label, { notes }]) => notes.map(note => `${label}: ${note}`))] };
  if (same === undefined) return { ...result, answers: Object.fromEntries(Object.entries(answers).map(([label, { findings }]) => [label,
    findings.map(({ ref, severity, file: name, line, scope_ref, description }) => `${ref} ${severity} ${name ?? scope_ref.ref}${line ? `:${line}` : ''} ${description}`)])) };
  const each = value => Object.fromEntries(Object.entries(answers).map(([label, answer]) => [label, value(answer)]));
  return checked({ ...result, ...combine(answers, same, reviewers, schema.properties.severity.enum), words: each(inWords), models: each(answer => answer.answered_by) });
}

// What a saved review says about its result, taken from the answers.
function resultFields({ findings, clean, reported, missing = [] }, header, completed_at) {
  const { review_mode, lenses, reviewers } = reviewMethod(header);
  const refs = findings.map(({ ref }) => ref);
  const agreed = refs.filter(ref => Object.values(reported).filter(list => list.includes(ref)).length > 1).length;
  const severities = new Set(findings.map(({ severity }) => severity));
  const posture = ({ checked, not_checked }, is, not) => [...checked.map(item => `${is}: ${item}`), ...not_checked.map(item => `${not}: ${item}`)];
  const capability_degradations = [...new Set([...header.capability_degradations,
    ...missing.map(label => `REVIEWER_MISSING: ${label} gave no usable answer`)])];
  return { completed_at, capability_degradations,
    trust_summary: { review_mode, reviewers: { count: reviewers.length, labels: reviewers.map(({ label }) => label) },
      lenses: { applied: lenses, detected: [] },
      agreement: !refs.length ? 'clean' : reviewers.length === 1 ? 'single' : !agreed ? 'unique_findings' :
        agreed === refs.length ? 'converged' : 'mixed',
      filtering: { hidden_count: 0, forced_show_count: 0 },
      evidence_posture: reviewers.length === 1 ? clean ? posture(clean, 'Checked', 'Not checked') : [] :
        Object.entries(clean).flatMap(([label, answer]) => posture(answer, `${label} checked`, `${label} did not check`)),
      capability_degradations },
    decision_checkpoint: { required: false, interactive: false, reason_codes: [], recorded_at: completed_at },
    ...(refs.length ? { assurance_plan: { scope: header.review_scope.final_scope,
      criticality: severities.has('CRITICAL') ? 'high' : severities.has('MAJOR') ? 'medium' : 'low',
      required_evidence: [{ id: 'E001', kind: 'verifier-result', required: true, applies_to_finding_refs: refs }],
      acceptance_criteria: findings.map(({ ref, verification_path }) => (
        { id: ref.replace('F', 'C'), statement: verification_path, applies_to_finding_refs: [ref] })) } } : {}),
  };
}

function finalize(header, result, completion, context, workspace_sha_end, guard) {
  const { message_sha256 = result.message_sha256, warnings = [], ...audit } = completion;
  if (message_sha256 !== result.message_sha256) throw new Error('completion does not match the parsed reviewer message');
  if (!Array.isArray(warnings)) throw new Error('warnings must be an array');
  const allWarnings = [...warnings, ...(guard.warning ? [`${guard.warning}: ${
    (guard.changed_files.length ? guard.changed_files : guard.other_changed_files).join(', ')}`] : []), ...result.notes];
  const candidate = project({ ...header, ...resultFields(result, header, new Date().toISOString()), ...audit, status: 'completed',
    ...(workspace_sha_end ? { workspace_sha_end } : {}),
    ...(allWarnings.length ? { warnings: allWarnings } : {}),
  }, result.findings.map(({ reported_by, ...finding }) => finding), result);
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
    checkKeys(intent.review_scope ?? {}, scopeFields, 'review_scope');
    checkKeys(intent.method ?? {}, methodFields, 'method');
    checkKeys(intent.session_context ?? {}, Object.keys(sessionParts), 'session_context');
    const { workspace_drift_policy = 'investigate' } = intent;
    if (!['void', 'warn', 'investigate'].includes(workspace_drift_policy)) throw new Error('invalid workspace_drift_policy');
    const header = prepare(intent, context);
    const since = intent.base === undefined ? undefined :
      (runGit(context.target, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${intent.base}^{commit}`).stdout ?? '').trim();
    if (since === '') throw new Error(`base is not a commit here: ${intent.base}`);
    const workspace = captureWorkspace(header, since);
    const base = workspace.kind === 'unavailable' ? undefined : since ?? workspace.base;
    const scratch = path.dirname(path.resolve(preparedFile));
    const prompt = reviewPrompt(header, intent, base, path.join(scratch, 'review-changes.diff'));
    const outside = outsideRequests(header, intent, workspace, base, scratch);
    if (workspace.sha256) header.workspace_sha_start = workspace.sha256;
    // The user needs to know this, the reviewer does not: it limits the comparison and not the review.
    if (workspace.kind === 'scoped-files') header.capability_degradations.push(`WORKSPACE_DRIFT_SCOPED: compared included_files only (${workspace.reason})`);
    if (workspace.kind === 'unavailable') header.capability_degradations.push(`WORKSPACE_DRIFT_UNVERIFIED: ${workspace.reason}`);
    const prepared = { ...binding, workspace, workspace_drift_policy, header };
    writeJson(preparedFile, prepared);
    fs.writeFileSync(path.join(scratch, 'review-prompt.md'), prompt, { mode: 0o600 });
    const { reviewers } = reviewMethod(header);
    console.log(JSON.stringify({ id: header.id, prepared_sha256: digest(JSON.stringify(prepared)), announcement: announce(header),
      workspace_guard: { kind: workspace.kind, reason: workspace.reason },
      ...(reviewers.length > 1 || outside.requests ?
        { reviewers: reviewers.map(({ label, lens }, index) => ({ label, lens, ...outside.requests?.[index] })) } : {}),
      ...(outside.requests ? { sent_files: outside.sent_files } : {}) }));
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
    const { reported, words, models, missing, ...result } = readResult(messageFile, prepared, context, readJson(schemaPath));
    if (command === 'stage' && !reported) throw new Error('same is missing: list the findings that describe one problem, or [] for none');
    if (command === 'stage') writeJson(args.at(-1), finalize(header, { ...result, reported, words, models, missing }, completion, context, sha256, workspace_guard));
    console.log(JSON.stringify({ ...result, workspace_guard }));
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
