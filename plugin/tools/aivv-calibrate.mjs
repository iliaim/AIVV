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
    "Reports on one project's calibration records, for every lens unless one is named: its",
    "external store, plus any legacy .aivv/calibration files that have not been imported into it.",
    "Reading changes nothing.",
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

function formatRate(item) {
  if (item.insufficient_data) return `insufficient_data (${item.reason ?? `N=${item.n}, threshold=${item.threshold}`})`;
  return `${Math.round(item.value * 100)}% (N=${item.n})`;
}

function formatLikelihood(tier, item) {
  if (typeof item.rate === "number") {
    return `${item.manifestation_observed}/${item.n} manifestation observed (${Math.round(item.rate * 100)}%)${item.threshold_crossed ? ` - ${EXPECTED_RANGE[tier].text}` : ""}`;
  }
  return `${item.manifestation_observed}/${item.n} manifestation observed (insufficient_data; threshold=${item.rate.threshold})`;
}

function formatHuman(result, emptyCorpus) {
  const lines = [`Calibration analytics for ${result.target} (lens: ${result.lens})`, ""];
  lines.push("Records by kind:");
  const present = Object.entries(result.records_by_kind).filter(([, count]) => count > 0);
  if (emptyCorpus) lines.push("  (empty corpus - 0 records)");
  else if (present.length === 0) lines.push("  (no canonical records)");
  else for (const [kind, count] of present) lines.push(`  ${kind}: ${count}`);
  if (result.off_schema_kinds) {
    const total = Object.values(result.off_schema_kinds).reduce((sum, count) => sum + count, 0);
    lines.push(`  (off-schema): ${total}`);
  }
  const { rejected } = result.rates;
  lines.push("", "Rates:");
  lines.push(`  Rejected findings: ${rejected.denominator_unavailable ? `${rejected.rejected} (${rejected.reason})`
    : `${rejected.rejected} of ${rejected.n} (${rejected.insufficient_data ? "too few to rate" : `${Math.round(rejected.value * 100)}%`})`}`);
  lines.push(`  FP rate (FP family / (FP + TP)): ${formatRate(result.rates.fp_rate)}`);
  lines.push(`  TP rate (TP family / (FP + TP)): ${formatRate(result.rates.tp_rate)}`);
  if (result.rates.findings_per_review.denominator_unavailable) {
    lines.push("  Findings per review: denominator unavailable (no review_meta records)");
  } else {
    const trend = result.rates.findings_per_review;
    lines.push(`  Findings per review: ${trend.value.toFixed(2)} (S=${trend.findings_sum}, R=${trend.reviews})`);
  }
  lines.push("", "Likelihood calibration by manifestation:");
  for (const tier of LIKELIHOOD_TIERS) lines.push(`  ${tier}: ${formatLikelihood(tier, result.likelihood_calibration.tiers[tier])}`);
  lines.push(`  Advisory eligibility: ${result.likelihood_calibration.advisory_eligible ? "eligible" : "insufficient_data"} (total N=${result.likelihood_calibration.total_eligible}, threshold=${result.likelihood_calibration.advisory_threshold})`);
  lines.push("", "Schema conformance:");
  if (!result.off_schema_kinds) lines.push("  All records on-schema.");
  else for (const [kind, count] of Object.entries(result.off_schema_kinds)) lines.push(`  ${kind}: ${count} - operator-extension; consider proposing schema graduation if pattern persists`);
  lines.push("", `Trade-offs accepted (heuristic by-design / deliberate / intentional substring): ${result.trade_offs_accepted}`);
  lines.push("", "Scope: this project only. AIVV does not combine calibration across projects.");
  return lines.join("\n");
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
    const blocks = results.map((result, index) => formatHuman(result, selection.lenses[index].records.length === 0));
    if (!args.lens) blocks.push(`Total lenses analyzed: ${results.length}`);
    console.log([...warningBlock, ...blocks].join(warningBlock.length ? "\n\n" : "\n\n---\n\n"));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}

main();
