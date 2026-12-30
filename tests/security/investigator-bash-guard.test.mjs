import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import "../support/no-outer-git.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const hook = path.join(root, "plugin/tools/investigator-bash-guard.mjs");

function run(agentType, command, cwd = process.cwd()) {
  return spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ cwd, tool_name: "Bash", agent_type: agentType, tool_input: { command } }),
    encoding: "utf8",
  });
}

const indexGit = "git --no-pager --no-optional-locks -c core.fsmonitor=false";

for (const command of [
  "git --no-pager --no-optional-locks -c core.fsmonitor=false status --short",
  "git --no-pager log --no-ext-diff --no-textconv -1 --oneline",
  "git --no-pager --no-optional-locks -c core.fsmonitor=false diff --no-ext-diff --no-textconv --stat",
  "git --no-pager --no-optional-locks -c core.fsmonitor=false diff --no-ext-diff --no-textconv --cached",
  "git --no-pager show --no-ext-diff --no-textconv --format=oneline HEAD",
  "cat 'file name.txt'",
  "grep -n 'token' README.md",
  "ls -R .",
  "grep --exclude=generated.txt -n token README.md",
  "grep --ignore-case token README.md",
  // Quoted text is literal, so patterns and names may contain what the shell would expand.
  "grep -nE 'request\\.(form|json)|\\$\\{id\\}' README.md",
  "cat 'app/[slug]/page.tsx'",
  "git --no-pager log --no-ext-diff --no-textconv --format=\"%h (%an)\"",
  "git --no-pager show --no-ext-diff --no-textconv HEAD~1:README.md",
  `${indexGit} diff --no-textconv --no-ext-diff main~2..HEAD^~1`,
  "git --no-pager show --no-ext-diff --no-textconv 'stash@{0}'",
  // Claude Code has no Grep or Glob tool for these agents on macOS and Linux.
  `${indexGit} grep -nE --untracked -e '(get|post)\\(' -- plugin`,
  `${indexGit} grep -n -e '/api/users'`,
  `${indexGit} grep --no-index --text token`,
  `${indexGit} ls-files -o --exclude-standard '*.mjs'`,
]) {
  for (const agent of command.startsWith("git") ? ["aivv:investigator", "aivv:reviewer"] : ["aivv:investigator"]) {
    const result = run(agent, command);
    assert.equal(result.status, 0, `expected ${agent} command to pass: ${command}\n${result.stderr}`);
  }
}

for (const command of [
  "pwd",
  "git reset --hard",
  "git show --output=result.txt HEAD",
  // Complete apart from the one option that writes a file.
  "git --no-pager show --no-ext-diff --no-textconv --output=result.txt HEAD",
  "git --no-pager log --no-ext-diff --no-textconv --output result.txt",
  `${indexGit} diff --no-ext-diff --no-textconv --output=result.txt`,
  "git status --short",
  "git --no-pager status --short",
  "git --no-pager diff",
  "git --no-pager diff --no-ext-diff --no-textconv --stat",
  "git --no-pager diff --no-ext-diff --no-textconv --cached",
  "git --no-pager --no-optional-locks diff --no-ext-diff --no-textconv",
  "git --no-pager -c core.fsmonitor=false diff --no-ext-diff --no-textconv",
  "git --no-pager --no-optional-locks -c core.fsmonitor=false diff",
  "git --no-pager diff --no-ext-diff --no-textconv --pathspec-from-file=-/outside",
  "git --no-pager diff --no-ext-diff --no-textconv --pathspec-file-nul",
  "git --no-pager diff --no-ext-diff",
  "git --no-pager diff --no-ext-diff --no-textconv --ext-diff",
  "git --no-pager log -p --no-ext-diff",
  "git --no-pager show --no-textconv HEAD",
  "git --no-pager status --pager=less",
  "dig secret.example.com",
  "nslookup secret.example.com",
  "cat safe.txt; touch marker",
  "cat $(printenv SECRET)",
  "cat > result.txt",
  "cat /etc/passwd",
  "cat ../../../../etc/passwd",
  "cat ~/secret",
  "cat {README.md,../../etc/passwd}",
  "cat *",
  "cat ?",
  "cat [a]",
  "grep -R secret .",
  "grep -r secret .",
  "grep --dereference-recursive secret .",
  "grep -d recurse secret .",
  "grep -drecurse secret .",
  "grep --directories=recurse secret .",
  "grep --dir=recurse secret .",
  "grep -S -r secret .",
  "grep --recur secret .",
  "grep --deref secret .",
  "grep --exclude-fr=list.txt secret README.md",
  "grep --fi=patterns.txt README.md",
  "ls --deref .",
  "wc --files0-from=list.txt",
  "wc --files0=list.txt",
  "grep -f patterns.txt README.md",
  "ls -L .",
  "ls -RL .",
  "ls -laL .",
  "grep password /etc/passwd",
  "git --no-pager blame README.md",
  // Git reads the opt-outs as options only directly after the subcommand. Here they are a path, a comment
  // or another option's value, and a configured external diff would run.
  `${indexGit} diff -- --no-ext-diff --no-textconv README.md`,
  `${indexGit} diff # --no-ext-diff --no-textconv`,
  `${indexGit} diff -S --no-ext-diff --no-textconv`,
  // zsh runs the text after (e: as a command.
  "cat README.md(e:'touch marker':)",
  'cat "$(printenv SECRET)"',
  "cat x=~/secret",
  "cat 'README.md' ~",
  // `-e` takes the next word, even `--`, so what follows is still read as options.
  "grep -e -- -R secret .",
  "grep --filter='md:./program' secret README.md",
  "git --no-pager grep token",
  "git --no-pager ls-files",
  `${indexGit} grep -O./program token`,
  `${indexGit} grep -nO./program token`,
  `${indexGit} grep --open-files-in-pager=./program token`,
  `${indexGit} grep --op=./program token`,
  `${indexGit} grep -e -- -O./program -e token`,
  `${indexGit} grep -f patterns.txt`,
  `${indexGit} grep --textconv token`,
  `${indexGit} grep token -- /etc/passwd`,
  // A path can also hide behind an option.
  `${indexGit} ls-files -o --exclude-from=/etc/hosts`,
  `${indexGit} ls-files -o -X/etc/hosts`,
  `${indexGit} grep -e -e /etc/passwd`,
  `${indexGit} grep token -- -e /etc/passwd`,
]) {
  const result = run("aivv:investigator", command);
  assert.equal(result.status, 2, `expected investigator command to be blocked: ${command}`);
  assert.match(result.stderr, /Blocked by AIVV read-only agent Bash guard/);
}

