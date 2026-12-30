# Saved Records: Import and Tidy Up

Reviews, fixes and calibration records are in one folder for each project and user, outside
the project ([where](target-resolution.md)). A normal run only adds to it. This page has two
jobs that do more. Do them only when the user asks. `AIVV_ROOT` and `D` are the ones that the
first step of the run printed.

## Explicit history import

Older records are missing after an update from a version that kept them in the project
(`.aivv/state`, `.aivv/calibration`, `.claude/sessions`), and after a project was moved or
made again at the same path. AIVV can show records of the first kind, but it uses neither kind
before an import. A version before 0.7.0 could also begin a new store for a project it already
knew. AIVV goes on with the one that was used last.

The `list` command of `storage-paths.mjs` names each other store of this folder in a
`STORAGE_RELATED` message until its records are imported. For a folder made again, it does so
only while there are no new records. After a move to another disk, and on a disk that keeps no
creation times, nothing names the old store. Find it by the old path, with the `root` from
`$D/context.json`:

```bash
grep -lF "<old path>" "<root>"/targets/*/target.json
```

Look first, show the user what would happen, then import:

```bash
node "$AIVV_ROOT/tools/state-import.mjs" preview --context "$D/context.json" --source "<source>" > "$D/preview.json"
node "$AIVV_ROOT/tools/state-import.mjs" import --context "$D/context.json" --source "<source>" --preview "$D/preview.json"
```

`<source>` is the old project folder, its `.aivv` folder, one `state` or `calibration`
folder, or one record. From an old store, import its `state` and its `calibration` one after
the other.

For each file, the preview says:

- `classification`. An `eligible` record can be used afterwards. A `historical-only` one
  cannot be read, or comes from a newer version. A `target-mismatch` one belongs to another
  project. These two are kept, but not used.
- `conflict`. If it is `true`, there is another record with this name, or the user removed
  this one after an earlier import. It is left out unless the user decides. Write the
  decisions to a file, with the `key` of each file, and add `--choices "$D/choices.json"`:

  ```json
  { "state/wont-fix-registry.json": "keep-current", "state/review-2026-10-05T14-22-00-a1b2.json": "replace" }
  ```

  `wont-fix-registry.json` lists all accepted problems, so each choice loses those of the other
  file. Keep the current one, and
  [add](../skills/aivv-fix/references/wont-fix-registry-handlers.md) the entries that it lacks.

The import never changes the source, and it keeps a copy of what it replaces. If a file
changed after the preview, it stops: look again. While an interrupted import is unfinished,
reads stop with `STORAGE_IMPORT_PENDING`. The next import undoes it first.

Records in a project can come from anyone who worked on it. If the user did not make them, show
the problems that `wont-fix-registry.json` accepts before you import it or add its entries: AIVV
would no longer report them.

An imported review does not permit a fix in another checkout than the one it was made for.
Requests from the Action Inbox cannot be imported: the user has to queue the findings again.

## Tidy up (`/aivv --maintenance`)

No review and no calibration. Run the first step of
[native-solo.md](../skills/aivv/references/native-solo.md#1-start), then list what is there,
and read each record in the same way with `read` and `--relative "<name>"`:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" list --context "$D/context.json" --area state
```

1. A `review-*.json`, `fix-*.json` or `wont-fix-registry.json` that is not valid JSON goes to
   `quarantine/`. If it is the registry, tell the user that the problems accepted in it will
   be reported again.
2. A `fix-*.json` with `"status": "in-progress"` that began (`invoked_at`) more than seven days
   ago gets `"status": "abandoned"`, `completed_at` and
   `{"code": "reaped-stale", "ts": "<now>"}` in `warnings`. Change nothing else. Save it with
   `storage-paths.mjs publish-fix-log --context "$D/context.json" --source "<file>"`. The run can
   still be taken up again.
3. A review or fix that ended more than 90 days ago, by `completed_at` or else `invoked_at`,
   goes to `archive/`. One that is still `in-progress` stays. AIVV finds a record in the archive
   under its old name, and can still save a later decision in it.

Move a record with this command. It never overwrites one:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" lock --context "$D/context.json" -- node -e '
const fs = require("fs"), path = require("path"), [context, folder, name] = process.argv.slice(1);
const state = JSON.parse(fs.readFileSync(context)).state_dir, to = path.join(state, folder, name);
fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
fs.linkSync(path.join(state, name), to); fs.unlinkSync(path.join(state, name));
' "$D/context.json" archive "<name>"
```

Delete nothing, and leave records inside the project alone. At the end, say how many
records you moved or closed and which ones you could not read.
