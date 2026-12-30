// What a person sees when they open saved reviews. One store holds most cases, and one run of
// `--browser` renders them all.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { incident } from './support/incident.mjs';
import { skipWithout } from './support/skip-without.mjs';
import { oneTimeStore, skipOneTimeStore } from './support/store-from.mjs';

const runtime = fileURLToPath(new URL('../plugin', import.meta.url));
const viewer = path.join(runtime, 'skills/aivv-view/scripts/view.sh');
const skip = process.platform === 'win32' ? 'requires POSIX Bash' : skipWithout('bash', 'jq');

const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'aivv-view-report-')));
after(() => rmSync(root, { recursive: true, force: true }));
const store = path.join(root, 'store');

const save = (directory, name, value) => {
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, name), typeof value === 'string' ? value : JSON.stringify(value));
};
const saveReview = (review, directory = store) => save(directory, `review-${review.id}.json`, {
  status: 'completed', lens: 'code', reviewers: 1, review_mode: 'cold_single_review', findings: [], warnings: [], ...review,
});
const saveFix = (fix, directory = store) => save(directory, `fix-${fix.id}.json`, { status: 'completed', ...fix });

const environment = {
  PATH: process.env.PATH, HOME: root, TMPDIR: root, TZ: 'America/New_York', AIVV_HEADLESS: '1',
  XDG_STATE_HOME: path.join(root, 'xdg'), XDG_CACHE_HOME: path.join(root, 'cache'),
};
function bash(script, args, extra = { AIVV_ROOT: runtime }, cwd = root) {
  const result = spawnSync('bash', [script, ...args], { cwd, encoding: 'utf8', timeout: 60_000, env: { ...environment, ...extra } });
  assert.ifError(result.error);
  return result;
}
function view(args, extra) {
  const result = bash(viewer, args, extra);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}
const envelope = (id, directory = store) => JSON.parse(view([id, '--json', '--state-dir', directory]));

// The text of a page, without its style and script.
const textOf = (html) => html.replace(/<(style|script)>[\s\S]*?<\/\1>|<[^>]+>/g, ' ')
  .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
  .replace(/\s+/g, ' ');
// These texts in the order in which the page has them, without the missing ones.
const found = (page, texts) => texts.filter((text) => page.includes(text)).sort((a, b) => page.indexOf(a) - page.indexOf(b));

const CLEAN = '2026-01-01T09-00-00-aaaa';
saveReview({ id: CLEAN, invoked_at: '2026-01-01T09:00:00.000Z' });

const FAILED = '2026-01-02T09-00-00-bbbb';
saveReview({
  id: FAILED,
  invoked_at: '2026-01-02T09:00:00.000Z',
  status: 'failed',
  reviewer_roster: [{ label: 'r1', display_name: 'Reviewer 1', status: 'failed', status_reason: 'Timed out.' }],
});

const UNREADABLE = '2026-01-03T09-00-00-cccc';
save(store, `review-${UNREADABLE}.json`, '{"id": "2026-01-03T09-00-00-cccc", "finding');

// Two fix sessions. The first needed two attempts at F001 and settled F001 to F003. The
// second fixed F004, asked the user about F006 and says nothing about the others.
const FIXED = '2026-01-04T09-00-00-dddd';
const saveFixed = (directory) => {
  saveReview({
    id: FIXED,
    invoked_at: '2026-01-04T09:00:00.000Z',
    fix_invocation_id: '2026-01-04T11-00-00-0002',
    findings: ['F001', 'F002', 'F003', 'F004', 'F005', 'F006'].map((id) => ({ id, severity: 'MAJOR', file: 'src/a.js', summary: `Problem ${id}.` })),
  }, directory);
  saveFix({
    id: '2026-01-04T10-00-00-0001',
    source_review_id: FIXED,
    invoked_at: '2026-01-04T10:00:00.000Z',
    findings_addressed: ['F001', 'F001-cls1', 'F002', 'F003-sib1'],
    findings_deferred: ['F002'],
    changes_summary: [
      { finding_id: 'F001', file: 'src/a.js', change: 'Escaped the value by hand.', fix_outcome: 'regression-introduced' },
      { finding_id: 'F001', file: 'src/a.js', change: 'Bound the value.', fix_outcome: 'resolved' },
      { finding_id: 'F001', file: 'src/db.js', change: 'Added a query helper.', fix_outcome: 'resolved' },
      { finding_id: 'F001-cls1', file: 'src/b.js', change: 'Bound the same value here.', fix_outcome: 'abandoned' },
      { finding_id: 'F002', file: 'src/c.js', change: 'Hashed the password.', fix_outcome: 'resolved' },
      { finding_id: 'F003-sib1', file: 'src/d.js', change: 'Same change in a sibling.', fix_outcome: 'resolved' },
    ],
    verification_cycles: [
      { finding_id: 'F001', status: 'needs_rework', verifier: 'v', evidence: 'The count query was still open.' },
      { finding_id: 'F001', status: 'verified_resolved', verifier: 'v', evidence: 'All 14 cases return no rows.' },
    ],
    final_dispositions: [
      { finding_id: 'F001', disposition: 'closed' },
      { finding_id: 'F001-cls1', disposition: 'needs_rework' },
      { finding_id: 'F002', disposition: 'closed_with_residual_risk', residual_risk: 'Old hashes stay until the next login.' },
      { finding_id: 'F003', disposition: 'deferred', rationale: 'Needs a shared store.' },
      { finding_id: 'F003-sib1', disposition: 'closed' },
    ],
  }, directory);
  saveFix({
    id: '2026-01-04T11-00-00-0002',
    source_review_id: FIXED,
    invoked_at: '2026-01-04T11:00:00.000Z',
    findings_addressed: ['F004'],
    findings_deferred: ['F006'],
    changes_summary: [{ finding_id: 'F004', file: 'src/e.js', change: 'Return a plain 400.' }],
    objective_evidence: [{ id: 'e1', finding_id: 'F004', kind: 'test-output', ref: 'npm test', outcome: 'pass', summary: '14 of 14 pass.' }],
  }, directory);
};
saveFixed(store);

// Two reviewers, one finding with a saved decision and one without, at night in New York.
const OPEN = '2026-07-05T03-30-00-eeee';
saveReview({
  id: OPEN,
  invoked_at: '2026-07-05T03:30:00.000Z',
  completed_at: '2026-07-05T03:36:10.000Z',
  reviewers: 2,
  review_mode: 'cold_multi_review',
  reviewer_roster: ['Reviewer 1', 'Reviewer 2'].map((display_name) => ({ label: display_name, display_name, status: 'completed', finding_refs: ['F001'] })),
  findings: [
    { id: 'F002', severity: 'POLISH', summary: 'The readme can name the test command.' },
    {
      id: 'F001', severity: 'CRITICAL', category: 'code-bug', confidence: 'HIGH', file: 'src/search.js', line: 12, agreement: 'unanimous',
      summary: 'Search builds SQL from user text.',
      impact: 'Anyone can read every row.',
      severity_rationale: 'Reachable without a login.',
      evidence: [{ kind: 'internal-repo', ref: 'src/search.js:12', excerpt: 'db.query(prefix + q)' }],
      suggested_action: 'Bind the value.',
      verification_path: 'Send a quote and expect no rows.',
    },
  ],
});
save(store, `decisions-${OPEN}.json`, {
  schema_version: 1, review_id: OPEN, decisions: [{ finding_id: 'F001', decision: 'defer', notes: 'After the release.' }],
});

