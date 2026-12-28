# Thoroughness

`--thoroughness`, else the project's or the user's `thoroughness`, else `balanced`. It
only fills in what nobody set, and it saves nothing.

| | `fast` | `balanced` | `thorough` | `exhaustive` |
|---|---|---|---|---|
| Reviewers for each lens ([how to count](review-shape-resolution.md#count)) | 1 | 1 | 2 | 3 |
| Shows defects from | MAJOR | MINOR | MINOR | MINOR |
| After a fix, reviews again until no finding needs action | no | no | yes, up to 3 times | yes, up to 3 times |

- `--reviewers`, `--lens-replicate`, `severity_threshold`, `outer_loop_mode` and
  `outer_loop_max_cycles` win over the table when they are set.
- The last row matters only when a fix follows the review (`--fix` or
  `auto_chain_fix: always`).
- Each reviewer is also told the level. With `exhaustive` it must name a source for every
  finding that is `MAJOR` or worse
  ([source grounding](../../methodology/references/source-grounding.md)).
