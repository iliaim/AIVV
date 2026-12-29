# The HTML Report After a Fix

Only if the run has a source review, `post_review_html_viewer` is on (the default), and the log is saved. Without a source review, there
is no report. A dry run writes none.

Use the command in [the page of `/aivv`](../../aivv/references/viewer-hook.md), with `source_review_id` as `$review_id` and
`$D/context.json` as `$storage_context_file`. It writes the same file again, now with what became of each finding. The rules there about
showing and opening it apply, except that the report is written now, although a fix ran.

If the command fails, say `AIVV HTML viewer skipped:` and why. The fix and its log stay as they are.