// These paths pass containment, then the executable allowlist blocks the
// commands. Keep these checks separate from option and traversal cases.
for (const command of ["find .", "jq . README.md", "file README.md"]) {
  const result = run("aivv:investigator", command);
  assert.equal(result.status, 2, `expected allowlist-only command to be blocked: ${command}`);
  assert.match(result.stderr, /outside the read-only investigator allowlist/);
}

// The agents are told exactly what to run, so each documented command must pass and be declared.
for (const [name, count] of [["investigator", 7], ["reviewer", 6]]) {
  const agent = readFileSync(path.join(root, `plugin/agents/${name}.md`), "utf8");
  const declared = [...agent.match(/^tools: .*$/m)[0].matchAll(/Bash\(([^:]+):\*\)/g)].map(([, prefix]) => prefix);
  const documented = agent.match(/```text\n([\s\S]+?)\n```/)[1].split("\n");
  assert.equal(documented.length, count);
  for (const command of documented) {
    assert.equal(run(`aivv:${name}`, command).status, 0, `${name} is told to run: ${command}`);
    assert.ok(declared.some((prefix) => command.startsWith(`${prefix} `)), `${name} does not declare: ${command}`);
  }
}

// A refusal says what to write instead.
for (const [command, advice] of [
  ["git log", /git --no-pager/],
  ["git --no-pager grep token", /git --no-pager --no-optional-locks -c core\.fsmonitor=false grep/],
  ["git --no-pager log -5", /--no-ext-diff --no-textconv directly after `log`/],
  ["cat *", /single quotes/],
  [`${indexGit} grep '/etc'`, /-e/],
]) assert.match(run("aivv:investigator", command).stderr, advice, command);

// The plugin hook is session-wide; unguarded agents and the parent keep their
// normal Bash access. Only the named AIVV read-only agents use these policies.
assert.equal(run(undefined, "pwd").status, 0);
assert.equal(run(undefined, "cat README.md").status, 0);
assert.equal(run("OtherAgent", "pwd").status, 0);
assert.equal(run("aivv:unknown", "pwd").status, 2);
assert.equal(run("aivv:reviewer", "git --no-pager --no-optional-locks -c core.fsmonitor=false status --short").status, 0);
assert.equal(run("aivv:reviewer", "git --no-pager --no-optional-locks -c core.fsmonitor=false diff --no-ext-diff --no-textconv --stat").status, 0);
assert.equal(run("aivv:reviewer", "git --no-pager diff --no-ext-diff --no-textconv --stat").status, 2);
assert.equal(run("aivv:reviewer", "cat README.md").status, 2);
assert.equal(run("aivv:reviewer", "git reset --hard").status, 2);

