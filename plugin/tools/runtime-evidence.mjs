#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import { isStrictRfc3339DateTime } from "./schema-check.mjs";
import { canonicalPath, readStorageContext, validateContainedPath, withStorageLock } from "./storage-paths.mjs";

const OUTCOME_ENUM = new Set(["confirmed", "refuted", "skipped", "error"]);
const SOURCE_ENUM = new Set(["playwright-json"]);
const POLARITY_ENUM = new Set(["finding-condition", "healthy-invariant"]);
const PROBE_TYPE_ENUM = new Set(["contrast", "overlap", "scope-token", "manual-runtime"]);
const VISUAL_LENSES = new Set(["visual", "ux", "a11y"]);
// Words for what a browser shows. The first list means that in any review, the second only in
// a visual one: elsewhere it describes background jobs, auth tokens and overlapping requests.
const SHOWN_RE = /\b(?:viewports?|screenshots?|visual regressions?|computed (?:style|colou?r)s?|css|stylesheets?|rendered (?:dom|page|element|output|box(?:es)?))\b/i;
const LOOKS_RE = /\b(?:rendered|runtime|browser|layout|overlap\w*|clip(?:s|ped|ping)|contrast|foreground|background|colou?rs?|custom propert(?:y|ies)|tokens?|cascade)\b/i;
// A probe type is chosen only when its check is what the finding claims; the rest are manual.
const CLAIMS = [
  ["contrast", /\bcontrast\b/i],
  ["overlap", /\boverlap(?:s|ped|ping)?\b/i],
  ["scope-token", /\b(?:css variables?|custom propert(?:y|ies)|(?:theme|design|colou?r) tokens?)\b|var\(--/i],
];
// A probe labels its own check with one of these. Playwright starts the failure message with
// the label, so any other failure (page not loaded, element not found) checked nothing.
const PROBE_CHECK_RE = /^(?:Error: )?(?:finding condition|healthy invariant)\b/i;

function usage() {
  return `Usage:
  node <AIVV_ROOT>/tools/runtime-evidence.mjs emit --review <review-log.json> [--out-dir <dir>]
  node <AIVV_ROOT>/tools/runtime-evidence.mjs ingest --review <review-log.json> --results <results.json> [--manifest <manifest.json>]
  node <AIVV_ROOT>/tools/runtime-evidence.mjs validate --review <review-log.json>`;
}

function fail(message, code = 1) {
  console.error(`runtime-evidence: ${message}`);
  process.exit(code);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || !["emit", "ingest", "validate"].includes(command)) fail(usage(), 2);
  const args = { command };
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith("--")) fail(`unexpected argument: ${token}`, 2);
    const eqIndex = token.indexOf("=");
    const key = token.slice(2, eqIndex === -1 ? undefined : eqIndex);
    const value = eqIndex === -1 ? rest[++index] : token.slice(eqIndex + 1);
    if (!value || value.startsWith("--")) fail(`missing value for --${key}`, 2);
    args[key.replaceAll("-", "_")] = value;
  }
  if (!args.review) fail("--review is required", 2);
  if (command === "ingest" && !args.results) fail("--results is required for ingest", 2);
  return args;
}

export function loadJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${crypto.randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600, flag: "wx" });
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

function toAbsolute(file) {
  return path.resolve(process.cwd(), file);
}

export function defaultOutDir(review) {
  if (typeof review.target_project !== "string" || review.target_project.trim() === "") {
    throw new Error("review.target_project is required unless --out-dir is supplied");
  }
  const target = path.resolve(review.target_project);
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    throw new Error(`review.target_project is not an existing directory: ${review.target_project}`);
  }
  if (!stat.isDirectory()) {
    throw new Error(`review.target_project is not a directory: ${review.target_project}`);
  }
  // Each review has its own folder: two reviews can both have a finding F001.
  const id = sanitizeRef(review.id ?? "");
  if (!/^[A-Za-z0-9]/.test(id)) throw new Error("review.id is required unless --out-dir is supplied");
  return path.join(target, ".aivv", "runtime-probes", id);
}

