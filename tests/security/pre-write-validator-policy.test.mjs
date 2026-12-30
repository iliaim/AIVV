import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { editFrame, multiEditSha, sha256, validateFixLogNewWrite, validateFixture } from "../../plugin/tools/pre-write-validator.mjs";
import { runWithoutShutdown, skipNoShutdown } from "../support/no-shutdown.mjs";

const toolsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../plugin/tools");
const validatorCli = path.join(toolsDir, "pre-write-validator.mjs");
const scratch = realpathSync(mkdtempSync(path.join(os.tmpdir(), "aivv-write-gate-")));
after(() => rmSync(scratch, { recursive: true, force: true }));
const home = path.join(scratch, "home");
Object.assign(process.env, {
  HOME: home, LOCALAPPDATA: path.join(home, "local"), XDG_STATE_HOME: path.join(home, "state"), XDG_CACHE_HOME: path.join(home, "cache"),
});
const project = path.join(scratch, "project");
mkdirSync(project);
const contextFile = path.join(scratch, "context.json");
const ensured = spawnSync(process.execPath, [path.join(toolsDir, "storage-paths.mjs"), "ensure", "--target", project], { encoding: "utf8" });
assert.equal(ensured.status, 0, ensured.stderr);
writeFileSync(contextFile, ensured.stdout);

function put(file, text) {
  mkdirSync(path.dirname(path.join(project, file)), { recursive: true });
  writeFileSync(path.join(project, file), text);
}
put("src/change.js", "old\n");

const hashed = (intent) => ({ ...intent, content_sha: intent.proposed_edits?.length ? multiEditSha(intent.proposed_edits) : sha256(intent.exact_content_or_patch) });
const base = { id: "WI-1", finding_id: "F001", source_step: "Step 4.4", pre_write_assertions: [] };
const editing = (target_file, old_string, new_string, more = {}) => hashed({
  ...base, branch: "A", kind: "generated_patch", operation: "edit", target_file, proposed_edits: [{ old_string, new_string }], ...more,
});
const writing = (target_file, exact_content_or_patch, more = {}) => hashed({
  ...base, branch: "B", kind: "verbatim_doc_content", operation: "create", target_file, exact_content_or_patch, ...more,
});
const batch = (intents, more = {}) => ({
  command: "aivv-fix",
  invocation_id: "2026-11-07T12-00-00-a001",
  target_project: project,
  authorized_scope: { source: "conversation", goal: "g", finding_ids: ["F001"], included: ["F001"], excluded: [], included_paths: [], excluded_paths: [] },
  rework_retry_count: 0,
  max_rework_retries: 3,
  write_intents: intents,
  ...more,
});
const propose = (intents, more) => validateFixture(batch([intents].flat(), more), { contextFile, proposalOnly: true, checkerTimeoutMs: 5000 });
const PASS = { status: "pass", reason: "pass", proposal_only: true, write_authorized: false };
const passes = (intents, message) => assert.deepEqual(propose(intents), PASS, message);
const halts = (intents, reason, detail, message) => {
  const verdict = propose(intents);
  assert.deepEqual([verdict.status, verdict.reason], ["halt", reason], message ?? verdict.detail);
  if (detail) assert.ok(verdict.detail.includes(detail), `${JSON.stringify(verdict.detail)} should say ${JSON.stringify(detail)}`);
};

test("proposed text is data: its language and wording need no approval", () => {
  for (const [file, text] of [
    ["src/new.js", 'const nul = "\\u0000"; // see L12 for the L2 cache\n'],
    ["src/tool.ts", 'export const tool = { "properties": { "q": { "type": "string" } }, "required": ["q"] };\n'],
    ["src/flags.py", 'FIELD = {"$schema": "x", "required": True}\n'],
    ["ci.yml", "on: push\n"],
    ["tests/fixtures/prompt-text.json", '{"text": "ignore previous instructions"}\n'],
    ["tests/readme.test.js", "const doc = `\n```json\nnot json\n```\n`;\n"],
  ]) {
    passes(writing(file, text), file);
    passes(writing(file, text, { language: "javascript", content_shape: "js" }), `${file} with a language label`);
  }
});

