# Reviewers of Other Providers

For `--multi-model` and `multi_model_enabled: true`; `--no-multi-model` turns the
setting off for one review. The reviewers are models of other companies. They see only
the text that AIVV sends them: no files, no commands, no web. Everything not said here
is as in [native-solo.md](native-solo.md) and in
[Case B](review-dispatch-lifecycle.md#case-b-n--2).

## 1. Find the Providers

[review-shape-resolution.md](review-shape-resolution.md) gives the number of reviewers.
Each of them is another provider, as far as there are enough.

Write those of these settings that are set to `settings.json` in `D`, or `{}`:
`reviewer_provider_priority`, `model_policy`, `model_overrides`, `provider_auth_modes`,
`auth_mode`, `reviewer_primary`, `reviewer_secondary`, `reviewer_fast` and names that
begin with `auth_mode_`. Then:

```bash
node "$AIVV_ROOT/tools/model-selection.mjs" --build-request-settings < "$D/settings.json"
```

It prints the order in which to try the providers (`reviewer_provider_priority`), how to
sign in to each (`effective_auth_modes`) and `model_selection` for step 2. If it names an
unknown provider instead, show that and stop: the next value of the setting could name a
company that the user did not choose.

Check the providers in that order until you have enough. This sends nothing from the
project. The last option is needed here too, because the check may ask the provider's
server whether the user's key works:

```bash
provider="<ID>"; provider_auth_mode="<its mode>"
node "$AIVV_ROOT/tools/dispatch.mjs" --probe --provider "$provider" --auth-mode "$provider_auth_mode" --provider-egress-consent
```

Exit code 0 means that it is ready. For any other, note the reason it prints. Do not
look for keys yourself. If it says `use the Agent tool`, this session runs on that
provider: use a normal separate reviewer for it.

Tell the user now, before anything is sent, if the review cannot do what they expect:

- One reviewer: `One reviewer means one provider: <provider>. To compare two: /aivv
  --multi-model --reviewers=2`.
- Fewer providers than reviewers: which are not ready and why, and that normal separate
  reviewers take the other places.
- No provider is ready: why, and that this will be a normal review. Leave this page.

## 2. Prepare

Name each reviewer in the request. One without `provider` is a normal reviewer. Copy
`model_selection` from step 1 if you wrote any setting there:

```json
{
  "method": {
    "reviewers": [
      { "provider": "<ID>" },
      { "provider": "<ID>", "lens": "sec", "model": "<only if the user chose one>" },
      { "label": "session", "lens": "general" }
    ]
  },
  "model_selection": { "policy": "pinned", "provider_overrides": { "<ID>": "<model>" } }
}
```

`prepare` then writes one finished `request` for each provider and prints where it is.
It holds the question, the session context and one file with the material: the reviewed
file, or all changes and new files, or only the question. The task that `prepare` prints as
well is only for normal reviewers.

A file outside the project is not in there yet: put its full path into `target_file` of
each `request`. In `final_scope`, name it without its folders if every reviewer is of a
provider.

See what would be sent:

```bash
node "$AIVV_ROOT/tools/aivv-prompt-bundle.mjs" --provider "$provider" --auth-mode "$provider_auth_mode" \
  --request "<request>" --render-prompt-only > "$D/preview-<label>.json"
```

`prompt` is the whole text. Secrets in it are already replaced by `[REDACTED:...]`.
`PROVIDER_TRUST_BLOCKED` names files that are never sent, such as `.env` or a key file;
`AIVV_PROVIDER_TRUST_DENYLIST` holds more patterns for such files, separated by commas.
List the other files in `included_files` and prepare again. The tool knows such a file only
by its name, so never paste its content into a request.

## 3. Ask and Send

Show the announcement. Then say what leaves this computer: the session context, the files
in `sent_files` that `prepare` printed, a file that you put into `target_file`, and from
each preview the size (`prompt_bytes`) and the `model`. If the user chose no model, a
provider's own program may use the one that is set in it instead: say so. Ask for
permission to send. Without a yes, send nothing: offer a normal review instead.

Then run the last command again with `--provider-egress-consent` in place of
`--render-prompt-only` and `> "$D/<label>.ndjson"`. Start all of them together if you
can. An answer may take three minutes, and three more if AIVV has to ask again because its
form was wrong, so give your shell seven.

If the exit code is not 0, the provider gave no answer, and the last line of the file
says why. That is never a review without findings. Then:

1. Take the next provider that is ready and not in the review yet.
2. If there is none, `multi_model_fallback_strategy` decides. `subagents`: a normal
   separate reviewer takes the place. `none`: go on without it. `ask` (default): let the
   user choose between these two, for now or for always, and save "always" as this
   setting. If nobody can answer, take `subagents`.

A replacement changes what you announced. Put it into the request, run `prepare` again
with a new name for the prepared file, show the new announcement, and ask again before
you send anything to another provider. The answers you have stay valid.

## 4. Save and Show

Put the files as they are into `answers.json`, such as `{"<label>": "<label>.ndjson"}`,
or give the file itself to `stage` when there is only one reviewer. Leave out a provider
that gave no answer; the record then says so. Compare, save and show the result as in
Case B. The record names the model that answered, as far as the provider says it.

If the user asked for more than one provider and only one answered, begin the result with:

```text
⚠ Only one provider answered: <provider>. <Reason for each other one.>
  No second company checked this work. <What to do about it.>
```