// Older records hold plain text where newer ones hold objects.
const OLD = '2026-01-06T09-00-00-ffff';
saveReview({
  id: OLD,
  invoked_at: '2026-01-06T09:00:00.000Z',
  review_scope: { evidence_sources: ['The diff of main.'] },
  findings: ['No id and no fields.', { id: 'F001', severity: 'HIGH', summary: 'Old finding.', evidence: 'Line 3 of a.js.', grounded_by: ['RFC 9110'], devils_advocate_signals: ['Could be on purpose.'] }],
});

// Text from a reviewed project can try to act on the reader's browser or terminal.
const HOSTILE = '2026-01-07T09-00-00-9999';
saveReview({
  id: HOSTILE,
  invoked_at: '2026-01-07T09:00:00.000Z',
  findings: [{
    id: 'F001"><script>alert(1)</script>', severity: 'MINOR', file: 'a.js', summary: '</script><script>alert(2)</script>\u001b[2J\u009b31mred', impact: '<img src=x onerror=alert(3)>',
    evidence: [{ kind: 'websearch', ref: 'javascript:alert(4)' }, { kind: 'websearch', ref: 'https://example.com/?a="b"' }],
  }],
});

// Every field has a type that the viewer does not expect.
const ODD = '2026-01-08T09-00-00-8888';
saveReview({
  id: ODD,
  invoked_at: 7, completed_at: [], lens: [{ a: 1 }, 'code'], reviewers: {}, review_mode: [], warnings: 'text',
  trust_summary: { evidence_posture: { a: 1 }, high_risk_not_applied: 'text', filtering: [] },
  provider_trust: { warnings: 3, redactions: true, blocked_paths: 'text' }, review_scope: [], plan_review: 'text',
  review_prompt_profile: { redaction_summary: 'text' }, reviewer_evidence_packet: 4, reviewer_roster: [{ finding_refs: 'F001', lens: {} }, 'text'],
  capability_degradations: { a: 1 },
  findings: [{ id: 1, severity: {}, summary: ['Odd finding.'], file: {}, line: [], line_anchor: {}, evidence: [[]], fingerprint: 5, agreement: {}, confidence: 0.8, proportional_remediation: 'text', fix_status: {}, value: [], reviewer_attribution: {} }],
});

test('jq reads each file of the viewer after the files that include it', () => {
  const scripts = path.dirname(viewer);
  const included = (text, pattern) => [...text.matchAll(pattern)].map(([, name]) => name);
  let programs = 0;
  for (const script of readdirSync(scripts).filter((name) => name.endsWith('.sh'))) {
    for (const [program] of readFileSync(path.join(scripts, script), 'utf8').matchAll(/(?:include "\w+";\s*)+/g)) {
      const order = included(program, /include "(\w+)";/g);
      programs += 1;
      for (const name of order) for (const needed of included(readFileSync(path.join(scripts, `${name}.jq`), 'utf8'), /^include "(\w+)";/gm)) {
        assert.ok(order.indexOf(needed) > order.indexOf(name), `${script}: put include "${needed}" after include "${name}", or jq 1.8.2 crashes: ${program}`);
      }
    }
  }
  assert.ok(programs > 5, `found only ${programs} programs`);
});