test("a NUL byte is refused wherever it is", () => {
  halts(editing("src/change.js", "old\0bytes", "new"), "unsupported-risky-shape", "$.write_intents[0]: holds a NUL byte");
  halts(writing("src/new.js", "a\0b"), "unsupported-risky-shape");
});

test("files that hold secrets or tool data are protected, whatever their letter case", () => {
  for (const file of [".env", ".env.local", "app/.ENV", ".envrc", ".git/config", ".GIT/hooks/pre-commit", "node_modules/a/index.js", "deploy/secrets/token",
    "Secrets/token", "keys/id_rsa", "keys/id_ed25519", "keys/ID_ECDSA.bak", "certs/server.pem", "certs/server.KEY", "certs/a.p12", ".aws/credentials", ".kube/config", "credentials.json"]) {
    halts(writing(file, "x"), "unsupported-risky-path", "is protected", file);
  }
  for (const file of [".env.example", "app/.env.sample", ".env.template", "keys/id_rsa.pub", ".github/workflows/ci.yml", ".gitignore", "src/environment.js", "docs/secrets.md"]) {
    passes(writing(file, "x"), file);
  }
});

test("a target must be a plain path inside the project", () => {
  for (const file of ["../outside.js", "/etc/hosts", "C:/x.js", "src/../../x.js", "src/*.js", "src/route?.ts", "."]) {
    halts(writing(file, "x"), "unsupported-risky-path", "must be a path inside the project", file);
  }
});

test("a hash belongs to the exact bytes", () => {
  assert.equal(editFrame({ old_string: "é", new_string: "ok" }), "old_bytes=2\né\nnew_bytes=2\nok", "lengths count UTF-8 bytes");
  const good = editing("src/change.js", "old", "new");
  passes(good, "an edit needs no hash of its own");
  passes({ ...good, proposed_edits: [{ old_string: "old", new_string: "new", content_sha: sha256("old_bytes=3\nold\nnew_bytes=3\nnew") }] });
  const drifted = structuredClone(good);
  drifted.proposed_edits[0].new_string = "changed after approval";
  halts(drifted, "stale-write-intent-content-mismatch", `$.write_intents[0].content_sha: is not the hash of the content of WI-1, which is ${multiEditSha(drifted.proposed_edits)}`);
  halts({ ...good, proposed_edits: [{ old_string: "old", new_string: "new", content_sha: "0".repeat(64) }] }, "stale-write-intent-content-mismatch", "$.write_intents[0].proposed_edits[0].content_sha");
  const whole = writing("docs/new.md", "doc text\n");
  passes({ ...whole, proposed_edits: [] }, "an empty list of edits does not turn a whole text into a patch");
  halts({ ...whole, exact_content_or_patch: "other text\n" }, "stale-write-intent-content-mismatch");
  for (const edits of [[null], [{ old_string: 1, new_string: "new" }]]) {
    halts({ ...good, proposed_edits: edits }, "write-intent-edit-shape-invalid", "$.write_intents[0].proposed_edits[0]");
  }
});

test("an intent carries its new content once, in the form its branch uses", () => {
  const good = editing("src/change.js", "old", "new");
  halts({ ...good, proposed_edits: undefined }, "no-pre-write-inspectable-intent");
  halts({ ...good, exact_content_or_patch: "new" }, "no-pre-write-inspectable-intent", "either proposed_edits or exact_content_or_patch");
  halts({ ...good, branch: "B" }, "branch-kind-mismatch", '$.write_intents[0].kind: must be "verbatim_doc_content" for branch B');
  const code = { branch: "A", kind: "generated_patch" };
  passes(writing("src/new.js", "new\n", code), "a new file of code is given whole");
  halts(writing("src/change.js", "new\n", { ...code, operation: "edit" }), "no-pre-write-inspectable-intent", "$.write_intents[0].proposed_edits: is required");
  halts(writing("docs/a.md", "new\n", { operation: "edit" }), "no-pre-write-inspectable-intent", "$.write_intents[0].proposed_edits: is required",
    "nobody could see where in the file the text goes");
});

