# Step 6.5: Another Round

`/aivv-fix` can have its own work reviewed again and fix what the new review finds, until a review finds nothing
that has to be fixed now. This is off by default.

## When

After Step 6 of `/aivv-fix`, and only if all of this is true. Otherwise go on with Step 7.

- It is on: the setting `outer_loop_mode` is `until_clean`, or no settings file has it and a review with the thoroughness
  `thorough` or `exhaustive` started this run.
- The findings come from a saved AIVV review.
- This run changed something, and Step 6 confirmed every fix.

`N` is the number in `--outer-cycle`, or 1. The root is the review in `--root-review-id`, or the source review of this
run. The file of the loop is `outer-loop-<root>.json` in the store. Nobody else reads or writes it.

## Go On or Stop

A finding counts if its `recommended_next_step` is `fix-now` or `investigate-first`. Without that field, it counts if its
severity is at least `outer_loop_severity_floor` (default `MAJOR`). `POLISH` never counts. A finding about a law
([L1](../skills/aivv-fix/references/polish-and-l1-source-policy.md)) does not count either, because people have to decide
about it.

Look at the source review of this run, and do the first that fits:

1. **None of its findings counts.** Show `Outer loop converged at cycle {N}. No continuation-counting findings remain.` If
   L1 findings are still open, name them, because the loop has left them out. Remove the file of the loop, if there is one:

   ```bash
   node "$AIVV_ROOT/tools/storage-paths.mjs" lock --context "$D/context.json" -- node -e 'require("fs").rmSync(process.argv[1], { force: true })' "<state_dir>/outer-loop-<root>.json"
   ```

2. **Nothing is new.** From the second round on, compare with the review before, which is `last_review_id` in the file of the
   loop. Every finding that counts was already in there: one fix would solve both, whatever their lines and words are
   ([the rule](../skills/aivv-fix/references/finding-collection.md#de-duplication)). Show `No progress between outer cycles
   {N-1} and {N}: the same {K} continuation-counting findings persist ({IDs}). Root review: {root}`.
3. **`N` has reached `outer_loop_max_cycles`** (default 3). Show `Halted after {N} outer cycles (configured cap = {max}). {K}
   continuation-counting findings were found in the last one. Root review: {root}`.
4. **Otherwise**, start the next round.

## Start the Next Round

1. Write the file of the loop first. Then it is known which round comes next if the run stops here.

   ```json
   {
     "schema_version": 2,
     "root_review_id": "2026-12-06T08-00-00-a1b2",
     "outer_cycle_count": 2,
     "last_review_id": "2026-12-06T08-00-00-a1b2",
     "started_at": "2026-12-06T09:10:00Z",
     "updated_at": "2026-12-06T09:10:00Z",
     "scope_confirmation": { "final_scope": "<final_scope in review_scope of the last review>" }
   }
   ```

   `outer_cycle_count` is N + 1, and `last_review_id` is the source review of this run. `started_at` stays the same in later
   rounds.

   ```bash
   node "$AIVV_ROOT/tools/storage-paths.mjs" write --context "$D/context.json" --area state \
     --relative "outer-loop-<root>.json" --source "<the file you wrote>"
   ```

2. Start `/aivv` with `--fix --outer-cycle=<N + 1> --root-review-id=<root>`, and with `--target=<dir>` if the user gave one.
   On Claude Code, use `Skill` with `skill: "aivv:aivv"`. Nothing else is handed over: the new review looks at the project as
   it is now, with new reviewers.
3. The started run is nested. When it ends, this `/aivv-fix` run continues with its own Step 7. With several rounds, the last
   one finishes first. If its review found nothing, do what the first point above says before you go on.

If this host cannot start another skill, never review your own work instead. Add `outer_loop_reverse_chain_unavailable` to
`capability_degradations` in the fix log, and show: `Outer-loop reverse-chain not available on this host; halting after current
/aivv-fix cycle. Re-run /aivv --fix --root-review-id=<root> --outer-cycle=<N + 1> manually to continue.` Add the `--target` if
there was one.

A loop that was interrupted goes on with the same command and the number that is in its file.

## The Review of a Later Round

`/aivv` with `--outer-cycle=2` or higher reads the file of the loop:

```bash
node "$AIVV_ROOT/tools/storage-paths.mjs" read --context "$D/context.json" --area state --relative "outer-loop-<root>.json"
```

Its `final_scope` is where the scope of the new review starts. It is no permission for more: ask the user before the scope gets
clearly larger. Announce every round like any review. `last_review_id` goes into `request.json` as `predecessor_review_id`. If the
file is missing (`STORAGE_NOT_FOUND`), say so and begin with the scope that the user gave.

This review runs inside the `/aivv-fix` run that started it. It does not hand back when it ends: that `/aivv-fix` run goes on.
