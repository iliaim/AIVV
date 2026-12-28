#!/usr/bin/env node
// Claude Code PreToolUse hook for AIVV's read-only native agents.
// Fail closed: only simple, explicitly read-only shell commands are permitted.
// This is not a sandbox. The repository's own Git configuration can still run programs that
// Git has no per-command opt-out for: clean and process filters on a worktree `git status` or
// `git diff`, signature checks (gpg.program) on `git log` and `git show`, diff programs of
// submodules, and fetches of objects missing from a partial clone. A worktree `git diff` may
// also rewrite the index stat cache, because Git ignores --no-optional-locks there, and that
// runs a post-index-change hook.

import path from "node:path";
import { realpathSync } from "node:fs";

const BLOCKED = (reason) => {
  process.stderr.write(`Blocked by AIVV read-only agent Bash guard: ${reason}\n`);
  process.exit(2);
};

function tokenize(command) {
  if (typeof command !== "string" || command.trim() === "") {
    throw new Error("missing Bash command");
  }

  // Split the line exactly as bash and zsh do, and refuse anything they would expand, so that
  // the words checked here are the words the command receives. One command per call: nothing may
  // hide a second operation behind a read-only prefix.
  const refuse = () => {
    throw new Error("shell operators, expansions, escapes, globbing, and redirection are disabled; put literal characters in single quotes");
  };
  const tokens = [];
  let token = null;
  let quote = null;

  for (const char of command) {
    if (/[\r\n\0]/.test(char)) refuse();
    if (quote) {
      if (char === quote) quote = null;
      else if (quote === '"' && /[$`\\]/.test(char)) refuse();
      else token += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      token ??= "";
    } else if (char === " " || char === "\t") {
      if (token !== null) tokens.push(token);
      token = null;
    } else {
      // `~` is literal inside a word (HEAD~1) and a home directory elsewhere.
      if (/[;&|<>`$\\{}*?[\]()]/.test(char) || (char === "~" && !/[\w^~]$/.test(token ?? ""))) refuse();
      token = (token ?? "") + char;
    }
  }

  if (quote) throw new Error("unclosed quote");
  if (token !== null) tokens.push(token);
  return tokens;
}

// Options that run a program, write a file, read paths or patterns from a file, or follow
// links out of the project. `grep` includes ugrep's, which Claude Code can put in its place.
const DENIED_OPTIONS = {
  grep: {
    short: /[fdrRS]/,
    long: ["file", "exclude-from", "recursive", "dereference-recursive", "directories", "filter", "pager", "view", "config", "save-config"],
    exact: ["exclude"],
  },
  ls: { short: /L/, long: ["dereference"] },
  wc: { long: ["files0-from"] },
  "git grep": { short: /[fO]/, long: ["open-files-in-pager", "textconv"], exact: ["text"] },
};

// Short options may be clustered (-rn, -drecurse) and long ones shortened (--recur,
// --dir=recurse), so match any prefix of a denied name. Words after `--` are checked too:
// `-e --` makes it a pattern, and options continue behind it.
function hasDeniedOption(args, { short, long, exact = [] }) {
  return args.some((arg) => {
    if (/^-[^-]/.test(arg)) return short?.test(arg.slice(1)) ?? false;
    const name = arg.match(/^--([^=]+)/)?.[1];
    return name !== undefined && !exact.includes(name) && long.some((option) => option.startsWith(name));
  });
}

const SAFE_INDEX_PREFIX = ["--no-optional-locks", "-c", "core.fsmonitor=false"];
// These read the index, which runs the repository's configured core.fsmonitor program and may
// write the index. `log` and `show` do not.
const READS_INDEX = ["status", "diff", "grep", "ls-files"];
const RENDERS_DIFFS = ["log", "diff", "show"];
const DENIED_DIFF_FLAGS = /^(--output(?:=|$)|--ext-diff$|--textconv$|--exec(?:=|$)|--pager(?:=|$)|--pathspec-from-file(?:=|$)|--pathspec-file-nul$|-o(?:$|.)|-O(?:$|.))/;