export function findingId(finding) {
  return finding?.ref ?? finding?.id;
}

function textForFinding(finding) {
  return [
    finding?.summary,
    finding?.description,
    finding?.impact,
    finding?.severity_rationale,
    Array.isArray(finding?.evidence) ? JSON.stringify(finding.evidence) : "",
    Array.isArray(finding?.grounded_by) ? JSON.stringify(finding.grounded_by) : ""
  ].filter(Boolean).join("\n");
}

function isRuntimeEligible(review, finding) {
  if (!isObject(finding)) return false;
  if (Object.hasOwn(finding, "runtime_evidence")) return true;
  if (Array.isArray(finding.evidence) && finding.evidence.some((item) => item?.kind === "runtime")) return true;
  if (Array.isArray(finding.grounded_by) && finding.grounded_by.some((item) => item?.source_type === "runtime")) return true;
  const text = textForFinding(finding);
  // A finding names its own lens only in a review with several.
  return SHOWN_RE.test(text) || ([finding.lens ?? review.lens].flat().some((lens) => VISUAL_LENSES.has(lens)) && LOOKS_RE.test(text));
}

function probeTypeFor(finding) {
  const text = textForFinding(finding);
  return CLAIMS.find(([, claim]) => claim.test(text))?.[0] ?? "manual-runtime";
}

function assertionPolarityFor() {
  return "finding-condition";
}

function sanitizeRef(ref) {
  return String(ref).replace(/[^A-Za-z0-9._-]/g, "-");
}

function selectorEnvFor(ref) {
  return `AIVV_PROBE_${sanitizeRef(ref).replace(/[^A-Za-z0-9]/g, "_").toUpperCase()}_SELECTOR`;
}

// Paths below the project are written relative to it, so they still work when it moves.
function projectPath(review, file) {
  const relative = path.relative(path.resolve(review.target_project ?? "."), file);
  return (relative.startsWith("..") || path.isAbsolute(relative) ? file : relative).replaceAll(path.sep, "/");
}

function probeForFinding(review, finding, outDir) {
  const ref = findingId(finding);
  if (!ref) throw new Error("runtime-eligible finding is missing ref or id");
  if (!finding.fingerprint) throw new Error(`finding ${ref} is missing fingerprint`);
  const probeType = probeTypeFor(finding);
  const filename = `${sanitizeRef(ref)}-${probeType}.spec.ts`;
  return {
    probe_id: `${review.id}-${sanitizeRef(ref)}-${probeType}`,
    finding_ref: ref,
    finding_fingerprint: finding.fingerprint,
    probe_type: probeType,
    assertion_polarity: assertionPolarityFor(probeType),
    spec_path: projectPath(review, path.join(outDir, filename)),
    test_title: `AIVV finding ${ref}: ${probeType}`,
    filename,
    selector_env: selectorEnvFor(ref)
  };
}

function jsString(value) {
  return JSON.stringify(String(value ?? ""));
}

function specBody(review, finding, probe) {
  const ref = findingId(finding);
  const summary = String(finding.summary ?? finding.description ?? "").replace(/\s+/g, " ").slice(0, 220);
  return `import { test, expect } from "@playwright/test";

// AIVV runtime probe scaffold.
// Review id: ${review.id}
// Finding: ${ref}
// Probe type: ${probe.probe_type}
// Source summary: ${summary}
// REVIEW THIS FILE BEFORE RUNNING.

test.describe.configure({ retries: 0 });

test(${jsString(probe.test_title)}, async ({ page }) => {
  const url = process.env.AIVV_DEV_URL;
  const selector = process.env.${probe.selector_env};
  test.skip(!url, "Set AIVV_DEV_URL to the target development URL before running this probe.");
  test.skip(!selector, "Set ${probe.selector_env} to the rendered element selector before running this probe.");

  await page.goto(url);
  const subject = page.locator(selector).first();
  await expect(subject, "AIVV probe selector must resolve before checking the runtime finding condition.").toBeVisible();
${probeAssertion(probe)}
});
`;
}