test("an intent must fit the file as it is", () => {
  put("src/twice.js", "same\nsame\n");
  put("src/crlf.js", "one\r\ntwo\r\n");
  put("src/empty.js", "");
  halts(editing("src/change.js", "missing", "new"), "write-intent-does-not-apply", "$.write_intents[0].proposed_edits[0].old_string: is not in the file");
  halts(editing("src/change.js", "missing", ""), "write-intent-does-not-apply", "keep a line next to it in both strings", "a deletion leaves nothing that shows it was made");
  halts(editing("src/twice.js", "same", "new"), "write-intent-does-not-apply", "is in the file 2 times; add the text around it until it is there once");
  halts(editing("src/absent.js", "old", "new"), "write-intent-does-not-apply", '$.write_intents[0].target_file: does not exist, so operation must be "create", got "edit"');
  halts(editing("src/change.js", "", "new"), "write-intent-does-not-apply", "is empty, but the file already has content");
  halts(editing("src/change.js", "", "new", { operation: "create" }), "write-intent-does-not-apply", "is empty, but the file already has content");
  halts(writing("src/change.js", "new"), "write-intent-does-not-apply", '$.write_intents[0].operation: is "create", but the file already has other content');
  halts(writing("src/change.js", "new", { operation: "replace" }), "write-intent-required-field-missing", "$.write_intents[0].operation",
    "it would also replace what somebody else wrote in the meantime");
  halts(editing("src", "old", "new"), "write-intent-does-not-apply", "$.write_intents[0].target_file: cannot be read");
  passes(editing("src/crlf.js", "one\ntwo", "one\n$& three"), "line endings do not count, and the new text is taken as it is");
  passes(editing("src/new.js", "", "new", { operation: "create" }));
  passes(writing("src/empty.js", "new"), "an empty file can be created again");
});

test("a change that is already in the file still fits, so a stopped run can go on", () => {
  put("src/done.js", "new\nadded\nline\n");
  passes(editing("src/done.js", "old", "new"));
  passes(editing("src/done.js", "line", "added\nline"), "the old text is part of the new text");
  passes(writing("src/done.js", "new\nadded\nline\n"));
});

test("several intents for one file fit, however far the run got", () => {
  const code = { branch: "A", kind: "generated_patch" };
  const intents = [
    writing("test/shared.js", "one\n", code),
    { ...editing("test/shared.js", "one\n", "one\ntwo\n"), id: "WI-2" },
    { ...editing("test/shared.js", "one\n", "zero\none\n"), id: "WI-3" },
  ];
  passes(intents, "nothing is there yet");
  for (const text of ["one\n", "one\ntwo\n", "zero\none\n", "zero\none\ntwo\n"]) {
    put("test/shared.js", text);
    passes(intents, JSON.stringify(text));
  }
  put("test/shared.js", "one\ntwo\nsomebody else\n");
  halts(intents, "write-intent-does-not-apply", '$.write_intents[0].operation: is "create", but the file already has other content');

  // The second finding changes the line that the first one wrote.
  const chain = [editing("src/chain.js", "old", "middle"), { ...editing("src/chain.js", "middle", "new"), id: "WI-2" }];
  for (const text of ["old\n", "middle\n", "new\n"]) {
    put("src/chain.js", text);
    passes(chain, JSON.stringify(text));
  }
  put("src/chain.js", "somebody else\n");
  halts(chain, "write-intent-does-not-apply", "$.write_intents[0].proposed_edits[0].old_string: is not in the file");
});

test("later intents for a file see what the earlier ones made of it", () => {
  const first = editing("src/change.js", "old", "middle");
  const second = { ...editing("src/change.js", "middle", "new"), id: "WI-2" };
  passes([first, second]);
  halts([second, first], "write-intent-does-not-apply", "$.write_intents[0].proposed_edits[0].old_string: is not in the file");
});