describe('saved reviews', { skip }, () => {
  const site = path.join(root, 'site');
  const page = (name) => readFileSync(path.join(site, name), 'utf8');
  const report = (id) => page(`reviews/review-${id}.html`);
  before(() => view(['--browser', '-o', path.join(site, 'index.html'), '--state-dir', store]));

  test('a long fix history does not stop a review from opening', () => {
    const many = path.join(root, 'many');
    saveReview({ id: 'one', findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Example.' }] }, many);
    for (let index = 1; index <= 60; index += 1) {
      saveFix({
        id: `2026-01-01T09-00-00-${String(index).padStart(4, '0')}`,
        source_review_id: `other-${index}`,
        changes_summary: [{ finding_id: 'F001', file: 'a.js', change: 'x'.repeat(3000) }],
      }, many);
    }
    assert.equal(envelope('one', many).findings[0].summary, 'Example.');
  });

  test('each finding keeps the result of the last session that worked on it', () => {
    const resolution = Object.fromEntries(envelope(FIXED).findings.map((finding) => [finding.id, finding.resolution]));
    assert.deepEqual(
      Object.entries(resolution).map(([id, { addressed, fix_invocation_id, final_disposition }]) => [id, addressed, fix_invocation_id, final_disposition?.disposition ?? null]),
      [
        ['F001', true, '2026-01-04T10-00-00-0001', 'closed'],
        ['F002', true, '2026-01-04T10-00-00-0001', 'closed_with_residual_risk'],
        ['F003', false, '2026-01-04T10-00-00-0001', 'deferred'],
        ['F004', true, '2026-01-04T11-00-00-0002', null],
        ['F005', false, '2026-01-04T11-00-00-0002', null],
        ['F006', false, '2026-01-04T11-00-00-0002', 'deferred'],
      ],
    );
  });

  test('a finding shows the attempt that counted, without its siblings\' results', () => {
    const [first] = envelope(FIXED).findings;
    assert.equal(first.resolution.fix_outcome, 'resolved');
    assert.equal(first.verification_cycle.evidence, 'All 14 cases return no rows.');
    assert.deepEqual(first.resolution.changes, [
      { file: 'src/a.js', change: 'Bound the value.' },
      { file: 'src/db.js', change: 'Added a query helper.' },
    ]);
    assert.deepEqual(first.files_modified, ['src/a.js', 'src/db.js']);
    assert.deepEqual(
      first.sub_findings.map(({ id, resolution }) => [id, resolution.changes[0].file, resolution.final_disposition.disposition]),
      [['F001-cls1', 'src/b.js', 'needs_rework']],
    );
  });

  test('a report shows the outcome of each fix and the risk that remains', () => {
    const html = report(FIXED);
    assert.deepEqual([...html.matchAll(/class="chip status-\w+">([^<]+)</g)].map(([, state]) => state), [
      'Verified resolved', 'Open elsewhere', 'Resolved, some risk remains', 'Deferred', 'Addressed, not verified', 'Open', 'Deferred',
    ]);
    assert.ok(textOf(html).includes('Remaining risk : Old hashes stay until the next login.'));
    assert.ok(textOf(html).includes('Check of the fix Pass : npm test : 14 of 14 pass.'));
    assert.ok(!html.includes('Escaped the value by hand.'));
  });

  test('a finding looks no better than its records prove', () => {
    const cases = [
      // What the fix log recorded last, the state it proves, and what people see.
      ['disposition', 'closed', 'verified_resolved', 'Verified resolved'],
      ['disposition', 'closed_with_residual_risk', 'verified_resolved', 'Resolved, some risk remains'],
      ['disposition', 'accepted_risk', 'wont_fix', 'Risk accepted'],
      ['disposition', 'false_positive', 'wont_fix', 'Not a real problem'],
      ['disposition', 'deferred', 'deferred', 'Deferred'],
      ['disposition', 'needs_evidence', 'addressed_unverified', 'Addressed, proof missing'],
      ['disposition', 'needs_rework', 'open', 'Open, the fix needs rework'],
      ['disposition', 'reopened', 'open', 'Reopened'],
      ['fix_outcome', 'resolved', 'verified_resolved', 'Verified resolved'],
      ['fix_outcome', 'verifier-pass-with-residual-warning', 'verified_resolved', 'Resolved, some risk remains'],
      ['fix_outcome', 'regression-introduced', 'open', 'Open, the fix broke something'],
      ['fix_outcome', 'escalated', 'open', 'Open, needs a decision'],
      ['fix_outcome', 'abandoned', 'open', 'Open, the fix was given up'],
      ['status', 'verified_resolved', 'verified_resolved', 'Verified resolved'],
      ['status', 'verified_unresolved', 'open', 'Open'],
      ['status', 'needs_rework', 'open', 'Open'],
      ['status', 'something new', 'addressed_unverified', 'Addressed, not verified'],
    ].map((entry, index) => [`F${String(index + 1).padStart(3, '0')}`, ...entry]);
    const recorded = (field) => cases.filter(([, name]) => name === field).map(([finding_id, , value]) => ({ finding_id, [field]: value }));
    const states = path.join(root, 'states');
    saveReview({ id: 'states', findings: cases.map(([id]) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, states);
    saveFix({
      id: 'fix', source_review_id: 'states', findings_addressed: cases.map(([id]) => id),
      final_dispositions: recorded('disposition'), changes_summary: recorded('fix_outcome'), verification_cycles: recorded('status'),
    }, states);
    assert.deepEqual(
      [...view(['states', '--html', '--state-dir', states]).matchAll(/>(F\d+)<\/span>\s*<span class="chip status-(\w+)">([^<]+)</g)].map((match) => match.slice(1)),
      cases.map(([id, , , state, shown]) => [id, state, shown]),
    );
  });

  test('a finding that nothing was changed for is not called addressed', () => {
    const untouched = path.join(root, 'untouched');
    saveReview({ id: 'untouched', findings: ['F001', 'F002'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, untouched);
    saveFix({
      id: 'fix', source_review_id: 'untouched', findings_addressed: ['F001'],
      final_dispositions: ['F001', 'F002', 'F002-cls1'].map((finding_id) => ({ finding_id, disposition: 'needs_evidence', rationale: 'The test does not show it.' })),
    }, untouched);
    assert.deepEqual(view(['untouched', '--summary', '--state-dir', untouched]).match(/^MAJOR F.*$|F002-cls1.*/gm), [
      'MAJOR F001 · Addressed, proof missing', 'MAJOR F002 · Open, proof missing', 'F002-cls1: Open, proof missing',
    ]);
    const states = [...view(['untouched', '--html', '--state-dir', untouched]).matchAll(/data-resolution="(\w+)" data-finding-id="(F\d+)"/g)].map(([, state, id]) => [id, state]);
    assert.deepEqual(states, [['F001', 'addressed_unverified'], ['F002', 'open']]);
  });

  test('a reason stays with a finding that was deferred or left as it is', () => {
    const reasons = path.join(root, 'reasons');
    saveReview({ id: 'reasons', findings: ['F001', 'F002', 'F003', 'F004'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, reasons);
    saveFix({
      id: 'fix', source_review_id: 'reasons',
      findings_deferred: [{ finding_id: 'F001', reason: 'Needs a shared store.' }],
      findings_wont_fix: [{ finding_id: 'F002', reason: 'The page goes away in June.' }, 'F003', 'F004'],
      final_dispositions: [{ finding_id: 'F004', disposition: 'reopened' }],
    }, reasons);
    assert.deepEqual(view(['reasons', '--summary', '--state-dir', reasons]).match(/^MAJOR F.*$|Reason: .*/gm), [
      'MAJOR F001 · Deferred', 'Reason: Needs a shared store.', "MAJOR F002 · Won't fix", 'Reason: The page goes away in June.',
      "MAJOR F003 · Won't fix", 'MAJOR F004 · Reopened',
    ]);
  });

  test('a card says what became of similar places, and whether one of them is still open', () => {
    const similar = path.join(root, 'similar');
    saveReview({ id: 'similar', findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Pages are lost.' }] }, similar);
    saveFix({
      id: 'fix', source_review_id: 'similar', findings_addressed: ['F001', 'F001-cls1'],
      fix_plans: [{ finding_id: 'F001-cls-overflow', status: 'proposed', summary: 'src/c.js:3 and src/d.js:9 round down too.', dry_run: false }],
      changes_summary: [['src/b.js', 'customerPages() rounds up.'], ['test/b.test.js', 'Checks 11 customers']].map(([file, change]) => ({ finding_id: 'F001-cls1', file, change })),
      final_dispositions: [{ finding_id: 'F001', disposition: 'closed' }, { finding_id: 'F001-cls1', disposition: 'closed' }, { finding_id: 'F001-cls-overflow', disposition: 'deferred' }],
    }, similar);
    const html = view(['similar', '--html', '--state-dir', similar]);
    const text = textOf(html);
    for (const place of [
      'F001-cls1 : Verified resolved. src/b.js: customerPages() rounds up. test/b.test.js: Checks 11 customers ',
      'F001-cls-overflow : Deferred. src/c.js:3 and src/d.js:9 round down too. ',
    ]) assert.ok(text.includes(place), text);
    assert.deepEqual([...html.matchAll(/class="chip status-\w+">([^<]+)</g)].map(([, state]) => state), ['Verified resolved', 'Open elsewhere']);
  });

  test('a card says what the plan of a fix run found, also without a change', () => {
    const planned = path.join(root, 'planned');
    saveReview({ id: 'planned', findings: ['F001', 'F002', 'F003', 'F004', 'F005', 'F006'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, planned);
    const plan = (finding_id, verdict, summary) => ({ finding_id, verdict, summary, status: 'proposed', dry_run: false });
    saveFix({
      id: 'fix', source_review_id: 'planned',
      fix_plans: [
        plan('F001', 'fix-required', 'The query is built from text. Bind the value.'), plan('F001-cls1', undefined, 'src/b.js:7 builds its query the same way.'),
        plan('F002', 'already-correct', 'The template escapes the value.'),
        plan('F003', 'clarification-needed', 'Should old links keep working?'),
        plan('F004', 'wont-fix', 'A fix needs a new storage format.'),
        // A run begins with the finding's own text as the summary of its plan. That is no plan yet.
        plan('F005', undefined, 'Problem F005.'), plan('F006', 'fix-required', 'Bind the value here too.'),
      ],
      final_dispositions: [
        { finding_id: 'F001', disposition: 'needs_rework' }, { finding_id: 'F002', disposition: 'false_positive' },
        { finding_id: 'F003', disposition: 'deferred' }, { finding_id: 'F004', disposition: 'accepted_risk' },
        { finding_id: 'F005', disposition: 'deferred' }, { finding_id: 'F006', disposition: 'false_positive' },
      ],
    }, planned);
    const text = textOf(view(['planned', '--html', '--state-dir', planned]));
    for (const shown of [
      'Planned fix The query is built from text. Bind the value.',
      'Same problem elsewhere F001-cls1 : Open. src/b.js:7 builds its query the same way.',
      'Why nothing was changed The template escapes the value.',
      'Open question Should old links keep working?',
      'Why nothing was changed A fix needs a new storage format.',
    ]) assert.ok(text.includes(shown), `${shown}\n${text}`);
    assert.equal(text.match(/Planned fix/g).length, 1);
  });

  test('a failed check of a solved finding is named as an earlier attempt', () => {
    const tried = path.join(root, 'tried');
    saveReview({ id: 'tried', findings: ['F001', 'F002'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, tried);
    const check = (id, finding_id, outcome, summary) => ({ id, finding_id, kind: 'test-output', ref: 'npm test', outcome, summary });
    saveFix({
      id: 'fix', source_review_id: 'tried',
      objective_evidence: [check('E1', 'F001', 'fail', '1 of 14 fails.'), check('E2', 'F001', 'pass', '14 of 14 pass.'), check('E3', 'F002', 'fail', '2 of 14 fail.')],
      final_dispositions: [{ finding_id: 'F001', disposition: 'closed', evidence_refs: ['E2'] }, { finding_id: 'F002', disposition: 'needs_rework' }],
    }, tried);
    const text = textOf(view(['tried', '--html', '--state-dir', tried]));
    for (const shown of [
      'Check of the fix Earlier attempt, failed : npm test : 1 of 14 fails. Pass : npm test : 14 of 14 pass.',
      'Check of the fix Fail : npm test : 2 of 14 fail.',
    ]) assert.ok(text.includes(shown), `${shown}\n${text}`);
  });

  test('a finding that was closed against the last check of its fix is not shown as solved', () => {
    const against = path.join(root, 'against');
    saveReview({ id: 'against', findings: ['F001', 'F002', 'F003'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, against);
    saveFix({
      id: 'fix', source_review_id: 'against',
      verification_cycles: [
        { finding_id: 'F001', status: 'verified_unresolved', evidence: 'The total is still too low.' }, { finding_id: 'F002', status: 'needs_rework' },
        { finding_id: 'F002', status: 'verified_resolved' }, { finding_id: 'F003', status: 'verified_unresolved' },
      ],
      objective_evidence: [{ id: 'E1', finding_id: 'F001', kind: 'test-output', ref: 'npm test', outcome: 'fail', summary: '1 of 14 fails.' }],
      final_dispositions: [
        { finding_id: 'F001', disposition: 'closed', rationale: 'All of it is solved.' }, { finding_id: 'F002', disposition: 'closed' },
        // Decided later, so it is newer than the check.
        { finding_id: 'F003', disposition: 'closed', supersedes: { finding_id: 'F003', disposition: 'needs_evidence' } },
      ],
    }, against);
    const text = view(['against', '--summary', '--state-dir', against]);
    assert.deepEqual(text.match(/^MAJOR F.*$/gm), ['MAJOR F001 · Open, the fix needs rework', 'MAJOR F002 · Verified resolved', 'MAJOR F003 · Verified resolved']);
    assert.match(text, /The total is still too low\.\n *Fail: npm test: 1 of 14 fails\./);
    assert.doesNotMatch(text, /All of it is solved/, 'the reason for closing it was wrong');
  });

  test('the text about a remaining risk is always shown, and the decision alone says that one remains', () => {
    const risks = path.join(root, 'risks');
    saveReview({ id: 'risks', findings: ['F001', 'F002'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.` })) }, risks);
    saveFix({ id: 'fix', source_review_id: 'risks', final_dispositions: [
      { finding_id: 'F001', disposition: 'closed', residual_risk: 'None.' },
      { finding_id: 'F002', disposition: 'closed_with_residual_risk', residual_risk: 'Old hashes stay.' },
    ] }, risks);
    assert.deepEqual(view(['risks', '--summary', '--state-dir', risks]).match(/^MAJOR F.*$|Remaining risk: .*/gm), [
      'MAJOR F001 · Verified resolved', 'Remaining risk: None.', 'MAJOR F002 · Resolved, some risk remains', 'Remaining risk: Old hashes stay.',
    ]);
  });

  test('a closed finding shows the result of a test in the running app, and a low confidence', () => {
    const tested = path.join(root, 'tested');
    saveReview({ id: 'tested', findings: [['F001', 'refuted', 'LOW'], ['F002', 'confirmed', 'HIGH'], ['F003', 'skipped', 'MEDIUM']]
      .map(([id, outcome, confidence]) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.`, confidence, runtime_evidence: { outcome, spec_path: 'a.spec.ts' } })) }, tested);
    const html = view(['tested', '--html', '--state-dir', tested]);
    const headers = html.split('<summary class="card-header">').slice(1).map((card) => [...card.split('</h3>')[0].matchAll(/<span class="chip [^>]*">([^<]+)</g)].map(([, text]) => text));
    const shown = [['No fix session yet', 'Refuted in the running app', 'Low confidence'], ['No fix session yet', 'Confirmed in the running app'], ['No fix session yet']];
    assert.deepEqual(headers.map((chips) => chips.filter((text) => !text.startsWith('Your decision'))), shown);
    assert.deepEqual(view(['tested', '--summary', '--state-dir', tested]).match(/^MAJOR F.*$/gm), shown.map((labels, index) => [`MAJOR F00${index + 1}`, ...labels].join(' · ')));
  });

  test('a fix run that did not finish is named, with a warning if it can have left changes', () => {
    const noticesOf = (name, files) => {
      const runs = path.join(root, name);
      for (const status of ['in-progress', 'failed', 'abandoned', 'completed']) {
        saveReview({ id: status, findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Example.' }] }, runs);
        saveFix({ id: `fix-of-${status}`, status, source_review_id: status, ...files }, runs);
      }
      return [...view(['--browser', '--state-dir', runs]).matchAll(/>([^<>]*The fix run [^<>]*)</g)].map(([, text]) => text.trim()).sort();
    };
    const warned = [
      'The fix run fix-of-abandoned was stopped. What it changed in your files may be unchecked.',
      'The fix run fix-of-failed failed. What it changed in your files may be unchecked.',
      'The fix run fix-of-in-progress has not finished. What it changed in your files may be unchecked.',
    ];
    assert.deepEqual(noticesOf('runs-modified', { files_modified: ['src/a.js'], files_created: [] }), warned);
    assert.deepEqual(noticesOf('runs-created', { files_modified: [], files_created: ['src/new.js'] }), warned);
    assert.deepEqual(noticesOf('runs-unknown', { findings_addressed: ['F001'] }), warned, 'an old log that lists no files says nothing about them');
    assert.deepEqual(noticesOf('runs-without-files', { files_modified: [], files_created: [] }), ['The fix run fix-of-failed failed.', 'The fix run fix-of-in-progress has not finished.']);
  });

  test('a finding counts as settled only with proof or a decision to leave it', () => {
    // What waits for the reader's answer in FIXED: two deferred, one without proof, one left out.
    assert.deepEqual([...report(FIXED).matchAll(/data-finding-id="(F\d+)"[^>]* data-to-decide/g)].map(([, id]) => id), ['F003', 'F004', 'F005', 'F006']);
    assert.ok(textOf(report(FIXED)).includes('0 of 4 findings decided.'));
    assert.match(report(FIXED), /data-keep=":not\(\[data-resolution=verified_resolved\]\)"> <span>Hide fixed</);

    const settled = path.join(root, 'settled');
    for (const disposition of ['closed', 'accepted_risk', 'needs_evidence']) {
      saveReview({ id: disposition, findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Example.' }] }, settled);
      saveFix({ id: `fix-${disposition}`, source_review_id: disposition, final_dispositions: [{ finding_id: 'F001', disposition }] }, settled);
    }
    const cards = view(['--browser', '--state-dir', settled]).split('<article ').slice(1);
    assert.deepEqual(cards.filter((card) => card.split('>')[0].includes('data-attention')).map((card) => /<code>([^<]+)</.exec(card)[1]), ['needs_evidence']);
  });

  test('findings that are numbered per severity keep their own results', () => {
    const lettered = path.join(root, 'lettered');
    saveReview({
      id: 'lettered',
      findings: [['F-C1', 'CRITICAL'], ['F-M1', 'MAJOR'], ['F-1-slow-query', 'MINOR']].map(([id, severity]) => ({ id, severity, summary: `Problem ${id}.` })),
    }, lettered);
    saveFix({
      id: 'fix', source_review_id: 'lettered', findings_addressed: ['FM1', 'F001'],
      final_dispositions: ['F-M1', 'F001'].map((finding_id) => ({ finding_id, disposition: 'closed' })),
    }, lettered);
    assert.deepEqual(view(['lettered', '--summary', '--state-dir', lettered]).match(/^[A-Z]+ F.*$/gm), [
      'CRITICAL F-C1 · Open', 'MAJOR F-M1 · Verified resolved', 'MINOR F1 · Verified resolved',
    ]);
  });

  test('a finding that was dismissed before needs no attention when a fix session leaves it out', () => {
    const dismissed = path.join(root, 'dismissed');
    saveReview({ id: 'dismissed', findings: ['F001', 'F002', 'F003'].map((id) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.`, fingerprint: id })) }, dismissed);
    saveFix({ id: 'fix', source_review_id: 'dismissed', final_dispositions: [['F001', 'closed'], ['F003', 'reopened']].map(([finding_id, disposition]) => ({ finding_id, disposition })) }, dismissed);
    save(dismissed, 'wont-fix-registry.json', ['F002', 'F003'].map((fingerprint) => ({ fingerprint, reason: 'On purpose.' })));
    assert.deepEqual(view(['dismissed', '--summary', '--state-dir', dismissed]).match(/^MAJOR F.*$/gm), [
      'MAJOR F001 · Verified resolved', "MAJOR F002 · Won't fix", 'MAJOR F003 · Reopened',
    ]);
  });

  test('the last word of the user about a finding counts', () => {
    const lastWord = path.join(root, 'last-word');
    const decided = (finding_id, disposition, decided_at) => ({ finding_id, disposition, rationale: `Reason of the run for ${finding_id}.`, ...(decided_at ? { decided_at } : {}) });
    const dispositions = [
      decided('F001', 'deferred'), decided('F002', 'needs_evidence'), decided('F003', 'needs_rework'), decided('F004', 'closed'), decided('F005', 'reopened'),
      decided('F006', 'needs_rework'), decided('F007', 'deferred', '2026-11-09T08:00:00Z'),
    ];
    saveReview({ id: 'last-word', findings: dispositions.map(({ finding_id: id }) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.`, fingerprint: id })) }, lastWord);
    saveFix({ id: 'fix', source_review_id: 'last-word', invoked_at: '2026-11-03T10:00:00Z', completed_at: '2026-11-03T11:00:00Z', final_dispositions: dispositions }, lastWord);
    // F006 was accepted before the run in which the user wanted it fixed after all, and F007 was deferred again later.
    save(lastWord, 'wont-fix-registry.json', dispositions.map(({ finding_id }) => ({
      fingerprint: finding_id, decided_at: finding_id === 'F006' ? '2026-11-02T10:00:00Z' : '2026-11-05T10:00:00Z', reason: `The user keeps ${finding_id}.`,
    })));
    const shown = view(['last-word', '--summary', '--state-dir', lastWord]);
    assert.deepEqual(shown.match(/^MAJOR F.*$/gm), [
      "MAJOR F001 · Won't fix", "MAJOR F002 · Won't fix", "MAJOR F003 · Won't fix", 'MAJOR F004 · Verified resolved', 'MAJOR F005 · Reopened',
      'MAJOR F006 · Open, the fix needs rework', 'MAJOR F007 · Deferred',
    ]);
    assert.deepEqual(shown.match(/Reason: .*/g), ['F005', 'F006', 'F007'].map((id) => `Reason: Reason of the run for ${id}.`), 'an outdated reason is not shown');
  });

  test('every view tells a finding in the order in which a reader decides', () => {
    const told = [
      'Search builds SQL from user text.', 'src/search.js:12', 'Anyone can read every row.', 'Reachable without a login.', 'db.query(prefix + q)',
      'Bind the value.', 'Send a quote and expect no rows.', 'Reviewer 1, Reviewer 2', 'After the release.', 'The readme can name the test command.',
    ];
    assert.deepEqual(found(view([OPEN, '--summary', '--state-dir', store]), told), told);
    const [decision] = told.splice(8, 1);
    assert.deepEqual(found(textOf(report(OPEN)), told), told);
    assert.ok(report(OPEN).includes(`>${decision}</textarea>`));
  });

  test('a finding says how many reviewers reported it', () => {
    const agreed = path.join(root, 'agreed');
    saveReview({
      id: 'three',
      lens: ['code', 'sec', 'ux'], reviewers: 3, review_mode: 'cold_multi_review',
      reviewer_roster: [['A', ['F001', 'F002', 'F004', 'F005', 'F006']], ['B', ['F001', 'F004', 'F005', 'F006']], ['C', ['F001', 'F003']]].map(([label, finding_refs]) => ({ label, status: 'completed', finding_refs })),
      findings: [['F001', 'unanimous'], ['F002', 'unanimous'], ['F003', 'lens-domain-catch', 'ux'], ['F004', 'lens-domain-catch', 'sec'], ['F005', 'majority'], ['F006', 'dissent']]
        .map(([id, agreement, lens]) => ({ id, severity: 'MAJOR', summary: `Problem ${id}.`, agreement, lens })),
    }, agreed);
    assert.deepEqual(view(['three', '--summary', '--state-dir', agreed]).match(/Reported by: .*\n.*/g), [
      'Reported by: A, B, C\n    All reviewers reported this',
      'Reported by: A\n    1 of 3 reviewers reported this',
      'Reported by: C\n    Only one user experience reviewer reported this',
      ...['F004', 'F005', 'F006'].map(() => 'Reported by: A, B\n    2 of 3 reviewers reported this'),
    ]);
  });

  test('a report counts what the reader has decided', () => {
    const html = report(OPEN);
    assert.match(html, /value="defer" checked/);
    assert.ok(textOf(html).includes('1 of 2 findings decided.'));
    assert.match(html, /<noscript><p class="panel">Search, filters and decisions need JavaScript\.<\/p><\/noscript>/);
  });

  test('a saved decision is shown although it has a field that the viewer does not know', () => {
    const noted = path.join(root, 'noted');
    saveReview({ id: 'noted', findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Example.' }] }, noted);
    save(noted, 'decisions-noted.json', { schema_version: 1, review_id: 'noted', decisions: [{ finding_id: 'F001', decision: 'fix', notes: 'Before June.', priority: 1 }] });
    assert.match(view(['noted', '--summary', '--state-dir', noted]), /Your decision: Fix: Before June\.$/m);
    save(noted, 'decisions-noted.json', { schema_version: 1, review_id: 'noted', decisions: [{ finding_id: 'F001', decision: 'later' }] });
    const unknown = view(['noted', '--summary', '--state-dir', noted]);
    assert.doesNotMatch(unknown, /Your decision/);
    assert.match(unknown, /decisions-noted\.json does not have the shape of an AIVV record\./);
  });

  test('a review that did not finish never looks clean', () => {
    const rows = page('index.html').split('<article').slice(1).map(textOf);
    const row = (id) => rows.find((text) => text.includes(id));
    assert.ok(row(CLEAN).includes('Code review: no findings'));
    for (const [text, sentence] of [
      [row(FAILED), 'This review failed before it finished. Findings can be missing.'],
      [row(UNREADABLE), 'This review could not be read, so its findings are not shown.'],
      [textOf(report(FAILED)), 'This review failed before it finished. Findings can be missing.'],
      [view([FAILED, '--summary', '--state-dir', store]), 'This review failed before it finished. Findings can be missing.'],
    ]) {
      assert.ok(text.includes(sentence), text);
      assert.doesNotMatch(text, /no findings|0 findings|found nothing/i);
    }
    assert.ok(textOf(report(FAILED)).includes('Reviewer 1 failed: Timed out. What it would have found is missing.'));

    const listed = JSON.parse(view(['--list', '--state-dir', store]));
    assert.deepEqual(
      listed.filter(({ review_id }) => [FAILED, UNREADABLE].includes(review_id)).map(({ status, finding_count, source_file }) => [status, finding_count, source_file]),
      [['list-error', null, path.join(store, `review-${UNREADABLE}.json`)], ['failed', 0, path.join(store, `review-${FAILED}.json`)]],
    );
    const refused = bash(viewer, [UNREADABLE, '--html', '--state-dir', store]);
    assert.equal(refused.status, 65);
    assert.equal(refused.stderr, `aivv-view: the review '${path.join(store, `review-${UNREADABLE}.json`)}' is not valid JSON. To open another one, --list shows them all.\n`);
  });

  test('a clean review has no warnings', () => {
    const text = textOf(report(CLEAN));
    assert.ok(text.includes('The review finished and found nothing to report.'));
    assert.ok(!text.includes('Heads up'));
  });

  test('a view says what was left out, what limited the run, and what the review is based on', () => {
    const limited = path.join(root, 'limited');
    saveReview({
      id: 'limited',
      review_scope: { final_scope: 'The login code.', target_project: path.join(root, 'shop'), excluded_or_dropped_scope: ['Payment.'], scope_confirmation: { dropped_scope: ['Payment.', 'Search.'] } },
      findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Problem F001.' }],
      trust_summary: { evidence_posture: ['Checked: src/a.js', 'Not checked: live traffic'] },
      reviewers: 2, reviewer_roster: [{ label: 'code', status: 'completed', finding_refs: ['F001'] }, { label: 'ux', status: 'failed' }],
      capability_degradations: ['WORKSPACE_DRIFT_UNVERIFIED: non-Git target', 'REVIEWER_MISSING: ux gave no usable answer'],
      warnings: ['workspace_drift_detected_in_scope', 'ux gave no usable answer.', 'F001: the quote is not in src/a.js'],
    }, limited);
    const summary = view(['limited', '--summary', '--state-dir', limited]);
    assert.match(summary, /^  Left out:      Payment\.; Search\.$/m);
    assert.equal(summary.match(/  Heads up:[^]*?\n\n/)[0], `  Heads up:
    · ux failed. What it would have found is missing.
    · Changes made during the review would not have been noticed: non-Git target.
    · Noted during the run: F001: the quote is not in src/a.js.
    · Reviewed files changed during the review, so findings on them can be out of date.
    · 1 finding was saved without evidence, impact or a way to check. Check it yourself before you act.

`);
    // The header can stay in view while the reader scrolls, so a list that grows has no place in it.
    const [header, body] = view(['limited', '--html', '--state-dir', limited]).split('</header>').map(textOf);
    const told = ['The login code.', 'Payment.; Search.', 'Problem F001.', 'What the review is based on', 'Checked: src/a.js', 'Not checked: live traffic'];
    assert.deepEqual([found(header, told), found(body, told), found(summary, told)], [[], told, told]);
    // People pass a report on, and the home folder often holds a name.
    assert.ok(body.includes('Project ~/shop'), body);
  });

  test('a view shows what the reviewers wrote, with their names if there are several', () => {
    const written = path.join(root, 'written');
    const reviewer = (label, answer) => ({ label, display_name: label, status: 'completed', answer });
    const finding = { id: 'F001', severity: 'MAJOR', summary: 'Problem F001.' };
    saveReview({ id: 'question', reviewer_roster: [reviewer('reviewer', 'Yes: <both> servers share it.\n\nNothing simpler would do.')] }, written);
    saveReview({ id: 'problem', findings: [finding], reviewer_roster: [reviewer('reviewer', 'The total is wrong.\nThe rest is sound.')] }, written);
    saveReview({ id: 'several', reviewers: 2, findings: [finding],
      reviewer_roster: [reviewer('code', 'The total is wrong.'), reviewer('sec', 'No risk here.'), reviewer('ux', null)] }, written);
    const pages = Object.fromEntries(['question', 'problem', 'several'].map((id) => [id, view([id, '--html', '--state-dir', written])]));

    const answered = textOf(pages.question);
    assert.ok(answered.includes('No findings Yes: <both> servers share it. Nothing simpler would do.'), answered);
    assert.ok(!answered.includes('found nothing to report'), 'the answer says more than this sentence');
    assert.match(view(['question', '--summary', '--state-dir', written]),
      /^  No findings\.\n\n  In the reviewer's words:\n    Yes: <both> servers share it\.\n    Nothing simpler would do\.\n/m);

    // It repeats the findings, so it is closed at first, in a place where nobody overlooks it.
    const [, closed] = /<details class="panel words">([^]*?)<\/details>/.exec(pages.problem);
    assert.equal(textOf(closed).trim(), "In the reviewer's words The total is wrong. The rest is sound.");
    assert.ok(pages.problem.indexOf(closed) < pages.problem.indexOf('Problem F001.'));
    const summary = view(['problem', '--summary', '--state-dir', written]);
    assert.deepEqual(found(summary, ['The total is wrong.', 'Problem F001.']), ['Problem F001.', 'The total is wrong.']);

    assert.ok(textOf(pages.several).includes("In the reviewers' words code The total is wrong. sec No risk here."));
    assert.match(view(['several', '--summary', '--state-dir', written]), /^  In the reviewers' words:\n    code: The total is wrong\.\n    sec: No risk here\.\n\n/m);
  });

  test('a finding about a plan is not described as code', () => {
    const plans = path.join(root, 'plans');
    saveReview({ id: 'plan', findings: [{
      id: 'F001', severity: 'MAJOR', summary: 'Step 2 needs step 3.', evidence: [{ kind: 'internal-repo', ref: 'docs/plan.md:4' }],
      proportional_remediation: { why_current_shape_insufficient: 'The order cannot work.' },
    }] }, plans);
    assert.match(view(['plan', '--summary', '--state-dir', plans]), /^ +File: docs\/plan\.md:4\n[^]*^ +Why it cannot stay as it is: The order cannot work\.$/m);
  });

  test('quoted lines keep their indentation, and the kind of a source is a word', () => {
    const quoted = path.join(root, 'quoted');
    saveReview({ id: 'quoted', findings: [{
      id: 'F001', severity: 'MAJOR', summary: 'Example.',
      evidence: [{ kind: 'internal-repo', ref: 'a.py:1', excerpt: 'if ready:\n\tsend()' }],
      grounded_by: [{ source_type: 'webfetch', source_ref: 'https://example.com/a' }, { source_type: 'context7', source_ref: 'react@19' }],
    }] }, quoted);
    assert.match(view(['quoted', '--summary', '--state-dir', quoted]),
      /^  Evidence:\n    File: a\.py:1\n      if ready:\n          send\(\)\n    Web page: https:\/\/example\.com\/a\n    Library documentation: react@19$/m);
  });

  test('a source that only repeats a quote from the evidence is not listed again', () => {
    const twice = path.join(root, 'twice');
    saveReview({ id: 'twice', findings: [{
      id: 'F001', severity: 'MAJOR', summary: 'Example.',
      evidence: [{ kind: 'command', ref: 'node a.js', excerpt: 'It prints yesterday.' }, { kind: 'webfetch', ref: 'https://example.com/a', excerpt: 'Use words.' }],
      grounded_by: [{ source_type: 'runtime', source_ref: 'Node 22', excerpt: 'yesterday' }, { source_type: 'webfetch', source_ref: 'https://example.com/a', excerpt: 'Use words.' },
        { source_type: 'runtime', source_ref: 'Node 24' }, { source_type: 'webfetch', source_ref: 'https://example.com/b', excerpt: 'yesterday' }],
    }] }, twice);
    assert.match(view(['twice', '--summary', '--state-dir', twice]), new RegExp(['^  Evidence:', '    Command: node a\\.js', '      It prints yesterday\\.',
      '    Web page: https://example\\.com/a', '      Use words\\.', '    Runtime: Node 24', '    Web page: https://example\\.com/b', '      yesterday$'].join('\n'), 'm'));
  });

  test('a damaged record costs only what it recorded, and is named once', () => {
    const damaged = path.join(root, 'damaged');
    saveFixed(damaged);
    saveReview({ id: CLEAN }, damaged);
    save(damaged, 'fix-2026-01-09T09-00-00-0bad.json', '{"id": "2026-01-09T09-00-00-0bad", "source_rev');
    save(damaged, 'wont-fix-registry.json', '{"entries": [');
    const list = textOf(view(['--browser', '--state-dir', damaged]));
    assert.ok(list.includes('Verified resolved: 2'));
    for (const sentence of [
      '~/damaged/fix-2026-01-09T09-00-00-0bad.json is not valid JSON. What it fixed is not shown here. Restore the file or remove it.',
      '~/damaged/wont-fix-registry.json is not valid JSON. Findings that you dismissed before are not marked as such.',
    ]) assert.equal(list.split(sentence).length, 2, `${sentence}\n${list}`);
  });

  test('older records with plain text or unknown types stay readable', () => {
    for (const text of ['No id and no fields.', 'Old finding.', 'Line 3 of a.js.', 'RFC 9110', 'Could be on purpose.', 'The diff of main.']) {
      assert.ok(textOf(report(OLD)).includes(text), text);
    }
    assert.ok(textOf(report(ODD)).includes('Odd finding.'));
    assert.ok(view([ODD, '--summary', '--state-dir', store]).includes('Odd finding.'));
  });

  test('--json keeps the field names that other programs read', () => {
    const output = envelope(FIXED);
    const names = (value) => Object.keys(value).sort().join(' ');
    assert.equal(names(output), 'capability_degradations findings lifecycle loader_warnings plan_review provider_trust review_id review_meta '
      + 'review_prompt_profile review_scope review_warnings reviewer_evidence_packet reviewer_roster schema_version source_file trust_summary');
    assert.equal(names(output.review_meta), 'completed_at invoked_at lens review_mode reviewers status');
    assert.equal(names(output.lifecycle), 'incidents issues loader_warnings problems');
    assert.equal(names(output.findings[0]), 'agreement agreement_count agreement_diversity category confidence decision devils_advocate '
      + 'devils_advocate_signals effort evidence f_id_display file files_modified fingerprint fix_plan fix_status grounded_by id impact impact_tier '
      + 'improvement lens likelihood line line_anchors location_label proportional_remediation quality_profile recommended_next_step reported_by '
      + 'resolution reviewer reviewer_attribution reviewer_attribution_legacy_text rule_id runtime_evidence scope_ref severity severity_rationale '
      + 'sub_findings suggested_action summary title value verification_cycle verification_path wont_fix');
    assert.equal(names(output.findings[0].resolution), 'addressed change_summary changes cycle_changed_files cycle_status decided_at evidence files_modified final_disposition '
      + 'fix_invocation_id fix_outcome root_cause');
  });

  test('times are in the time zone of the reader, in winter and in summer', () => {
    assert.ok(textOf(report(FIXED)).includes('Sun Jan 4, 2026 at 4:00 AM'));
    assert.ok(textOf(report(OPEN)).includes('Sat Jul 4, 2026 at 11:30 PM · took 6m 10s'));
  });

  test('text from a record cannot act on the reader\'s browser or terminal', () => {
    const outside = (html) => html.match(/(?:src|href)="(?!#|reviews\/|\.\.\/index\.html)[^"]*"/g) ?? [];
    for (const [html, links] of [[report(HOSTILE), ['href="https://example.com/?a=&quot;b&quot;"']], [page('index.html'), []]]) {
      assert.equal(html.match(/<script/g).length, 1);
      assert.doesNotMatch(html, /<img/);
      assert.deepEqual(outside(html), links);
    }
    assert.doesNotMatch(view([HOSTILE, '--summary', '--state-dir', store]), /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/);
  });

  test('a review that is saved in the project itself says that somebody else can have written it', () => {
    const project = path.join(root, 'cloned');
    const [first, second] = ['2026-03-01T09-00-00-aaaa', '2026-03-02T09-00-00-bbbb'];
    saveReview({ id: first, invoked_at: '2026-03-01T09:00:00.000Z' }, path.join(project, '.aivv/state'));
    saveReview({ id: second, invoked_at: '2026-03-02T09:00:00.000Z' }, path.join(project, '.claude/sessions'));
    const says = (...args) => bash(viewer, args, undefined, project).stdout.match(/saved in the project itself/g)?.length;
    for (const id of [first, second]) assert.deepEqual([says(id, '--summary'), says(id, '--html')], [1, 1], id);
    assert.equal(says('--browser'), 2);
    assert.deepEqual(JSON.parse(bash(viewer, ['--list'], undefined, project).stdout).map(({ source_file }) => source_file),
      [path.join(project, '.claude/sessions', `review-${second}.json`), path.join(project, '.aivv/state', `review-${first}.json`)]);
  });

  test('the name of a file cannot act on the terminal', () => {
    const project = path.join(root, 'names');
    for (const id of ['2026-03-03-a', '2026-03-03-b', '2026-03-03-\u001b[2J', '2026-03-03-\u009b31m', '2026-03-03-c\nd']) saveReview({ id }, path.join(project, '.aivv/state'));
    const result = bash(viewer, ['2026-03-03', '--summary'], undefined, project);
    assert.equal(result.status, 70);
    assert.equal(result.stderr, "aivv-view: more than one review starts with '2026-03-03':\n  2026-03-03-a\n  2026-03-03-b\n");
  });

  test('the page of every review is sorted, and its links lead to the reports', () => {
    const html = page('index.html');
    assert.ok(textOf(html).includes('8 reviews, 12 findings'));
    assert.deepEqual([...html.matchAll(/<code>(2026-[^<]+)<\/code>/g)].map(([, id]) => id), [OPEN, ODD, HOSTILE, OLD, FIXED, UNREADABLE, FAILED, CLEAN]);
    const links = [...html.matchAll(/href="(reviews\/[^"#]+)(?:#([^"]+))?"/g)];
    assert.equal(links.length, 7 + 12);
    for (const [, file, anchor] of links) assert.ok(anchor ? page(file).includes(`id="${anchor}"`) : existsSync(path.join(site, file)), `${file}#${anchor}`);
    assert.equal(readdirSync(path.join(site, 'reviews')).length, 7);
  });

  test('--open writes a page and names it, also where nothing can be opened', () => {
    for (const [args, name] of [[['--browser'], 'browser'], [[CLEAN, '--html'], `review-${CLEAN}`]]) {
      const result = bash(viewer, [...args, '--open', '--state-dir', store]);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, '');
      const [, file] = result.stderr.match(/^aivv-view: \w+ written to (.+)\n$/);
      assert.equal(path.basename(file), `${name}.html`);
      assert.match(readFileSync(file, 'utf8'), /^<!DOCTYPE html>/);
    }
  });

  test('the page of many reviews starts no more programs than the page of one', () => {
    const bin = path.join(root, 'bin');
    const started = path.join(root, 'started');
    for (const name of ['jq', 'node']) {
      const real = spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
      save(bin, name, `#!/bin/sh\necho ${name} >> '${started}'\nexec '${real}' "$@"\n`);
      chmodSync(path.join(bin, name), 0o755);
    }
    const one = path.join(root, 'one');
    saveReview({ id: 'one', findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Example.' }] }, one);
    const programs = (directory) => {
      writeFileSync(started, '');
      view(['--browser', '-o', path.join(root, 'count/index.html'), '--state-dir', directory], { AIVV_ROOT: runtime, PATH: `${bin}${path.delimiter}${process.env.PATH}` });
      return readFileSync(started, 'utf8').split('\n').length;
    };
    assert.equal(programs(store), programs(one));
  });

  test('an incident belongs to the review it names, not to every review with that finding ID', () => {
    const linked = path.join(root, 'linked');
    for (const id of ['a', 'b']) saveReview({ id, findings: [{ id: 'F001', severity: 'MAJOR', summary: 'Example.' }] }, linked);
    const toReview = { type: 'review_log', role: 'created-from', id: 'a', sync_status: 'local-only' };
    for (const [name, links] of [
      ['1', [toReview, { ...toReview, type: 'finding', id: 'F001' }]],
      ['2', [{ ...toReview, type: 'finding', id: 'F1' }]],
    ]) {
      save(path.join(linked, 'incidents'), `incident-${name}.json`, incident({ id: `INC-2026-11-18T00-00-00-${name}`, links }));
    }
    const shown = (id) => envelope(id, linked).lifecycle.incidents.map((record) => record.id.at(-1));
    assert.deepEqual([shown('a'), shown('b')], [['1', '2'], ['2']]);
  });

  test('only the page of the Action Inbox can queue a fix', () => {
    const render = (endpoint, AIVV_ACTION_TOKEN) => bash(path.join(runtime, 'skills/aivv-view/scripts/view-html.sh'),
      ['--file', path.join(store, `review-${OPEN}.json`), '--action-endpoint', endpoint], { AIVV_ROOT: runtime, AIVV_ACTION_TOKEN });
    const token = 'a'.repeat(64);
    const inbox = render('http://127.0.0.1:4100/v1/remediation-requests', token).stdout;
    assert.ok(inbox.includes(`data-action-token="${token}"`));
    assert.ok(inbox.includes('id="queue-findings"'));
    assert.doesNotMatch(report(OPEN), /data-action-token=|id="queue-findings"/);
    assert.equal(render('https://example.com/v1/remediation-requests', token).status, 64);
    assert.equal(render('http://127.0.0.1:4100/v1/remediation-requests', '').status, 64);
  });

  test('another tool\'s plugin folder does not stop the viewer', () => {
    const foreign = path.join(root, 'other-plugin');
    mkdirSync(path.join(foreign, '.aivv'), { recursive: true });
    view(['--list', '--state-dir', store], { PLUGIN_ROOT: foreign, CLAUDE_PLUGIN_ROOT: foreign });
  });

  test('a flag that would have no effect is an error', () => {
    for (const args of [
      [OPEN, '-o', 'report.html'], [OPEN, '--html', '-o'], [OPEN, '--summary', '--open'], [OPEN, '--browser'], [OPEN, '--list'],
      ['--html', '--json'], ['--unknown'], [OPEN, CLEAN], [OPEN, '--html', '-o', store], ['--browser', '-o', store],
    ]) {
      const result = bash(viewer, ['--state-dir', store, ...args]);
      assert.equal(result.status, 64, args.join(' '));
      assert.match(result.stderr, /^aivv-view: .+\n$/);
    }
  });

  test('a moved project says where its reviews are', () => {
    const project = path.join(root, 'before-move');
    mkdirSync(project);
    const ensured = spawnSync(process.execPath, [path.join(runtime, 'tools/storage-paths.mjs'), 'ensure', '--target', project], { encoding: 'utf8', env: environment });
    assert.equal(ensured.status, 0, ensured.stderr);
    const { state_dir } = JSON.parse(ensured.stdout);
    saveReview({ id: 'kept' }, state_dir);
    const moved = path.join(root, 'after-move');
    renameSync(project, moved);
    const hint = `Reviews of this folder from ${project} are in ${state_dir}. To see them here, ask your agent to import them.`;
    const run = (...args) => bash(viewer, args, undefined, moved);
    for (const args of [['--summary'], ['--list'], ['kept', '--summary']]) {
      const { stderr } = run(...args);
      assert.ok(stderr.endsWith(`${hint}\n`), `${args}: ${stderr}`);
    }
    assert.ok(textOf(run('--browser').stdout).includes(hint));

    // A new review does not hide them.
    const { state_dir: now } = JSON.parse(spawnSync(process.execPath, [path.join(runtime, 'tools/storage-paths.mjs'), 'ensure', '--target', moved], { encoding: 'utf8', env: environment }).stdout);
    saveReview({ id: 'new' }, now);
    const list = run('--list');
    assert.deepEqual(JSON.parse(list.stdout).map(({ review_id }) => review_id), ['new']);
    assert.equal(list.stderr, `aivv-view: ${hint}\n`);
    assert.ok(textOf(run('--browser').stdout).includes(hint));
    assert.equal(run('--summary').stderr, '', 'the latest review is the new one');
    assert.ok(!run('--list', '--state-dir', path.join(root, 'nothing')).stderr.includes(hint), 'the user asked about another store');
  });

  test('the other data folders of a project are named by their number', { skip: skipOneTimeStore }, () => {
    const project = path.join(root, 'many-stores');
    mkdirSync(project);
    const resolve = () => JSON.parse(spawnSync(process.execPath, [path.join(runtime, 'tools/storage-paths.mjs'), 'resolve', '--target', project], { encoding: 'utf8', env: environment }).stdout);
    const said = () => {
      const { stderr } = bash(viewer, ['--list'], undefined, project);
      const page = textOf(bash(viewer, ['--browser'], undefined, project).stdout);
      return [stderr, page.match(/Reviews of this folder are also [^.]*\. [^.]*\./)?.[0]];
    };
    oneTimeStore(resolve(), 'review-a.json');
    assert.deepEqual(said(), ['', undefined]);
    oneTimeStore(resolve(), 'review-b.json');
    let sentence = 'Reviews of this folder are also in an older data folder. To see them here, ask your agent to import them.';
    assert.deepEqual(said(), [`aivv-view: ${sentence}\n`, sentence]);
    oneTimeStore(resolve(), 'review-c.json');
    sentence = sentence.replace('an older data folder', '2 older data folders');
    assert.deepEqual(said(), [`aivv-view: ${sentence}\n`, sentence]);
  });

  test('a missing Node.js is named', () => {
    const bin = path.join(root, 'without-node');
    mkdirSync(bin);
    for (const name of ['bash', 'jq', 'dirname', 'sed', 'cut']) symlinkSync(spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim(), path.join(bin, name));
    const result = bash(viewer, ['--list', '--state-dir', store], { AIVV_ROOT: runtime, PATH: bin });
    assert.equal(result.stderr, 'aivv-view: the viewer needs Node.js 22 or later. Get it from https://nodejs.org/en/download and try again.\n');
    assert.equal(result.status, 127);
  });

  // Version managers put such a jq into the PATH before a version is chosen.
  test('a jq that cannot start says why', () => {
    const bin = path.join(root, 'broken-jq');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'jq'), '#!/bin/sh\necho "No version is set for command jq" >&2\nexit 126\n', { mode: 0o755 });
    const result = bash(viewer, ['--list', '--state-dir', store], { AIVV_ROOT: runtime, PATH: `${bin}${path.delimiter}${process.env.PATH}` });
    assert.equal(result.stderr, 'No version is set for command jq\n');
    assert.equal(result.status, 126);
  });

  test('a store that cannot be listed is not reported as empty', () => {
    for (const args of [[OPEN, '--json'], ['--json'], ['--list'], ['--browser']]) {
      const result = bash(viewer, [...args, '--state-dir', viewer]);
      assert.equal(result.status, 65, args.join(' '));
      assert.match(result.stderr, /^aivv-view: ENOTDIR: .+\n$/);
    }
  });
});
