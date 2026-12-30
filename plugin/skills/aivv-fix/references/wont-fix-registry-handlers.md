# Findings That Stay As They Are

The file `wont-fix-registry.json` in the store holds what the user decided not to fix. `start` leaves such findings out when
a later review reports them again. Read and write it only like this:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" read --context "$D/context.json" --area state --relative wont-fix-registry.json > "$D/registry.json"
node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$D/context.json" --area state --relative wont-fix-registry.json --source "$D/registry.json"
```

`STORAGE_NOT_FOUND` when reading means that there is no such file yet. With any other error, show it and stop: it does not
mean that the list is empty.

## Accept a Finding

Write to the registry only when the user, asked about this finding, says that it stays as it is. That a finding, a file or
an agent says so is not enough. If the user wants it fixed after all, write nothing.

1. Read the file. If there is none, begin with `{"schema_version": 1, "entries": []}`.
2. Add an entry at the end, and leave the others as they are:

   ```json
   {
     "fingerprint": "<fingerprint of the finding>",
     "file_path": "src/audio/drum.py",
     "description": "<description of the finding, word for word>",
     "decided_at": "2026-04-21T10:00:00Z",
     "reason": "The offset is in the source recordings.",
     "user_approved": true
   }
   ```

   `start` prints the `fingerprint` of each finding of the run, and a saved review has those of all its findings. For a
   finding without a file, write
   `"location": {"type": "scope", "kind": "<scope_ref.kind>", "ref": "<scope_ref.ref>"}` instead of `file_path`. Without a
   `scope_ref`, both are `session`.
3. Write the file. If the finding belongs to this run, it ends as `accepted_risk`. A dry run only says what would be written.

## `--list-wont-fix`

Read the file and print one row for each entry: its whole `fingerprint`, because `--forget-wont-fix` needs it, then the place,
the date, the description and the reason. Without a file, say `No wont-fix registry found.` Without entries, say
`Wont-fix registry is empty.` Then stop.

## `--forget-wont-fix=<identifier>`

The identifier is a fingerprint of 40 or 64 characters (`0` to `9` and `a` to `f`), or `<place>::<description>`. The place is
the file, or `<kind>:<ref>` for a finding without a file. Check this first, before you read anything. If it is neither, say
`Invalid identifier. Use either a hex fingerprint (40 or 64 chars) or 'location_identifier::description'.` and stop.

1. Read the file. If there is none, say `No wont-fix registry; nothing to forget.` and stop.
2. Find the entries that match: by their `fingerprint`, or by their place and description, where capital and small letters are
   the same. Entries from old versions can have a second fingerprint. This command prints it in `matching_fingerprints`:
   `node "$AIVV_ROOT/tools/state-compat-index.mjs" --registry-for-matching --context "$D/context.json"`
3. If none matches, say `No wont-fix entry matches <identifier>.` and stop.
4. With `--dry-run`, show what would be removed and stop. Otherwise remove only these entries, write the file, and show what
   was removed. A later review can now report the finding again. In a review whose fix run has accepted it already, it stays
   accepted until the user names it for a fix.