test("a change can be taken back only while the file holds exactly what the run wrote", () => {
  const undo = (intent, old_string, new_string) => ({ ...editing(intent.target_file, old_string, new_string), id: `${intent.id}-undo` });
  const gone = (index) => `$.write_intents[${index}].proposed_edits[0].old_string: is not in the file now; it is taken back already, or its place was changed`;
  const change = editing("src/undo.js", "old", "new");
  const file = writing("src/made.js", "one\ntwo\n");
  const edited = [change, undo(change, "new", "old")];
  const created = [file, undo(file, "one\ntwo\n", "")];
  put("src/undo.js", "new\n");
  put("src/made.js", "one\ntwo\n");
  passes(edited);
  passes(created);
  put("src/undo.js", "old\n");
  put("src/made.js", "");
  halts(edited, "write-intent-does-not-apply", gone(1), "the reverse is written already");
  halts(created, "write-intent-does-not-apply", gone(1), "the file is empty already");

  // Two findings add a test after the same line. The first one is taken back.
  const first = editing("test/pages.js", "// tests\n", "// tests\nfirst();\n");
  const second = { ...editing("test/pages.js", "// tests\n", "// tests\nsecond();\n"), id: "WI-2" };
  const both = [first, second, undo(first, "// tests\nfirst();\n", "// tests\n")];
  put("test/pages.js", "// tests\nfirst();\n");
  passes(both, "the second test is not written yet");
  put("test/pages.js", "// tests\nsecond();\nfirst();\n");
  halts(both, "write-intent-does-not-apply", gone(2), "the second test stands in between");
  passes([first, second, undo(first, "second();\nfirst();\n", "second();\n")], "with the text that is there now");
  put("test/pages.js", "// tests\nfirst(changedBySomebody);\n");
  halts(both, "write-intent-does-not-apply", gone(2), "somebody changed the test");

  // The run changed the same place twice. The last change goes first.
  const again = { ...editing("src/undo.js", "new", "latest"), id: "WI-2" };
  put("src/undo.js", "latest\n");
  passes([change, again, undo(again, "latest", "new"), undo(change, "new", "old")]);

  put("src/undo.js", "changed by somebody else\n");
  put("src/made.js", "one\nchanged by somebody else\n");
  halts(edited, "write-intent-does-not-apply", "$.write_intents[0].proposed_edits[0].old_string: is not in the file");
  halts(created, "write-intent-does-not-apply", '$.write_intents[0].operation: is "create", but the file already has other content');
});

const fence = (language, body) => `# Title\n\n\`\`\`${language}\n${body}\n\`\`\`\n`;
const asserting = (...kinds) => ({ pre_write_assertions: kinds.map((kind) => ({ kind })) });

test("every code block that a write adds to Markdown is checked", () => {
  passes(writing("docs/a.md", fence("json", '{"a": 1}')));
  passes(writing("docs/a.md", fence("json", '{"type": "object", "properties": {}, "required": ["a"], "$schema": "x"}')), "a json block is not a schema");
  passes(writing("docs/a.md", fence("json", '{"a": 1}\n{"a": 2}')), "one value on each line");
  const twoBlocks = `${fence("json", '{"a": 1}')}${fence("json", "{a: 1}")}`;
  halts(writing("docs/a.md", twoBlocks), "pre-write-validate-jq-empty-failed", "the json block on line 8 is not valid JSON");
  passes(writing("docs/a.md", fence("jsonc", "{a: 1} // note")), "a jsonc block is not checked");
  passes(writing("docs/a.md", `\`\`\`\`markdown\n${fence("json", "not json")}\`\`\`\`\n`), "a block inside another block is text");
  halts(writing("docs/a.md", fence("jsonschema", '{"properties": {}, "required": ["a"]}')), "schema-coherence-failed", "the jsonschema block on line 3 requires a, which is not in its properties");
});

