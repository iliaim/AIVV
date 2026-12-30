# The Text of `/aivv --help`

Print the block as it is and stop. Ignore all other options.

```text
AIVV - a separate reviewer checks your work before you rely on it

  /aivv                         Review what was done and decided in this session
  /aivv <file>                  Review a file
  /aivv "<idea>"                Review an idea or a question
  /aivv --plan <file>           Review a plan that is not built yet
  /aivv-fix                     Fix what a review found
  /aivv-view                    Show saved reviews

Who reviews, and how:
  --lens=<X>[,<Y>...]           What to look for: general (default), code, sec, visual, ux, polish,
                                compliance, i18n, user-journey. One reviewer for each
  --reviewers=N, or just N      1 to 9 reviewers. With several lenses, at least one for each
  --lens-replicate=M            M reviewers for each lens, 1 to 9, but at most 16 in all
  --thoroughness=<level>        fast, balanced (default), thorough (2 reviewers for each lens)
                                or exhaustive (3). With --fix, the last two review and fix
                                again until nothing needs action, up to 3 rounds
  --direction, --no-direction   Also question the goal (default), or not
  --auto-lens, --no-auto-lens   Add the lenses that fit, or do not even suggest one
  --ask-scope, --auto-scope     Ask before the review starts, or only announce it (default)
  --multi-model, --no-multi-model
                                Use reviewers of other companies. They get the material, so AIVV asks
                                you first. To compare two companies, add --reviewers=2
  --target=<folder>             The project under review. Its records are saved for that project

Sets of lenses (without --lens, --reviewers or another set):
  --full-visual                 visual, polish: 6 reviewers
  --full-a11y                   visual, compliance: 4 reviewers
  --full-ui-ux                  visual, ux, polish, compliance, i18n, user-journey: 12 reviewers
  --full                        all lenses but general and user-journey: 14 reviewers
  --full-with-journey           all lenses but general: 16 reviewers, more than anyone has tested

After the review:
  --fix                         Go on with /aivv-fix
  --dry-run                     With --fix, only plan the fix. Without it, a normal review
  --show-polish                 Show suggestions for improvement in full
  --predecessor-review-id=<id>  The review that this one follows. none: do not look for one

Checks in a browser, which you run yourself:
  --runtime, --emit-runtime-probes
                                Also write browser tests for the findings into .aivv/runtime-probes/.
                                They need Playwright (@playwright/test) in the project
  --ingest-runtime-results <file>
                                Add the results of these tests to their review. No new review

Settings (no review):
  --setup [--project]           Answer a few questions to set your defaults, or those of the project
  --config-show                 Show all settings and where they come from
  --config-get <key>            Show one setting
  --config-set <key>=<value>    Change one setting of the project, or yours with --user
  --config-init [--force]       Create an empty settings file for the project, or yours with --user
  --maintenance                 Tidy up saved records

/aivv-fix sets these itself when it asks for another review:
  --outer-cycle=<N>, --root-review-id=<id>

More: .aivv/user-guide.md, .aivv/configuration.md and .aivv/methodology.md in the AIVV folder
```
