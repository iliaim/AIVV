# What AIVV Needs from a Host

A host is the program that follows AIVV's instructions. This page is for people who add a
host or check one: what a host must be able to do, what a review is called when the host
cannot do all of it, and which rules keep the records the same on every host. The page of
each host is in `platform-adapters/`.

A host needs a shell with Node 22 and Git, a way to read files and, for fixes, a way to
change them. Everything that has to be exact is done by a program in `tools/`, so that every
host gets the same result:

| Program | What it does |
|---|---|
| `stage-native-solo-review.mjs` | Prepares a review, reads the answers and builds the record |
| `aivv-prompt-bundle.mjs`, `dispatch.mjs` | Write to a reviewer of another provider |
| `aivv-fix-records.mjs`, `pre-write-validator.mjs` | Keep the record of a fix, and check each change before it is written |
| `storage-paths.mjs`, `state-import.mjs` | [Read and save records](target-resolution.md), and import older ones |
| `../skills/aivv-view/scripts/view.sh`, `aivv-calibrate.mjs` | Show records |

The path of these programs comes from [runtime-root.md](runtime-root.md). Never run a program
of the same name from the project under review.

## What a Host Can Do

The page of a host lists these names, with one of the words below, where something is
special. Without such a list, look at the tools you have.

| Word | Meaning |
|---|---|
| `available` | The host can do it. |
| `conditional` | It can after a check that its page describes, or under conditions that it names. |
| `partial` | It can, but one guarantee is missing. Its page says what to do about that. |
| `degraded` | It can only in a weaker way, and the user is told. |
| `unsupported` | It cannot. |
| `unverified` | It may, but nobody has checked. |

| Name | Meaning | Needed for |
|---|---|---|
| `can_spawn_cold_agents` | Start another agent that has not seen the conversation | Independent reviews and investigations |
| `can_isolate_reviewer_context` | Give that agent only the material meant for it | The same |
| `can_hide_peer_outputs_until_synthesis` | Keep the answers of the reviewers from each other until all are done | Saying that several reviewers agree |
| `can_parallelize_agents` | Run several agents at the same time | Speed only |
| `can_read_conversation_history` | See the conversation | Reviewing the session |
| `can_read_tool_history` | See which files the session read and changed | The same |
| `can_enforce_readonly` | Keep reviewers and investigators from writing by technical means | Saying that they cannot write, not only that they are told not to |
| `can_write_project_state` | Save records with `storage-paths.mjs` | Everything that is saved |
| `can_invoke_peer_skill` | Go from `/aivv` to `/aivv-fix` and back without the user | `--fix`, and another review after a fix |
| `can_resolve_skill_assets` | Find the installed files of AIVV | Everything |
| `can_emit_runtime_probe_scaffolds` | Write test files into `.aivv/runtime-probes/` in the project | `--runtime` |
| `can_ingest_runtime_results` | Read the results of those tests with `runtime-evidence.mjs` | `--ingest-runtime-results` |
| `can_invoke_playwright_mcp` | Look at a page in a browser through MCP tools | Nothing. It only helps. |
| `can_persist_screenshot_artifacts` | Save screenshots in `.aivv/visual-baselines/` in the project, without overwriting one unasked | Nothing. It only helps. |
| `can_receive_remediation_request` | Take the findings that a user chose in the Action Inbox | `/aivv-view --inbox` |

If something that a review needs is missing, stop, or name it in `capability_degradations`,
which is saved with the review and shown. Never let the session review its own work and call
that independent.

## Review Modes

| Mode | Who reviews | What it is worth |
|---|---|---|
| `cold_single_review` | One separate reviewer that cannot see the conversation. | One independent opinion. |
| `cold_multi_review` | Several of them, none of which sees the answer of another before all are done. | Several opinions. If they come from one model, they tend to share its mistakes. |
| `cold_multi_model` | At least one reviewer of another provider, which sees only what is sent to it. The record names the provider of each. | Opinions of more than one model, if more than one provider answered. |
| `same_agent_review` | The session itself. | A self-check. Not independent. |
| `evidence_only_review` | Only in older records and `--eval`: a reviewer that got files, a diff or an idea, but nothing about the session. | An opinion on that material only. |

A session that reviews its own work several times is still `same_agent_review`.

## Records

[schemas/](schemas/README.md) describes every record. Three rules hold for all hosts:

- The session saves the records, and never a reviewer or an investigator. They return their
  answer, and the session saves it with one of the programs above.
- Each finding has a `fingerprint` and exactly one place: `file`, or `scope_ref` for
  something that is not a file. `/aivv-fix`, the viewer and the list of accepted problems
  find it by these.
- The reviewed files are compared before and after a review, also on a host that keeps
  reviewers from writing, because the user or another program can change them too.

Two records are changed by more than one run, so keep to one `/aivv-fix` run at a time in a
project. The list of accepted problems (`wont-fix-registry.json`) is read, changed and written
as a whole: if two runs do that at the same moment, the last one wins, and the user is asked
once more about the entry that was lost. `outer-loop-<review-id>.json` belongs to the pages on
[repeated reviews](outer-loop.md); no other page changes it.

## Canonical Fingerprint Formula

A fingerprint recognizes a finding again in a later review. The programs in `tools/` compute
it. To check one by hand, or to compute one in another program:

1. The place. For a finding with `file`, it is the path from the project folder, with `/`
   between the folders and no `./` in front. For one with `scope_ref`, it is the `kind`, a colon
   and the `ref`, without spaces around either.
2. The text. It is the `description` (without one, the `summary`) in lower case, with a space
   for each line break. Everything else stays as it is.
3. The fingerprint is the SHA-1 that `git hash-object` prints for the place, a colon, the text
   and one line feed, in UTF-8. A repository that uses SHA-256 prints another number: use
   another folder.

In a Unix shell, the quotes around `EOF_AIVV_FP` keep the shell from running anything in the
text. If a whole line of the text is `EOF_AIVV_FP`, add `_` to the end of both until no line is
the same.

```bash
git hash-object --stdin --no-filters <<'EOF_AIVV_FP'
<location_identifier>:<lowercased_description>
EOF_AIVV_FP
```

In PowerShell, write every single quote twice. PowerShell reads the typographic quotes U+2018,
U+2019, U+201A and U+201B as single quotes as well as U+0027, so write those twice too. It
leaves everything else as it is, and adds the line feed.

```powershell
'<identifier with single-quote characters doubled>' | git hash-object --stdin --no-filters
```

Do not use a heredoc without quotes, a PowerShell here-string, `printf` or a double-quoted
string: they could run a part of the text as a command.