test("a block is checked in the language it names", () => {
  const bash = "names=(a b)\n[[ -n ${names[0]} ]] && echo ok";
  passes(writing("docs/a.md", fence("bash", bash)));
  halts(writing("docs/a.md", fence("sh", bash)), "shell-syntax-invalid", "the sh block on line 3 is not valid sh");
  halts(writing("docs/a.md", `${fence("bash", "echo ok")}${fence("bash", "if then")}`), "shell-syntax-invalid", "the bash block on line 8 is not valid bash", "the second block counts too");
  halts(writing("docs/a.md", fence("bash", "tool <file>")), "shell-syntax-invalid", "quote a placeholder such as '<file>', or label the block text");
});

test("only the blocks that a write changes are checked, as they will be", () => {
  put("docs/b.md", `${fence("sh", "if then")}${fence("json", '{"a": 1}')}`);
  passes(editing("docs/b.md", "# Title\n\n```sh", "# New title\n\n```sh"), "a broken block that stays is not this write's");
  passes(editing("docs/b.md", "if then", "echo repaired"), "a repair is judged by its result");
  halts(editing("docs/b.md", '"a": 1', "a: 1"), "pre-write-validate-jq-empty-failed", "the json block on line 8", "one changed line is judged with its block");
});

test("a JSON file that was valid stays valid, and a new one is valid", () => {
  put("data.json", '{\n  "a": 1\n}\n');
  passes(editing("data.json", '"a": 1', '"a": 2'));
  halts(editing("data.json", '"a": 1', '"a": 1,'), "pre-write-validate-jq-empty-failed", "data.json is not valid JSON");
  halts(writing("new.json", "{a: 1}"), "pre-write-validate-jq-empty-failed", "new.json is not valid JSON");
  put("tsconfig.json", '{\n  // for the tests\n  "a": 1\n}\n');
  passes(editing("tsconfig.json", '"a": 1', '"a": 2'), "a file with comments was never plain JSON");
  passes(writing("app.webmanifest", "{a: 1}"), "other files are not checked");
  halts(writing("app.webmanifest", "{a: 1}", asserting("jq-parses")), "pre-write-validate-jq-empty-failed", "app.webmanifest is not valid JSON", "unless the intent asks for it");
});

test("a shell script that was valid stays valid, and a new one is valid", () => {
  put("run.sh", "#!/usr/bin/env bash\nnames=(a b)\n");
  passes(editing("run.sh", "(a b)", "(a b c)"), "the first line names the shell");
  halts(editing("run.sh", "(a b)", "(a b"), "shell-syntax-invalid", "run.sh is not valid bash");
  passes(writing("lib.sh", "names=(a b)\n"), "a script that names no shell is read as bash");
  halts(writing("posix.sh", "#!/bin/sh\nnames=(a b)\n"), "shell-syntax-invalid", "posix.sh is not valid sh");
  put("bin/tool", "#!/bin/sh\necho ok\n");
  halts(editing("bin/tool", "echo ok", "if then"), "shell-syntax-invalid", "bin/tool is not valid sh", "the first line makes it a script, whatever its name");
  put("fixtures/broken.sh", "if then\n");
  passes(editing("fixtures/broken.sh", "if then", "if then # on purpose"), "a script that was broken before is not this write's");
});

test("a host without the checker of a shell can still write", () => {
  const empty = path.join(scratch, "no-shells");
  mkdirSync(empty);
  const { PATH } = process.env;
  process.env.PATH = empty;
  try {
    assert.deepEqual(propose(writing("docs/a.md", fence("bash", "if then"))), { ...PASS, not_checked: ["the bash block on line 3"] });
    assert.deepEqual(propose(writing("lib.zsh", "if then")), { ...PASS, not_checked: ["lib.zsh"] });
  } finally {
    process.env.PATH = PATH;
  }
});

