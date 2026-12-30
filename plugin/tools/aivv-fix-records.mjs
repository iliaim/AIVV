#!/usr/bin/env node

// An /aivv-fix run keeps everything in one fix log. This helper starts the log from the findings, fills in
// what can be computed, and builds the prompts for the other agents from it. storage-paths.mjs
// publish-fix-log checks and saves the log, and pre-write-validator.mjs decides whether a fix may be written.

import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { newNonce, wrapUntrusted } from './native-prompt-boundary.mjs';
import { editFrame, intentSha, KIND_OF_BRANCH, parentOf, reviewFindingFingerprint, sha256 } from './pre-write-validator.mjs';
import { effectiveSourceReviewId, registryForMatching } from './state-compat-index.mjs';
import { isImportPathVisible } from './state-import.mjs';
import { otherStores, readStorageContext, withExistingStorageReadLock } from './storage-paths.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = `Usage: node aivv-fix-records.mjs start <context.json> <request.json> <fix-log.json>
         Writes the fix log of a new run and prints its findings. The request is a JSON object with
           review_id, finding_ids   a saved review, and which of its findings to fix (default: all)
           findings                 problems from elsewhere: [{description, severity, category, file, line}]
           source                   where those come from: conversation (default), literal or task_file
           goal, included, excluded, included_paths, excluded_paths    what was asked for, and its limits
           max_rework_retries, source_argument, action_request_id, lifecycle_context
       node aivv-fix-records.mjs fill <context.json> <fix-log.json>
         Fills in the hashes, numbers and counts of a log that you changed.
       node aivv-fix-records.mjs prompt <investigator|fix-challenger|verifier> <fix-log.json> [finding-id ...]
         Prints the prompt for another agent.
