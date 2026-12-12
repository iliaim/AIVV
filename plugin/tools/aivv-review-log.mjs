#!/usr/bin/env node

// Builds a schema-v2 /aivv review log from compact orchestrator inputs and validates it
// against pre-write-validator.mjs (validateReviewLogNewWrite with bound scope confirmation).

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { incidentTimestamp } from './incident-state.mjs';
import { renderBoundReviewMethodDisplay, validateReviewLogNewWrite } from './pre-write-validator.mjs';

const USAGE = [
  'Usage: node aivv-review-log.mjs <request.json | ->',
  '  Builds and validates a schema-v2 review-<id>.json record.',
  '  Auto-fills id, timestamps, proposal_id, resolved_method.display,',
  '  trust_summary defaults, review_prompt_profile defaults, finding ref/fingerprint.',
  '  Prints one JSON object (the validated review log) or {status:"error", reason, detail}.',
].join('\n');

class Refusal extends Error {
  constructor(reason, detail) {
    super(detail);
    this.reason = reason;
  }
}

export function reportError(error) {
  return {
    status: 'error',
    reason: error instanceof Refusal ? error.reason : 'unexpected-error',
    detail: String(error?.message ?? error),
  };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function reviewFindingFingerprint(finding, targetProject) {
  const file = finding.file?.replaceAll('\\', '/');
  const scope = finding.scope_ref;
  let location = `${scope?.kind?.trim() ?? 'session'}:${scope?.ref?.trim() ?? 'session'}`;
  if (file) {
    const filePath = path.win32.isAbsolute(file) && !file.startsWith('/') ? path.win32 : path.posix;
    location = filePath.isAbsolute(file) && targetProject
      ? filePath.relative(targetProject.replaceAll('\\', '/'), file)
      : file;
    location = location.replaceAll('\\', '/').replace(/^\.\//, '');
  }
  const description = String(finding.description || finding.summary || '').toLowerCase().replace(/\r\n|[\r\n]/g, ' ');
  const bytes = Buffer.from(`${location}:${description}\n`);
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

function normalizeFinding(finding, index, targetProject) {
  if (!isObject(finding)) throw new Refusal('review-log-finding-object-invalid', `findings[${index}] must be an object`);
  const ref = finding.ref || `F${String(index + 1).padStart(3, '0')}`;
  const fingerprint = finding.fingerprint || reviewFindingFingerprint(finding, targetProject);
  return {
    ...finding,
    id: finding.id || ref,
    ref,
    quality_profile: finding.quality_profile || 'modern',
    fingerprint,
  };
}

export function buildReviewLog(request, now = new Date()) {
  if (!isObject(request)) throw new Refusal('request-invalid', 'request must be a JSON object');
  const nowIso = now.toISOString();
  const id = request.id ?? request.invocation_id ?? `${incidentTimestamp(now)}-${randomBytes(2).toString('hex')}`;
  const status = request.status ?? 'completed';
  const lenses = Array.isArray(request.lens) ? request.lens : [request.lens ?? 'general'];
  const reviewerCount = request.reviewers ?? (Array.isArray(request.reviewer_roster) ? request.reviewer_roster.length : 1);
  const reviewMode = request.review_mode ?? (reviewerCount > 1 ? 'cold_multi_review' : 'cold_single_review');
  const findings = Array.isArray(request.findings) ? request.findings.map((finding, index) => normalizeFinding(finding, index, request.target_project)) : [];

  const roster = Array.isArray(request.reviewer_roster) ? request.reviewer_roster : undefined;
  const rawScope = isObject(request.review_scope) ? { ...request.review_scope } : undefined;
  if (rawScope) {
    if (typeof rawScope.excluded_or_dropped_scope === 'string') {
      rawScope.excluded_or_dropped_scope = rawScope.excluded_or_dropped_scope ? [rawScope.excluded_or_dropped_scope] : [];
    }
    if (isObject(rawScope.scope_confirmation)) {
      const sc = { ...rawScope.scope_confirmation };
      const rev = sc.proposal_revision ?? 1;
      sc.invocation_id = id;
      sc.proposal_revision = rev;
      sc.proposal_id = `${id}:scope:${rev}`;
      sc.confirmed_scope = sc.confirmed_scope ?? rawScope.final_scope;
      if (isObject(sc.resolved_method)) {
        const m = { ...sc.resolved_method };
        m.review_mode = m.review_mode ?? reviewMode;
        m.reviewer_count = m.reviewer_count ?? reviewerCount;
        const uniqueLenses = [...new Set(lenses)];
        m.lenses = m.lenses ?? uniqueLenses;
        m.thoroughness = m.thoroughness ?? 'balanced';
        m.direction_enabled = m.direction_enabled ?? false;
        m.severity_model = m.severity_model ?? 'legacy_4pass';
        m.replication_count = m.replication_count ?? Math.max(1, Math.floor(reviewerCount / Math.max(1, uniqueLenses.length)));
        if (!Array.isArray(m.reviewers) && roster) {
          m.reviewers = roster.map((r) => ({
            label: r.label,
            lens: r.lens,
            dispatch_path: r.dispatch_path,
            provider: r.provider ?? null,
            model: r.model ?? null,
            reasoning: r.reasoning ?? null,
          }));
        }
        m.display = renderBoundReviewMethodDisplay(m);
        sc.resolved_method = m;
      }
      rawScope.scope_confirmation = sc;
    }
  }

  const defaultAgreement = findings.length === 0 ? 'clean' : (reviewerCount === 1 ? 'single' : 'unique_findings');
  const labels = roster ? roster.map((r) => r.label) : Array.from({ length: reviewerCount }, (_, i) => `reviewer-${i + 1}`);
  const trustSummary = isObject(request.trust_summary)
    ? request.trust_summary
    : {
        review_mode: reviewMode,
        reviewers: { count: reviewerCount, labels },
        lenses: { applied: [...new Set(lenses)], detected: [] },
        high_risk_not_applied: [],
        agreement: defaultAgreement,
        capability_degradations: request.capability_degradations ?? [],
        filtering: { hidden_count: 0, forced_show_count: 0 },
        evidence_posture: ['session-activity'],
      };

  const checkpoint = isObject(request.decision_checkpoint)
    ? { ...request.decision_checkpoint }
    : {
        required: false,
        reason_codes: [],
        interactive: false,
        selected_finding_refs: [],
        recorded_at: nowIso,
      };
  if (!checkpoint.required && checkpoint.outcome == null) delete checkpoint.outcome;

  const promptProfile = (isObject(request.review_prompt_profile) || rawScope?.scope_confirmation)
    ? {
        prompt_name: 'reviewer-prompt-template',
        lens: request.lens ?? 'general',
        thoroughness: rawScope?.scope_confirmation?.resolved_method?.thoroughness ?? 'balanced',
        direction_enabled: rawScope?.scope_confirmation?.resolved_method?.direction_enabled ?? false,
        severity_model: rawScope?.scope_confirmation?.resolved_method?.severity_model ?? 'legacy_4pass',
        reviewer_count: reviewerCount,
        full_prompt_available: false,
        redaction_summary: { redacted_values: 0, blocked_paths: [], warnings: [] },
        ...(isObject(request.review_prompt_profile) ? request.review_prompt_profile : {}),
      }
    : undefined;

  const provenance = Object.fromEntries([
    'storage_context', 'workspace_sha_start', 'workspace_sha_end',
    'predecessor_review_id', 'predecessor_detection_method',
  ].filter(field => request[field] !== undefined).map(field => [field, request[field]]));
  const log = {
    schema_version: 2,
    id,
    command: 'aivv',
    status,
    invoked_at: request.invoked_at ?? nowIso,
    completed_at: request.completed_at ?? nowIso,
    target_project: request.target_project,
    lens: request.lens ?? 'general',
    reviewers: reviewerCount,
    review_mode: reviewMode,
    capability_degradations: request.capability_degradations ?? [],
    trust_summary: trustSummary,
    decision_checkpoint: checkpoint,
    ...(request.assurance_plan !== undefined ? { assurance_plan: request.assurance_plan } : {}),
    ...(rawScope !== undefined ? { review_scope: rawScope } : {}),
    ...(request.plan_review !== undefined ? { plan_review: request.plan_review } : {}),
    ...(promptProfile !== undefined ? { review_prompt_profile: promptProfile } : {}),
    ...(request.reviewer_evidence_packet !== undefined ? { reviewer_evidence_packet: request.reviewer_evidence_packet } : {}),
    ...(roster !== undefined ? { reviewer_roster: roster } : {}),
    ...(request.lens_detection !== undefined ? { lens_detection: request.lens_detection } : {}),
    ...(request.severity_calibration !== undefined ? { severity_calibration: request.severity_calibration } : {}),
    ...provenance,
    findings,
    warnings: request.warnings ?? [],
  };

  const verdict = validateReviewLogNewWrite(log, { requireBoundScopeConfirmation: true });
  if (verdict.status !== 'pass') {
    throw new Refusal(verdict.reason, `review log failed pre-write validation: ${verdict.reason}`);
  }
  return log;
}

function main(argv) {
  if (argv.length !== 1 || argv[0] === '--help' || argv[0] === '-h') {
    (argv[0] === '--help' || argv[0] === '-h' ? process.stdout : process.stderr).write(USAGE + '\n');
    return argv.length === 1 ? 0 : 2;
  }
  try {
    let text;
    try {
      text = readFileSync(argv[0] === '-' ? 0 : argv[0], 'utf8');
    } catch (error) {
      throw new Refusal('request-unreadable', `cannot read ${argv[0]}: ${error.message}`);
    }
    let request;
    try {
      request = JSON.parse(text);
    } catch (error) {
      throw new Refusal('request-json-invalid', error.message);
    }
    process.stdout.write(JSON.stringify(buildReviewLog(request), null, 2) + '\n');
    return 0;
  } catch (error) {
    process.stdout.write(JSON.stringify(reportError(error)) + '\n');
    return 1;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