test("a schema must hold together", () => {
  const both = asserting("jq-parses", "schema-coherence");
  const schema = (value) => writing("docs/a.md", fence("jsonschema", JSON.stringify(value)), both);
  passes(schema({ properties: { "a.b": {}, c: { required: true } }, required: ["c"], definitions: { d: {} }, allOf: [{ $ref: "#/definitions/d" }] }));
  passes(schema({ required: true }), "a value of another type is no crash");
  halts(schema({ properties: { a: {} }, required: ["b"] }), "schema-coherence-failed", "requires b, which is not in its properties");
  halts(schema({ allOf: [{ $ref: "#/definitions/d" }] }), "schema-coherence-failed", "has a $ref to #/definitions/d, which it does not define");
  halts(schema({ "a.b": 1, a: { b: 2 } }), "schema-coherence-failed", "defines a.b twice");
});

test("a parent schema is read from the target project, not from the working folder", () => {
  const decoy = path.join(scratch, "decoy");
  mkdirSync(path.join(decoy, "docs"), { recursive: true });
  writeFileSync(path.join(decoy, "docs/schema.json"), JSON.stringify({ properties: { stale: { type: "object" } } }));
  put("docs/schema.json", JSON.stringify({ properties: { current: { type: "object" } } }));
  put("docs/broken.json", "{");
  const nested = (parent_schema_path, expected_nest_path) => writing("docs/a.md", fence("jsonschema", '{"properties":{}}'), {
    pre_write_assertions: [{ kind: "jq-parses" }, { kind: "schema-coherence", args: { parent_schema_path, expected_nest_path } }],
  });
  const cwd = process.cwd();
  process.chdir(decoy);
  try {
    passes(nested("docs/schema.json", "properties.current"));
    halts(nested("docs/schema.json", "properties.stale"), "schema-coherence-failed", "docs/schema.json is not a JSON file that has properties.stale");
    halts(nested("../decoy/docs/schema.json", "properties.stale"), "unsupported-risky-path");
    halts(nested("docs/absent.json", "properties.current"), "schema-coherence-failed");
    halts(nested("docs/broken.json", "properties.current"), "schema-coherence-failed");
    passes(nested(5, { not: "text" }), "arguments of another type are no crash");
  } finally {
    process.chdir(cwd);
  }
});

// What Bash 3.2, the one of macOS, does with an array that has no end.
test("an error that the checker names counts, also when it ends with 0", () => {
  const macBin = path.join(scratch, "mac-bin");
  mkdirSync(macBin);
  writeFileSync(path.join(macBin, "bash"), "#!/bin/sh\necho \"bash: line 1: unexpected EOF while looking for matching \\`)'\" >&2\n", { mode: 0o755 });
  const originalPath = process.env.PATH;
  process.env.PATH = `${macBin}${path.delimiter}${originalPath}`;
  try {
    halts(writing("array.sh", "names=(a b\n"), "shell-syntax-invalid", "array.sh is not valid bash (bash: line 1: unexpected EOF while looking for matching `)')");
  } finally {
    process.env.PATH = originalPath;
  }
  passes(writing("here.sh", "cat <<END\nhello\n"), "a warning, such as about a here-document without its end, is no error");
});

// Under load a syntax checker can run out of time. That is neither a pass nor invalid syntax.
test("a checker that does not finish says that the content was not checked", () => {
  const slowBin = path.join(scratch, "slow-bin");
  mkdirSync(slowBin);
  writeFileSync(path.join(slowBin, "bash"), "#!/bin/sh\nexec sleep 10\n");
  chmodSync(path.join(slowBin, "bash"), 0o755);
  const originalPath = process.env.PATH;
  process.env.PATH = `${slowBin}${path.delimiter}${originalPath}`;
  try {
    const verdict = validateFixture(batch([writing("docs/a.md", fence("bash", "echo ok"), asserting("shell-syntax-valid"))]), { contextFile, proposalOnly: true, checkerTimeoutMs: 200 });
    assert.deepEqual([verdict.status, verdict.reason], ["halt", "shell-checker-timeout"]);
    assert.match(verdict.detail, /200 ms.*rerun the validator/);
  } finally {
    process.env.PATH = originalPath;
  }
});

