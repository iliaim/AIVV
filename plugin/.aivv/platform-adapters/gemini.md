# Google

[Every provider](README.md#what-is-the-same-for-every-provider) has the common rules.

**Programs:** `agy` (Antigravity CLI), and after it `gemini` (Gemini CLI). Since 18 June 2026, Google
[no longer serves the Gemini CLI](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)
for private accounts. Sign in to `agy` with `agy login`. `gemini` has no such command: start it once
without options, and it asks.

```bash
# The empty folder is also the temporary folder of agy:
agy --print-timeout "${timeout_secs}s" --mode accept-edits [--model "$model"] < prompt
GEMINI_CLI_TRUST_WORKSPACE=true gemini -p "$form_of_the_answer" -o text [--model "$model"] < prompt
```

- `agy` gets everything on stdin. Since 1.1.1 it [does not read stdin](https://antigravity.google/docs/changelog/?tab=cli)
  if a prompt is on the command line, so the review would not reach the model.
- `--mode accept-edits`: a run without a user otherwise [starts in `auto`](https://antigravity.google/docs/cli/headless),
  which reads files anywhere on the computer without asking. In this mode, commands and files
  outside the empty folder need an approval that nobody can give. `agy` then ends without an
  answer, which counts as a failure.
- `GEMINI_CLI_TRUST_WORKSPACE=true`: the Gemini CLI [does not run in a folder that is not trusted](https://geminicli.com/docs/cli/trusted-folders/)
  when no user is there.
- `agy models` lists the names of models that `agy` accepts.

Checked offline on 2026-12-28 with `agy` 1.6.4 and Gemini CLI 0.20.0, 0.40.0, 0.60.0 and 0.74.1.

**API:** `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, with
`GEMINI_API_KEY` in the header `x-goog-api-key`. Keys are at
[aistudio.google.com/apikey](https://aistudio.google.com/apikey). The request sets
`responseMimeType` to `application/json`, which gives JSON but not always the right fields.
`candidates[0].content.parts[0].text` is the answer.