function probeAssertion(probe) {
  if (probe.probe_type === "contrast") {
    return `  const colors = await subject.evaluate((element) => {
    const style = window.getComputedStyle(element);
    return { color: style.color, backgroundColor: style.backgroundColor };
  });
  console.log("AIVV contrast scaffold computed colors", colors);
  // Keep the "finding condition:" label. Only a failure that starts with it can refute the finding:
  // expect(ratio, "finding condition: text contrast is below 4.5:1").toBeLessThan(4.5);
  test.skip(true, "Manual contrast probe scaffold: replace this skip with a project-specific contrast-ratio assertion before ingesting a confirmed/refuted result.");`;
  }
  if (probe.probe_type === "overlap") {
    return `  const otherSelector = process.env.${probe.selector_env}_OTHER;
  test.skip(!otherSelector, "Set ${probe.selector_env}_OTHER to the comparison selector for overlap probes.");
  const other = page.locator(otherSelector).first();
  await expect(other, "AIVV overlap comparison selector must resolve.").toBeVisible();
  const boxes = await Promise.all([subject.boundingBox(), other.boundingBox()]);
  test.skip(!boxes[0] || !boxes[1], "AIVV overlap probe requires visible bounding boxes.");
  const [a, b] = boxes;
  const xOverlap = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const yOverlap = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  expect(xOverlap * yOverlap, "finding condition: rendered boxes overlap").toBeGreaterThan(0);`;
  }
  if (probe.probe_type === "scope-token") {
    return `  const tokenName = process.env.${probe.selector_env}_TOKEN;
  test.skip(!tokenName, "Set ${probe.selector_env}_TOKEN to the CSS custom property name for scope-token probes.");
  const value = await subject.evaluate((element, name) => window.getComputedStyle(element).getPropertyValue(name).trim(), tokenName);
  expect(value, "finding condition: scoped token is missing or unresolved at runtime").toBe("");`;
  }
  return `  // Keep the "finding condition:" label. Only a failure that starts with it can refute the finding:
  // expect(actual, "finding condition: what the finding claims").toBe(claimed);
  test.skip(true, "Manual runtime probe scaffold: inspect the rendered element and replace this skip with a project-specific finding-condition assertion.");`;
}

function emit(args) {
  const reviewPath = toAbsolute(args.review);
  const review = loadJson(reviewPath);
  const outDir = args.out_dir ? path.resolve(process.cwd(), args.out_dir) : defaultOutDir(review, reviewPath);
  fs.mkdirSync(outDir, { recursive: true });
  const findings = Array.isArray(review.findings) ? review.findings : [];
  const probes = findings.filter((finding) => isRuntimeEligible(review, finding)).map((finding) => probeForFinding(review, finding, outDir));
  const kept = [];
  for (const probe of probes) {
    const finding = findings.find((candidate) => findingId(candidate) === probe.finding_ref);
    const file = path.join(outDir, probe.filename);
    try {
      fs.writeFileSync(file, specBody(review, finding, probe), { flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      kept.push(file); // The user may have filled it in.
    }
  }
  const manifest = {
    schema_version: 1,
    review_id: review.id,
    generated_at: new Date().toISOString(),
    probes: probes.map(({ filename, selector_env, ...probe }) => probe)
  };
  writeJsonAtomic(path.join(outDir, "manifest.json"), manifest);
  const folder = projectPath(review, outDir);
  console.log(JSON.stringify({
    status: "emitted",
    manifest_path: path.join(outDir, "manifest.json"),
    probes: probes.length,
    kept,
    // --config with the folder, because Playwright ignores files outside the project's own test folder.
    run: `npx playwright test --config "${folder}" --reporter=json > "${folder}/results.json"`
  }, null, 2));
}

function defaultManifestPath(review) {
  return path.join(defaultOutDir(review), "manifest.json");
}

function basename(value) {
  return path.basename(String(value ?? "").replaceAll("\\", "/"));
}

function flattenPlaywrightResults(resultsJson) {
  const cases = [];
  function walk(node, inherited = {}) {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, inherited);
      return;
    }
    if (!isObject(node)) return;
    const next = {
      file: node.file ?? inherited.file,
      titlePath: [...(inherited.titlePath ?? []), typeof node.title === "string" ? node.title : null].filter(Boolean)
    };
    if (Array.isArray(node.tests)) {
      for (const testCase of node.tests) {
        // Playwright puts the title on the spec that holds the test, not on the test itself.
        const title = Array.isArray(testCase.titlePath)
          ? testCase.titlePath.at(-1)
          : testCase.title ?? next.titlePath.at(-1);
        cases.push({
          title,
          file: testCase.file ?? next.file,
          results: Array.isArray(testCase.results) ? testCase.results : [],
          expectedStatus: testCase.expectedStatus,
          annotations: Array.isArray(testCase.annotations) ? testCase.annotations : []
        });
      }
    }
    for (const key of ["suites", "specs", "projects"]) {
      if (Array.isArray(node[key])) walk(node[key], next);
    }
  }
  walk(resultsJson);
  return cases;
}