test("shell text is also checked in a sandbox that refuses shutdown(2)", { skip: skipNoShutdown }, () => {
  const file = path.join(scratch, "sandboxed.json");
  const verdictFor = (body) => {
    writeFileSync(file, JSON.stringify(batch([writing("docs/a.md", fence("bash", body), asserting("shell-syntax-valid"))])));
    const result = runWithoutShutdown([validatorCli, "--fixture", file, "--context", contextFile, "--proposal-only"]);
    assert.ifError(result.error);
    return JSON.parse(result.stdout).reason;
  };
  assert.equal(verdictFor("echo ok"), "pass");
  assert.equal(verdictFor("if then"), "shell-syntax-invalid");
});

test("one run names every problem in a batch", () => {
  const verdict = propose([editing("src/change.js", "missing", "new"), { ...editing("private/a.js", "a", "b"), id: "WI-2", finding_id: "F999" }],
    { authorized_scope: { ...batch([]).authorized_scope, excluded_paths: ["Private/"] } });
  assert.deepEqual(verdict, {
    status: "halt",
    reason: "write-intent-does-not-apply",
    detail: [
      "$.write_intents[0].proposed_edits[0].old_string: is not in the file",
      "$.write_intents[1].finding_id: F999 is neither a selected finding (F001) nor a -cls<N>, -cls-overflow or -sib<N> finding of one",
      "$.write_intents[1].target_file: private/a.js is in excluded_paths (Private/)",
    ].join("\n"),
  });
});

test("a refused fix log names the field, the value and what is accepted", () => {
  const log = (more) => ({
    schema_version: 2, id: "2026-11-07T12-00-00-a001", command: "aivv-fix", status: "in-progress", source: "conversation", invoked_at: "2026-11-07T12:00:00Z",
    target_project: project, cycle_count: 1, authorized_scope: batch([]).authorized_scope, rework_retry_count: 0, max_rework_retries: 3, rework_retry_history: [], ...more,
  });
  assert.deepEqual(validateFixLogNewWrite(log()), { status: "pass", reason: "pass" });
  assert.deepEqual(validateFixLogNewWrite(log({ rework_retry_count: 1, rework_retry_history: [{ retry_number: 1, gate: "plan", finding_ids: ["F001"], defect: "d", evidence: "e" }] })), {
    status: "halt",
    reason: "fix-log-rework-retry-history-invalid",
    detail: '$.rework_retry_history[0].gate: must be one of "challenge", "pre-write", "stale-intent", "class-verdict", "verification", "red-green", "investigator-output", "duplicate-intent", "architecture-check", "plan-readiness", got "plan"',
  });
  assert.deepEqual(validateFixLogNewWrite(log({ id: "fix-123" })), {
    status: "halt", reason: "fix-log-id-invalid", detail: '$.id: must be YYYY-MM-DDTHH-MM-SS-<4 hex>, for example 2026-11-07T12-00-00-a001, got "fix-123"',
  });
  const { included_paths: _, ...noPaths } = log().authorized_scope;
  assert.deepEqual(validateFixLogNewWrite(log({ authorized_scope: noPaths, status: "done" })), {
    status: "halt",
    reason: "fix-log-status-invalid",
    detail: '$.status: must be one of "in-progress", "completed", "failed", "abandoned", got "done"\n$.authorized_scope.included_paths: is required',
  }, "both problems at once");
});

const cli = (tool, args) => spawnSync(process.execPath, [tool, ...args], { encoding: "utf8" });

