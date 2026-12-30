# Step 4.4: The Exact Changes

Before anything is written, every change stands word for word in `write_intents` of the fix log:
the test that reproduces the problem ([what it has to do](red-green-gate.md#the-reproduction-test)),
the fix, each similar place, and new prevention. The challenger judges these bytes and the tools
check them. What is not there is not written.

## Write an Intent

```json
{
  "id": "F001-fix",
  "finding_id": "F001",
  "branch": "A",
  "target_file": "src/invoice.js",
  "operation": "edit",
  "proposed_edits": [
    {
      "old_string": "  return round(net) + round(net * rate);\n",
      "new_string": "  return round(net * (1 + rate));\n"
    }
  ]
}
```

- `branch`: `A` for code, tests, scripts and configuration, `B` for a document, `D` for a rule
  file such as `AGENTS.md`. For a finding that is not a `code-bug`, first read its section in
  [execution-branches-b-to-f.md](execution-branches-b-to-f.md).
- `operation`: `edit`, or `create` for a file that does not exist. A new file is given whole in
  `exact_content_or_patch` instead of `proposed_edits`.
- `old_string` is copied from the file and is in it exactly once. Take in the lines around it
  until it is. `new_string` is in the file exactly once afterwards, so that the change can be
  taken back: when you delete something, keep a line next to it in both.
- List the intents in the order in which you will write them. An intent sees what the earlier ones
  made of its file.
- To correct a test that is in the project already, leave its intent as it is and add another one
  after it, an `edit` of the same file.

The bytes do what `fix_proposal.description` says and nothing more, in `files_to_modify` and
nowhere else. The reproduction test and the similar places are the exception. Do not reformat,
rename or tidy up around the fix, and do not mention AIVV or the finding in the project. A
document gets `verbatim_doc_content` unchanged. A similar place gets a change that fits that place,
not a copy of the first one. New prevention goes where the project keeps such things: see its CI, its
tests and its own instruction files (`CLAUDE.md`, `AGENTS.md`). Never create a folder for one host,
such as `.claude/`, in a project that has none. If you see that the proposal is wrong or not enough,
do not repair it here: that is [rework](challenge-loop.md#rework), and it goes back to Step 3.

Paths are relative to `P`, without `..` and wildcards. These are never written, whoever asks:
`.git`, `.ssh`, `.aws`, `.kube`, `secrets`, `node_modules`, `.env*`, private keys and
`credentials.json`. Example files such as `.env.example` and public keys are fine.

## Save and Check

If the reproduction test can be written next ([Step 4.4.5](red-green-gate.md#the-reproduction-test)),
name its file in `files_created` or `files_modified` before you save.

```bash
node "$AIVV_ROOT/tools/aivv-fix-records.mjs" fill "$D/context.json" "$D/fix-log.json" &&
  node "$AIVV_ROOT/tools/storage-paths.mjs" publish-fix-log --context "$D/context.json" --source "$D/fix-log.json" &&
  node "$AIVV_ROOT/tools/pre-write-validator.mjs" --context "$D/context.json" --fixture "$D/fix-log.json"
```

`fill` adds the fields that can be computed, such as hashes. `publish-fix-log` checks the log and
saves it. The last command compares the intents with the saved log and with the files.

- `"status": "pass"`: the intents may be written, as far as the steps have got.
- `"status": "halt"`: nothing may be written. `detail` names every field that is wrong and what is
  accepted. Correct it and run the commands again. Before the challenge this is no rework.
- The reason `shell-checker-timeout` says nothing about the content: run it once more.
- `not_checked` names code that nothing on this computer can check. Say so in the summary.
- `earlier_repairs` counts earlier runs that changed the planned files. Show its `note` with the
  plan if you have not done so.

The tool reads JSON and shell code in the changed files and documents by itself. When a finding was
stopped because such code was broken, note it for
[Step 7](document-and-calibration.md#calibration).
