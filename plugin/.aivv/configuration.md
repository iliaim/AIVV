# Settings

AIVV works without settings. To change a default, use a command. You do not need to edit a file:

| To | Run |
|---|---|
| Answer a few questions and let AIVV write your file | `/aivv --setup` |
| Change one setting in this project | `/aivv --config-set default_reviewers=2` |
| Change one setting for all your projects | `/aivv --config-set auto_chain_fix=always --user` |
| See one setting and where it comes from | `/aivv --config-get severity_threshold` |
| See all of them | `/aivv --config-show` |
| Create an empty file for this project, or yours with `--user` | `/aivv --config-init` |

## Which Value Wins

The first of these that has one:

1. an option in the request, such as `--reviewers=3`
2. the project: `.aivv/config.json` in its folder
3. you: `~/.aivv/config.json`, for all your projects
4. the default

A setting with several parts, such as `fix_apply_policy`, is taken from one file as a whole. A part that is missing there has its default.

The project's file can come from somebody else. Look at it before you use AIVV in a project that you do not trust: it can hide less severe problems or start fixes after a review. It cannot send anything to another provider or to GitHub without your yes.

If a file or a value is not valid, AIVV says so and uses the next one. It does not repair or move your file. To start again, delete the file. Only an unknown provider ID stops a review by other providers, because the next value could name a company that you did not choose.

The exact types and limits are in [config.schema.json](schemas/config.schema.json).

## Reviews

The first value is the default.

