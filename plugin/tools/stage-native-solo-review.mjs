// Project an explicit native solo sidecar into a candidate, never into durable state.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { validateReviewLogNewWrite } from './pre-write-validator.mjs';

function stage(header, sidecar) {
  const method = header.review_scope?.scope_confirmation?.resolved_method;
  if (method?.review_mode !== 'cold_single_review' || method.reviewer_count !== 1 ||
      method.reviewers?.length !== 1 || method.lenses?.length !== 1 || header.status !== 'completed') {
    throw new Error('expected a completed review with the announced native solo method');
  }
  if (!Array.isArray(sidecar)) throw new Error('expected an explicit findings array');
  const [reviewer] = method.reviewers;
  const [lens] = method.lenses;
  const refs = new Set();
  const findings = sidecar.map(row => {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string' ||
        !/^F[0-9]{3,}$/.test(row.id) || refs.has(row.id)) throw new Error('finding ID invalid or duplicated');
    refs.add(row.id);
    if (typeof row.summary !== 'string' || !row.summary.trim() || /[\r\n]/.test(row.summary)) {
      throw new Error(`${row.id}: expected a one-line summary`);
    }
    const { id, summary, file, line, scope_ref, ...fields } = row;
    if (file !== undefined && (scope_ref !== undefined || typeof file !== 'string')) {
      throw new Error(`${id}: expected one file or scope location`);
    }
    if (file === undefined && (line !== undefined || typeof scope_ref?.kind !== 'string' ||
        typeof scope_ref?.ref !== 'string')) throw new Error(`${id}: expected a scope location`);
    const normalized = file?.replaceAll('\\', '/');
    const relative = normalized === undefined ? undefined : (
      path.isAbsolute(normalized) ? path.relative(header.target_project, normalized) : normalized
    ).replaceAll('\\', '/').replace(/^\.\//, '');
    if (relative !== undefined && (!relative || relative === '.' || relative.split('/').includes('..') ||
        path.win32.isAbsolute(relative))) throw new Error(`${id}: expected a file inside the bound target`);
    const location = relative ?? `${scope_ref.kind.trim()}:${scope_ref.ref.trim()}`;
    // Git SHA-1 blob framing, with the contract's final LF; no Git subprocess
    // required in a native sandbox where the Git shim may be unavailable.
    const bytes = Buffer.from(`${location}:${summary.toLowerCase()}\n`);
    const fingerprint = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    const finding = { ref: id, description: summary, fingerprint, agreement: 'solo',
      ...(relative === undefined ? { scope_ref } : { file: relative, ...(line === undefined ? {} : { line }) }) };
    for (const field of ['severity', 'category', 'confidence', 'quality_profile', 'evidence', 'impact',
      'severity_rationale', 'recommended_next_step', 'verification_path', 'proportional_remediation',
      'impact_tier', 'likelihood', 'value', 'effort', 'grounded_by', 'runtime_evidence_refs']) {
      if (Object.hasOwn(fields, field)) finding[field] = fields[field];
    }
    return finding;
  });
  const candidate = { ...header, schema_version: 2, command: 'aivv', lens, reviewers: 1,
    review_mode: method.review_mode, findings,
    reviewer_roster: [{ ...header.reviewer_roster?.[0], ...reviewer, finding_refs: [...refs] }],
    review_prompt_profile: { ...header.review_prompt_profile, lens, reviewer_count: 1,
      thoroughness: method.thoroughness, direction_enabled: method.direction_enabled,
      severity_model: method.severity_model },
  };
  const verdict = validateReviewLogNewWrite(candidate, { requireBoundScopeConfirmation: true });
  if (verdict.status === 'halt') throw new Error(verdict.reason);
  return candidate;
}

try {
  const [header, sidecar, output, ...extra] = process.argv.slice(2);
  if (!header || !sidecar || !output || extra.length) {
    throw new Error('usage: stage-native-solo-review.mjs HEADER_JSON FINDINGS_ARRAY_JSON CANDIDATE_JSON');
  }
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const candidate = stage(read(header), read(sidecar));
  fs.writeFileSync(output, `${JSON.stringify(candidate, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
} catch (error) {
  console.error(`Native solo review not staged: ${error.message}`);
  process.exitCode = 1;
}
