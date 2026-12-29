# Going On With a Fix

Only for `--fix` and `auto_chain_fix: always`. Findings alone never start a fix.

## Decision Checkpoint

For a review with no fix handoff requested, record
`required: false`. `stage` does that by itself, and you need nothing from this page.

If a fix is to follow, do this before step 6 of [native-solo.md](native-solo.md):

1. Run `parse` with the first four values of `stage`. It prints the same result and saves
   nothing. Show it as step 7 says.
2. A finding needs action if it is `CRITICAL` or `MAJOR`, or if its
   `recommended_next_step` is `fix-now` or `investigate-first`. Ask the user to decide if
   such a finding
   - is about security, privacy, accessibility or law;
   - has `LOW` confidence, or `MEDIUM` and is `CRITICAL` or `MAJOR`;
   - is one that the reviewers disagree about;
   - can only be seen in a running program, and nobody ran it;
   - is in a file for sign-in, stored data, migrations, the build, a public interface or
     generated checks.
3. The choices are: fix them (`continue`), only plan the fix (`dry-run`), fix some of them
   (`select-findings`), or stop here (`stop`). With `--dry-run`, take `dry-run` without
   asking. If nobody can answer, take `stop`: `auto_chain_fix: always` is not a yes to
   changes like these.
4. Write the decision to `completion.json` and save the review with it, as in
   [Add Something to the Record](review-log-schema.md#add-something-to-the-record). Without
   anything to decide, write `"required": false` and leave out `outcome`.

```json
{
  "message_sha256": "<from parse>",
  "decision_checkpoint": {
    "required": true,
    "interactive": true,
    "reason_codes": ["security"],
    "outcome": "select-findings",
    "selected_finding_refs": ["F001"],
    "recorded_at": "2026-12-06T08:01:00Z"
  }
}
```

## Durable Handoff

Start `/aivv-fix` only after the review is saved, and not if the user chose to stop. If
the review found nothing, start it only when the user typed `--fix`. Give it:

- `--review-id=<id>` and `--target=<P>`, always;
- `--dry-run`, if it was given or chosen;
- `--root-review-id=<id>`: the one you received, else the ID of this review;
- `--outer-cycle=<N>`, if you received it.

Nothing else: the saved review holds the findings, the scope and the user's choice.
Permission to change files is never handed over.

Write no HTML report now; `/aivv-fix` writes one at its end. After `--dry-run` it does
not, so give the user the command for it: `/aivv-view <id> --html`.

<!-- CLAUDE-CODE-SPECIFIC --> Claude Code uses `Skill` with `skill: "aivv:aivv-fix"` and
these options. In Codex, go on yourself with the `aivv-fix` skill.

<!-- ANTIGRAVITY-SPECIFIC --> Antigravity has no tool that starts another skill, so the user
starts the fix. Give them the whole command with the options above.

## Stale-Cache Canary

Claude Code may still hold an old copy of a skill. Before you call `Skill`, look for the
text `storage-paths.mjs` in the loaded `aivv-fix/SKILL.md`. If it is missing, stop: the old
copy would ignore `--target`. Ask the user to restart Claude Code and run the command again.

## Fix Safety Gates Still Apply

`--fix` skips none of the checks in `/aivv-fix`. If it cannot be started, say so, give the
user the whole command and do not try again silently.
