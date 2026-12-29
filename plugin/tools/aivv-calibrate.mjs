#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { canonicalPath, gitEnv, withExistingStorageReadLock, resolveStorage, readStorageContext } from "./storage-paths.mjs";
import { calibrationImportStatus, importedCalibration, isImportPathVisible } from "./state-import.mjs";

const CANONICAL_KINDS = [
  "false_positive",
  "dual_false_positive",
  "n_way_false_positive",
  "true_positive",
  "dual_true_positive",
  "n_way_true_positive_agreement",
  "false_negative",
  "bad_fix",
  "auto_deferred_at_cap",
  "review_meta",
  "fix_introduced_bug",
  "challenger_caught_issue",
  "challenger_false_positive",
  "recurring_class_missed",
  "challenge_budget_exhausted",
  "pre_write_validator_caught",
  "pre_write_validator_false_positive",
  "manual_bypass_approved",
  "pre_write_unsupported_shape",
];

const CONVERGENCE_PREFIXES = [
  "dual_false_positive_",
  "n_way_false_positive_",
  "dual_true_positive_",
  "n_way_true_positive_agreement_",
];

// How often each likelihood tier should turn out to have manifested.
const EXPECTED_RANGE = {
  CERTAIN: { min: 0.7, text: "expected at least 70%" },
  PROBABLE: { min: 0.5, text: "expected at least 50%" },
  POSSIBLE: { min: 0.2, max: 0.8, text: "expected 20% to 80%" },
  UNLIKELY: { max: 0.4, text: "expected at most 40%" },
};
const LIKELIHOOD_TIERS = Object.keys(EXPECTED_RANGE);

function usage() {
  return [
    "Usage: node <AIVV_ROOT>/tools/aivv-calibrate.mjs [--lens <lens>] [--target <dir> | --context <target.json>] [--raw]",
    "",
    "Reports on the calibration records of one project, for every lens unless one is named. It also",
    "reads old .aivv/calibration files of the project that were not imported. Nothing is changed.",
    "--raw prints the report as JSON.",
  ].join("\n");
}

function parseArgs(argv) {
  const args = { lens: null, target: null, context: null, raw: false, warnings: [] };
  const rest = argv.flatMap((arg) => /^--(lens|target|context)=/.test(arg) ? [arg.slice(0, arg.indexOf("=")), arg.slice(arg.indexOf("=") + 1)] : [arg]);
  let allLenses = false;
  while (rest.length) {
    const arg = rest.shift();
    if (arg === "--help" || arg === "-h") {
      console.log(usage());
      process.exit(0);
    } else if (["--lens", "--target", "--context"].includes(arg)) {
      const value = rest.shift();
      if (!value || value.startsWith("--")) throw new Error(`${arg} requires a value`);
      args[arg.slice(2)] = value;
    } else if (arg === "--all-lenses") allLenses = true;
    else if (arg === "--raw") args.raw = true;
    else if (arg === "--migrate") args.warnings.push("--migrate was removed: shared <lens>.jsonl files are read where they are");
    else args.warnings.push(`unknown flag ignored: ${arg}`);
  }
  if (allLenses && args.lens) {
    args.warnings.push(`--all-lenses set; ignoring --lens=${args.lens}`);
    args.lens = null;
  }
  return args;
}

function gitTopLevel(cwd) {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd, encoding: "utf8", env: gitEnv() });
  if (result.status !== 0) return null;
  return result.stdout.trim() || null;
}

function resolveTarget(explicitTarget) {
  if (explicitTarget) {
    const target = path.resolve(explicitTarget);
    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
      throw new Error(`--target path does not exist or is not a directory: ${explicitTarget}`);
    }
    return { target, warning: null };
  }
  const top = gitTopLevel(process.cwd());
  if (top) return { target: top, warning: null };
  return {
    target: process.cwd(),
    warning: "no project root inferred from cwd; using cwd and corpus may be empty",
  };
}

const isFile = (file) => Boolean(fs.statSync(file, { throwIfNoEntry: false })?.isFile());
const isDirectory = (dir) => Boolean(fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory());

// Every lens in one calibration directory with its files: `<lens>.jsonl` and `<lens>/*.jsonl`.
// Any name counts as a lens except `eval-runs`, which holds run summaries.
function lensSources(dir) {
  const sources = new Map();
  const jsonl = (at) => fs.readdirSync(at).filter((name) => name.endsWith(".jsonl") && isFile(path.join(at, name))).sort();
  const add = (lens, file) => { if (lens && lens !== "eval-runs") sources.set(lens, [...(sources.get(lens) ?? []), file]); };
  for (const name of jsonl(dir)) add(name.slice(0, -".jsonl".length), path.join(dir, name));
  for (const lens of fs.readdirSync(dir).filter((name) => isDirectory(path.join(dir, name)))) {
    for (const name of jsonl(path.join(dir, lens))) add(lens, path.join(dir, lens, name));
  }
  return sources;
}

