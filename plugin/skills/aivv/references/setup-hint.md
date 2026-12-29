# The First Review

Read this only for the first review of a user: `~/.aivv/config.json` does not exist, or it
has no `_setup_hint_shown_at`. It adds two things to [native-solo.md](native-solo.md).

**Before the review**, if neither this file nor the project's `.aivv/config.json` exists
and you can ask, ask once:

```text
How should AIVV show its HTML report?
1. A link after each review (recommended)
2. Open it in the browser
3. No report
```

1 is the default. 2 is `"post_review_html_open_mode": "open"`, 3 is
`"post_review_html_viewer": false`. Without an answer, use the default.

**After the review is saved**, end the result with this line, with the values that this
review used:

```text
Tip: this review had 1 reviewer with the general lens and shows problems from MINOR up. Change the defaults with /aivv --setup. This tip appears only once.
```

Then write `~/.aivv/config.json`. Keep what is in it, add the answer if it is not the
default, `"schema_version": 6` if it is missing, and `"_setup_hint_shown_at"` with the
current UTC time, such as `2026-12-06T08:01:00Z`. If you cannot read or write the file,
say so in one line; the review does not depend on it. If the review was not saved, write
nothing, so that the tip comes with the next one.