// Returns why a command may not run, or null when it may.
function refusal([executable, ...args], policy) {
  const outside = `command is outside the read-only ${policy} allowlist`;

  // Do not accept executable paths, shell builtins, package managers, network
  // clients, deployment CLIs, environment dumps, or archive extraction tools.
  if (executable !== "git") {
    if (policy === "reviewer" || !["cat", "head", "tail", "grep", "ls", "wc"].includes(executable)) return outside;
    const denied = DENIED_OPTIONS[executable];
    return denied && hasDeniedOption(args, denied) ? `an option of this ${executable} is not read-only or can leave the project` : null;
  }

  // Keep the pager override before Git's global options and the subcommand.
  if (args[0] !== "--no-pager") return `${outside}; start Git commands with \`git --no-pager\``;
  const hasSafeIndexPrefix = SAFE_INDEX_PREFIX.every((flag, index) => args[index + 1] === flag);
  const [subcommand, ...options] = args.slice(hasSafeIndexPrefix ? SAFE_INDEX_PREFIX.length + 1 : 1);
  // `blame` can invoke Git's diff machinery and has no safe invocation policy
  // here, so it is intentionally outside the allowlist.
  if (!READS_INDEX.includes(subcommand) && !RENDERS_DIFFS.includes(subcommand)) return outside;
  if (READS_INDEX.includes(subcommand) && !hasSafeIndexPrefix) {
    return `write \`git --no-pager ${SAFE_INDEX_PREFIX.join(" ")} ${subcommand}\``;
  }
  // Configured diff.external and textconv drivers can execute arbitrary programs. The opt-outs
  // count only directly after the subcommand: further on, Git may read them as a path or as
  // another option's value, and the shell may drop them as a comment.
  if (RENDERS_DIFFS.includes(subcommand)
      && !["--no-ext-diff", "--no-textconv"].every((flag) => options.slice(0, 2).includes(flag))) {
    return `put --no-ext-diff --no-textconv directly after \`${subcommand}\``;
  }
  const denied = subcommand === "grep"
    ? hasDeniedOption(options, DENIED_OPTIONS["git grep"])
    : subcommand !== "ls-files" && options.some((option) => DENIED_DIFF_FLAGS.test(option));
  return denied ? `an option of this git ${subcommand} is not read-only` : null;
}

function isWorkspacePath(candidate, workspaceRoot, endOfOptions) {
  if (candidate === "" || (candidate === "-" && !endOfOptions)) return true;
  const lexical = path.resolve(workspaceRoot, candidate);
  const relative = path.relative(workspaceRoot, lexical);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) return false;

  let probe = lexical;
  let resolved;
  while (true) {
    try {
      resolved = realpathSync(probe);
      break;
    } catch (error) {
      if (!error || typeof error !== "object" || !("code" in error) || error.code !== "ENOENT") throw error;
      const parent = path.dirname(probe);
      if (parent === probe) return false;
      probe = parent;
    }
  }
  const realRelative = path.relative(workspaceRoot, resolved);
  return realRelative === "" || (!realRelative.startsWith(`..${path.sep}`) && realRelative !== ".." && !path.isAbsolute(realRelative));
}

function stayWithinWorkspace(tokens, workspaceRoot) {
  const gitGrep = tokens[0] === "git" && tokens[SAFE_INDEX_PREFIX.length + 2] === "grep";
  let endOfOptions = false;
  for (let index = 1; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === "--") {
      endOfOptions = true;
      continue;
    }
    // The word after `git grep -e` is a pattern, whatever it looks like.
    if (gitGrep && !endOfOptions && token === "-e") {
      index += 1;
      continue;
    }
    const candidates = [token];
    const equals = token.indexOf("=");
    if (equals > 0) candidates.push(token.slice(equals + 1));
    const attachedShortPath = token.match(/^-[A-Za-z]+(\/.*)$/);
    if (attachedShortPath) candidates.push(attachedShortPath[1]);

    for (const candidate of candidates) {
      if (candidate === "" || (candidate === "-" && !endOfOptions)) continue;
      if (!endOfOptions && candidate.startsWith("-") && !candidate.includes("/")) continue;
      if (!isWorkspacePath(candidate, workspaceRoot, endOfOptions)) return false;
    }
  }
  return true;
}

let input;
try {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  input = JSON.parse(raw);
} catch {
  // The caller cannot be identified when the hook payload is malformed, so
  // fail closed for the session rather than risk bypassing the target policy.
  BLOCKED("could not parse hook input");
}

// Plugin hooks run for the whole session. Restrict only the two read-only
// AIVV subagents; other agents and the parent session retain their Bash access.
const policyByAgent = {
  "aivv:investigator": "investigator",
  "aivv:reviewer": "reviewer",
};
if (input?.tool_name !== "Bash" || typeof input?.tool_input?.command !== "string") {
  BLOCKED("hook input is missing the Bash tool payload");
}
if (input?.agent_id && typeof input?.agent_type !== "string") {
  BLOCKED("subagent hook input is missing its agent type");
}
if (typeof input?.agent_type === "string" && input.agent_type.startsWith("aivv:") && !policyByAgent[input.agent_type]) {
  BLOCKED("unrecognized AIVV subagent type");
}
const policy = policyByAgent[input?.agent_type];
if (!policy) process.exit(0);

try {
  const tokens = tokenize(input?.tool_input?.command);
  const workspaceRoot = realpathSync(input.cwd);
  if (!stayWithinWorkspace(tokens, workspaceRoot)) {
    BLOCKED("command path escapes the current project directory; pass a search pattern that starts like a path with `git ... grep -e`");
  }
  const reason = refusal(tokens, policy);
  if (reason) BLOCKED(reason);
} catch (error) {
  BLOCKED(error instanceof Error ? error.message : "invalid command");
}
