# The HTML Report

Step 8 of [native-solo.md](native-solo.md) writes the report of a plain review. Use this
command when the report is written at another time, such as after a fix. `$review_id` is
the ID of the review, `$storage_context_file` the `context.json` of this run:

```bash
[ -n "${AIVV_ROOT:-}" ] || { echo "AIVV_ROOT is not set: put it in front as in step 1 of the run" >&2; exit 3; }
reports_dir="$(node -p 'require(process.argv[1]).reports_dir' "$storage_context_file")"
node "$AIVV_ROOT/tools/storage-paths.mjs" ensure-cache --context "$storage_context_file" >/dev/null
bash "$AIVV_ROOT/skills/aivv-view/scripts/view.sh" --storage-context "$storage_context_file" \
  --review-id "$review_id" --html -o "$reports_dir/review-$review_id.html"
```

- Only for a review that is saved, and only if `post_review_html_viewer` is `true`. If a
  fix follows, `/aivv-fix` writes the report at its end instead.
- Show `HTML report ready: [Open report](<path>)`, as a link if the host can.
- With `post_review_html_open_mode: "open"`, also open it the way the host's adapter page
  says. If there is no such way, run the command again with `--open`. With `"link"`, do
  not open anything.
- If the command fails, say `AIVV HTML viewer skipped:` and why. The review stays saved.

### Manual viewer command

To open the report later: `/aivv-view <id> --html`.

On Antigravity, apply the
[fresh-session command gate](../../../.aivv/platform-adapters/antigravity.md#fresh-session-command-gate)
before you print such a command for the user. That this run can open the review does not
prove that a new session can. If the gate fails, withhold the command;
show the saved review ID and blocker, plus the report path if one already exists.
