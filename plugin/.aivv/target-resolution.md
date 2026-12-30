# Where Records Are Kept

AIVV saves reviews, fixes and calibration records outside the project, in one private folder
(the store) for each project folder and user. This page says which folder that is, how to
read and write in it, and what its messages mean. `AIVV_ROOT` and `D` are the ones that the
first step of a run printed.

## Which Project

The first step of a run chooses the project folder: the `--target` folder, or else the folder
in the setting `default_target`, or else the top folder of the Git repository you are in, or
else the current folder. It writes the answer to `$D/context.json`. Give that file to every
later command, so that the whole run uses one store. Do not choose again when the current
folder changes. The project's settings come from the same folder.

A finding in another folder does not change the project. A subfolder given as `--target`,
another clone and a Git worktree are projects of their own. A symbolic link to a folder is the
same project as the folder.

## What Is Where

`$D/context.json` names three folders:

| Name | What is in it |
|---|---|
| `state_dir` | `review-<id>.json`, `fix-<id>.json`, the problems that the user accepted (`wont-fix-registry.json`), and files that the pages of `/aivv-fix` name. `archive/` has older reviews and fixes. |
| `calibration_dir` | `<lens>/<invocation-id>.jsonl` |
| `reports_dir` | HTML reports. They can be made again. |

The store is in `~/.local/state/aivv` on Linux (or `$XDG_STATE_HOME/aivv`), in
`~/Library/Application Support/AIVV` on macOS, and in `%LOCALAPPDATA%\AIVV` on Windows. There is
no setting for another place, and nothing is saved in the project instead when this one
cannot be used.

## When a Project Starts Empty

AIVV knows a folder by its path, inode number and creation time, on macOS also by the UUID of
its volume, and a checkout also by its Git folder.

- A folder keeps its store when macOS or Windows gets its path in another letter case or with a
  short Windows name, when Linux gives the disk another device number, when it gets its first Git
  folder, and in a session that cannot run Git.
- A folder made again at the same path starts empty: old decisions must not carry over. So does
  one with another Git folder than when its store was made: after `.git` was replaced, after
  `git init` in a subfolder of a repository, and in a worktree whose main checkout moved. Where
  the file system reports no creation time (some network, container and WSL mounts), only the
  inode number tells an old folder from a new one.
- A folder that was moved, that is opened through another Windows drive letter or, in WSL, in
  another letter case, a changed home or XDG folder, and a volume that macOS cannot identify
  start empty too.

Records of older AIVV versions are in the project, in `.aivv/state`, `.aivv/calibration` or
`.claude/sessions`. The viewer shows them and says so, because anyone who worked on the project
can have written them. Nothing else uses them, and AIVV never changes, moves or deletes them there.

In all these cases an [import](state-maintenance.md#explicit-history-import) brings the
records over, if the user wants that.

## Read

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" list --context "$D/context.json" --area state --prefix review- --archive
node "$AIVV_ROOT/tools/storage-paths.mjs" read --context "$D/context.json" --area state --relative "<name>"
```

`list` prints a JSON list of names. `--archive` adds the ones in `archive/`. Give `read` a name as
`list` printed it. With `--area calibration` both work on the calibration records.

Always read this way, not with another tool: a file may belong to an import that was
interrupted. Reading locks the store for a moment, so it also needs permission to write there.

## Write

Write the complete file in `D` first, then:

| What | Command |
|---|---|
| A new review | `publish-review --source <file>` |
| A fix log, new or changed | `publish-fix-log --source <file>` |
| The number of the fix, in the review that it worked on | `backfill-review --relative <name of the review> --source <file>` |
| Anything else | `write --area <state or calibration> --relative <name> --source <file>`. With `--append`, the lines of the file are added to a `.jsonl` file. |
| Moving or removing a file | `lock -- <program> <arguments>` |

Each one starts with `node "$AIVV_ROOT/tools/storage-paths.mjs"` and needs
`--context "$D/context.json"`. It checks the file and saves it as a whole or not at all. A saved
review is never replaced; only the number of its fix and the results of browser tests are added
later. Never write into the store in another way, and never change files
of the project in a `lock` command.

## Messages

| Message | What to do |
|---|---|
| `STORAGE_EMPTY` | There are no such records for this project folder. They are not lost: another clone or worktree may have them. |
| `STORAGE_RELATED` | It names another store with records of this folder, for example from before it was moved, or the store of an earlier folder at the same path. Tell the user once, and offer the [import](state-maintenance.md#explicit-history-import). |
| `STORAGE_NOT_WRITABLE` | A sandbox blocks or hides the folder that it names, so do not say that nothing is saved. Ask the user to approve the same command outside the sandbox. Tell them that the linked page shows how to open the folder once. |
| `STORAGE_BUSY` | Another command uses the store. Try again. If an interrupted command left the lock, run `recover-lock --context "$D/context.json"` first. It keeps the old lock for inspection, and refuses while its owner still runs. |
| `STORAGE_IMPORT_PENDING` | An import was interrupted. The next [import](state-maintenance.md#explicit-history-import) repairs it. |
| `STORAGE_IDENTITY_MISMATCH` | The project folder was replaced during the run. Start the run again. |
| Any other | Show it and stop. Do not work around it. |