function resultMessage(testCase, outcomeReason) {
  const messages = [];
  if (outcomeReason) messages.push(outcomeReason);
  for (const result of testCase.results ?? []) {
    for (const error of result.errors ?? []) {
      if (error?.message) messages.push(error.message);
    }
    if (result.error?.message) messages.push(result.error.message);
    if (result.status) messages.push(`status:${result.status}`);
  }
  return stripVTControlCharacters([...new Set(messages)].join("; "));
}

export function mapRuntimeOutcome(status, polarity) {
  if (status === "skipped") return "skipped";
  if (status === "passed") return polarity === "healthy-invariant" ? "refuted" : "confirmed";
  if (status === "failed") return polarity === "healthy-invariant" ? "confirmed" : "refuted";
  return "error";
}

function hasExpectedFailureAnnotation(testCase) {
  return (testCase.annotations ?? []).some((annotation) => /^(fail|fixme)$/i.test(String(annotation?.type ?? annotation)));
}

function classifyPlaywrightCase(testCase, polarity) {
  if ((testCase.results ?? []).length !== 1) {
    return { outcome: "error", message: resultMessage(testCase, "multiple Playwright results/retries are not accepted for runtime evidence") };
  }
  const [result] = testCase.results;
  if (result.status === "skipped") {
    const reason = testCase.annotations.find((annotation) => annotation?.type === "skip")?.description;
    return { outcome: "skipped", message: resultMessage(testCase, reason) };
  }
  if (testCase.expectedStatus && testCase.expectedStatus !== "passed") {
    return { outcome: "error", message: resultMessage(testCase, `expectedStatus:${testCase.expectedStatus}`) };
  }
  if (hasExpectedFailureAnnotation(testCase)) {
    return { outcome: "error", message: resultMessage(testCase, "expected-failure annotation present") };
  }
  const failures = [result.error, ...(result.errors ?? [])].map((error) => stripVTControlCharacters(error?.message ?? ""));
  if (result.status === "failed" && !failures.some((message) => PROBE_CHECK_RE.test(message))) {
    return { outcome: "error", message: resultMessage(testCase, "The probe failed before its labelled check, so it says nothing about the finding") };
  }
  const outcome = mapRuntimeOutcome(result.status, polarity);
  return { outcome, message: resultMessage(testCase) };
}

function matchCaseIndexes(probe, cases, used) {
  const byTitle = cases
    .map((testCase, index) => ({ testCase, index }))
    .filter(({ testCase, index }) => !used.has(index) && testCase.title === probe.test_title)
    .map(({ index }) => index);
  if (byTitle.length > 0) return byTitle;
  const probeBase = basename(probe.spec_path);
  return cases
    .map((testCase, index) => ({ testCase, index }))
    .filter(({ testCase, index }) => !used.has(index) && basename(testCase.file) === probeBase)
    .map(({ index }) => index);
}