function lensFiles(context, lens, warnings, includeActive) {
  const dirs = [...(includeActive ? [context.calibration_dir] : []), ...context.legacy_calibration_dirs]
    .filter((dir, index, list) => list.indexOf(dir) === index && isDirectory(dir)).map(lensSources);
  const imports = importedCalibration(context);
  const available = [...new Set(dirs.flatMap((sources) => [...sources.keys()]))].sort();
  const lenses = available.filter((name) => !lens || name === lens).map((name) => ({
    lens: name,
    sources: dirs.flatMap((sources) => sources.get(name) ?? []).filter((file) => {
      if (!isImportPathVisible(context, file)) return false;
      if (file.startsWith(`${context.calibration_dir}${path.sep}`)) return true;
      const imported = calibrationImportStatus(context, file, imports);
      if (imported.changed) warnings.push(`Imported legacy calibration changed; retained as historical input until explicit reconciliation: ${file}`);
      return !imported.covered;
    }),
  }));
  const looked = [context.calibration_dir, ...context.legacy_calibration_dirs].join(", ");
  return {
    lenses,
    message: lenses.length ? null
      : available.length ? `Lens '${lens}' not available in ${looked}. Available lenses: ${available.join(", ")}`
        : `No calibration records yet in ${looked}`,
  };
}

function parseJsonl(file) {
  const warnings = [];
  const records = [];
  const text = fs.readFileSync(file, "utf8");
  text.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return;
    try {
      const record = JSON.parse(line);
      if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("not a record");
      records.push(record);
    } catch {
      warnings.push(`malformed JSONL line ignored: ${file}:${index + 1}`);
    }
  });
  return { records, warnings };
}

function isOnSchemaKind(kind) {
  return CANONICAL_KINDS.includes(kind) || CONVERGENCE_PREFIXES.some((prefix) => kind.startsWith(prefix));
}

// Verdicts on review findings only: challengers and validators have kinds of their own.
function verdictCount(records, verdict) {
  const kind = new RegExp(`^(dual_|n_way_)?${verdict}($|_)`);
  return records.filter((record) => kind.test(String(record.kind || ""))).length;
}

function rate(numerator, denominator) {
  if (denominator < 5) return { insufficient_data: true, n: denominator, threshold: 5 };
  return { value: numerator / denominator, n: denominator };
}

function likelihoodCalibration(records) {
  const tiers = {};
  let totalEligible = 0;
  for (const tier of LIKELIHOOD_TIERS) {
    const eligible = records.filter((record) => record.likelihood === tier && ["observed", "not_observed"].includes(record.manifestation));
    const observed = eligible.filter((record) => record.manifestation === "observed").length;
    const notObserved = eligible.length - observed;
    totalEligible += eligible.length;
    tiers[tier] = {
      manifestation_observed: observed,
      manifestation_not_observed: notObserved,
      n: eligible.length,
      rate: eligible.length >= 10 ? observed / eligible.length : { insufficient_data: true, n: eligible.length, threshold: 10 },
      threshold_crossed: false,
    };
    const { min = 0, max = 1 } = EXPECTED_RANGE[tier];
    if (typeof tiers[tier].rate === "number") tiers[tier].threshold_crossed = tiers[tier].rate < min || tiers[tier].rate > max;
  }
  return {
    tiers,
    total_eligible: totalEligible,
    advisory_eligible: totalEligible >= 30,
    advisory_threshold: 30,
  };
}

function analyze(target, lens, records) {
  const recordsByKind = Object.fromEntries(CANONICAL_KINDS.map((kind) => [kind, 0]));
  const offSchemaKinds = {};
  for (const record of records) {
    const kind = String(record.kind || "");
    if (CANONICAL_KINDS.includes(kind)) recordsByKind[kind] += 1;
    else if (!isOnSchemaKind(kind)) offSchemaKinds[kind || "(missing-kind)"] = (offSchemaKinds[kind || "(missing-kind)"] || 0) + 1;
  }
  const fp = verdictCount(records, "false_positive");
  const tp = verdictCount(records, "true_positive");
  // Rejections are recorded as they happen and confirmations only on purpose, so
  // the split between them says nothing until both exist.
  const judged = (count) => tp ? rate(count, fp + tp) : { insufficient_data: true, n: fp, threshold: 5, reason: "no confirmed findings recorded" };
  const reviewMeta = records.filter((record) => record.kind === "review_meta");
  const findingsSum = reviewMeta.reduce((sum, record) => sum + (Number.isFinite(record.findings_produced) ? record.findings_produced : 0), 0);
  const tradeOffsAccepted = records.filter((record) => /by-design|deliberate trade-off|intentional safety/i.test(String(record.evidence || ""))).length;
  const result = {
    target,
    lens,
    records_by_kind: recordsByKind,
    rates: {
      rejected: fp > findingsSum ? { denominator_unavailable: true, rejected: fp, reason: "some reviews did not record how many findings they produced" }
        : { ...rate(fp, findingsSum), rejected: fp },
      fp_rate: judged(fp),
      tp_rate: judged(tp),
      findings_per_review: reviewMeta.length > 0
        ? { value: findingsSum / reviewMeta.length, reviews: reviewMeta.length, findings_sum: findingsSum }
        : { denominator_unavailable: true, reason: "no review_meta records" },
    },
    likelihood_calibration: likelihoodCalibration(records),
    trade_offs_accepted: tradeOffsAccepted,
    scope: "target-only",
  };
  if (Object.keys(offSchemaKinds).length > 0) result.off_schema_kinds = offSchemaKinds;
  return result;
}

