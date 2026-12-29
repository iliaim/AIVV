# Options

What [native-solo.md](native-solo.md) does not say about options. Users see
[help-text.md](help-text.md): an option that is added here goes in there too.

## Read the Request

Take out the options first. Then:

- A number is the number of reviewers, as in `/aivv 3` or `/aivv src/a.ts 4`.
  `--reviewers` wins over it. Ignore a second number and say so.
- What is left is the file or the idea. Text in quotes is an idea, even if a file has
  that name. A folder is not a request to review everything in it: ask what to look for.
- `--plan` takes the place of a file or an idea.

Say what is wrong and stop, without a review, if:

- an option is neither in `help-text.md` nor `--eval`: name the closest one;
- a value is not allowed: name the allowed ones;
- two options contradict each other: the two forms of one option such as `--direction`
  and `--no-direction`, `--plan` and a file or an idea, or a `--full…` option and another
  one, `--lens` or a number of reviewers;
- an option that runs without a review (`--setup`, `--config-…`, `--maintenance`) comes
  with another option than `--target`, `--user`, `--project` or `--force`. `--help` wins
  over everything.

## Options That Belong to One Page

| Option | Page |
|---|---|
| `--lens-replicate`, `--full…`, `--reviewers`, `--auto-lens`, `--no-auto-lens` | [review-shape-resolution.md](review-shape-resolution.md) |
| `--thoroughness` | [thoroughness-dial.md](thoroughness-dial.md) |
| `--ask-scope`, `--auto-scope` | [scope-confirmation.md](scope-confirmation.md) |
| `--multi-model`, `--no-multi-model` | [multi-model-dispatch.md](multi-model-dispatch.md) |
| `--fix`, `--dry-run` | [auto-chain-handoff.md](auto-chain-handoff.md) |
| `--predecessor-review-id` | [review-log-schema.md](review-log-schema.md#predecessor-linkage) |
| `--runtime`, `--emit-runtime-probes`, `--ingest-runtime-results` | [review-log-schema.md](review-log-schema.md#runtime-evidence) |
| `--outer-cycle`, `--root-review-id` | [orchestration-workflow.md](orchestration-workflow.md#step-1-parse-arguments). `/aivv-fix` sets them. |
| `--show-polish` | Shows `POLISH` findings in full for this review, whatever `polish_collapsed` says. |

## Config Commands

They read or change a settings file and run no review. The file is `.aivv/config.json` in
the project, or `~/.aivv/config.json` with `--user`. The keys, their values and their
defaults are in `.aivv/schemas/config.schema.json`.

- `--config-init`: create the file with only `{"schema_version": 6}`. A key that is not
  in the file keeps its default. If the file exists, stop, unless `--force` is given.
- `--config-set <key>=<value>`: read the value as JSON, or as text if it is not JSON.
  Change only this key, set `"_provenance": "manual"` and keep everything else. If the key
  is unknown, name the closest one and write nothing. If the value is not allowed, say
  what is and write nothing. For a lens or a folder that does not exist, warn and write.
- `--config-show`, `--config-get <key>`: print the value in use and where it comes from:
  the option, the project, the user or the default. Change nothing.

Write the file to a temporary name next to it first, then rename it.
