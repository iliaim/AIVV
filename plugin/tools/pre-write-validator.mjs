#!/usr/bin/env node
// Decides whether a fix may be written, and whether a review or a fix log may be saved.
// .aivv/schemas describes the shape of each record. This file holds the rules that join its parts.
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { validateReviewRuntimeEvidence } from "./runtime-evidence.mjs";
import { loadSchema, schemaProblems } from "./schema-check.mjs";
import { canonicalPath } from "./storage-paths.mjs";

const plainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const filled = (value) => typeof value === "string" && value.trim() !== "";
const list = (value) => (Array.isArray(value) ? value : []);
const quoted = (values) => values.map((value) => JSON.stringify(value)).join(", ");

const pass = () => ({ status: "pass", reason: "pass" });
const halt = (reason, detail) => ({ status: "halt", reason, detail });
const problem = (reason, at, text) => ({ reason, at, text });

// A halt names every problem, one on each line. Its reason is that of the first.
function verdictOf(problems) {
  if (problems.length === 0) return pass();
  return halt(problems[0].reason, [...new Set(problems.map(({ at, text }) => `${at}: ${text}`))].join("\n"));
}

function mustEqual(reason, at, value, expected) {
  return isDeepStrictEqual(value, expected) ? [] : [problem(reason, at, `must be ${JSON.stringify(expected)}, got ${JSON.stringify(value)}`)];
}

// --- The shape of a log

const SHAPE_REASONS = {
  "review-log-finding-evidence-invalid": "review-log-finding-modern-evidence-invalid",
  "fix-log-rework-retry-count-invalid": "fix-log-rework-retry-state-invalid",
  "fix-log-max-rework-retries-invalid": "fix-log-rework-retry-state-invalid",
};

// "$.findings[0].impact" gives review-log-finding-impact-invalid; "$.authorized_scope.goal" gives fix-log-authorized-scope-invalid.
function shapeReason(kind, at) {
  const finding = kind === "review-log" && /^\$\.findings\[\d+\](?:\.(\w+))?/.exec(at);
  const name = finding ? `finding-${finding[1] ?? "object"}` : /^\$\.(\w+)/.exec(at)?.[1] ?? "object";
  const reason = `${kind}-${name.replaceAll("_", "-")}-invalid`;
  return SHAPE_REASONS[reason] ?? reason;
}

function shapeProblems(kind, log) {
  const schema = loadSchema(`${kind}.json`);
  const order = Object.keys(schema.properties);
  const rank = ({ at }) => order.indexOf(/^\$\.(\w+)/.exec(at)?.[1]);
  return [schema, schema.definitions.new_log].flatMap((part) => schemaProblems(part, log, schema))
    .sort((a, b) => rank(a) - rank(b))
    .map(({ at, text }) => problem(shapeReason(kind, at), at, text));
}

// --- Paths

const PROTECTED_NAME = /^(?:\.git|\.ssh|\.aws|\.kube|node_modules|secrets|credentials\.json|\.env.*|id_(?:rsa|dsa|ecdsa|ed25519).*|.*\.(?:pem|key|p12|pfx))$/i;
const SHAREABLE_NAME = /^\.env\.(?:example|sample|template)$|\.pub$/i;

// Null when value is not a plain path inside the project. Brackets stand for themselves, as in the route folder [roomId].
function projectPath(value, allowRoot = false) {
  if (!filled(value)) return null;
  const slashed = value.trim().replaceAll("\\", "/");
  if (slashed.startsWith("/") || /^[A-Za-z]:/.test(slashed) || slashed.split("/").includes("..") || /[*?\0]/.test(slashed)) return null;
  const normal = path.posix.normalize(slashed).replace(/(?<=.)\/+$/, "");
  return normal === "." && !allowRoot ? null : normal;
}

// Letter case is ignored because some file systems ignore it.
function sameOrInside(target, boundary) {
  return boundary === "." || `${target}/`.toLowerCase().startsWith(`${boundary}/`.toLowerCase());
}

function pathProblem(file, project, at) {
  const refuse = (text, place = at) => problem("unsupported-risky-path", place, text);
  const relative = projectPath(file);
  if (relative === null) return refuse(`must be a path inside the project without "..", wildcards or a drive letter, got ${JSON.stringify(file)}`);
  const parts = relative.split("/");
  const secret = parts.find((part) => PROTECTED_NAME.test(part) && !SHAREABLE_NAME.test(part));
  if (secret) return refuse(`${secret} is protected, because it can hold secrets or tool data`);
  if (project === undefined) return null;
  let current;
  try {
    current = fs.realpathSync(project);
    fs.readdirSync(current);
  } catch (error) {
    return refuse(`is not a readable folder (${error.code ?? error.message})`, "$.target_project");
  }
  for (const part of parts) {
    current = path.join(current, part);
    let entry;
    try {
      entry = fs.lstatSync(current, { throwIfNoEntry: false });
    } catch (error) {
      return refuse(`cannot be checked (${error.code})`);
    }
    if (!entry) break;
    if (entry.isSymbolicLink()) return refuse(`goes through the symlink ${part}, which can lead out of the project`);
  }
  return null;
}

function scopePathProblems(scope) {
  return ["included_paths", "excluded_paths"].flatMap((field) => scope[field].flatMap((entry, index) => (projectPath(entry, true) !== null ? []
    : [problem("fix-log-authorized-path-boundary-invalid", `$.authorized_scope.${field}[${index}]`,
      `must be a path inside the project or ".", without ".." or wildcards, got ${JSON.stringify(entry)}`)])));
}

function boundaryProblem(file, scope, at) {
  const inside = (boundary) => sameOrInside(projectPath(file), projectPath(boundary, true));
  const excluded = scope.excluded_paths.find(inside);
  if (excluded !== undefined) return problem("fix-log-write-target-explicitly-excluded", at, `${file} is in excluded_paths (${excluded})`);
  if (scope.included_paths.length === 0 || scope.included_paths.some(inside)) return null;
  return problem("fix-log-write-target-outside-explicit-inclusions", at, `${file} is outside included_paths (${scope.included_paths.join(", ")})`);
}

export const parentOf = (id) => id.replace(/-(?:cls[1-9]\d*|cls-overflow|sib[1-9]\d*)$/, "");

function outsideScope(scope, id, at) {
  if (scope.finding_ids.includes(id) || scope.finding_ids.includes(parentOf(id))) return [];
  return [problem("fix-log-finding-outside-authorized-scope", at,
    `${id} is neither a selected finding (${scope.finding_ids.join(", ")}) nor a -cls<N>, -cls-overflow or -sib<N> finding of one`)];
}

// --- Write intents

export const sha256 = (text) => crypto.createHash("sha256").update(text ?? "", "utf8").digest("hex");

export function editFrame({ old_string: before = "", new_string: after = "" }) {
  return `old_bytes=${Buffer.byteLength(before)}\n${before}\nnew_bytes=${Buffer.byteLength(after)}\n${after}`;
}

export const multiEditSha = (edits) => sha256(edits.map(editFrame).join("\n--aivv-edit-boundary--\n"));

export function intentSha(intent) {
  const edits = list(intent.proposed_edits);
  return edits.length > 0 ? multiEditSha(edits) : sha256(intent.exact_content_or_patch);
}

export const KIND_OF_BRANCH = { A: "generated_patch", "C-fallthrough-A": "generated_patch", B: "verbatim_doc_content", D: "process_rule_content" };

