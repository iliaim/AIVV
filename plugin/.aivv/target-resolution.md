# Target Project and Storage Resolution

> **Shared contract:** referenced by `/aivv` and `/aivv-fix`. Resolve the installed runtime through [runtime-root.md](runtime-root.md); never execute a consuming project's `tools/` directory.

## Resolve once before state access

Resolve and cache the context before maintenance, finding collection, or dispatch.
`target_project` remains the absolute base for stored relative file references;
it is not a directory in which runtime files are written. Use the shipped helper:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" resolve --target "<bound-target>" > "$storage_context_file"
```

The read-only JSON result supplies `target`, `instance_key`, `state_dir`,
`calibration_dir`, and `reports_dir`. In these instructions `<state_dir>`,
`<calibration_dir>`, and `<reports_dir>` always mean those resolved paths.
Keep `storage_context_file` in this run's private scratch folder and pass it
unchanged to every later command, so that the whole run uses one store. The helper
checks it against the target folder and the platform's storage roots; roots named in
the file are not trusted. Resolving never creates a store. Keep the result and
`target_project` for the run; do not resolve again after the shell changes folder.

Storage target precedence is explicit `--target` > validated selected review's
target > an existing supported `default_target` binding > Git toplevel of the
invocation cwd > canonical cwd with a warning. Reject conflicts between explicit
and validated selected targets. Stale configured targets warn and fall back.
Finding locations never choose the fresh storage default. Explicit subtargets,
clones, and linked worktrees have separate stores; symlink aliases share one.

## Keep policy lookup and file referents

Policy lookup remains distinct: a user-explicit target wins; otherwise use validated
selected-state policy provenance when present, then the existing finding-path
common ancestor, Git root, or cwd lookup. Resolve CLI > project > user > schema
defaults once. Do not reload another project's config after `default_target`
binds storage or chase another default. Historical records without policy
provenance cannot invent it or restore serialized auto-apply approvals.

For finding-path policy lookup, use only file-backed findings; a single file
uses its parent, multiple files their common ancestor, rejecting `/`, home, and
degenerate ancestors. This policy lookup does not change `state_target`.
Before persistence normalize file paths against the bound `target_project`,
retaining the original absolute referent. A finding originally relative to a
nested cwd must not become a different repository-root file on handoff.
Store differing policy provenance additively in storage metadata and re-read
current policy there on continuation. An automatic peer-skill handoff carries
its already-bound context; its propagated target is routing information, not a
new user policy override. Keep that provenance through the in-memory/saved
handoff. A new user-supplied `--target` still binds both policy and storage.
Review scope and remediation gates do not
change.

## Ownership and compatibility

Every project folder has one store per user, outside the project. The helper knows a
folder by its path, inode number and creation time, on macOS also by the UUID of its
volume, and a checkout also by its Git folder.

- A folder keeps its store when Linux gives the disk another device number, when
  `git init` makes it a checkout, and in a session that cannot run Git.
- A folder made again at the same path, or one with a replaced `.git`, starts empty:
  old decisions must not carry over. Where the file system reports no creation time
  (some network, container and WSL mounts), only the inode number tells the two apart.
- A moved folder, a changed home or XDG folder, and a volume that macOS cannot
  identify start empty too. Their earlier records need an explicit import.

There is no writable project-storage mode or silent repo/temp fallback.

Legacy `<target>/.aivv/{state,calibration}` and `.claude/sessions` are read-only
history. Discover only selected target and cwd-to-target ancestor locations, or
an explicit historical source; do not crawl source trees or unrelated projects.
Never rename, reap, quarantine, backfill, or write migration markers there.
Continuation needing old state reports import-needed with exact paths; see
[state-maintenance.md](state-maintenance.md). All normal writes go to the single
external store, never refill absent/empty mutable state from a legacy snapshot.

## Executable read boundary

Use the installed helper for active-state discovery and reads so pending import
copies never become executable state:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" list --context "$storage_context_file" \
  --area state --prefix review- --archive
node "$AIVV_ROOT/tools/storage-paths.mjs" read --context "$storage_context_file" \
  --area state --relative "review-$review_id.json"
```