`;

class Refusal extends Error {
  constructor(reason, detail) {
    super(detail);
    this.reason = reason;
  }
}
const refuse = (reason, detail) => { throw new Refusal(reason, detail); };
const list = (value) => (Array.isArray(value) ? value : []);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value) => typeof value === 'string' && value.trim() !== '';
const day = (time) => String(time).slice(0, 10);

function readObject(file, reason) {
  let value;
  try {
    value = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    refuse(reason, `cannot read ${file}: ${error.message}`);
  }
  return isObject(value) ? value : refuse(reason, `${file} must hold a JSON object`);
}

const writeLog = (file, log) => writeFileSync(file, `${JSON.stringify(log, null, 2)}\n`);

// --- Saved records

// Reads under the lock of the store. A project without a store has no lock and no records.
const inStore = (context, read) => withExistingStorageReadLock(context, read) ?? read();

// The saved JSON files with this prefix, the active ones first. A half-finished import stays hidden.
function savedFiles(context, prefix, { archive = false } = {}) {
  const names = (folder, options) => (existsSync(folder) ? readdirSync(folder, options) : []).map(String)
    .filter((name) => path.basename(name).startsWith(prefix) && name.endsWith('.json')).sort().map((name) => path.join(folder, name));
  const found = [...names(context.state_dir), ...(archive ? names(path.join(context.state_dir, 'archive'), { recursive: true }) : [])];
  return found.filter((file) => isImportPathVisible(context, file));
}

function findReview(context, id, contextFile) {
  const name = `review-${id}.json`;
  const [file, ...copies] = savedFiles(context, 'review-', { archive: true }).filter((candidate) => path.basename(candidate) === name);
  if (!file) {
    const old = list(context.legacy_state_dirs).map((folder) => path.join(folder, name)).find((candidate) => existsSync(candidate));
    refuse('REVIEW_NOT_FOUND', old ? `${old} comes from an older version. Import it first, as ${path.join(ROOT, '.aivv/state-maintenance.md')} describes.`
      : `there is no ${name} for ${context.target}. Looked in ${context.state_dir} and its archive; every checkout has its own. `
        + `To list the saved reviews: node "${path.join(ROOT, 'tools/storage-paths.mjs')}" list --context "${contextFile}" --prefix review- --archive`);
  }
  const review = readObject(file, 'REVIEW_CORRUPT');
  if (review.schema_version > 2) refuse('REVIEW_SCHEMA_NEWER', `${file} has schema_version ${review.schema_version}, and this version of AIVV reads 2. Update AIVV. Do not change the review.`);
  if (review.id !== id || !Array.isArray(review.findings) || !review.findings.every((finding) => text(finding?.ref))) {
    refuse('REVIEW_CORRUPT', `${file} is not the review ${id} with a list of findings that have a "ref"`);
  }
  // An imported review can name a folder that has moved since. Another project is still there.
  const made = review.target_project;
  if (text(made) && existsSync(made) && realpathSync(made) !== context.target) {
    refuse('REVIEW_TARGET_MISMATCH', `the review was made for ${made}, not for ${context.target}. Run again with --target=${made}`);
  }
  return { review, relative: path.relative(context.state_dir, file), copies };
}

// What the user decided not to fix. A damaged list stops the run: going on could undo those decisions.
function acceptedFindings(context) {
  const file = path.join(context.state_dir, 'wont-fix-registry.json');
  if (!existsSync(file)) return { entries: [], warnings: [] };
  if (!isImportPathVisible(context, file)) refuse('STATE_IMPORT_PENDING', `${file} waits for an import that was interrupted. See ${path.join(ROOT, '.aivv/state-maintenance.md')}`);
  try {
    const { entries, warnings } = registryForMatching(readObject(file, 'REGISTRY_CORRUPT'), context.target);
    return { entries: entries.filter((entry) => entry.user_approved === true), warnings: warnings.map((warning) => `Entry ${warning.entry_index} of ${file} is ignored: ${warning.reason}`) };
  } catch (error) {
    return refuse('REGISTRY_CORRUPT', `${file}: ${error.message}`);
  }
}

function fixLogs(context, options) {
  const logs = [];
  const warnings = [];
  for (const file of savedFiles(context, 'fix-', options)) {
    try {
      logs.push(readObject(file));
    } catch {
      warnings.push(`${file} cannot be read and is left out`);
    }
  }
  return { logs: logs.sort((a, b) => String(b.invoked_at).localeCompare(String(a.invoked_at))), warnings };
}

const SETTLED = { closed: 'fixed', closed_with_residual_risk: 'fixed, with a risk that remains,', false_positive: 'found to be no problem', accepted_risk: 'accepted' };

// What a run decided about a finding, and what it had tried.
function decisionOf(entry, log) {
  const last = (rows) => list(rows).findLast((row) => row?.finding_id === entry.finding_id);
  const check = last(log.verification_cycles);
  // Before version 0.7.0 a finding could be closed although the last check of its fix had failed. Then the check counts.
  const failed = String(entry.disposition).startsWith('closed') && !entry.supersedes && ['verified_unresolved', 'needs_rework'].includes(check?.status);
  return {
    ...entry, ...(failed ? { disposition: 'needs_rework', rationale: check.evidence } : {}),
    run: log.id, decided_at: entry.decided_at ?? log.completed_at ?? log.invoked_at, tried: last(log.fix_plans)?.summary,
  };
}

// What became of a finding in earlier runs: of the finding itself, and of the same problem in other places (F001-cls1,
// F001-sib1). For each of them the last run counts that says something about it. A place with a plan and no answer is
// open: the run failed or was given up before it came to it.
function earlierDecisions(context, reviewId) {
  const logs = fixLogs(context, { archive: true }).logs.filter((log) => log.status !== 'in-progress' && effectiveSourceReviewId(log) === reviewId);
  return ({ ref }) => {
    const about = (rows) => list(rows).filter((row) => text(row?.finding_id) && parentOf(row.finding_id) === ref);
    const said = logs.flatMap((log) => [
      ...about(log.final_dispositions).map((entry) => decisionOf(entry, log)),
      ...about(log.fix_plans).filter(({ finding_id: id }) => id !== ref).map(({ finding_id, summary }) => ({ finding_id, run: log.id, planned: summary })),
    ]);
    const last = said.filter(({ finding_id: id }, index) => said.findIndex((other) => other.finding_id === id) === index);
    return { own: last.find(({ finding_id: id }) => id === ref), open: last.filter(({ disposition }) => !SETTLED[disposition]) };
  };
}

// One form for a path that may be absolute, start with ./ or use backslashes.
function relativeTo(file, ...folders) {
  const posix = (value) => path.posix.normalize(String(value ?? '').replaceAll('\\', '/'));
  const found = posix(file);
  const folder = folders.map((value) => posix(value).replace(/\/+$/, '')).find((value) => value && value !== '.' && found.startsWith(`${value}/`));
  return folder ? found.slice(folder.length + 1) : found;
}

const changedFiles = (log, context) => [...new Set([...list(log.files_modified), ...list(log.files_created)].filter(text).map((file) => relativeTo(file, log.target_project, context.target)))];

// Every run has its own rework limit. This note is how a run sees that the same files keep being repaired.
function earlierRepairs(logs, files, context) {
  const wanted = new Set(files.filter(text).map((file) => relativeTo(file, context.target)));
  const runs = logs.map((log) => ({ id: log.id, invoked_at: log.invoked_at, status: log.status, files: changedFiles(log, context).filter((file) => wanted.has(file)).sort() }))
    .filter((run) => run.files.length > 0);
  if (runs.length === 0) return { runs };
  const [latest] = runs;
  return {
    runs,
    note: `${runs.length} earlier /aivv-fix run${runs.length === 1 ? '' : 's'} on this project changed ${[...new Set(runs.flatMap((run) => run.files))].sort().join(', ')}; `
      + `the latest was ${latest.id} (${latest.status}). If this fix repairs one of those changes, reassess the design before patching the same area again. `
      + 'This note does not block the fix or count against the rework limit.',
  };
}

// --- start

const DISPOSITION = { CRITICAL: 'fix-now', MAJOR: 'fix-now', MINOR: 'defer-with-rationale', POLISH: 'document' };
const placeOf = (finding) => (text(finding.file) ? `${finding.file}${finding.line ? `:${finding.line}` : ''}`
  : finding.scope_ref ? `${finding.scope_ref.kind} ${finding.scope_ref.ref}` : '');

const samePlace = (context, one, other) => (text(one.file) ? text(other.file) && relativeTo(one.file, context.target) === relativeTo(other.file, context.target)
  : Boolean(one.scope_ref) && one.scope_ref.kind === other.scope_ref?.kind && one.scope_ref.ref === other.scope_ref?.ref);

// A review after a fix names the review before it. A problem that is in both has survived the fix.
function earlierFindings(context, review, contextFile) {
  if (!review.predecessor_review_id) return { earlier: [], warnings: [] };
  try {
    return { earlier: findReview(context, review.predecessor_review_id, contextFile).review.findings, warnings: [] };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { earlier: [], warnings: [`The review before the last fix, ${review.predecessor_review_id}, cannot be used: ${error.message}`] };
  }
}

function reviewFindings(context, request, contextFile) {
  const { review, relative, copies } = findReview(context, request.review_id, contextFile);
  const unknown = list(request.finding_ids).filter((id) => !review.findings.some((finding) => finding.ref === id));
  if (unknown.length > 0) refuse('FINDING_NOT_FOUND', `${unknown.join(', ')} is not in the review ${review.id}, which has ${review.findings.map((finding) => finding.ref).join(', ')}`);
  const accepted = acceptedFindings(context);
  const before = earlierFindings(context, review, contextFile);
  const warnings = copies.map((file) => `The same review is also in ${file}. The active one is used.`);
  if (review.review_mode === 'same_agent_review') warnings.push('This review was made by the agent that did the work, not by a separate reviewer.');
  const earlier = earlierDecisions(context, review.id);
  const result = ({ disposition, decided_at: at, run }) => `${SETTLED[disposition]} on ${day(at)} (run ${run})`;
  // The user makes this choice after the review. It counts more than the advice of the review and what was accepted before.
  const checkpoint = review.decision_checkpoint?.outcome === 'select-findings' ? review.decision_checkpoint : undefined;
  const whyLeftOut = (finding) => {
    if (checkpoint && !list(checkpoint.selected_finding_refs).includes(finding.ref)) return `not chosen by the user on ${day(checkpoint.recorded_at)}`;
    const print = finding.fingerprint ?? reviewFindingFingerprint(finding, context.target);
    const entry = accepted.entries.find((candidate) => candidate.matching_fingerprints.includes(print));
    const { own, open } = earlier(finding);
    // It stays accepted until the user chooses it again, or a later run does something else about it.
    const later = [checkpoint?.recorded_at, own?.disposition === 'accepted_risk' ? undefined : own?.decided_at];
    if (entry && !later.some((at) => Date.parse(entry.decided_at) < Date.parse(at))) return `accepted on ${day(entry.decided_at)}: ${entry.reason}`;
    if (own && open.length === 0) return result(own);
    if (!checkpoint && !own && finding.recommended_next_step === 'accept-risk') return 'the review advises to leave it as it is';
    // Without a line the finding can say that the file is missing. With one, the file was there.
    return text(finding.file) && finding.line && !existsSync(path.resolve(context.target, finding.file)) ? `${finding.file} does not exist any more` : undefined;
  };
  // Naming a finding is a decision to fix it, whatever was decided earlier.
  const named = request.finding_ids;
  const leftOut = named ? [] : review.findings.map((finding) => ({ finding_id: finding.ref, why: whyLeftOut(finding) })).filter(({ why }) => why);
  const chosen = review.findings.filter(({ ref }) => (named ? named.includes(ref) : !leftOut.some(({ finding_id: id }) => id === ref)));
  const acceptedIn = (finding) => accepted.entries.filter(({ file_path: file, location }) => samePlace(context, finding, { file, scope_ref: location }));
  for (const finding of chosen) {
    const { own, open } = earlier(finding);
    if (own && open.length > 0 && !open.includes(own)) {
      warnings.push(`${finding.ref} was ${result(own)}, but the same problem is still open in another place: ${open.map(({ finding_id: id }) => id).join(', ')}`);
    }
  }
  return {
    review, relative, chosen, leftOut, warnings: [...warnings, ...accepted.warnings, ...before.warnings],
    acceptedNearby: chosen.flatMap((finding) => acceptedIn(finding).map(({ description, decided_at, reason }) => ({ finding_id: finding.ref, description, decided_at, reason }))),
    knownOf(finding) {
      const survived = before.earlier.filter((old) => samePlace(context, finding, old))
        .map(({ ref, description }) => ({ review_id: review.predecessor_review_id, finding_id: ref, description }));
      // Why the user put off a whole finding is nothing that helps to find its cause.
      const open = earlier(finding).open.filter(({ finding_id: id, disposition }) => id !== finding.ref || disposition !== 'deferred');
      return {
        ...(survived.length > 0 ? { found_by_the_review_before_the_last_fix: survived } : {}),
        ...(open.length > 0 ? { left_open_by_an_earlier_run: open.map(({ run, finding_id, tried, planned, disposition, rationale }) => ({
          run, finding_id, planned, ...(tried && tried !== finding.description ? { tried } : {}), disposition, rationale,
        })) } : {}),
      };
    },
  };
}

// Records of this project that this run does not read, because they are in another data folder.
function unknownRecords(context) {
  const others = otherStores(context, 'state');
  const older = others.filter(({ identity }) => identity.target === context.target).length;
  const say = (where) => `${where}, and this run does not know them. ${path.join(ROOT, '.aivv/state-maintenance.md')} says how to import them.`;
  return [
    ...others.filter(({ identity }) => identity.target !== context.target).map(({ store, identity }) =>
      say(`This project was at ${identity.target} before. Its reviews, fixes and accepted problems from then are in ${path.join(store, 'state')}`)),
    ...(older ? [say(`Reviews, fixes and accepted problems of this project are also in ${older === 1 ? 'an older data folder' : `${older} older data folders`}`)] : []),
  ];
}

function start(contextFile, requestFile, logFile, now = new Date()) {
  const request = readObject(requestFile, 'REQUEST_INVALID');
  const reported = list(request.findings);
  if (!text(request.review_id) && reported.length === 0) refuse('REQUEST_INVALID', 'the request needs a review_id or at least one entry in findings');
  if (!reported.every((finding) => text(finding?.description))) refuse('REQUEST_INVALID', 'every entry in findings needs a description');
  if (request.source === 'review_id') refuse('REQUEST_INVALID', 'source says where the findings come from that are not in a review: conversation, literal or task_file');

  const context = readStorageContext(contextFile);
  const { logs, warnings, from } = inStore(context, () => ({ ...fixLogs(context), from: request.review_id && reviewFindings(context, request, contextFile) }));
  const last = Math.max(0, ...list(from?.review.findings).map((finding) => Number(/^F(\d+)$/.exec(finding.ref)?.[1] ?? 0)));
  const findings = [...(from?.chosen ?? []), ...reported.map((finding, index) => ({
    ...finding, ref: `F${String(last + index + 1).padStart(3, '0')}`, fingerprint: reviewFindingFingerprint(finding, context.target),
  }))];
  const repairs = earlierRepairs(logs, findings.map((finding) => finding.file), context);
  const out = {
    id: null,
    review_thoroughness: from?.review.review_prompt_profile?.thoroughness ?? null,
    findings,
    left_out: from?.leftOut ?? [],
    accepted_in_same_file: from?.acceptedNearby ?? [],
    earlier_repairs: repairs,
    unfinished_runs: logs.filter((log) => log.status === 'in-progress').map((log) => ({
      id: log.id, invoked_at: log.invoked_at, source_review_id: log.source_review_id, goal: log.authorized_scope?.goal, included: log.authorized_scope?.included,
      files: changedFiles(log, context),
    })),
    warnings: [...(from?.warnings ?? []), ...warnings, ...unknownRecords(context)],
  };
  if (findings.length === 0) return out;

  out.id = `${now.toISOString().slice(0, 19).replaceAll(':', '-')}-${randomBytes(2).toString('hex')}`;
  // A run that also fixes what the user reported cannot say that all of it comes from the review.
  const source = from && reported.length === 0 ? 'review_id' : request.source ?? 'conversation';
  writeLog(logFile, {
    schema_version: 2,
    id: out.id,
    command: 'aivv-fix',
    status: 'in-progress',
    invoked_at: now.toISOString(),
    target_project: context.target,
    storage_context: { instance_key: context.instance_key, target_project: context.target, policy_target: context.target },
    source,
    ...(from ? { source_review_id: from.review.id, source_review_relative_path: from.relative } : {}),
    ...Object.fromEntries(['source_argument', 'action_request_id', 'lifecycle_context'].filter((field) => request[field] !== undefined).map((field) => [field, request[field]])),
    authorized_scope: {
      source,
      goal: request.goal ?? `Fix the selected findings${from ? ` of review ${from.review.id}` : ''}.`,
      finding_ids: findings.map((finding) => finding.ref),
      included: [...findings.map((finding) => [finding.ref, placeOf(finding)].filter(Boolean).join(': ')), ...list(request.included)],
      excluded: list(request.excluded),
      included_paths: list(request.included_paths),
      excluded_paths: list(request.excluded_paths),
    },
    cycle_count: 1,
    rework_retry_count: 0,
    max_rework_retries: request.max_rework_retries ?? 3,
    rework_retry_history: [],
    decision_ledger: findings.map(({ ref, category, severity, recommended_next_step: step }) => ({
      finding_id: ref, category, severity, disposition: step ?? DISPOSITION[severity] ?? 'fix-now',
    })),
    fix_plans: findings.map((finding) => {
      const earlier = earlierRepairs(logs, [finding.file], context);
      const known = {
        ...(from?.chosen.includes(finding) ? from.knownOf(finding) : {}),
        // One earlier change of a file says little. Two or more can mean that the design is the cause.
        ...(earlier.runs.length > 1 ? { earlier_repairs: earlier.note } : {}),
      };
      return { finding_id: finding.ref, status: 'proposed', summary: finding.description, dry_run: false, finding, ...(Object.keys(known).length > 0 ? { known } : {}) };
    }),
    write_intents: [],
    files_modified: [],
    files_created: [],
    warnings: [],
  });
  return out;
}

// --- fill

function filledIntent(intent, index) {
  const label = `write_intents[${index}] (${intent?.id ?? 'no id'})`;
  if (!isObject(intent)) refuse('WRITE_INTENT_INVALID', `${label} must be an object`);
  const edits = list(intent.proposed_edits);
  if (!edits.every((edit) => typeof edit?.old_string === 'string' && typeof edit?.new_string === 'string')) {
    refuse('WRITE_INTENT_INVALID', `${label}: every entry in proposed_edits needs old_string and new_string`);
  }
  if (edits.length === 0 && typeof intent.exact_content_or_patch !== 'string') {
    refuse('WRITE_INTENT_INVALID', `${label} needs the exact change: proposed_edits, or exact_content_or_patch for a new file`);
  }
  return {
    source_step: 'Step 4.4', pre_write_assertions: [], ...intent, kind: KIND_OF_BRANCH[intent.branch] ?? intent.kind,
    ...(edits.length > 0 ? { proposed_edits: edits.map((edit) => ({ ...edit, content_sha: sha256(editFrame(edit)) })) } : {}),
    content_sha: intentSha(intent),
  };
}

function fill(contextFile, logFile) {
  const log = readObject(logFile, 'LOG_INVALID');
  const context = readStorageContext(contextFile);
  log.write_intents = list(log.write_intents).map(filledIntent);
  log.rework_retry_history = list(log.rework_retry_history).map((entry, index) => ({ ...entry, retry_number: index + 1 }));
  log.rework_retry_count = log.rework_retry_history.length;
  log.cycle_count = 1 + log.rework_retry_history.filter(({ gate }) => gate === 'verification').length;
  writeLog(logFile, log);
  const { logs } = inStore(context, () => fixLogs(context));
  return { earlier_repairs: earlierRepairs(logs.filter(({ id }) => id !== log.id), log.write_intents.map((intent) => intent.target_file), context) };
}

// --- prompt

// What each prompt shows. A value that is missing or empty leaves its section out.
function promptValues(log, ids) {
  const mine = ({ finding_id: id }) => text(id) && (ids.includes(id) || ids.includes(parentOf(id)));
  const plans = list(log.fix_plans).filter(isObject);
  const open = plans.filter(({ status }) => !['superseded', 'abandoned'].includes(status));
  const ledger = list(log.decision_ledger).filter(mine);
  const intents = list(log.write_intents).filter(mine).map(({ content_sha, kind, source_step, pre_write_assertions, proposed_edits: edits, ...intent }) => ({
    ...intent, ...(edits ? { proposed_edits: edits.map(({ old_string, new_string }) => ({ old_string, new_string })) } : {}),
  }));
  const findingOf = (id) => plans.find((plan) => plan.finding_id === id && plan.finding)?.finding ?? { ref: id };
  const planned = open.filter(mine).map(({ status, dry_run, known, finding, ...plan }) => {
    const { fix_confidence, confidence_reasons, user_decision, architecture_decision_route } = ledger.find((entry) => entry.finding_id === plan.finding_id) ?? {};
    return { finding: findingOf(plan.finding_id), ...plan, fix_confidence, confidence_reasons, user_decision, architecture_decision_route };
  });
  const redRuns = ledger.filter((entry) => entry.red_run).map(({ finding_id, red_run }) => ({ finding_id, ...red_run }));
  const evidence = list(log.objective_evidence).filter(mine);
  const ran = list(log.changes_summary).filter((change) => mine(change) && change.execution_evidence)
    .map(({ finding_id, file, execution_evidence: result }) => ({ finding_id, file, ...result }));
  const lifecycle = log.lifecycle_context && { incident_or_problem_record: log.lifecycle_context.record_path };
  return {
    target_project: log.target_project,
    scope: log.authorized_scope,
    findings: ids.map(findingOf),
    known: [...plans.filter((plan) => mine(plan) && plan.known).map(({ finding_id, known }) => ({ finding_id, ...known })), ...(lifecycle ? [lifecycle] : [])],
    earlier_attempts: plans.filter((plan) => mine(plan) && plan.status === 'superseded').map(({ status, dry_run, known, finding, ...plan }) => plan),
    first_investigation: planned.filter((plan) => plan.root_cause_analysis).map(({ finding, ...plan }) => plan),
    plans: planned,
    write_intents: intents,
    red_run: redRuns,
    other_findings: open.filter((plan) => !mine(plan) && plan.root_cause_analysis)
      .map(({ finding_id, root_cause_analysis: { root_cause, class_signature } }) => ({ finding_id, root_cause, class_signature })),
    // Only a corrected plan is checked again for these. A plan that replaces a rejected or failed one gets a whole review.
    earlier_concerns: ledger.filter((entry) => entry.challenge?.verdict === 'REVISE').map(({ finding_id, challenge }) => ({ finding_id, concerns: challenge.concerns })),
    changes: intents,
    test_results: evidence.length + redRuns.length + ran.length === 0 ? [] : {
      before_the_fix: redRuns, required: log.change_readiness?.required_verification, after_the_fix: evidence, new_check_scripts: ran.length > 0 ? ran : undefined,
    },
  };
}

function prompt(kind, logFile, wanted) {
  if (!['investigator', 'fix-challenger', 'verifier'].includes(kind)) refuse('PROMPT_UNKNOWN', `there is no prompt ${JSON.stringify(kind)}; use investigator, fix-challenger or verifier`);
  const log = readObject(logFile, 'LOG_INVALID');
  const selected = list(log.authorized_scope?.finding_ids);
  const known = [...selected, ...list(log.fix_plans).map((plan) => plan?.finding_id)];
  const unknown = wanted.filter((id) => !known.includes(id));
  if (unknown.length > 0) refuse('FINDING_NOT_FOUND', `${unknown.join(', ')} has no entry in fix_plans; the run has ${known.join(', ')}`);
  const values = promptValues(log, wanted.length > 0 ? wanted : selected);

  // The prompt is the fenced block of its template, from the first bare fence to the last.
  const lines = readFileSync(path.join(ROOT, `skills/aivv-fix/references/${kind}-prompt-template.md`), 'utf8').split(/\r?\n/);
  const sections = lines.slice(lines.indexOf('```') + 1, lines.lastIndexOf('```')).join('\n').split(/\n(?=## )/);
  const nonce = newNonce();
  return sections.map((section) => {
    let empty = false;
    const filled = section.replace(/\{([a-z_]+)\}/g, (_, name) => {
      if (name === 'aivv_root') return ROOT;
      if (!Object.hasOwn(values, name)) throw new Error(`the ${kind} template asks for {${name}}, which has no value`);
      const value = values[name];
      empty ||= value === undefined || value.length === 0;
      return empty ? '' : wrapUntrusted(nonce, name.toUpperCase(), typeof value === 'string' ? value : JSON.stringify(value, null, 2));
    });
    return empty ? null : filled;
  }).filter((section) => section !== null).join('\n');
}

function main([command, ...args]) {
  if (command === '--help' || command === '-h') {
    process.stdout.write(USAGE);
    return 0;
  }
  const accepted = { start: args.length === 3, fill: args.length === 2, prompt: args.length >= 2 };
  if (!accepted[command]) {
    process.stderr.write(USAGE);
    return 2;
  }
  try {
    const out = command === 'prompt' ? prompt(args[0], args[1], args.slice(2)) : `${JSON.stringify({ start, fill }[command](...args), null, 2)}\n`;
    process.stdout.write(out);
    return 0;
  } catch (error) {
    // Every failure is one line: what went wrong, and what to do about it where that is known.
    const reason = error instanceof Refusal ? error.reason : /^STORAGE_/.test(error?.code) ? error.code : 'UNEXPECTED';
    process.stderr.write(`${JSON.stringify({ status: 'error', reason, detail: String(error?.message ?? error) })}\n`);
    return 1;
  }
}

// exitCode, not process.exit(): a large prompt must finish flushing to a pipe.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
