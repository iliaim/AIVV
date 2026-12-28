# Gemini Platform Adapter

> Provider adapter: this document describes provider/backend behavior (model dispatch via `dispatch.mjs` subprocess), not host execution capabilities. Host capabilities are owned by the active host adapter (`claude-code.md` / `codex.md`).
**Status:** Shipped — implemented in `tools/dispatch.mjs`; legacy Gemini CLI live run confirmed 2026-05-21; Antigravity CLI print-mode smoke test confirmed 2026-06-04
**Probe command:** use the `AIVV_ROOT` pinned and preflighted at the current AIVV invocation's start, then run `node "$AIVV_ROOT/tools/dispatch.mjs" --probe --provider gemini --provider-egress-consent`

## Auth strategy (`--auth-mode auto`, the default)

`dispatch.mjs` is a standalone Node script — it is NOT inside an MCP transport context. API keys are therefore NOT required by default when a supported Google CLI is installed and authenticated. Google announced that Gemini CLI stops serving consumer/free Google AI Pro/Ultra/individual requests on June 18, 2026 ([Google Developers Blog](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)); AIVV therefore prefers Antigravity CLI (`agy`) before the legacy `gemini` binary.

**Resolution order (auto mode):**

| Priority | Method | Setup | Notes |
|---|---|---|---|
| 1 | **Antigravity CLI subprocess** | Install/authenticate `agy` | Forward-compatible Google CLI path. Uses existing authenticated session. |
| 2 | **legacy gemini CLI subprocess** | `gemini auth login` (Google OAuth) | Kept as compatibility fallback while the legacy CLI serves the user's account/license. Its OAuth token-refresh issue ([gemini-cli #23776](https://github.com/google-gemini/gemini-cli/issues/23776)) applies only inside an active MCP server context and does not affect dispatch.mjs subprocess invocation. |
| 3 | **`GEMINI_API_KEY` env var** | `export GEMINI_API_KEY=...` (get at [aistudio.google.com/apikey](https://aistudio.google.com/apikey)) | Stable API-key path with direct model control. |

**No auth found:** exits with code 3 and prints guidance listing both options.

Force API key only: `--auth-mode api_key`. Force the CLI login only: `--auth-mode cli`, which never falls back to the API key.

For shared authentication settings, see [Configuration keys](../configuration.md#configuration-keys) and the [golden configuration schema](../schemas/config.schema.json) (config.schema.json:519-530). In `cli` mode, AIVV tries supported Google CLI subprocesses in order (`agy`, then legacy `gemini`); it does not force one binary.

## Capability matrix

| Capability | Status | Notes |
|---|---|---|
| `can_spawn_cold_agents` | Available via dispatch.mjs subprocess | Provider subprocesses are not host cold agents; host dispatch isolation is owned by the active host adapter. |
| `can_structured_output` | Available — API: `responseMimeType: application/json` + validation; CLI: instructed JSON + validation | One retry when a reply fails validation |
| `can_parallel_dispatch` | Available — run N dispatch.mjs subprocesses | Practical max 3 (provider quota) |
| `can_enforce_readonly` | API: enforced, pure HTTP client. CLI: not enforced by AIVV | Google CLIs are agentic; what they may do unattended follows their own permission settings. Host read-only enforcement remains a host-adapter capability. |

## CLI subprocess invocation

```bash
# Non-interactive invocation (auto-detected from PATH)
printf '%s' "$packed_prompt" | agy --print "$json_suffix" --model "$model" --print-timeout "${timeout_secs}s"
# legacy fallback:
printf '%s' "$packed_prompt" | gemini -p "$json_suffix" -o text
```

The packed AIVV review prompt is sent on stdin; the JSON-only response instruction is passed as the CLI print/prompt argument. JSON output is obtained via **instructed-JSON** (see "Structured output — CLI path" below). This avoids any dependency on structured-output flags that may behave differently across Google CLI versions.

## API endpoint (API key path)

`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`

**Auth path:** API key via `?key=$GEMINI_API_KEY` query parameter.

## Structured output — API path

The request sets only `generationConfig.responseMimeType: "application/json"`; no `responseSchema` is sent. That yields JSON text, not schema conformance; `dispatch.mjs` appends the output contract to the prompt and validates the parsed object.

**Response extraction:** `candidates[0].content.parts[0].text`, parsed as JSON.

## Structured output — CLI path

The response-format instruction (`JSON_RESPONSE_SUFFIX` in `dispatch.mjs`) is passed as the print argument. It asks for only a JSON object of the form `{"findings":[...]}` and lists the finding fields.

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