function appendUnique(array, value) {
  const next = Array.isArray(array) ? [...array] : [];
  if (!next.includes(value)) next.push(value);
  return next;
}

function timestampFromCase(testCase, ingestTime) {
  const result = testCase?.results?.[0];
  for (const value of [result?.startTime, result?.start_time, testCase?.startTime, testCase?.start_time]) {
    if (typeof value === "string" && isStrictRfc3339DateTime(value)) return new Date(value).toISOString();
  }
  return ingestTime;
}

function runtimeEvidenceFor({ review, finding, probe, testCase, classification, resultsPath, ingestTime }) {
  return {
    outcome: classification.outcome,
    source: "playwright-json",
    probe_id: probe.probe_id,
    review_id: review.id,
    finding_ref: probe.finding_ref,
    finding_fingerprint: probe.finding_fingerprint,
    assertion_polarity: probe.assertion_polarity,
    spec_path: probe.spec_path,
    result_path: resultsPath,
    test_title: probe.test_title,
    assertion_message: classification.message || undefined,
    ran_at: timestampFromCase(testCase, ingestTime),
    updated_at: ingestTime
  };
}

function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (!isObject(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, stripUndefined(item)]));
}

function verifyManifest(review, manifest) {
  if (manifest.schema_version !== 1) throw new Error("manifest.schema_version must be 1");
  if (manifest.review_id !== review.id) throw new Error(`manifest review_id ${manifest.review_id} does not match review id ${review.id}`);
  const byRef = new Map((review.findings ?? []).map((finding) => [findingId(finding), finding]));
  for (const probe of manifest.probes ?? []) {
    if (!POLARITY_ENUM.has(probe.assertion_polarity)) throw new Error(`probe ${probe.probe_id} has invalid assertion_polarity`);
    if (!PROBE_TYPE_ENUM.has(probe.probe_type)) throw new Error(`probe ${probe.probe_id} has invalid probe_type`);
    const finding = byRef.get(probe.finding_ref);
    if (!finding) throw new Error(`manifest probe ${probe.probe_id} references missing finding ${probe.finding_ref}`);
    if (finding.fingerprint !== probe.finding_fingerprint) {
      throw new Error(`manifest probe ${probe.probe_id} fingerprint mismatch for finding ${probe.finding_ref}`);
    }
  }
}

async function ingest(args) {
  const requested = toAbsolute(args.review);
  if (fs.lstatSync(requested).isSymbolicLink()) throw new Error('refusing to ingest into a symlinked review file');
  const reviewPath = fs.realpathSync(requested);
  for (let state = path.dirname(reviewPath); state !== path.dirname(state); state = path.dirname(state)) {
    const target = path.dirname(state);
    if (path.basename(state) !== 'state' || !/^[a-f0-9]{64}$/.test(path.basename(target)) ||
        path.basename(path.dirname(target)) !== 'targets') continue;
    const context = readStorageContext(path.join(target, 'target.json'));
    if (canonicalPath(context.state_dir) !== canonicalPath(state)) {
      throw new Error('review file belongs to a different storage context');
    }
    const relative = path.relative(state, reviewPath);
    return withStorageLock(context, () => {
      const file = validateContainedPath(path.join(context.state_dir, relative), context.state_dir);
      ingestReview(args, file);
    });
  }
  ingestReview(args, reviewPath);
}