const percent = (value) => `${Math.round(value * 100)}%`;

function formatReport({ target, lens, rates, likelihood_calibration, trade_offs_accepted, records_by_kind, off_schema_kinds = {} }) {
  const { rejected, tp_rate: real, findings_per_review: reviews } = rates;
  const kinds = [...Object.entries(records_by_kind).filter(([, count]) => count > 0), ...Object.entries(off_schema_kinds).map(([kind, count]) => [kind, `${count} (an unknown kind)`])];
  return [
    `Calibration of ${target}, lens: ${lens}`,
    "",
    `Reviews: ${reviews.denominator_unavailable ? "none recorded" : `${reviews.reviews}, with ${reviews.value.toFixed(1)} findings on average`}`,
    `Rejected findings: ${rejected.rejected}${rejected.denominator_unavailable ? `, but ${rejected.reason}` : ` of ${rejected.n}${rejected.insufficient_data ? "" : ` (${percent(rejected.value)})`}`}`,
    ...(trade_offs_accepted ? [`Rejected as a deliberate choice: ${trade_offs_accepted}`] : []),
    `Judged findings: ${!real.n ? "none" : real.reason ? `${real.n}, but nobody confirmed one, so there is no rate` : real.insufficient_data ? `${real.n}, too few for a rate`
      : `${Math.round(real.value * real.n)} of ${real.n} were real problems (${percent(real.value)})`}`,
    "",
    "Problems that really happened, by the likelihood that the reviewer gave them:",
    ...Object.entries(likelihood_calibration.tiers).map(([tier, { manifestation_observed: seen, n, rate: share, threshold_crossed }]) => `  ${tier}: ${!n ? "no record"
      : `${seen} of ${n}${share.insufficient_data ? ", too few for a rate" : ` (${percent(share)})`}${threshold_crossed ? `, ${EXPECTED_RANGE[tier].text}` : ""}`}`),
    "",
    "Records:",
    ...(kinds.length ? kinds.map(([kind, count]) => `  ${kind}: ${count}`) : ["  none"]),
  ].join("\n");
}

// A review counts once, even when the same record reaches the report through two files.
function dedupeReviewMeta(records) {
  const seen = new Set();
  const out = [];
  for (const r of records) {
    if (r && r.kind === "review_meta" && typeof r.review_id === "string") {
      if (seen.has(r.review_id)) continue;
      seen.add(r.review_id);
    }
    out.push(r);
  }
  return out;
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
    const boundContext = args.context ? readStorageContext(args.context) : null;
    if (args.target && boundContext && canonicalPath(args.target) !== boundContext.target) throw new Error("storage-context-target-mismatch");
    const resolved = resolveTarget(args.target || boundContext?.target);
    if (resolved.warning) args.warnings.push(resolved.warning);
    const context = boundContext || resolveStorage({ target: resolved.target });
    const readSnapshot = (includeActive) => {
      const selection = lensFiles(context, args.lens, args.warnings, includeActive);
      for (const item of selection.lenses) {
        item.records = [];
        for (const source of item.sources) {
          const parsed = parseJsonl(source);
          args.warnings.push(...parsed.warnings);
          item.records.push(...parsed.records);
        }
      }
      return selection;
    };
    const selection = withExistingStorageReadLock(context, () => readSnapshot(true)) || readSnapshot(false);
    if (selection.message) {
      if (args.raw) console.log(JSON.stringify({ target: resolved.target, message: selection.message, warnings: args.warnings }, null, 2));
      else console.log([...args.warnings.map((w) => `warning: ${w}`), selection.message].join("\n"));
      return;
    }
    const results = selection.lenses.map(({ lens, records }) => analyze(resolved.target, lens, dedupeReviewMeta(records)));
    if (args.raw) {
      const payload = args.lens ? results[0] : [...results, { total_lenses_analyzed: results.length }];
      if (args.warnings.length > 0) {
        if (Array.isArray(payload)) payload.unshift({ warnings: args.warnings });
        else payload.warnings = args.warnings;
      }
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    const warningBlock = args.warnings.map((w) => `warning: ${w}`);
    console.log([...warningBlock, ...results.map(formatReport)].join("\n\n"));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

main();