| Setting | Values | What it does |
|---|---|---|
| `default_lenses` | `"general"`, another [lens](lenses/README.md#current-lenses), or a list such as `["code","sec"]` | What reviewers look for when you give no `--lens` |
| `default_reviewers` | `1` to `9` | How many reviewers a review with one lens has |
| `thoroughness` | `balanced`, `fast`, `thorough`, `exhaustive` | [How much effort](../skills/aivv/references/thoroughness-dial.md) goes into a review |
| `default_lens_replicate` | not set, `1` to `5` | Reviewers for each lens with `--full` and similar options, which otherwise have [their own numbers](../skills/aivv/references/review-shape-resolution.md#count) |
| `lens_detection_mode` | `ask`, `smart`, `off` | Whether AIVV suggests another lens that fits the work, adds it, or does neither. If you set `ask` yourself, it asks you whether to add it. |
| `direction` | `true`, `false` | Whether reviewers also question the goal |
| `scope_confirmation_mode` | `announce`, `ask` | Whether a review starts after AIVV has shown what it covers, or waits for your yes |
| `workspace_drift_policy` | `investigate`, `warn`, `void` | What happens if files change during a review: keep it and name the reviewed files that changed (the first two), or discard it |
| `default_target` | not set, a folder | The project to use when you give no `--target` |
| `auto_chain_fix` | `ask`, `never`, `always` | `always` goes on with `/aivv-fix` when a review finds problems. The other two show them and stop. |

### What You See

| Setting | Values | What it does |
|---|---|---|
| `severity_threshold` | `MINOR`, `MAJOR`, `CRITICAL` | The lowest severity that is shown |
| `polish_collapsed` | `false`, `true` | `true` shows improvements (`POLISH`) as one line with their number |
| `post_review_html_viewer` | `true`, `false` | Whether AIVV writes an HTML report |
| `post_review_html_open_mode` | `link`, `open` | Whether you get a link to the report, or it also opens in the browser |

`severity_threshold` never hides a problem with a law or with a WCAG criterion of Level A or AA. The exact rule is under "L1-source detection logic" in [polish-and-l1-source-policy.md](../skills/aivv-fix/references/polish-and-l1-source-policy.md). It does not hide improvements either.

### How Severe a Problem Is

| Setting | Values | What it does |
|---|---|---|
| `project_context` | `{}`, or facts about the project | See below |
| `severity_model` | `legacy_4pass`, `impact_likelihood` | Whether reviewers judge the harm, or look the severity up in a [table of impact and likelihood](methodology.md#impact--likelihood-cell-map). The second one is experimental. |
| `severity_cell_map` | `{}`, or other values for some cells | Changes that table, for example `{"SEVERE": {"UNLIKELY": "MAJOR"}}` |

Tell reviewers who uses the project and which laws apply, so that they do not have to guess:

```bash
/aivv --config-set project_context='{"deployment":"public","data_classes":["pii","payments"],"jurisdictions":["EU"],"compliance_targets":["wcag-aa"]}'
```

- `deployment`: `personal`, `internal` or `public`
- `data_classes`: `none`, or any of `pii`, `payments`, `health`, `financial`, `credentials`, `confidential`, `children`
- `jurisdictions` and `compliance_targets`: your own words, such as `US` or `gdpr`

A law that you do not mention is not ruled out. Reviewers then say what they assumed.

## Fixes

| Setting | Values | What it does |
|---|---|---|
| `fix_apply_policy` | see below | Which fixes `/aivv-fix` makes without asking |
| `outer_loop_mode` | `off`, `until_clean` | `until_clean` reviews again after a fix, until no finding needs action. If you set nothing here, a review with `thorough` or `exhaustive` does this too when a fix follows it. |
| `outer_loop_max_cycles` | `3`, from `2` to `5` | How many rounds of review and fix at most, the first one included |
| `outer_loop_severity_floor` | `MAJOR`, `CRITICAL` | Which older findings keep it going, if they do not say what to do next |
| `max_rework_retries` | `3` or another number from `1` | After how many new attempts `/aivv-fix` stops and reports, unless one more is clearly worth it |
| `max_challenges_per_invocation` | `10`, from `1` to `50` | How often one run has a plan checked by a second agent before it makes the fix. A plan that comes back changed counts again. Findings that are left then are not fixed. |
| `class_breadth_triage_cap` | `10`, from `1` to `50` | How many other places with the same defect are fixed along with a finding |
| `ambiguous_escalation_cap` | `3`, from `0` to `10` | How many unclear ones of them are investigated separately |
| `shared_interface_patterns` | `api/`, `auth/` and [others](schemas/config.schema.json) | Folders whose files count as shared, so that a fix there is not made without asking |
| `enable_step_57_execution` | `false`, `true` | Whether new build and test scripts are run after a fix |

`fix_apply_policy` has a value for each kind of finding:

| Kind | Default |
|---|---|
| `code-bug`, `design-flaw`, `process-violation`, `documentation-gap` | `auto` |
| `improvement`, `clarification-needed` | `ask` |

- `auto`: make the fix if all [checks](../skills/aivv-fix/references/apply-policy-and-gates.md) pass, and ask otherwise. A large improvement is always asked about.
- `ask`: ask first.
- `skip`: leave it. A problem that is `CRITICAL` or `MAJOR`, that has to be fixed now or that concerns a law is asked about all the same.

To be asked about every fix:

```bash
/aivv --config-set fix_apply_policy='{"code-bug":"ask","design-flaw":"ask","process-violation":"ask","documentation-gap":"ask"}'
```

`--dangerously-auto-apply` cannot be a setting. It has to be given for each run.

## Reviewers of Other Providers

[multi-model-dispatch.md](../skills/aivv/references/multi-model-dispatch.md) says how such a review works. AIVV asks before it sends anything. The provider IDs are `anthropic`, `gemini` and `openai`.

| Setting | Values | What it does |
|---|---|---|
| `multi_model_enabled` | `false`, `true` | `true` is `--multi-model` for every review |
| `reviewer_provider_priority` | `[]`, or a list of provider IDs | Which providers to try, in this order. One that is missing is not used. Without a list: all, in the order of [model-catalog.json](../tools/model-catalog.json). |
| `model_policy` | `aivv-recommended`, `pinned` | Whether to use the model from that file, or yours from `model_overrides` |
| `model_overrides` | `{}`, or `{"<provider ID>": "<model>"}` | Your models. Only used with `"model_policy": "pinned"`. |
| `provider_auth_modes` | `{}`, or `{"<provider ID>": "auto"}`, `"cli"` or `"api_key"` | Whether to sign in with the provider's own program, with a key, or with what works |
| `auth_mode` | `auto`, `api_key` | The same for providers that are not in `provider_auth_modes` |
| `multi_model_fallback_strategy` | `ask`, `subagents`, `none` | Who takes the place of a provider that gives no answer: you decide, a normal reviewer, or nobody |

## GitHub Issues

These matter only if you keep [records of incidents or problems](../skills/aivv-fix/references/lifecycle-route.md).

| Setting | Values | What it does |
|---|---|---|
| `issue_sync_mode` | `confirm-github`, `auto-github`, `draft-local`, `off` | Whether AIVV writes GitHub issues after a yes, without asking, or not at all (the last two) |
| `issue_sync_public_repo_policy` | `block-sensitive`, `confirm-sensitive`, `allow` | Whether a record with private evidence goes to a public repository: never, after a separate yes, or like any other |

The project's file can make these two stricter than yours, but not looser. AIVV never overwrites an issue that somebody edited on GitHub. It always removes secrets, e-mail addresses and home folders.

## The Same Settings on Several Computers

Keep the file with your other dotfiles and link to it. `-f` replaces the file that your first review created:

```bash
mkdir -p ~/.aivv
ln -sf ~/dotfiles/aivv/config.json ~/.aivv/config.json
```

## Written by AIVV

| Setting | Meaning |
|---|---|
| `schema_version` | Version of the file format |
| `_provenance` | `wizard`, `manual` or `default`: written by the setup, changed with `--config-set`, or created by AIVV |
| `_setup_hint_shown_at` | When you saw the tip about `--setup`. Set it to `null` with `--user` to see it again. |

## Older Files

Files of older versions keep working.

| Old | Now |
|---|---|
| `default_M` | `default_lens_replicate` |
| `apply_polish_mode`: `always`, `ask`, `never` | `improvement` in `fix_apply_policy`: `auto`, `ask`, `skip`. If both are set, the new one counts. |
| `reviewer_primary`, `reviewer_secondary`, `reviewer_fast` | `model_overrides` |
| `auth_mode_<provider ID>` | `provider_auth_modes` |
| `model_policy`: `family-latest` | `aivv-recommended` |
| `runtime_driver_optin`, `rule_id_back_fill`, `project_kind`, `dispatch_strategy`, `synthesis_enabled`, `parallel_quorum`, `reviewer_timeout_seconds`, `routing_rules`, `multi_model_disclosure_shown`, `verification_command_map`, `step_57_timeout_seconds`, `_walkthrough_hints_shown` | Gone. They had no effect, or are not needed any more. |

Older versions saved some values that nobody had chosen. In a file with `"_provenance": "wizard"`, AIVV therefore ignores `default_lens_replicate`, and with `"wizard"` or `"default"` also the value `ask` of `scope_confirmation_mode`. If you want them, set them with `/aivv --config-set`.
