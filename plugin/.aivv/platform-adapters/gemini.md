# Gemini Platform Adapter

> Provider adapter: this document describes provider/backend behavior (model dispatch via `dispatch.mjs` subprocess), not host execution capabilities. Host capabilities are owned by the active host adapter (`claude-code.md` / `codex.md`).
**Status:** Implemented in `tools/dispatch.mjs`
**Probe command:** use the `AIVV_ROOT` pinned and preflighted at the current AIVV invocation's start, then run `node "$AIVV_ROOT/tools/dispatch.mjs" --probe --provider gemini --provider-egress-consent`

## Auth strategy (`--auth-mode auto`, the default)

`dispatch.mjs` is a standalone Node script — it is NOT inside an MCP transport context. API keys are therefore NOT required by default when a supported Google CLI is installed and authenticated. Gemini CLI stopped serving consumer/free Google AI Pro/Ultra/individual requests on June 18, 2026 ([Google Developers Blog](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)); AIVV therefore prefers Antigravity CLI (`agy`) before the legacy `gemini` binary.

**Resolution order (auto mode):**

| Priority | Method | Setup | Notes |
|---|---|---|---|
| 1 | **Antigravity CLI subprocess** | Install/authenticate `agy` | Forward-compatible Google CLI path. Uses existing authenticated session. |
| 2 | **legacy gemini CLI subprocess** | `gemini auth login` (Google OAuth) | Kept as compatibility fallback while the legacy CLI serves the user's account/license. Its OAuth token-refresh issue ([gemini-cli #23776](https://github.com/google-gemini/gemini-cli/issues/23776)) applies only inside an active MCP server context and does not affect dispatch.mjs subprocess invocation. |
| 3 | **`GEMINI_API_KEY` env var** | `export GEMINI_API_KEY=...` (get at [aistudio.google.com/apikey](https://aistudio.google.com/apikey)) | Stable API-key path with direct model control. |

**No auth found:** exits with code 3 and prints guidance listing both options.

Force API key only: `--auth-mode api_key`. Force the CLI login only: `--auth-mode cli`, which never falls back to the API key.

For shared authentication settings, see [Configuration keys](../configuration.md#configuration-keys) and the [golden configuration schema](../schemas/config.schema.json). In `cli` mode, AIVV tries supported Google CLI subprocesses in order (`agy`, then legacy `gemini`); it does not force one binary.

## Capability matrix

| Capability | Status | Notes |
|---|---|---|
| `can_spawn_cold_agents` | Available via dispatch.mjs subprocess | Provider subprocesses are not host cold agents; host dispatch isolation is owned by the active host adapter. |
| `can_structured_output` | Available — API: `responseMimeType: application/json` + validation; CLI: instructed JSON + validation | One retry when a reply fails validation |
| `can_parallel_dispatch` | Available — run N dispatch.mjs subprocesses | Practical max 3 (provider quota) |
| `can_enforce_readonly` | Enforced — CLI: empty working folder, everything else needs an approval nobody can give; API: pure HTTP client | Host read-only enforcement remains a host-adapter capability. |

## CLI subprocess invocation

```bash
# Run by dispatch.mjs in a new, empty folder that is also the CLI's temporary folder:
printf '%s' "$prompt_with_json_suffix" | agy --print-timeout "${timeout_secs}s" --mode accept-edits [--model "$model"]
# legacy fallback:
printf '%s' "$prompt" | GEMINI_CLI_TRUST_WORKSPACE=true gemini -p "$json_suffix" -o text [--model "$model"]
```

Both CLIs are agents. Started in the project, they would follow its `GEMINI.md` and start the MCP servers it names. A review needs only the text in the prompt, so they get an empty folder.

- `agy` gets everything on stdin. Since 1.1.1 it [does not read stdin](https://antigravity.google/docs/changelog/?tab=cli) when a prompt is on the command line, so the review would not reach the model.
- `--mode accept-edits`: an unattended run otherwise [starts in `auto`](https://antigravity.google/docs/cli/headless), which reads files anywhere on the computer without asking. In this mode, commands and files outside the empty folder need an approval that nobody can give. `agy` then ends without an answer, and the dispatch fails; it never counts as a clean review.
- `GEMINI_CLI_TRUST_WORKSPACE=true`: the Gemini CLI [refuses to run unattended in an untrusted folder](https://geminicli.com/docs/cli/trusted-folders/).
- `--model`: passed only when the user chose a model; `agy models` lists the names `agy` accepts. Otherwise the CLI uses its own setting, and the result says `"model": null, "model_source": "cli-default"`. The catalog model applies to the API path.

Checked offline on 2026-12-28 with `agy` 1.6.4 and Gemini CLI 0.20.0, 0.40.0, 0.60.0 and 0.74.1.

## API endpoint (API key path)

`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`

**Auth header:** `x-goog-api-key: $GEMINI_API_KEY`

## Structured output — API path

The request sets only `generationConfig.responseMimeType: "application/json"`; no `responseSchema` is sent. That yields JSON text, not schema conformance; `dispatch.mjs` appends the output contract to the prompt and validates the parsed object.

**Response extraction:** `candidates[0].content.parts[0].text`, parsed as JSON.

## Structured output — CLI path

The response-format instruction (`JSON_RESPONSE_SUFFIX` in `dispatch.mjs`) follows the prompt, or is the `-p` argument for the legacy `gemini` CLI. It asks for only a JSON object of the form `{"findings":[...]}` and lists the finding fields.

**Parse + validate:**
1. Parse the reply as JSON, or find the findings object inside surrounding prose or code fences.
2. Check the findings envelope and each finding's required fields.
3. If that check fails, retry once with the validation error prepended to the prompt.
4. If the retry fails too, or a reply holds no JSON object, emit a failure record (`status: "failed"`, `failure_class: "parse"`) and exit 9. In `auto` mode, an unreadable CLI reply first falls back to the next route.

## Error handling (API paths)

| HTTP status | Action |
|---|---|
| 429 | Retry with exponential backoff |
| 401/403 | Fail-fast, exit code 2 |
| ≥500 | Retry |
| Other 4xx | Fail, exit code 9 |