`list` emits JSON relative paths; `--archive` includes archive descendants.
An empty result is still `[]`, with a `STORAGE_EMPTY` notice on stderr naming the
target and the directory searched. Storage is keyed per checkout: records written
from another worktree or clone are not in this store, so an empty list is not
evidence that they were lost. A `STORAGE_RELATED` notice names a store made for
this folder before it moved, or for an earlier folder at the same path. Tell the
user and offer the explicit import in [state-maintenance.md](state-maintenance.md).
Use the returned relative path for `read` (including `archive/` when selected).
Discovery is not proof a later read is still valid: re-read each selected object
through `read`, which holds the shared target operation lock and rejects pending
imports. The same API with `--area calibration` reads shards. A missing namespace
lists as `[]`; missing selected files report `STORAGE_NOT_FOUND` and retain the
calling route's missing-state diagnostic. Neither operation initializes a store.
Host-native reads may inspect explicit legacy files as historical input, but
never activate legacy decisions without import.

Against an existing external namespace, `list` and `read` create a transient
`.storage-lock/` directory and `owner.json` and remove them on normal exit.
Every command waits up to two seconds for another one to release it.
The lock coordinates with import publication so active reads cannot race the
visibility of incomplete imports. `/aivv-fix --dry-run` does not make
remediation, maintenance, or durable state writes, but it can use this lock and
private invocation scratch. A read-only filesystem or sandbox may deny the
lock even if it allows reading the record bytes; report the storage error, do
not bypass it. A zero-filesystem-write full preview is not supported: selected
records and the wont-fix registry matching view must retain their locked import
visibility checks. A raw review read or skipping the registry is not equivalent
to the full preview; a lock-free route would need to prove the same consistency.

## Executable mutation boundary

For active state, stage the complete candidate in a private invocation scratch
directory. Publish it with the installed helper (arguments are literal argv;
never interpolate finding text into shell code):

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" publish-review --context "$storage_context_file" \
  --source "$candidate"
node "$AIVV_ROOT/tools/storage-paths.mjs" publish-fix-log --context "$storage_context_file" \
  --source "$candidate"
node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$storage_context_file" \
  --area calibration --relative "$lens/$invocation_id.jsonl" --source "$record" --append
```

`publish-review` validates the exact candidate bytes against the new-review
contract and bound target, then creates the ID-derived review file under the
shared lock without replacing active or archived history. `publish-fix-log`
checks a fix log, compares it with the version that is already saved, if any, and
saves it under the same lock. `write` refuses active and archive `review-*.json`
and `fix-*.json` destinations. For the existing predecessor link only, use
`backfill-review --context "$storage_context_file" --relative
"$source_review_relative_path" --source "$candidate"` after persisting the fix
log. Its checks and replacement run under one lock. Explicit legacy import,
reads, and archival moves remain separate routes.

For all other records, `write` validates containment, initializes private
external directories only for this authorized mutation, holds the target operation lock, and publishes the
candidate. It refuses JSON or JSONL that does not parse. For JSONL `--append`, the source contains only the new complete lines;
for a staged full shard omit `--append`. Reuse it for registry,
decisions, lifecycle, and derived index candidates with their corresponding
relative path. Existing schema validation remains mandatory.

Moves/removal (explicit archival, successful outer-loop cleanup) run as one
child operation under `storage-paths.mjs lock --context "$storage_context_file" --
<executable> <argv...>`. Validate the resolved source/destination remain in the
cached external store, and perform the filesystem action inside that child,
not as a later host tool call after lock release. Never place repository source
edits under this storage lock. An import-pending/lock diagnostic is retryable;
never bypass it with direct host writes. When a `STORAGE_BUSY` message says an
interrupted command left the lock, run
`storage-paths.mjs recover-lock --context "$storage_context_file"` and retry. It keeps
the abandoned lock for inspection and refuses while the owning process runs.

## Pre-write banner

Before the first authorized write (or the dry-run report), emit:

```text
[aivv-fix] target project: <absolute path> (source: explicit | selected review | configured | git-toplevel(cwd) | cwd fallback)
[aivv-fix] policy target:  <policy lookup path, when different>
[aivv-fix] session log:    <state_dir>/fix-<id>.json
[aivv-fix] wont-fix:       <state_dir>/wont-fix-registry.json
[aivv-fix] calibration:    <calibration_dir>/<lens>/<invocation-id>.jsonl
```

Inferred targets include `override: --target=<dir> (if target is wrong)`.
Cwd fallback includes a warning. `AIVV_QUIET=1` suppresses this audit banner.
`/aivv-fix --dry-run` never initializes/imports state, reaps files, writes notice
markers, or runs calibration/verifier hooks; `/aivv --dry-run` still records its
review and calibration externally.