function ingestReview(args, reviewPath) {
  const resultsPath = toAbsolute(args.results);
  const review = loadJson(reviewPath);
  const manifestPath = args.manifest ? toAbsolute(args.manifest) : defaultManifestPath(review);
  const manifest = loadJson(manifestPath);
  verifyManifest(review, manifest);

  const results = loadJson(resultsPath);
  const cases = flattenPlaywrightResults(results);
  // A test file that Playwright could not load has no result, only an entry here. The rest of its message is a list of folders.
  const loadErrors = (Array.isArray(results?.errors) ? results.errors : []).map((error) => error?.message?.split("\n")[0]).filter(Boolean);
  const used = new Set();
  const probesByRef = new Map((manifest.probes ?? []).map((probe) => [probe.finding_ref, probe]));
  const ingestTime = new Date().toISOString();
  const counts = { confirmed: 0, refuted: 0, skipped: 0, error: 0 };
  const warningsToAppend = [];

  const nextReview = structuredClone(review);
  for (const finding of nextReview.findings ?? []) {
    const probe = probesByRef.get(findingId(finding));
    if (!probe) continue;
    const matchIndexes = matchCaseIndexes(probe, cases, used);
    let testCase = null;
    let classification;
    if (matchIndexes.length === 0) {
      classification = loadErrors.length
        ? { outcome: "error", message: stripVTControlCharacters(loadErrors.join("; ")) }
        : { outcome: "skipped", message: "The results have no entry for this test" };
    } else if (matchIndexes.length > 1) {
      matchIndexes.forEach((index) => used.add(index));
      testCase = cases[matchIndexes[0]];
      classification = { outcome: "error", message: `Ambiguous Playwright result: ${matchIndexes.length} cases matched manifest-bound probe. Re-run with a single project or split results by manifest binding.` };
    } else {
      const [matchIndex] = matchIndexes;
      used.add(matchIndex);
      testCase = cases[matchIndex];
      classification = classifyPlaywrightCase(testCase, probe.assertion_polarity);
    }
    counts[classification.outcome] += 1;
    const checked = ({ outcome } = {}) => ["confirmed", "refuted"].includes(outcome);
    // A run that did not check the finding takes nothing away from an earlier one that did.
    if (!checked(classification) && checked(finding.runtime_evidence)) continue;
    finding.runtime_evidence = stripUndefined(runtimeEvidenceFor({
      review: nextReview,
      finding,
      probe,
      testCase,
      classification,
      resultsPath,
      ingestTime
    }));
    if (checked(classification)) {
      finding.epistemic_modes = appendUnique(finding.epistemic_modes, "runtime-probe");
      finding.evidence_modes_diversity = "multi-mode";
    }
  }

  cases.forEach((testCase, index) => {
    if (used.has(index)) return;
    warningsToAppend.push({
      kind: "runtime-evidence-orphan-result",
      detail: `Ignoring unmatched Playwright result: ${testCase.title ?? "(untitled)"}`,
      test_title: testCase.title ?? null,
      file: testCase.file ?? null
    });
  });

  nextReview.warnings = [...(Array.isArray(nextReview.warnings) ? nextReview.warnings : []), ...warningsToAppend];
  nextReview.runtime_evidence_ingest = {
    review_id: nextReview.id,
    results_path: resultsPath,
    manifest_path: manifestPath,
    counts,
    orphan_results: warningsToAppend.length,
    updated_at: ingestTime
  };

  const verdict = validateReviewRuntimeEvidence(nextReview);
  if (verdict.status !== "valid") {
    throw new Error(`candidate review failed runtime evidence validation: ${verdict.errors.join("; ")}`);
  }
  writeJsonAtomic(reviewPath, nextReview);
  console.log(JSON.stringify({ status: "ingested", counts, orphan_results: warningsToAppend.length }, null, 2));
}

export function validateRuntimeEvidenceObject(obj, review, finding) {
  const errors = [];
  if (!isObject(obj)) return ["runtime_evidence must be an object"];
  for (const field of ["outcome", "source", "probe_id", "review_id", "finding_ref", "finding_fingerprint", "assertion_polarity", "spec_path", "result_path", "test_title", "ran_at", "updated_at"]) {
    if (obj[field] === undefined || obj[field] === null || obj[field] === "") errors.push(`runtime_evidence.${field} is required`);
  }
  if (!OUTCOME_ENUM.has(obj.outcome)) errors.push(`invalid runtime_evidence.outcome: ${obj.outcome}`);
  if (!SOURCE_ENUM.has(obj.source)) errors.push(`invalid runtime_evidence.source: ${obj.source}`);
  if (!POLARITY_ENUM.has(obj.assertion_polarity)) errors.push(`invalid runtime_evidence.assertion_polarity: ${obj.assertion_polarity}`);
  if (review?.id && obj.review_id !== review.id) errors.push("runtime_evidence.review_id does not match review id");
  if (finding && obj.finding_ref !== findingId(finding)) errors.push("runtime_evidence.finding_ref does not match finding ref/id");
  if (finding?.fingerprint && obj.finding_fingerprint !== finding.fingerprint) errors.push("runtime_evidence.finding_fingerprint does not match finding fingerprint");
  for (const field of ["ran_at", "updated_at"]) {
    if (typeof obj[field] !== "string" || !isStrictRfc3339DateTime(obj[field])) errors.push(`runtime_evidence.${field} must be a valid RFC3339 date-time`);
  }
  return errors;
}

