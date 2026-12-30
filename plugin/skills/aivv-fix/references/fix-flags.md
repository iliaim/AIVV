# Options of /aivv-fix

## Usage

```text
/aivv-fix                               the AIVV review of this session, and what you asked to have fixed
/aivv-fix --review-id=<id>              a saved review
/aivv-fix "Login fails on Safari"       one problem in your words
/aivv-fix TASK-2026-0123                the open problems of a task file

  --dry-run                  show the plan and change nothing
  --target=<dir>             the project folder (default: the one you are in)
  --resolve <review-id>      a review with the decisions that you made in its report: paste them with the command
  --resume <review-id>       the same, but it also goes on without decisions
  --action-request=<uuid>    findings picked in /aivv-view --inbox; needs --target
  --incident, --problem, --issue <id>, --github-issue <url|owner/repo#N>    a saved lifecycle record
  --apply-all-polish         also fix improvements without a question
  --dangerously-auto-apply   ask nothing at all; must be confirmed
  --enable-step-57-execution, --disable-step-57-execution    run new check scripts, or do not
  --list-wont-fix            what was accepted as it is
  --forget-wont-fix=<identifier>    remove such an entry; with --dry-run only show it
```

## Which Ones Go Together

Check this before you read any saved record. If options contradict each other, say so and stop: do not pick one
yourself.

- At most one of `--review-id`, `--resume` and `--resolve`, and only once.
- `--list-wont-fix` and `--forget-wont-fix` go only with `--target` and `--dry-run`.
- `--action-request` goes only with `--target`, which it needs, and `--dry-run`. Everything else is in
  [action-inbox.md](action-inbox.md).
- Only one of `--incident`, `--problem`, `--issue` and `--github-issue` (`lifecycle-selector-conflict`).
- An option that is not on this page does not exist. Do not guess what it means.

`--outer-cycle=<N>` and `--root-review-id=<id>` come from another AIVV run. Keep both values for
[Step 6.5](../../../.aivv/outer-loop.md).

## What They Change

- **`--resume`, `--resolve`**: use the decisions that the user made in the report. If they pasted them, write that JSON
  unchanged to `$D/decisions.json` and save it after the block in Step 1. Its `review_id` must be the review that they named:

  ```bash
  node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$D/context.json" --area state --relative "decisions-<review-id>.json" --source "$D/decisions.json"
  ```

  If they pasted nothing, read the saved ones with `read` in place of `write` and without `--source`.
  Their form is in `.aivv/schemas/decisions.json`. Put the findings with `fix` into `finding_ids`. Those with `wont_fix`
  are [written down](wont-fix-registry-handlers.md#accept-a-finding), those with `defer` or `needs_info` are named and left
  out. Notes go into `known` at Step 3. If there are none (`STORAGE_NOT_FOUND`), `--resume` goes on as `--review-id` does and says so.
  `--resolve` stops: `DECISIONS_REQUIRED`. Ask the user to open the report with `/aivv-view <review-id> --html`, to choose there,
  and to paste the copied decisions here.
- **`--apply-all-polish`**: `fix_apply_policy.improvement` is `auto` for this run. The other reasons to ask in Step 4 stay.
- **`--enable-step-57-execution`** turns [Step 5.7](mechanical-verification-checks.md) on for this run, whatever the settings
  say. The other one turns it off.

## Dangerously Auto-Apply

With `--dangerously-auto-apply`, the user is asked nothing: each question of Step 4 counts as answered with what you propose. Use it only when
the user has given it for this run. Do not suggest it, and do not write it into a settings file.

**Confirm it before Step 2.** Say that fixes with an uncertain cause, with much possible harm or about a law (L1) will be
written without a question, and that all checks, the challenge and the tests stay. It is on only if the user answers with
exactly `DANGEROUSLY AUTO APPLY`. After any other answer, the run goes on with its usual questions. Where nobody can answer,
`AIVV_DANGEROUSLY_AUTO_APPLY=1` has to be set in the environment. Without it, stop with
`dangerously-auto-apply-requires-confirmation`.

**Never bypassed:** `--dry-run`, the project folder and the scope, a design decision, an `invasive` improvement, the check
before the write, protected paths, the challenge and the check of the result. A finding with a concern that is still open is
not written. What would need the user there is left out and ends as `deferred`.

**In a dry run**, add this to the plan, even if the table is empty:

```text
## Dangerous Auto-Apply Preview

| ID | Category | Questions that would be skipped | Proposed |
|----|----------|---------------------------------|----------|
| F004 | improvement | batched-decision | Remove the second date helper |

1 fix would be written without a question, unless the challenge or a test stops it. Confirmed by: interactive-exact-phrase
```

**Record it.** The reasons are `batched-decision` (its category is set to `ask`), `low-confidence`, `high-blast-radius` (much
possible harm), `L1-source/manual-review` (the finding is L1) and `trade-off`. If a question was skipped, set
`approval_mode` to `dangerous-override`, add `"dangerously_auto_apply": true` and `bypassed_gates` with the reasons to each of
these changes in `changes_summary`, and this to the log:

```json
"dangerously_auto_apply": { "confirmed": true, "confirmation_source": "interactive-exact-phrase", "bypassed_gates": ["batched-decision"], "applied_count": 1 }
```

`applied_count` is the number of these entries. The other source is `env:AIVV_DANGEROUSLY_AUTO_APPLY`. At the end of Step 5,
show this, even with 0:

```text
[aivv-fix] DANGEROUSLY AUTO-APPLIED 1 change(s)
[aivv-fix] Skipped questions: batched-decision
[aivv-fix] Confirmation source: interactive-exact-phrase
```
