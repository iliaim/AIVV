#!/usr/bin/env node

// Builds a schema-v2 /aivv review log from compact orchestrator inputs and validates it
// against pre-write-validator.mjs (validateReviewLogNewWrite with bound scope confirmation).

import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { incidentTimestamp } from './incident-state.mjs';
import { validateReviewLogNewWrite } from './pre-write-validator.mjs';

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

function sha1Hex(text) {
  return createHash('sha1').update(text).digest('hex');
}

function renderMethodDisplay(method) {
  const reviewers = (method.reviewers || []).map((r) => {
    const provider = r.provider ?? 'unreported';
    const model = r.model === 'inherited' ? 'inherited/unreported' : (r.model ?? 'unreported');
    const reasoning = r.reasoning ?? 'unreported';
    return `${r.label}/${r.lens} via ${r.dispatch_path} provider=${provider} model=${model} reasoning=${reasoning}`;
  });
  const count = method.reviewer_count;
  const rep = method.replication_count;
  return `${count} ${count === 1 ? 'reviewer' : 'reviewers'}; mode ${method.review_mode}; ` +
    `lenses ${(method.lenses || []).join(', ')}; ${method.thoroughness} depth; ` +
    `${rep} ${rep === 1 ? 'reviewer' : 'reviewers'} per lens; ` +
    `direction ${method.direction_enabled ? 'on' : 'off'}; severity model ${method.severity_model}; ` +
    reviewers.join('; ');
}

function normalizeFinding(finding, index) {
  if (!isObject(finding)) throw new Refusal('review-log-finding-object-invalid', `findings[${index}] must be an object`);
  const ref = finding.ref || `F${String(index + 1).padStart(3, '0')}`;
  const summaryText = String(finding.description || finding.summary || '').toLowerCase();
  let fingerprint = finding.fingerprint;
  if (!fingerprint) {
    const loc = finding.file
      ? String(finding.file).replace(/\\/g, '/')
      : `${finding.scope_ref?.kind ?? 'session'}:${finding.scope_ref?.ref ?? 'session'}`;
    fingerprint = sha1Hex(`${loc}:${summaryText}`);
  }
  return {
    id: finding.id ?? ref,
    ref,
    quality_profile: 'modern',
    fingerprint,
    ...finding,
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
  const findings = Array.isArray(request.findings) ? request.findings.map(normalizeFinding) : [];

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
        m.lenses = m.lenses ?? lenses;
        m.thoroughness = m.thoroughness ?? 'balanced';
        m.direction_enabled = m.direction_enabled ?? false;
        m.severity_model = m.severity_model ?? 'legacy_4pass';
        m.replication_count = m.replication_count ?? reviewerCount;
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
        m.display = renderMethodDisplay(m);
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
  if (!checkpoint.required && checkpoint.outcome === undefined) delete checkpoint.outcome;

  const promptProfile = isObject(request.review_prompt_profile)
    ? {
        prompt_name: 'reviewer-prompt-template',
        lens: request.lens ?? 'general',
        thoroughness: rawScope?.scope_confirmation?.resolved_method?.thoroughness ?? 'balanced',
        direction_enabled: rawScope?.scope_confirmation?.resolved_method?.direction_enabled ?? false,
        severity_model: rawScope?.scope_confirmation?.resolved_method?.severity_model ?? 'legacy_4pass',
        reviewer_count: reviewerCount,
        full_prompt_available: false,
        redaction_summary: { redacted_values: 0, blocked_paths: [], warnings: [] },
        ...request.review_prompt_profile,
      }
    : undefined;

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