export function validateReviewRuntimeEvidence(review) {
  const errors = [];
  if (!isObject(review)) return { status: "invalid", errors: ["review must be an object"] };
  for (const finding of review.findings ?? []) {
    if (Object.hasOwn(finding, "runtime_evidence")) {
      errors.push(...validateRuntimeEvidenceObject(finding.runtime_evidence, review, finding).map((error) => `${findingId(finding) ?? "finding"}: ${error}`));
    }
    if (Object.hasOwn(finding, "epistemic_modes")) {
      if (!Array.isArray(finding.epistemic_modes)) {
        errors.push(`${findingId(finding) ?? "finding"}: epistemic_modes must be an array`);
      } else {
        const seenModes = new Set();
        for (const mode of finding.epistemic_modes) {
          if (typeof mode !== "string" || mode.trim() === "") {
            errors.push(`${findingId(finding) ?? "finding"}: epistemic_modes entries must be non-empty strings`);
          } else if (seenModes.has(mode)) {
            errors.push(`${findingId(finding) ?? "finding"}: epistemic_modes entries must be unique`);
          }
          seenModes.add(mode);
        }
      }
    }
    if (Object.hasOwn(finding, "evidence_modes_diversity") && !["single-mode", "multi-mode"].includes(finding.evidence_modes_diversity)) {
      errors.push(`${findingId(finding) ?? "finding"}: evidence_modes_diversity must be single-mode or multi-mode`);
    }
  }
  if (Object.hasOwn(review, "runtime_evidence_ingest")) {
    const ingest = review.runtime_evidence_ingest;
    if (!isObject(ingest)) {
      errors.push("runtime_evidence_ingest must be an object");
    } else {
      for (const field of ["review_id", "results_path", "manifest_path", "counts", "updated_at"]) {
        if (ingest[field] === undefined || ingest[field] === null || ingest[field] === "") errors.push(`runtime_evidence_ingest.${field} is required`);
      }
      if (ingest.review_id !== review.id) errors.push("runtime_evidence_ingest.review_id does not match review id");
      if (!isObject(ingest.counts)) {
        errors.push("runtime_evidence_ingest.counts must be an object");
      } else {
        for (const key of OUTCOME_ENUM) {
          if (!Number.isInteger(ingest.counts[key]) || ingest.counts[key] < 0) errors.push(`runtime_evidence_ingest.counts.${key} must be a non-negative integer`);
        }
      }
      if (typeof ingest.updated_at !== "string" || !isStrictRfc3339DateTime(ingest.updated_at)) {
        errors.push("runtime_evidence_ingest.updated_at must be a valid RFC3339 date-time");
      }
    }
  }
  return errors.length === 0 ? { status: "valid", errors: [] } : { status: "invalid", errors };
}

function validateCommand(args) {
  const review = loadJson(toAbsolute(args.review));
  const verdict = validateReviewRuntimeEvidence(review);
  console.log(JSON.stringify(verdict, null, 2));
  if (verdict.status !== "valid") process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  try {
    if (args.command === "emit") emit(args);
    if (args.command === "ingest") await ingest(args);
    if (args.command === "validate") validateCommand(args);
  } catch (error) {
    fail(error.message);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  await main();
}