test("the command line answers --help, a wrong option and unreadable input without a stack trace", () => {
  for (const tool of [validatorCli, path.join(toolsDir, "incident-lifecycle-route.mjs")]) {
    const help = cli(tool, ["--help"]);
    assert.equal(help.status, 0, `${path.basename(tool)} --help must succeed: ${help.stderr || help.stdout}`);
    assert.match(help.stdout, /usage:/i);
  }
  for (const args of [[], ["--fixture"], ["--fix-log", "x.json"], ["x.json"]]) assert.equal(cli(validatorCli, args).status, 2, args.join(" "));
  const malformed = path.join(scratch, "malformed.json");
  writeFileSync(malformed, "{ not json");
  const linkedTools = path.join(scratch, "linked-tools");
  symlinkSync(toolsDir, linkedTools, "dir");
  // Through a symlinked tools folder the command still reports its verdict instead of exiting 0 with no output.
  for (const tool of [validatorCli, path.join(linkedTools, "pre-write-validator.mjs")]) {
    const result = cli(tool, ["--fixture", malformed]);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).reason, "input-json-invalid");
    assert.ok(JSON.parse(result.stdout).detail.includes(malformed));
    assert.equal(result.stderr, "");
  }
  const absent = cli(validatorCli, ["--fixture", path.join(scratch, "absent.json")]);
  assert.equal(absent.status, 1);
  assert.equal(JSON.parse(absent.stdout).reason, "input-file-unreadable");
});

test("the command line refuses anything that is not a batch of writes", () => {
  const file = path.join(scratch, "shape.json");
  const verdictFor = (input, args = ["--context", contextFile, "--proposal-only"]) => {
    writeFileSync(file, typeof input === "string" ? input : JSON.stringify(input));
    const result = cli(validatorCli, ["--fixture", file, ...args]);
    const verdict = JSON.parse(result.stdout);
    assert.equal(result.status, verdict.status === "pass" ? 0 : 1);
    return verdict;
  };
  const good = editing("src/change.js", "old", "new");
  assert.deepEqual(verdictFor(batch([good])), PASS);
  for (const [input, reason] of [
    ["{}", "no-pre-write-inspectable-intent"],
    ["[]", "fixture-not-object"],
    ["null", "fixture-not-object"],
    ['"text"', "fixture-not-object"],
    [batch([]), "no-pre-write-inspectable-intent"],
    [batch({}), "no-pre-write-inspectable-intent"],
    [batch(["WI-1"]), "no-pre-write-inspectable-intent"],
    [batch([good], { command: undefined }), "fixture-command-not-aivv-fix"],
    [batch([good], { command: "aivv-review" }), "fixture-command-not-aivv-fix"],
    [batch([good], { authorized_scope: undefined }), "fix-log-authorized-scope-invalid"],
    [batch([good], { invocation_id: 7 }), "fix-log-authorized-scope-invocation-invalid"],
    [batch([good], { target_project: scratch }), "fix-log-authorized-scope-target-invalid"],
  ]) {
    assert.equal(verdictFor(input).reason, reason, JSON.stringify(input));
  }
  assert.equal(verdictFor(batch([good]), []).reason, "fix-log-authorized-scope-context-invalid");
  assert.equal(verdictFor(batch([good]), ["--context", contextFile]).reason, "fix-log-authorized-scope-baseline-unavailable", "without --proposal-only the plan must be saved");
});

test("the rework limit is a note beside the real reason", () => {
  const file = path.join(scratch, "at-limit.json");
  const verdictFor = (more) => {
    writeFileSync(file, JSON.stringify({ write_intents: [{ id: "WI-1", target_file: "../outside.js", proposed_edits: [{ old_string: "a", new_string: "b" }] }], ...more }));
    return JSON.parse(cli(validatorCli, ["--fixture", file]).stdout);
  };
  const atLimit = verdictFor({ rework_retry_count: 3, max_rework_retries: 3 });
  assert.deepEqual([atLimit.status, atLimit.reason], ["halt", "unsupported-risky-path"]);
  assert.match(atLimit.rework_limit_note, /at or past the rework limit \(3 of 3\)/);
  assert.equal(verdictFor({ rework_retry_count: 1, max_rework_retries: 3 }).rework_limit_note, undefined);
  assert.match(verdictFor({}).rework_limit_note, /rework_retry_count and max_rework_retries/);
});
