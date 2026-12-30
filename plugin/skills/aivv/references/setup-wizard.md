# `/aivv --setup`

A few questions that set the user's defaults in `~/.aivv/config.json`, or those of the
project in `.aivv/config.json` with `--project`. No review.

If you cannot ask questions here, stop with: `--setup needs somebody to answer. Use
/aivv --config-set <key>=<value> instead.` If the user cancels or a question fails, write
nothing and say so.

## Questions

If the file exists, first show what it changes and offer that as the answer to each
question.

1. How thorough should a review be?
   - Fast: one reviewer, only problems from `MAJOR` up. `{"thoroughness": "fast"}`
   - Balanced (recommended): one reviewer, all problems.
   - Thorough: two reviewers for each lens. `{"thoroughness": "thorough"}`
2. What should happen when a review finds problems?
   - Stop and show them (recommended). `/aivv-fix` fixes them when you ask for it.
   - Go on with `/aivv-fix`, which asks before risky changes. `{"auto_chain_fix": "always"}`
3. How should AIVV show its HTML report?
   - A link after each review (recommended).
   - Open it in the browser. `{"post_review_html_open_mode": "open"}`
   - No report. `{"post_review_html_viewer": false}`
4. Only if the answer to 2 was "Go on": after a fix, review again until no finding needs
   action? That makes up to 3 rounds, the first review included.
   - No (recommended for fast and balanced).
   - Yes (recommended for thorough). `{"outer_loop_mode": "until_clean"}`
5. If the work touches another field, such as security, what should happen?
   - Suggest a reviewer for it in one line (recommended).
   - Add the reviewer. `{"lens_detection_mode": "smart"}`
   - Neither. `{"lens_detection_mode": "off"}`

## Write the File

Write only what differs from the default. A value in the file stays in force even where
`--thoroughness` or `--full` would choose another one.

- For an answer without a value in braces, remove its key from the file. One exception:
  "No" to question 4 with "Thorough" writes `{"outer_loop_mode": "off"}`, because
  `thorough` turns it on.
- If the file says `"_provenance": "wizard"`, also remove `default_reviewers`,
  `default_lens_replicate`, `default_M`, `severity_threshold`, `apply_polish_mode`,
  `polish_collapsed`, `outer_loop_max_cycles`, `scope_confirmation_mode` and
  `project_kind`. An older wizard saved them without asking.
- Keep every other key, such as `default_lenses`.
- Add `"schema_version": 6` and `"_setup_hint_shown_at"` with the current UTC time. Add
  `"_provenance": "wizard"`, unless the file says `"manual"`: then it stays, because some
  settings count only if the user made them.

Before writing, show what will be in the file and ask for a yes. Afterwards show its path
and:

```text
Change one setting: /aivv --config-set <key>=<value>
Show all settings: /aivv --config-show
```

Add that reviews are saved in your user folder and not in the project, so there is nothing
to add to `.gitignore`.
