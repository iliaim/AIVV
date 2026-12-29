#!/usr/bin/env node
// Matches decisions and fixes that earlier versions saved to today's findings and reviews.
// It only reads: saved records keep their original bytes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

import { reviewFindingFingerprint } from "./pre-write-validator.mjs";
import { canonicalPath, withExistingStorageReadLock, readStorageContext, resolveStorage } from "./storage-paths.mjs";
import { isImportPathVisible } from "./state-import.mjs";

const USAGE = "Usage: node <AIVV_ROOT>/tools/state-compat-index.mjs --registry-for-matching [--context <file> | --target <dir>] [--pretty]\n";

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") args.help = true;
    else if (arg === "--context") args.context = argv[++index];
    else if (arg === "--target") args.target = argv[++index];
    else if (arg === "--registry-for-matching") args.registryForMatching = true;
    else if (arg === "--pretty") args.pretty = true;
    else throw new Error(`Unknown arg: ${arg}`);
  }
  if (!args.help && !args.registryForMatching) throw new Error("--registry-for-matching is required");
  return args;
}

/** A derived matching view only. Never persist aliases or change approval fields. */
export function registryForMatching(registry, target) {
  if (!registry || typeof registry !== "object" || Array.isArray(registry) || !Array.isArray(registry.entries)) throw new Error("REGISTRY_CORRUPT: registry must contain an entries array");
  if (registry.schema_version !== undefined && (!Number.isInteger(registry.schema_version) || registry.schema_version < 1 || registry.schema_version > 2)) throw new Error("SCHEMA_NEWER_REQUIRED: unsupported wont-fix registry schema");
  const view = structuredClone(registry);
  const warnings = [];
  view.entries = view.entries.flatMap((entry, entryIndex) => {
    const skip = (reason) => { warnings.push({ code: "WONT_FIX_COMPAT_SKIP_MALFORMED", entry_index: entryIndex, reason }); return []; };
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(entry.fingerprint ?? "")) return skip("invalid fingerprint entry");
    entry.matching_fingerprints = [entry.fingerprint];
    if (!Object.hasOwn(entry, "updated_at_schema_v3") && /^[0-9a-f]{64}$/i.test(entry.fingerprint)) {
      if (typeof entry.file_path !== "string" || !entry.file_path.trim() || typeof entry.description !== "string" || !entry.description.trim()) return skip("legacy entry requires file_path and description");
      // Whitespace inside a file name counts.
      let file = path.posix.normalize(entry.file_path.replaceAll("\\", "/")).replace(/^(?:\.\/)+/, "");
      const project = path.posix.normalize(String(target).replaceAll("\\", "/")).replace(/\/+$/, "");
      if (project && file.startsWith(`${project}/`)) file = file.slice(project.length + 1);
      const derived = reviewFindingFingerprint({ file, description: entry.description });
      if (!entry.matching_fingerprints.includes(derived)) entry.matching_fingerprints.push(derived);
    }
    return [entry];
  });
  view.warnings = [...(Array.isArray(view.warnings) ? view.warnings : []), ...warnings];
  return view;
}

function savedRegistryForMatching(context) {
  const file = path.join(context.state_dir, "wont-fix-registry.json");
  const empty = { entries: [], warnings: [] };
  return withExistingStorageReadLock(context, () => {
    if (!isImportPathVisible(context, file)) throw new Error("STATE_IMPORT_PENDING: selected registry requires import recovery");
    if (!fs.existsSync(file)) return empty;
    let registry;
    try { registry = JSON.parse(fs.readFileSync(file, "utf8")); } catch { throw new Error("REGISTRY_CORRUPT: selected registry is not valid JSON"); }
    return registryForMatching(registry, context.target);
  }) || empty;
}

/** The review that a fix log belongs to, or "". Earlier versions named it in other fields. */
export function effectiveSourceReviewId(fix) {
  const text = (value) => typeof value === "string" && value.trim() ? value : undefined;
  const id = text(fix.source_review_id)
    ?? text(fix.review_id_consumed)
    ?? (fix.source === "review_id" ? text(fix.review_id) : undefined)
    ?? /(?:^|\s)--review-id=([^\s]+)/.exec(text(fix.source_argument) ?? "")?.[1]
    ?? "";
  return id.trim().replace(/^review-/, "");
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) return void process.stdout.write(USAGE);
    const context = args.context ? readStorageContext(args.context) : resolveStorage({ target: args.target });
    if (args.context && args.target && canonicalPath(args.target) !== context.target) throw new Error("storage-context-target-mismatch");
    process.stdout.write(`${JSON.stringify(savedRegistryForMatching(context), null, args.pretty ? 2 : 0)}\n`);
  } catch (error) {
    process.stderr.write(`state-compat-index: error: ${error.message}\n`);
    process.exit(2);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main();
}
