# Hosts and Providers

A **host** runs AIVV: [Claude Code](claude-code.md), [Codex](codex.md),
[Antigravity](antigravity.md) or [Hermes Agent](hermes-agent.md) (experimental). Its page says
what is special there. [runtime-contract.md](../runtime-contract.md) says what every host must be
able to do.

A **provider** answers as a reviewer of another company, if the user asked for one:
[Anthropic](anthropic.md), [OpenAI](openai.md) or [Google](gemini.md). The steps are in
[multi-model-dispatch.md](../../skills/aivv/references/multi-model-dispatch.md).

## What Is the Same for Every Provider

`tools/dispatch.mjs` sends one prompt and returns the findings. To see whether a provider can be
reached, run it with `--probe --provider <name> --provider-egress-consent`.

**Sign-in.** [`provider_auth_modes`](../configuration.md#reviewers-of-other-providers) chooses it
for each provider, and `--auth-mode` for one call:

- `auto`, the default, uses the provider's command-line program if it is installed, with the
  account that is signed in there. Without the program, or if it fails, it uses the API key.
- `cli` uses only the program, and never the API key.
- `api_key` uses only the API key.

If there is no way in, it ends with exit code 3 (1 with `api_key`) and names what is missing.

**The command-line programs** are agents. In the project they would follow its instruction files
and start the servers that it names, and could run commands. A review needs only the text of the
prompt, so each program starts in a new, empty folder with as few rights as it lets us set. A
model is passed on only if the user chose one, except to `claude`. If the program uses its own
model, the result says `"model": null, "model_source": "cli-default"`.

**The answer** must be a JSON object of the form `{"findings": [...]}`. The prompt asks for it, and
`dispatch.mjs` checks it. If there is text around the object, that is ignored. If the object breaks
the rules, the provider is told what was wrong and asked once more. An answer without such
an object, or one that was cut off, is a failure and never a clean review.

**Errors of the API.** 429 and 5xx are tried again up to three times, with growing pauses. If the
provider refuses the key, the exit code is 2, for everything else 9. The message holds what the
provider itself said, with secrets removed.

## Adding a Host or a Provider

- A host gets a page here that says what is special about it, and nothing about how to review.
  Claim only what you have tried.
- A provider gets an entry in `tools/model-catalog.json`, a function in `tools/dispatch.mjs` and a page
  here. Its default model stays `unverified-legacy` until `evidence` in that entry says how the
  model was tried. `dispatch.mjs --assert-provider-registry` compares the entries with the functions.
- `runtime-root.mjs` lists the files that must be installed. Add the page there, and a test for the
  new code.