const symlinkWorkspace = mkdtempSync(path.join(tmpdir(), "aivv-bash-guard-"));
try {
  symlinkSync("/etc", path.join(symlinkWorkspace, "-"), "dir");
  symlinkSync("/etc/passwd", path.join(symlinkWorkspace, "outside-file"));
  // The shell keeps these characters inside a name, so the guard must check the whole name.
  for (const space of ["\v", "\f", "\u00a0"]) {
    symlinkSync("/etc/passwd", path.join(symlinkWorkspace, `a${space}b`));
    assert.equal(run("aivv:investigator", `cat a${space}b`, symlinkWorkspace).status, 2);
  }
  assert.equal(run("aivv:investigator", "cat -/passwd", symlinkWorkspace).status, 2);
  assert.equal(run("aivv:investigator", "cat -../../../etc/passwd", symlinkWorkspace).status, 2);
  assert.equal(run("aivv:investigator", "cat -- -/passwd", symlinkWorkspace).status, 2);
  assert.equal(run("aivv:investigator", "cat outside-file", symlinkWorkspace).status, 2);
  assert.equal(run("aivv:investigator", "grep -f -/passwd README.md", symlinkWorkspace).status, 2);
  assert.equal(run("aivv:investigator", "git --no-pager diff --no-ext-diff --no-textconv --pathspec-from-file=-/passwd", symlinkWorkspace).status, 2);
} finally {
  rmSync(symlinkWorkspace, { recursive: true, force: true });
}

const gitWorkspace = mkdtempSync(path.join(tmpdir(), "aivv-status-guard-"));
try {
  const init = spawnSync("git", ["init", "--quiet"], { cwd: gitWorkspace, encoding: "utf8" });
  assert.equal(init.status, 0, `temporary git init failed: ${init.stderr}`);
  const trackedFile = path.join(gitWorkspace, "tracked.txt");
  writeFileSync(trackedFile, "initial\n");
  const add = spawnSync("git", ["add", "tracked.txt"], { cwd: gitWorkspace, encoding: "utf8" });
  assert.equal(add.status, 0, `temporary git add failed: ${add.stderr}`);

  const marker = path.join(gitWorkspace, "fsmonitor-ran");
  const fsmonitor = path.join(gitWorkspace, "fsmonitor.sh");
  writeFileSync(fsmonitor, `#!/bin/sh\nprintf invoked > '${marker}'\nprintf 'token\\n'\n`);
  chmodSync(fsmonitor, 0o755);
  const config = spawnSync("git", ["config", "core.fsmonitor", `'${fsmonitor}'`], { cwd: gitWorkspace, encoding: "utf8" });
  assert.equal(config.status, 0, `temporary fsmonitor config failed: ${config.stderr}`);

  const future = new Date(Date.now() + 5000);
  utimesSync(trackedFile, future, future);
  const indexPath = path.join(gitWorkspace, ".git", "index");
  const indexBefore = readFileSync(indexPath);
  const safeStatus = spawnSync("git", ["--no-pager", "--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--short"], { cwd: gitWorkspace, encoding: "utf8" });
  assert.equal(safeStatus.status, 0, `safe git status failed: ${safeStatus.stderr}`);
  assert.deepEqual(readFileSync(indexPath), indexBefore, "safe git status must not refresh the index");
  assert.equal(existsSync(marker), false, "safe git status must not run the configured fsmonitor hook");
  assert.equal(run("aivv:investigator", "git --no-pager --no-optional-locks -c core.fsmonitor=false status --short", gitWorkspace).status, 0);

  // A worktree diff refreshes the index too, so an unprefixed diff runs the
  // configured fsmonitor program. The guard must require the same opt-outs.
  const diffArgs = ["diff", "--no-ext-diff", "--no-textconv", "--stat"];
  const safeDiff = spawnSync("git", ["--no-pager", "--no-optional-locks", "-c", "core.fsmonitor=false", ...diffArgs], { cwd: gitWorkspace, encoding: "utf8" });
  assert.equal(safeDiff.status, 0, `safe git diff failed: ${safeDiff.stderr}`);
  assert.equal(existsSync(marker), false, "safe git diff must not run the configured fsmonitor hook");
  assert.equal(run("aivv:investigator", `git --no-pager --no-optional-locks -c core.fsmonitor=false ${diffArgs.join(" ")}`, gitWorkspace).status, 0);
  const unsafeDiff = spawnSync("git", ["--no-pager", ...diffArgs], { cwd: gitWorkspace, encoding: "utf8" });
  assert.equal(unsafeDiff.status, 0, `unprefixed git diff failed: ${unsafeDiff.stderr}`);
  assert.equal(existsSync(marker), true, "unprefixed git diff is expected to run the configured fsmonitor hook");
  assert.equal(run("aivv:investigator", `git --no-pager ${diffArgs.join(" ")}`, gitWorkspace).status, 2);
} finally {
  rmSync(gitWorkspace, { recursive: true, force: true });
}

for (const input of [
  "not-json",
  "{}",
  JSON.stringify({ cwd: process.cwd(), tool_name: "Bash", tool_input: {} }),
  JSON.stringify({ cwd: process.cwd(), tool_name: "Bash", agent_id: "agent-1", tool_input: { command: "pwd" } }),
]) {
  const malformed = spawnSync(process.execPath, [hook], { input, encoding: "utf8" });
  assert.equal(malformed.status, 2, `malformed hook input must fail closed: ${input}`);
}

console.log("read-only AIVV agent Bash guard tests passed");
