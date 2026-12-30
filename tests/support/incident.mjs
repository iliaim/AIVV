// The record of an incident as it is right after it was detected: a viewer run that failed, with a secret in its output.
const at = '2026-11-18T00:00:00Z';
const pending = { status: 'pending', evidence_links: [], accepted_by: null, accepted_at: null, rationale: null };

export const incident = (changes = {}) => structuredClone({
  schema_version: 1, id: 'INC-2026-11-18T00-00-00-viewer', type: 'runtime-tooling', status: 'detected', severity: 'medium',
  summary: 'The HTML report was not written.', detected_at: at, last_seen_at: at, resolved_at: null,
  trigger: 'viewer-render-error', command: '/aivv-view', exit_code: 5, occurrence_count: 1, recurrence_key: 'viewer-render', sensitive: true,
  impact: { user_visible: true, summary: 'The report is missing.' },
  timeline: [{
    ts: at, kind: 'transition', summary: 'The viewer ended with code 5.', from_status: null, to_status: 'detected',
    transitioned_at: at, transitioned_by: 'agent', transition_source: 'auto',
  }],
  evidence: [{
    id: 'EVID-stderr', kind: 'stderr', source_ref: '/aivv-view', redacted_excerpt: 'renderer failed: GITHUB_TOKEN=[REDACTED:assigned-secret]\n',
    sha256: `sha256:${'0'.repeat(64)}`, redactions_applied: ['assigned-secret'], publishable: false, local_only: true, captured_at: at,
  }],
  lifecycle_evidence_refs: ['EVID-stderr'],
  rca_status: 'draft',
  root_cause_analysis: {
    problem_specification: null, surface_symptom: 'The viewer ended with an error.', why_1: null, why_2: null, why_3: null, why_4: null, why_5: null,
    root_cause: null, root_cause_category: null, confidence: 'low', verification_method: 'unable-to-verify', verification_evidence: null,
    confidence_gap: 'Nobody has looked at the input yet.', confidence_gap_shape: 'code-shaped',
  },
  incident_context: { detection_failure: null, contributing_factors: [] }, prevention_plan: null, source_fix_ref: null,
  closure_profile: 'review-required', closure_gates: { rca_reviewed: pending, impact_mitigated: pending, prevention_defined: pending },
  links: [], ...changes,
});
