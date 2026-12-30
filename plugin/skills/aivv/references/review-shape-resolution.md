# How Many Reviewers, and Which Lens

The result is a list of lenses and a number of reviewers. Both go into `method` in the
request, for example `{"lenses": ["general", "sec"], "reviewer_count": 4}`.

## Count

1. **Lenses.** `--lens`, else a `--full…` option, else `default_lenses`, else `general`.
   Take them as they are given. Never add `general` to a list. If `--lens` names a lens
   that has no file in `.aivv/lenses/`, say which ones there are and stop. If a setting
   does, say so and use `general`.
2. **Reviewers for each lens.** `--lens-replicate` (1 to 9), else 2 for `thorough` and 3
   for `exhaustive`, else 1.
3. **Reviewers.** The number of lenses times the reviewers for each lens. With one lens
   and no `--lens-replicate`, `default_reviewers` instead if that is more.
4. `--reviewers=N` (1 to 9) or a plain number, as in `/aivv 3`, wins over all of this.
   Each lens needs at least one reviewer, and the first lenses get the extra ones: 3 for
   `general,sec` means two `general` and one `sec`. If the number is too small, or if
   `--lens-replicate` gives another one, say what fits and stop.

A review has at most 16 reviewers. Nobody has tested more than 14: say that before you
start more.

| Option | Lenses | For each lens | Reviewers |
|---|---|---|---|
| `--full-visual` | visual, polish | 3 | 6 |
| `--full-a11y` | visual, compliance | 2 | 4 |
| `--full-ui-ux` | visual, ux, polish, compliance, i18n, user-journey | 2 | 12 |
| `--full` | code, sec, visual, ux, polish, compliance, i18n | 2 | 14 |
| `--full-with-journey` | the same and user-journey | 2 | 16 |

For these options, `--lens-replicate` changes the third column, and so does
`default_lens_replicate` (older name: `default_M`) in a settings file. Ignore it in a
file with `"_provenance": "wizard"`, because the user did not choose it there. They
cannot be combined with `--lens`, `--reviewers` or each other: say so and stop.

## Choose Lenses Automatically

Only for `--auto-lens` or `lens_detection_mode: smart`, and only if the user gave no
`--lens`, no `--full…` option and no `--multi-model`. In every other case the review has
exactly the lenses and reviewers that were asked for, and step 4 of
[native-solo.md](native-solo.md) at most suggests one, or asks about it. With `--no-auto-lens` or `off` it
does not suggest one either.

1. Compare the files under review with the patterns in the first lines of each file in
   `.aivv/lenses/`: `detect_paths`, and `high_risk_paths` for `sec` and `compliance`. For
   example `git diff --name-only HEAD -- ':(glob)**/auth/**'`. For `detect_paths`, leave
   out generated files and code of others. A pattern that only fits a part of another
   word is no match, such as `*sso*` in `processor.ts`.
2. Add each lens with a match, and each lens whose subject the work is plainly about. It
   gets one reviewer.
3. If nothing was added and the review covers several topics that have little to do with
   each other, use two reviewers instead of one.

The announcement names all of them. Do not ask about them.