function intentProblems(intent, at) {
  const schema = loadSchema("fix-log.json");
  const reason = (inner) => (/^\$\.proposed_edits\[/.test(inner) ? "write-intent-edit-shape-invalid"
    : inner.startsWith("$.proposed_edits") ? "no-pre-write-inspectable-intent" : "write-intent-required-field-missing");
  const problems = schemaProblems(schema.properties.write_intents.items, intent, schema)
    .map(({ at: inner, text }) => problem(reason(inner), at + inner.slice(1), text));
  if ((list(intent.proposed_edits).length > 0) === (typeof intent.exact_content_or_patch === "string")) {
    problems.push(problem("no-pre-write-inspectable-intent", at, "needs its new content in either proposed_edits or exact_content_or_patch"));
  }
  const kind = KIND_OF_BRANCH[intent.branch];
  if (kind && intent.kind !== kind) problems.push(problem("branch-kind-mismatch", `${at}.kind`, `must be "${kind}" for branch ${intent.branch}`));
  return problems;
}

function* everyValue(value) {
  yield value;
  if (value !== null && typeof value === "object") for (const item of Object.values(value)) yield* everyValue(item);
}

function byteProblems(intent, at) {
  const problems = [];
  const compare = (recorded, live, place) => {
    if (recorded !== live) problems.push(problem("stale-write-intent-content-mismatch", place, `is not the hash of the content of ${intent.id}, which is ${live}`));
  };
  compare(intent.content_sha, intentSha(intent), `${at}.content_sha`);
  list(intent.proposed_edits).forEach((edit, index) => {
    if (edit.content_sha !== undefined) compare(edit.content_sha, sha256(editFrame(edit)), `${at}.proposed_edits[${index}].content_sha`);
  });
  if ([...everyValue(intent)].some((value) => typeof value === "string" && value.includes("\0"))) {
    problems.push(problem("unsupported-risky-shape", at, "holds a NUL byte; only text can be written"));
  }
  return problems;
}

const unixLines = (text) => text.replaceAll("\r\n", "\n");

const editsOf = (intent) => list(intent.proposed_edits).map((edit) => [unixLines(edit.old_string), unixLines(edit.new_string)]);
const timesIn = (text, part) => text.split(part).length - 1;
const isWritten = (text, from, to) => (from === "" ? text === to : to !== "" && text.includes(to) && (to.includes(from) || !text.includes(from)));

// The file as it was before an intent that is written already. null means that there is no file.
function withoutIntent(file, intent) {
  if (file === null) return null;
  const edits = editsOf(intent);
  if (edits.length === 0) return file === unixLines(intent.exact_content_or_patch) ? null : file;
  return edits.reduceRight((text, [from, to]) => {
    if (text === null || !isWritten(text, from, to)) return text;
    if (from === "") return intent.operation === "create" ? null : "";
    const earlier = text.replace(to, () => from);
    return timesIn(earlier, from) === 1 ? earlier : text;
  }, file);
}

// Gives { text }, the file as it will be, or { at, problem } when the intent does not fit the file.
// before is null when there is no file. A change that is already in the file fits, but not a reverse: that its old
// text is missing can also mean that somebody changed it, or that a later change of the run stands in between.
function applyIntent(intent, before, isReverse = false) {
  const edits = editsOf(intent);
  if (before === null && intent.operation !== "create") return { at: "target_file", problem: `does not exist, so operation must be "create", got "${intent.operation}"` };
  if (edits.length === 0) {
    const text = unixLines(intent.exact_content_or_patch);
    return !before || text === before ? { text } : { at: "operation", problem: 'is "create", but the file already has other content' };
  }
  let text = before ?? "";
  for (const [index, [from, to]] of edits.entries()) {
    if (!isReverse && isWritten(text, from, to)) continue;
    const times = from === "" ? Number(text === "") : timesIn(text, from);
    if (times !== 1) {
      return { at: `proposed_edits[${index}].old_string`, problem: from === "" ? "is empty, but the file already has content"
        : times === 0 && isReverse ? "is not in the file now; it is taken back already, or its place was changed"
        : times === 0 ? `is not in the file${to === "" ? "; if this run has deleted it already, keep a line next to it in both strings" : ""}` : `is in the file ${times} times; add the text around it until it is there once` };
    }
    text = text.replace(from, () => to);
  }
  return { text };
}

// --- What the written files hold

const SHELL_CHECKERS = { bash: [["bash"]], shell: [["bash"]], zsh: [["zsh"]], sh: [["dash"], ["busybox", "sh"], ["sh"]] };
const LANGUAGE_CHECKS = {
  json: ["jq-parses"],
  jsonschema: ["jq-parses", "schema-coherence"],
  ...Object.fromEntries(Object.keys(SHELL_CHECKERS).map((language) => [language, ["shell-syntax-valid"]])),
};

// The language of a file that is not Markdown, when it is one that can be checked.
function languageOf(file, text) {
  if (/\.json$/i.test(file)) return "json";
  const [firstLine] = /^#!.*/.exec(text) ?? [];
  if (firstLine) return /\b(?:bash|zsh|sh)\b/.exec(firstLine)?.[0];
  return /\.zsh$/i.test(file) ? "zsh" : /\.(?:ba)?sh$/i.test(file) ? "bash" : undefined;
}

function fences(text) {
  return [...text.matchAll(/^[ \t]*(`{3,})([^\n`]*)\n([\s\S]*?)^[ \t]*\1`*[ \t]*$/gm)].map(({ 0: source, 2: info, 3: body, index }) => {
    const language = info.trim().split(/\s/)[0].toLowerCase();
    return { source, language, body, name: `the ${language} block on line ${text.slice(0, index).split("\n").length}`, checks: LANGUAGE_CHECKS[language] };
  }).filter(({ checks }) => checks);
}

// One JSON value, or one on each line as in JSONL.
function readJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    try {
      return text.split("\n").filter((line) => line.trim()).map((line) => JSON.parse(line));
    } catch {
      throw error;
    }
  }
}

const valueAt = (value, keys) => keys.reduce((part, key) => part?.[key], value);

function coherenceTexts(schema) {
  const texts = [];
  const seen = new Set();
  const walk = (value, prefix) => {
    for (const [key, item] of plainObject(value) ? Object.entries(value) : []) {
      const name = prefix + key;
      if (seen.has(name)) texts.push(`defines ${name} twice, once with a dotted key and once nested`);
      seen.add(name);
      walk(item, `${name}.`);
    }
  };
  walk(schema, "");
  for (const ref of [...everyValue(schema)].map((value) => value?.$ref)) {
    if (typeof ref !== "string" || !ref.startsWith("#/")) continue;
    const keys = ref.slice(2).split("/").map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
    if (valueAt(schema, keys) === undefined) texts.push(`has a $ref to ${ref}, which it does not define`);
  }
  const required = plainObject(schema?.properties) ? list(schema.required) : [];
  return texts.concat(required.filter((name) => !Object.hasOwn(schema.properties, name)).map((name) => `requires ${name}, which is not in its properties`));
}

// The text comes from a file: in a sandbox that refuses shutdown(2), such as Codex's, a pipe to a
// synchronous child never ends.
function runOn(text, command, args, options) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "aivv-check-"));
  try {
    fs.writeFileSync(path.join(folder, "text"), text);
    const input = fs.openSync(path.join(folder, "text"));
    try {
      return spawnSync(command, args, { encoding: "utf8", stdio: [input, "pipe", "pipe"], ...options });
    } finally {
      fs.closeSync(input);
    }
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
}

// Null when the text is valid, undefined when this host has no checker for the language.
function shellProblem(text, language, timeout) {
  for (const [command, ...args] of SHELL_CHECKERS[language] ?? []) {
    const { error, status, stderr } = runOn(text, command, [...args, "-n"], { timeout });
    if (error?.code === "ENOENT") continue;
    if (error?.code === "ETIMEDOUT") {
      return ["shell-checker-timeout", `was not checked: ${command} did not finish within ${timeout} ms; rerun the validator when the host is less busy`];
    }
    // Bash 3.2, the one of macOS, names an array without its end and yet ends with 0.
    if (status === 0 && !stderr.includes("unexpected EOF")) return null;
    return ["shell-syntax-invalid", `is not valid ${language} (${stderr.trim().split("\n")[0]}); quote a placeholder such as '<file>', or label the block text`];
  }
  return undefined;
}

function partProblems({ name, language, body, checks }, at, { checkerTimeoutMs, notChecked }) {
  const problems = [];
  if (checks.includes("shell-syntax-valid")) {
    const found = shellProblem(body, language, checkerTimeoutMs);
    if (found === undefined) notChecked.push(name);
    else if (found) problems.push(problem(found[0], at, `${name} ${found[1]}`));
  }
  if (!checks.includes("jq-parses") && !checks.includes("schema-coherence")) return problems;
  let value;
  try {
    value = readJson(body);
  } catch (error) {
    return [...problems, problem("pre-write-validate-jq-empty-failed", at, `${name} is not valid JSON (${error.message}); correct it, or label the block jsonc or text`)];
  }
  if (checks.includes("schema-coherence")) problems.push(...coherenceTexts(value).map((need) => problem("schema-coherence-failed", at, `${name} ${need}`)));
  return problems;
}

// In Markdown this reads the code blocks that a write adds or changes. A JSON file or a shell script is
// read whole, unless it was not valid before. An intent can ask for a check of any other file.
function contentProblems(intent, before, text, at, { project, textOf, ...options }) {
  const asserted = intent.pre_write_assertions;
  const problems = [];
  let parts;
  if (/\.(?:md|mdx|mdc|markdown)$/i.test(intent.target_file)) {
    const old = new Set(fences(before ?? "").map(({ source }) => source));
    parts = fences(text).filter(({ source }) => !old.has(source));
  } else {
    const language = asserted.find(({ args }) => args?.language)?.args.language ?? languageOf(intent.target_file, text);
    const part = { name: intent.target_file, language, body: text, checks: LANGUAGE_CHECKS[language] ?? [] };
    const valid = before === null || partProblems({ ...part, body: before }, at, { ...options, notChecked: [] }).length === 0;
    parts = [{ ...part, checks: [...(valid ? part.checks : []), ...asserted.map(({ kind }) => kind)] }];
  }
  for (const part of parts) problems.push(...partProblems(part, at, options));
  for (const { kind, args } of asserted) {
    if (kind !== "schema-coherence" || !filled(args?.parent_schema_path) || !filled(args.expected_nest_path)) continue;
    const { parent_schema_path: file, expected_nest_path: nest } = args;
    const place = `${at}.pre_write_assertions`;
    const risky = pathProblem(file, project, place);
    let found;
    try {
      if (!risky) found = valueAt(readJson(textOf(projectPath(file))), nest.split("."));
    } catch {}
    if (found === undefined) problems.push(risky ?? problem("schema-coherence-failed", place, `${file} is not a JSON file that has ${nest}`));
  }
  return problems;
}

// --- One batch of writes

const STORAGE = fileURLToPath(new URL("storage-paths.mjs", import.meta.url));

// The saved fix log of the run. A proposal may come before the first save.
function savedPlan(fixture, contextFile, proposalOnly) {
  const refuse = (cause, at, text) => ({ problems: [problem(`fix-log-authorized-scope-${cause}`, at, text)] });
  const [wrongId] = schemaProblems(loadSchema("fix-log.json").properties.id, fixture.invocation_id);
  if (wrongId) return refuse("invocation-invalid", "$.invocation_id", wrongId.text);
  let context;
  try {
    context = JSON.parse(fs.readFileSync(contextFile ?? "", "utf8"));
  } catch (error) {
    return refuse("context-invalid", "--context", `must name the storage context file of this run (${error.message})`);
  }
  let target;
  try {
    target = canonicalPath(fixture.target_project);
  } catch {}
  if (!target || target !== context?.target) return refuse("target-invalid", "$.target_project", `must be the checkout of the storage context, ${JSON.stringify(context?.target)}`);

  const read = spawnSync(process.execPath, [STORAGE, "read", "--context", contextFile, "--area", "state", "--relative", `fix-${fixture.invocation_id}.json`],
    { encoding: "utf8", maxBuffer: Infinity });
  if (proposalOnly && read.stderr.includes("STORAGE_NOT_FOUND")) return { problems: [] };
  let log;
  try {
    log = JSON.parse(read.stdout);
  } catch {
    return refuse("baseline-unavailable", "$.invocation_id", `has no saved fix log that can be read; save it with storage-paths.mjs publish-fix-log first (${read.stderr.trim()})`);
  }
  if (log?.id !== fixture.invocation_id || log.status !== "in-progress" || log.target_project !== target || log.storage_context?.instance_key !== context.instance_key) {
    return refuse("baseline-mismatch", "$.invocation_id", `must name a run on this checkout that is in progress; the status of the saved log is ${JSON.stringify(log?.status)}`);
  }
  if (!isDeepStrictEqual(fixture.authorized_scope, log.authorized_scope)) return refuse("changed-before-write", "$.authorized_scope", "must be the scope in the saved fix log, unchanged");
  return { problems: [], log };
}

// What is written must be what was saved, and so what was approved.
function planProblems(intent, log, at) {
  const planned = list(log.write_intents).find((other) => other?.id === intent.id);
  const changed = ["finding_id", "target_file", "operation", "content_sha"].filter((field) => planned?.[field] !== intent[field]);
  if (changed.length === 0) return [];
  return [problem("write-intent-not-in-persisted-plan", at,
    `${intent.id} ${planned ? `differs from the saved fix log in ${changed.join(", ")}` : "is not in the saved fix log"}; save the plan with storage-paths.mjs publish-fix-log first`)];
}

export function validateFixture(batch, { contextFile, proposalOnly = false, checkerTimeoutMs = 30000 } = {}) {
  if (!plainObject(batch)) return halt("fixture-not-object", "$: must be an object that describes one batch of writes");
  // The saved fix log is a batch too. It names the run in id.
  const fixture = { invocation_id: batch.id, ...batch };
  const intents = fixture.write_intents;
  if (!Array.isArray(intents) || intents.length === 0 || !intents.every(plainObject)) {
    return halt("no-pre-write-inspectable-intent", "$.write_intents: must be a list with at least one object");
  }
  const places = intents.map((_, index) => `$.write_intents[${index}]`);
  const { authorized_scope: scope, target_project: project } = fixture;
  const scopeShape = schemaProblems(loadSchema("fix-log.json").properties.authorized_scope, scope)
    .map(({ at, text }) => problem("fix-log-authorized-scope-invalid", at.replace("$", "$.authorized_scope"), text));
  const shape = [
    ...intents.map(({ target_file: file }, index) => (filled(file) ? pathProblem(file, undefined, `${places[index]}.target_file`) : null)).filter(Boolean),
    ...mustEqual("fixture-command-not-aivv-fix", "$.command", fixture.command, "aivv-fix"),
    ...intents.flatMap((intent, index) => intentProblems(intent, places[index])),
    ...(scopeShape.length > 0 ? scopeShape : scopePathProblems(scope)),
  ];
  if (shape.length > 0) return verdictOf(shape);
  const saved = savedPlan(fixture, contextFile, proposalOnly);
  if (saved.problems.length > 0) return verdictOf(saved.problems);

  const problems = [];
  const goNoGo = saved.log?.change_readiness?.go_no_go ?? "go";
  if (!proposalOnly) problems.push(...mustEqual("fix-log-change-readiness-approval-invalid", "the saved fix log, $.change_readiness.go_no_go", goNoGo, "go"));

  const notChecked = [];
  // Later intents for a file see what the earlier ones made of it. What this run has written already is taken back
  // first, the last intent before the others, so that it fits although a later one changed it again.
  const texts = new Map();
  const read = (relative) => {
    const file = path.join(project, relative);
    return fs.existsSync(file) ? unixLines(fs.readFileSync(file, "utf8")) : null;
  };
  const textOf = (relative) => {
    if (!texts.has(relative)) {
      texts.set(relative, intents.filter((intent) => projectPath(intent.target_file) === relative).reduceRight(withoutIntent, read(relative)));
    }
    return texts.get(relative);
  };
  const withoutReverses = new Map();
  intents.forEach((intent, index) => {
    const at = places[index];
    const place = `${at}.target_file`;
    problems.push(...outsideScope(scope, intent.finding_id, `${at}.finding_id`));
    const blocked = pathProblem(intent.target_file, project, place) ?? boundaryProblem(intent.target_file, scope, place);
    if (blocked) problems.push(blocked);
    if (!proposalOnly) problems.push(...planProblems(intent, saved.log, at));
    problems.push(...byteProblems(intent, at));
    if (blocked) return;
    const relative = projectPath(intent.target_file);
    let before;
    try {
      before = textOf(relative);
    } catch (error) {
      problems.push(problem("write-intent-does-not-apply", place, `cannot be read (${error.message})`));
      return;
    }
    let result = applyIntent(intent, before);
    if (intent.id.endsWith("-undo")) {
      const reverse = applyIntent(intent, withoutReverses.get(relative) ?? read(relative) ?? "", true);
      if (reverse.problem) result = reverse;
      else withoutReverses.set(relative, reverse.text);
    }
    if (result.problem) {
      problems.push(problem("write-intent-does-not-apply", `${at}.${result.at}`, result.problem));
      return;
    }
    texts.set(relative, result.text);
    problems.push(...contentProblems(intent, before, result.text, at, { project, textOf, checkerTimeoutMs, notChecked }));
  });
  const verdict = { ...verdictOf(problems), ...(notChecked.length > 0 ? { not_checked: notChecked } : {}) };
  return proposalOnly && verdict.status === "pass" ? { ...verdict, proposal_only: true, write_authorized: false } : verdict;
}

// --- Fix logs

const DECISION_LISTS = ["findings_addressed", "findings_deferred", "findings_wont_fix"];
const idOf = (item) => (typeof item === "string" ? item : item.finding_id);

function namedFindings(log) {
  const fields = [...DECISION_LISTS, "decision_ledger", "write_intents", "fix_plans", "changes_summary", "verification_cycles", "objective_evidence", "final_dispositions"];
  return [
    ...fields.flatMap((field) => list(log[field]).map((item, index) => [idOf(item), `$.${field}[${index}]`])),
    ...log.rework_retry_history.flatMap(({ finding_ids: ids }, index) => ids.map((id) => [id, `$.rework_retry_history[${index}].finding_ids`])),
    ...(log.lifecycle_context?.finding_id === undefined ? [] : [[log.lifecycle_context.finding_id, "$.lifecycle_context.finding_id"]]),
  ];
}

function namedPaths(log) {
  return [
    ...list(log.write_intents).map((intent, index) => [intent.target_file, `$.write_intents[${index}].target_file`]),
    ...list(log.changes_summary).map((change, index) => [change.file, `$.changes_summary[${index}].file`]),
    ...["files_modified", "files_created"].flatMap((field) => list(log[field]).map((file, index) => [file, `$.${field}[${index}]`])),
    ...list(log.fix_plans).flatMap((plan, index) => list(plan.expected_files).map((file) => [file, `$.fix_plans[${index}].expected_files`])),
  ].filter(([file]) => file !== undefined);
}

function retryProblems(log) {
  const history = log.rework_retry_history;
  return [
    ...mustEqual("fix-log-rework-retry-state-invalid", "$.rework_retry_count", log.rework_retry_count, history.length),
    ...history.flatMap((entry, index) => {
      const at = `$.rework_retry_history[${index}]`;
      const unexplained = entry.retry_number > log.max_rework_retries && !entry.beyond_limit_reason;
      return [
        ...mustEqual("fix-log-rework-retry-history-invalid", `${at}.retry_number`, entry.retry_number, index + 1),
        ...(unexplained ? [problem("fix-log-rework-retry-history-invalid", `${at}.beyond_limit_reason`,
          `is required past max_rework_retries (${log.max_rework_retries}): say what new evidence the last rework gave and why one more should be enough`)] : []),
      ];
    }),
  ];
}

function sourceProblems(log, read) {
  const lifecycle = log.lifecycle_context;
  const problems = [];
  if (log.source !== "review_id") {
    if (lifecycle) problems.push(...mustEqual("fix-log-lifecycle-context-source-mismatch", "$.lifecycle_context.source_mode", lifecycle.source_mode, "investigation-only"));
    return problems;
  }
  if (lifecycle?.source_review_id) {
    problems.push(...mustEqual("fix-log-lifecycle-context-source-review-id-mismatch", "$.lifecycle_context.source_review_id", lifecycle.source_review_id, log.source_review_id));
  }
  const at = "$.source_review_relative_path";
  let review;
  try {
    review = read(log.source_review_relative_path);
  } catch (error) {
    return [...problems, problem("fix-log-source-review-read-failed", at, `cannot be read (${error.message})`)];
  }
  if (review?.id !== log.source_review_id || !Array.isArray(review.findings)) {
    return [...problems, problem("fix-log-source-review-mismatch", at, `names a review with the id ${JSON.stringify(review?.id)}, but source_review_id is ${JSON.stringify(log.source_review_id)}`)];
  }
  const refs = review.findings.map((finding) => finding?.ref);
  const unknown = log.authorized_scope.finding_ids.filter((id) => !refs.includes(id));
  if (unknown.length > 0) problems.push(problem("fix-log-scope-finding-not-in-source-review", "$.authorized_scope.finding_ids", `${unknown.join(", ")} not found in the source review`));
  return problems;
}

function readinessProblems(log) {
  const { change_readiness: readiness, changes_summary: changes, dangerously_auto_apply: dangerous } = log;
  const problems = [];
  const add = (cause, field, text) => problems.push(problem(`fix-log-change-readiness-${cause}`, `$.change_readiness${field}`, text));
  if (log.write_boundary_shown !== true) problems.push(problem("fix-log-write-boundary-missing", "$.write_boundary_shown", "must be true before a change is made"));
  if (!readiness) {
    add("missing", "", "is required before a change is made");
    return problems;
  }
  const { generated_verification: generated, approval_mode: approval } = readiness;
  if (!generated.present && (generated.execution_allowed || generated.policy !== "inspect-only")) {
    add("generated-verification-invalid", ".generated_verification", 'must have execution_allowed false and policy "inspect-only" when nothing was generated');
  } else if (generated.execution_allowed && generated.policy === "inspect-only") {
    add("generated-verification-invalid", ".generated_verification", 'cannot allow execution under the policy "inspect-only"');
  }
  if (readiness.go_no_go !== "go") add("approval-invalid", ".go_no_go", `is ${JSON.stringify(readiness.go_no_go)}, but changes were made`);
  if (["dry-run", "skipped"].includes(approval)) add("approval-invalid", ".approval_mode", `is "${approval}", but changes were made`);
  if (approval === "auto" && (readiness.risk_tier === "high" || generated.present)) {
    add("approval-invalid", ".approval_mode", 'cannot be "auto" for a high risk or for generated verification');
  }
  const unguarded = changes.filter((change) => change.dangerously_auto_apply || list(change.bypassed_gates).length > 0).length;
  if (approval === "dangerous-override" ? !dangerous || unguarded === 0 || dangerous.applied_count !== unguarded : unguarded > 0) {
    add("approval-invalid", ".approval_mode", '"dangerous-override", dangerously_auto_apply and the changes with bypassed_gates belong together, and applied_count is the number of those changes');
  }
  if (readiness.risk_tier === "high" && !readiness.required_verification.some(({ required }) => required)) {
    add("high-risk-incomplete", ".required_verification", "needs at least one required check for a high risk");
  }
  return problems;
}

// What the checks of a finding must show before the finding can be closed.
const PROOF = {
  closed: [(outcomes) => outcomes.includes("pass") && !outcomes.includes("fail"), 'at least one check with the outcome "pass", and none with "fail"'],
  closed_with_residual_risk: [(outcomes) => outcomes.length > 0, "at least one check"],
  false_positive: [(outcomes) => outcomes.includes("refuted"), 'at least one check with the outcome "refuted"'],
};

// An id stands for its first entry, so that new evidence cannot take the place of old.
function evidenceOf(decision, log) {
  const evidence = list(log.objective_evidence);
  return list(decision.evidence_refs).map((ref) => evidence.find((entry) => entry?.id === ref)).filter((entry) => entry?.finding_id === decision.finding_id);
}

// What a decision must say, next to its evidence.
const SAID = {
  closed_with_residual_risk: { residual_risk: "residual-risk", decided_by: "approver" },
  accepted_risk: { decided_by: "approver", rationale: "rationale" },
};

// `entries` says what the evidence of this log is: all of it, or only what a later decision adds.
function decisionProblems(decision, log, at, entries = "entries") {
  const { finding_id: id, disposition } = decision;
  const problems = Object.entries(SAID[disposition] ?? {}).filter(([field]) => !filled(decision[field]))
    .map(([field, name]) => problem(`fix-log-final-disposition-${name}-missing`, `${at}.${field}`, `is required for ${disposition}`));
  const [proves, need] = PROOF[disposition] ?? [() => true];
  if (!proves(evidenceOf(decision, log).map(({ outcome }) => outcome))) {
    problems.push(problem("fix-log-final-disposition-evidence-missing", `${at}.evidence_refs`, `must name ${entries} of objective_evidence for ${id}: ${need}, because ${id} is ${disposition}`));
  }
  return problems;
}

// Whatever else is named as evidence, a fix is only as good as the last check of it.
function lastCheckProblems({ finding_id: id, disposition }, log, at) {
  if (!disposition.startsWith("closed") || !list(log.changes_summary).some((change) => change.finding_id === id)) return [];
  const checks = (finding) => list(log.verification_cycles).filter((cycle) => cycle.finding_id === finding);
  const { status } = checks(id).at(-1) ?? checks(parentOf(id)).at(-1) ?? {};
  return status === "verified_resolved" ? [] : [problem("fix-log-final-disposition-evidence-missing", at,
    `${id} is ${disposition}, but its last entry in verification_cycles is ${status ? JSON.stringify(status) : "missing"}; it must be "verified_resolved"`)];
}

function finishedProblems(log) {
  const changes = list(log.changes_summary);
  const addressed = list(log.findings_addressed);
  const decisions = list(log.final_dispositions);
  const problems = [];
  if (log.status === "completed") {
    for (const id of log.authorized_scope.finding_ids) {
      const lists = DECISION_LISTS.filter((field) => list(log[field]).some((item) => idOf(item) === id));
      if (lists.length > 1) problems.push(problem("fix-log-findings-addressed-invalid", "$.findings_addressed", `${id} is in ${lists.join(" and in ")}; keep one`));
      else if (lists.length === 0 && !decisions.some((decision) => decision.finding_id === id)) {
        problems.push(problem("fix-log-findings-addressed-invalid", "$.findings_addressed", `${id} was selected and has no result; add it here, to findings_deferred or to final_dispositions`));
      }
    }
  }
  changes.forEach(({ finding_id: id }, index) => {
    if (!addressed.includes(id) && !addressed.includes(parentOf(id))) {
      problems.push(problem("fix-log-change-finding-id-unjoinable", `$.changes_summary[${index}].finding_id`, `${id} is not in findings_addressed`));
    }
  });
  // A similar place needs an answer also when nothing was written there. Without one, it comes back in the next run.
  const places = log.status !== "completed" ? [] : list(log.fix_plans)
    .flatMap(({ finding_id: id, known }) => [id, ...list(known?.left_open_by_an_earlier_run).map((place) => place.finding_id)]).filter((id) => parentOf(id) !== id);
  const undecided = [...new Set([...addressed, ...changes.map(({ finding_id: id }) => id), ...places])].filter((id) => !decisions.some((decision) => decision.finding_id === id));
  if (undecided.length > 0) problems.push(problem("fix-log-final-disposition-coverage-missing", "$.final_dispositions", `needs an entry for ${undecided.join(", ")}`));
  decisions.forEach((decision, index) => {
    const { finding_id: id, disposition } = decision;
    const at = `$.final_dispositions[${index}]`;
    if (decisions.findIndex((other) => other.finding_id === id) < index) problems.push(problem("fix-log-final-dispositions-invalid", at, `${id} already has an entry; keep one`));
    if (disposition.startsWith("closed") && [...list(log.findings_deferred), ...list(log.findings_wont_fix)].some((item) => idOf(item) === id)) {
      problems.push(problem("fix-log-final-dispositions-invalid", at, `${id} is ${disposition}, but it is also listed as deferred or not to be fixed`));
    }
  });
  // Each required check is proven once for the run, by the evidence of any finding that was closed.
  const closed = decisions.filter(({ disposition }) => PROOF[disposition]);
  const proven = closed.flatMap((decision) => evidenceOf(decision, log)
    .filter(({ outcome }) => ["pass", "refuted"].includes(outcome) || decision.disposition === "closed_with_residual_risk").flatMap(({ satisfies }) => list(satisfies)));
  const unproven = changes.length === 0 ? [] : log.change_readiness?.required_verification.filter(({ id, required }) => required && !proven.includes(id)) ?? [];
  if (closed.length > 0 && unproven.length > 0) {
    problems.push(problem("fix-log-final-disposition-evidence-missing", "$.objective_evidence",
      `needs an entry with the outcome "pass" for a closed finding that lists ${quoted(unproven.map(({ id }) => id))} in "satisfies", as change_readiness.required_verification asks`));
  }
  return problems;
}

function fixLogProblems(log, { read, storageContext } = {}) {
  const { authorized_scope: scope, target_project: project, storage_context: storage } = log;
  const changed = list(log.changes_summary);
  const problems = namedFindings(log).flatMap(([id, at]) => outsideScope(scope, id, at));
  const boundaries = scopePathProblems(scope);
  problems.push(...boundaries);
  for (const [file, at] of boundaries.length > 0 ? [] : namedPaths(log)) {
    problems.push(...[pathProblem(file, project, at) ?? boundaryProblem(file, scope, at)].filter(Boolean));
  }
  problems.push(...mustEqual("fix-log-authorized-scope-invalid", "$.authorized_scope.source", scope.source, log.source), ...retryProblems(log));
  if (storage) problems.push(...mustEqual("fix-log-storage-context-target-mismatch", "$.storage_context.target_project", storage.target_project, project));
  if (storageContext) {
    problems.push(...mustEqual("fix-log-transition-storage-context-mismatch", "$.target_project", project, storageContext.target),
      ...mustEqual("fix-log-transition-storage-context-mismatch", "$.storage_context.instance_key", storage?.instance_key, storageContext.instance_key));
  }
  problems.push(...sourceProblems(log, read));
  list(log.findings_addressed).forEach((id, index) => {
    if (!changed.some((change) => change.finding_id === id || parentOf(change.finding_id) === id)) {
      problems.push(problem("fix-log-changes-summary-invalid", `$.findings_addressed[${index}]`, `${id} has no entry in changes_summary`));
    }
  });
  if (changed.length > 0 && log.status !== "abandoned") problems.push(...readinessProblems(log));
  list(log.final_dispositions).forEach((decision, index) => {
    const at = `$.final_dispositions[${index}]`;
    problems.push(...decisionProblems(decision, log, at), ...lastCheckProblems(decision, log, at));
  });
  if (log.status === "completed" || (log.status === "failed" && changed.length > 0)) problems.push(...finishedProblems(log));
  return problems;
}

export function validateFixLogNewWrite(log, options) {
  const shape = shapeProblems("fix-log", log);
  return verdictOf(shape.length > 0 ? shape : fixLogProblems(log, options));
}

// Giving up on a run needs no other check, so that an old log can always be closed.
function onlyAbandons(log, previous) {
  const rest = ({ status, completed_at: at, warnings, ...others }) => others;
  return log.status === "abandoned" && previous.status === "in-progress" && isDeepStrictEqual(rest(log), rest(previous));
}

function transitionProblems(log, previous) {
  const verifications = (entries) => entries.filter(({ gate }) => gate === "verification").length;
  const history = log.rework_retry_history;
  if (!previous) {
    // A run that found nothing to write has no plan to save before its end.
    const writes = ["write_intents", "changes_summary", "files_modified", "files_created"].some((field) => list(log[field]).length > 0);
    return (log.status === "in-progress" || !writes) && log.cycle_count === 1 && verifications(history) === 0 ? []
      : [problem("fix-log-initial-baseline-invalid", "$", 'the first save of a run that writes something needs status "in-progress", and every first save cycle_count 1 and no "verification" retry')];
  }
  const reaped = ({ warnings }) => list(warnings).some((warning) => warning?.code === "reaped-stale");
  const resumes = previous.status === "abandoned" && reaped(previous) && log.status === "in-progress" && !reaped(log);
  if (previous.status !== "in-progress" && !resumes) {
    return [problem("fix-log-transition-prior-state-not-in-progress", "$.status", `the saved log is ${JSON.stringify(previous.status)} and takes no more changes; start a new run`)];
  }
  const missing = ["authorized_scope", "max_rework_retries", "rework_retry_history", "cycle_count"].filter((field) => previous[field] === undefined);
  if (missing.length > 0) {
    return [problem("fix-log-transition-baseline-missing-or-invalid", "$", `the saved log has no ${missing.join(", ")}, so the run cannot go on; start a new one from the same findings`)];
  }
  const fixed = ["authorized_scope", "source", "source_review_id", "source_review_relative_path", "source_argument", "target_project", "storage_context", "lifecycle_context", "max_rework_retries"];
  const problems = fixed.filter((field) => !isDeepStrictEqual(log[field], previous[field]))
    .map((field) => problem(`fix-log-${field.replaceAll("_", "-")}-mutated`, `$.${field}`, "must stay as it was in the first save"));
  const saved = previous.rework_retry_history;
  const added = history.slice(saved.length);
  if (!isDeepStrictEqual(history.slice(0, saved.length), saved)) {
    problems.push(problem("fix-log-rework-retry-history-mutated", "$.rework_retry_history", "must keep every saved entry as it was"));
  } else if (added.length > 1) {
    problems.push(problem("fix-log-rework-retry-count-transition-invalid", "$.rework_retry_history", `has ${added.length} new entries; save the log after each retry`));
  } else {
    problems.push(...mustEqual("fix-log-verification-cycle-unbacked", "$.cycle_count", log.cycle_count, previous.cycle_count + verifications(added)));
  }
  return problems;
}

// A finished log takes one kind of change: a decision, made later, on a finding that the run left open.
// The new entry keeps the one it replaces in supersedes.
function laterDecisionProblems(log, previous) {
  const invalid = (at, text) => problem("fix-log-later-decision-invalid", at, text);
  const { final_dispositions: decisionRule, objective_evidence: evidenceRule } = loadSchema("fix-log.json").properties;
  const [decisions, saved] = [list(log.final_dispositions), list(previous.final_dispositions)];
  const [evidence, savedEvidence] = [list(log.objective_evidence), list(previous.objective_evidence)];
  const problems = [...new Set([...Object.keys(previous), ...Object.keys(log)])]
    .filter((field) => !["final_dispositions", "objective_evidence"].includes(field) && !isDeepStrictEqual(log[field], previous[field]))
    .map((field) => invalid(`$.${field}`, `must stay as it is; a ${previous.status} log only takes later decisions in final_dispositions and their objective_evidence`));
  if (!isDeepStrictEqual(evidence.slice(0, savedEvidence.length), savedEvidence)) problems.push(invalid("$.objective_evidence", "must keep every saved entry as it was; add new ones after them"));
  if (decisions.length !== saved.length) problems.push(invalid("$.final_dispositions", "must keep the same entries in the same order; change an entry in its place"));
  if (problems.length > 0) return problems;

  const decided = [];
  saved.forEach((prior, index) => {
    const next = decisions[index];
    if (isDeepStrictEqual(prior, next)) return;
    const at = `$.final_dispositions[${index}]`;
    if (!["deferred", "needs_evidence"].includes(prior?.disposition)) {
      problems.push(invalid(at, `was ${JSON.stringify(prior?.disposition)}; only a "deferred" or "needs_evidence" finding can be decided later`));
      return;
    }
    const shape = schemaProblems(decisionRule.items, next).map((item) => invalid(at + item.at.slice(1), item.text));
    if (shape.length > 0) {
      problems.push(...shape);
      return;
    }
    decided.push(next.finding_id);
    problems.push(...mustEqual("fix-log-later-decision-invalid", `${at}.finding_id`, next.finding_id, prior.finding_id));
    if (next.disposition === prior.disposition) problems.push(invalid(`${at}.disposition`, `is still "${prior.disposition}"`));
    if (!isDeepStrictEqual(next.supersedes, prior)) problems.push(invalid(`${at}.supersedes`, "must be an exact copy of the entry it replaces"));
    for (const field of ["decided_by", "rationale", "decided_at"]) if (!filled(next[field])) problems.push(invalid(`${at}.${field}`, "is required for a later decision"));
    // What was known at the end of the run did not settle it, so the proof has to be new.
    problems.push(...decisionProblems(next, { objective_evidence: evidence.slice(savedEvidence.length) }, at, "new entries"));
  });
  evidence.slice(savedEvidence.length).forEach((entry, offset) => {
    const index = savedEvidence.length + offset;
    const at = `$.objective_evidence[${index}]`;
    const shape = schemaProblems(evidenceRule.items, entry);
    problems.push(...shape.map((item) => invalid(at + item.at.slice(1), item.text)));
    if (shape.length > 0) return;
    if (evidence.findIndex((other) => other?.id === entry.id) < index) problems.push(invalid(`${at}.id`, `${entry.id} is already used; give new evidence a new id`));
    if (!decided.includes(entry.finding_id)) problems.push(invalid(`${at}.finding_id`, `${entry.finding_id} has no later decision in this update`));
  });
  return problems;
}

// options.read(relative) gives a saved record, and options.storageContext is the context of the run.
export function validateFixLogTransition(log, previous, options) {
  if (!plainObject(log)) return validateFixLogNewWrite(log);
  if (["completed", "failed"].includes(previous?.status)) return verdictOf(laterDecisionProblems(log, previous));
  if (previous && onlyAbandons(log, previous)) return pass();
  const shape = shapeProblems("fix-log", log);
  return verdictOf(shape.length > 0 ? shape : [...transitionProblems(log, previous), ...fixLogProblems(log, options)]);
}

// --- Reviews

// The SHA-1 that git hash-object gives for "<location>:<description>\n".
export function reviewFindingFingerprint(finding, targetProject) {
  const file = String(finding.file ?? "").replaceAll("\\", "/");
  const { kind, ref } = finding.scope_ref ?? {};
  let location = `${String(kind ?? "session").trim()}:${String(ref ?? "session").trim()}`;
  if (file) {
    const style = path.win32.isAbsolute(file) && !file.startsWith("/") ? path.win32 : path.posix;
    location = style.isAbsolute(file) && targetProject ? style.relative(String(targetProject).replaceAll("\\", "/"), file) : file;
    location = location.replaceAll("\\", "/").replace(/^\.\//, "");
  }
  const description = String(finding.description || finding.summary || "").toLowerCase().replace(/\r\n|[\r\n]/g, " ");
  const bytes = Buffer.from(`${location}:${description}\n`);
  return crypto.createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

export function renderBoundReviewMethodDisplay(method) {
  const reviewers = method.reviewers.map((reviewer) => {
    const provider = reviewer.provider ?? "unreported";
    const model = reviewer.model === "inherited" ? "inherited/unreported" : (reviewer.model ?? "unreported");
    const reasoning = reviewer.reasoning ?? "unreported";
    return `${reviewer.label}/${reviewer.lens} via ${reviewer.dispatch_path} provider=${provider} model=${model} reasoning=${reasoning}`;
  });
  const reviewerNoun = method.reviewer_count === 1 ? "reviewer" : "reviewers";
  return `${method.reviewer_count} ${reviewerNoun}; mode ${method.review_mode}; lenses ${method.lenses.join(", ")}; ` +
    `${method.thoroughness} depth; ${method.replication_count} ${method.replication_count === 1 ? "reviewer" : "reviewers"} per lens; ` +
    `direction ${method.direction_enabled ? "on" : "off"}; severity model ${method.severity_model}; ${reviewers.join("; ")}`;
}

// The most reviewers that share one lens.
export const replicationOf = (lenses) => Math.max(...lenses.map((lens) => lenses.filter((other) => other === lens).length));

// The method that the user confirmed must be the method that the log reports.
function methodProblems(log) {
  const { reviewer_roster: roster, review_prompt_profile: profile, review_scope: scope } = log;
  const method = scope.scope_confirmation.resolved_method;
  const lenses = roster.map(({ lens }) => lens);
  const at = "$.review_scope.scope_confirmation.resolved_method";
  const problems = [
    [`${at}.review_mode`, method.review_mode, log.review_mode],
    [`${at}.reviewer_count`, method.reviewer_count, roster.length],
    [`${at}.lenses`, method.lenses, [...new Set(lenses)]],
    [`${at}.replication_count`, method.replication_count, replicationOf(lenses)],
    [`${at}.reviewers`, method.reviewers, roster.map(({ label, lens, dispatch_path, provider = null, model = null, reasoning = null }) => (
      { label, lens, dispatch_path, provider, model, reasoning }))],
    ["$.review_prompt_profile.reviewer_count", profile.reviewer_count, roster.length],
    ["$.review_prompt_profile.lens", profile.lens, log.lens],
    ...["thoroughness", "direction_enabled", "severity_model"].map((field) => [`$.review_prompt_profile.${field}`, profile[field], method[field]]),
  ].flatMap(([place, value, expected]) => mustEqual("review-log-bound-method-invalid", place, value, expected));
  return problems.length > 0 ? problems : mustEqual("review-log-bound-method-display-mismatch", `${at}.display`, method.display, renderBoundReviewMethodDisplay(method));
}

function reviewProblems(log, storageContext) {
  const { findings, review_scope: scope, storage_context: storage, trust_summary: trust, decision_checkpoint: checkpoint, assurance_plan: assurance } = log;
  const problems = [];
  const equal = (...args) => problems.push(...mustEqual(...args));
  const lenses = log.reviewer_roster.map(({ lens }) => lens);
  equal("review-log-reviewers-invalid", "$.reviewers", log.reviewers, lenses.length);
  equal("review-log-lens-invalid", "$.lens", log.lens, Array.isArray(log.lens) || new Set(lenses).size > 1 ? lenses : lenses[0]);
  if (storage) equal("review-log-storage-context-target-mismatch", "$.storage_context.target_project", storage.target_project, log.target_project);
  if (storageContext) {
    equal("review-log-target-project-mismatch", "$.target_project", log.target_project, storageContext.target);
    equal("review-log-scope-target-mismatch", "$.review_scope.target_project", scope.target_project, storageContext.target);
    equal("review-log-scope-target-mismatch", "$.review_scope.state_target", scope.state_target, storageContext.target);
    if (storage) equal("review-log-storage-context-instance-mismatch", "$.storage_context.instance_key", storage.instance_key, storageContext.instance_key);
  }
  const confirmation = scope.scope_confirmation;
  const confirmed = "$.review_scope.scope_confirmation";
  equal("review-log-review-scope-invalid", `${confirmed}.invocation_id`, confirmation.invocation_id, log.id);
  equal("review-log-review-scope-invalid", `${confirmed}.proposal_id`, confirmation.proposal_id, `${log.id}:scope:${confirmation.proposal_revision}`);
  equal("review-log-review-scope-invalid", `${confirmed}.confirmed_scope`, confirmation.confirmed_scope, scope.final_scope);
  problems.push(...methodProblems(log));
  if (log.fix_invocation_id != null) {
    problems.push(problem("review-log-new-fix-link-not-allowed", "$.fix_invocation_id", "cannot be set in a new review; storage-paths.mjs backfill-review adds it later"));
  }
  const refs = findings.map(({ ref }) => ref);
  findings.forEach((finding, index) => {
    const at = `$.findings[${index}]`;
    if (refs.indexOf(finding.ref) < index) problems.push(problem("review-log-finding-ref-duplicate", `${at}.ref`, `${finding.ref} is already used`));
    equal("review-log-finding-fingerprint-invalid", `${at}.fingerprint`, finding.fingerprint, reviewFindingFingerprint(finding, log.target_project));
  });
  if (trust) {
    equal("review-log-trust-summary-invalid", "$.trust_summary.review_mode", trust.review_mode, log.review_mode);
    equal("review-log-trust-summary-invalid", "$.trust_summary.reviewers.count", trust.reviewers.count, log.reviewers);
    equal("review-log-trust-summary-invalid", "$.trust_summary.lenses.applied", [...trust.lenses.applied].sort(), [...new Set([log.lens].flat())].sort());
    if (trust.agreement === "clean" && findings.length > 0) {
      problems.push(problem("review-log-clean-with-findings", "$.trust_summary.agreement", `is "clean", but the review has ${findings.length} finding${findings.length === 1 ? "" : "s"}`));
    }
  }
  const joins = (reason, at, names) => {
    const unknown = names.filter((name) => !refs.includes(name));
    if (unknown.length > 0) problems.push(problem(reason, at, `${unknown.join(", ")} is not the ref of a finding in this review`));
  };
  if (checkpoint) {
    const at = "$.decision_checkpoint.selected_finding_refs";
    const selected = list(checkpoint.selected_finding_refs);
    joins("review-log-decision-checkpoint-join-invalid", at, selected);
    if (checkpoint.outcome === "select-findings" && selected.length === 0) {
      problems.push(problem("review-log-decision-checkpoint-join-invalid", at, 'must name the findings for the outcome "select-findings"'));
    }
  }
  for (const field of ["required_evidence", "acceptance_criteria"]) {
    list(assurance?.[field]).forEach((item, index) => joins("review-log-assurance-plan-join-invalid", `$.assurance_plan.${field}[${index}].applies_to_finding_refs`, item.applies_to_finding_refs));
  }
  for (const error of validateReviewRuntimeEvidence(log).errors) {
    problems.push(error.includes("runtime_evidence_ingest") ? problem("review-log-runtime-evidence-ingest-invalid", "$.runtime_evidence_ingest", error)
      : problem("review-log-finding-runtime-evidence-invalid", "$.findings", error));
  }
  return problems;
}

export function validateReviewLogNewWrite(log, { requirePublishable = false, storageContext } = {}) {
  const shape = shapeProblems("review-log", log);
  if (requirePublishable && plainObject(log)) {
    if (["in-progress", "voided-workspace-drift"].includes(log.status)) shape.push(problem("review-log-status-not-publishable", "$.status", `is "${log.status}"; only a finished review can be saved`));
    if (log.completed_at == null) shape.push(problem("review-log-completed-at-invalid", "$.completed_at", "is required"));
  }
  return verdictOf(shape.length > 0 ? shape : reviewProblems(log, storageContext));
}

// A saved review takes one change: the link to the fix that worked on it. read(relative) and listFixes() read the storage.
export function verifyReviewLogBackfill(candidate, relative, { read, listFixes }) {
  const refuse = (cause, detail) => halt(`review-log-backfill-${cause}`, detail);
  let previous;
  try {
    previous = read(relative);
  } catch (error) {
    return refuse("prior-read-failed", error.message);
  }
  if (!plainObject(previous) || !plainObject(candidate) || previous.id !== candidate.id || path.basename(relative) !== `review-${previous.id}.json` ||
      previous.command !== "aivv" || !Array.isArray(previous.findings)) {
    return refuse("identity-mismatch", `${relative} is not the saved review ${JSON.stringify(candidate?.id)}`);
  }
  const { fix_invocation_id: linked, ...saved } = previous;
  const { fix_invocation_id: fixId, ...unchanged } = candidate;
  if (!isDeepStrictEqual(saved, unchanged)) return refuse("mutates-historical-review", "only fix_invocation_id may change");
  const [wrongId] = schemaProblems(loadSchema("fix-log.json").properties.id, fixId);
  if (wrongId) return refuse("fix-id-invalid", `$.fix_invocation_id: ${wrongId.text}`);
  if (linked != null && linked !== fixId) return refuse("existing-fix-link-conflict", `the review already names the fix ${linked}`);

  const name = `fix-${fixId}.json`;
  let fixLog;
  try {
    const matches = listFixes().filter((file) => file.split(/[\\/]/).at(-1) === name);
    if (matches.length !== 1 && !matches.includes(name)) return refuse("fix-log-not-found-or-ambiguous", `${matches.length} saved fix logs have the name ${name}`);
    fixLog = read(matches.includes(name) ? name : matches[0]);
  } catch (error) {
    return refuse("fix-log-read-failed", error.message);
  }
  if (fixLog?.id !== fixId || fixLog.source !== "review_id" || fixLog.source_review_id !== candidate.id ||
      path.basename(String(fixLog.source_review_relative_path)) !== path.basename(relative)) {
    return refuse("fix-source-mismatch", `${name} does not name this review as its source`);
  }
  return pass();
}

// --- Command line

const USAGE = `usage: node <AIVV_ROOT>/tools/pre-write-validator.mjs --fixture <fix-log.json> --context <storage-context.json> [--proposal-only]
The file is the saved fix log of the run, or an object with its write_intents and the fields that name the run.
Prints one JSON verdict: {status: pass|halt, reason, detail?}. Exit 0 on pass, 1 on halt, 2 on a usage error.
storage-paths.mjs publish-review and publish-fix-log check a log themselves before they save it.`;

function fixtureVerdict(file, options) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    return halt("input-file-unreadable", `cannot read ${file}: ${error.code ?? error.message}`);
  }
  let fixture;
  try {
    fixture = JSON.parse(text);
  } catch (error) {
    return halt("input-json-invalid", `${file} is not valid JSON: ${error.message}`);
  }
  const verdict = validateFixture(fixture, options);
  if (verdict.status === "pass" || !Array.isArray(fixture?.write_intents) || fixture.write_intents.length === 0) return verdict;
  // The fix log enforces the rework limit. Here it is a note beside the real reason.
  const { rework_retry_count: count, max_rework_retries: limit } = fixture;
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(limit) || limit < 1) {
    return { ...verdict, rework_limit_note: "the fixture does not carry a valid rework_retry_count and max_rework_retries, so the rework limit could not be checked here" };
  }
  if (count < limit) return verdict;
  return { ...verdict, rework_limit_note: `at or past the rework limit (${count} of ${limit}): rework again only when clearly justified, recording beyond_limit_reason on the new rework_retry_history entry; otherwise report the finding unresolved` };
}

function main(args) {
  let options;
  try {
    options = parseArgs({ args, options: { fixture: { type: "string" }, context: { type: "string" }, "proposal-only": { type: "boolean" }, help: { type: "boolean", short: "h" } } }).values;
  } catch (error) {
    console.error(`${error.message}\n${USAGE}`);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (!options.fixture) {
    console.error(USAGE);
    return 2;
  }
  let verdict;
  try {
    verdict = fixtureVerdict(options.fixture, { contextFile: options.context, proposalOnly: options["proposal-only"] });
  } catch (error) {
    verdict = halt("unexpected-error", error.message);
  }
  console.log(JSON.stringify(verdict));
  return verdict.status === "pass" ? 0 : 1;
}

// Compare real paths: Node resolves symlinks in import.meta.url but not in
// process.argv[1]. A plain comparison made a run through a symlinked AIVV_ROOT
// print no verdict and exit 0, which a caller reading the exit code takes as a pass.
function invokedAsScript() {
  try {
    return fs.realpathSync(process.argv[1] ?? "") === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedAsScript()) {
  process.exit(main(process.argv.slice(2)));
}
