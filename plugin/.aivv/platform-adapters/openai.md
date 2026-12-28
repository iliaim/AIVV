# OpenAI Platform Adapter

> Provider adapter: this document describes provider/backend behavior (model dispatch via `dispatch.mjs` subprocess), not host execution capabilities. Host capabilities are owned by the active host adapter (`claude-code.md` / `codex.md`).
**Status:** Implemented in `tools/dispatch.mjs`
**Probe command:** use the `AIVV_ROOT` pinned and preflighted at the current AIVV invocation's start, then run `node "$AIVV_ROOT/tools/dispatch.mjs" --probe --provider openai --provider-egress-consent`

## Auth strategy (`--auth-mode auto`, the default)

**Resolution order (auto mode):**

| Priority | Method | Setup | Notes |
|---|---|---|---|
| 1 | **codex CLI subprocess** | `codex auth` (OAuth) | No API key needed. Uses existing authenticated session. |
| 2 | **`OPENAI_API_KEY` env var** | `export OPENAI_API_KEY=sk-...` | Traditional API key path. |

**No auth found:** exits with code 3 and prints guidance listing the options above.

Force API key only: `--auth-mode api_key`. Force the CLI login only: `--auth-mode cli`, which never falls back to the API key.

For shared authentication settings, see [Configuration keys](../configuration.md#configuration-keys) and the [golden configuration schema](../schemas/config.schema.json).

## Capability matrix

| Capability | Status | Notes |
|---|---|---|
| `can_spawn_cold_agents` | Available via dispatch.mjs subprocess | Provider subprocesses are not host cold agents; host dispatch isolation is owned by the active host adapter. |
| `can_structured_output` | Available — API: `json_object` mode + validation; CLI: instructed JSON + validation | One retry when a reply fails validation |
| `can_parallel_dispatch` | Available — run N dispatch.mjs subprocesses | |
| `can_enforce_readonly` | Enforced — CLI: read-only sandbox, no shell, empty working folder; API: pure HTTP client | Host read-only enforcement remains a host-adapter capability. |

## CLI subprocess invocation

```bash
# Run by dispatch.mjs in a new, empty folder, with the prompt and the JSON instruction on stdin:
codex exec --sandbox read-only --skip-git-repo-check \
  --disable shell_tool -c 'web_search="disabled"' --ephemeral \
  --output-last-message answer.txt [--model "$model"] -
```

Codex is an agent. Started in the project, it would follow the project's `AGENTS.md` and could run commands there. A review needs only the text in the prompt, so Codex gets an empty folder and no shell, web search or saved session.

- `--sandbox read-only`: without it, [the sandbox defaults to the user's Codex configuration](https://learn.chatgpt.com/docs/developer-commands?surface=cli), which may allow writes.
- `--skip-git-repo-check`: `codex exec` otherwise [requires a Git repository](https://learn.chatgpt.com/docs/non-interactive-mode).
- `--output-last-message`: holds only the final answer; stdout is not parsed.
- `--model`: passed only when the user chose a model. Otherwise Codex uses its own setting, and the result says `"model": null, "model_source": "cli-default"`. The catalog model applies to the API path.
- MCP servers in the user's own Codex configuration still start. Codex refused to call their tools in every version checked except 0.100.0.

Checked offline on 2026-12-28 with Codex 0.100.0, 0.130.0, 0.150.0, 0.165.0 and 0.180.0.

## API endpoint (API key path)

`https://api.openai.com/v1/chat/completions`

**Auth header:** `Authorization: Bearer $OPENAI_API_KEY`

## Structured output — API path

The request sets `response_format: {"type": "json_object"}`. That guarantees syntactically valid JSON, not conformance to the findings schema; `dispatch.mjs` appends the output contract to the prompt and validates the parsed object.

**Response extraction:** `choices[0].message.content`, parsed as JSON.

## Structured output — CLI path

The JSON instruction and the parse, validate, and retry logic are the same as on the Gemini CLI path; see [gemini.md](gemini.md) "Structured output — CLI path".

## API-key fallback

In `auto` mode, when the `codex` CLI is unavailable or fails, `dispatch.mjs` falls back to `OPENAI_API_KEY`; it does not read Codex's own stored credentials.

## Error handling (API path)

| HTTP status | Action |
|---|---|
| 429 | Retry with exponential backoff |
| 401 | Fail-fast, exit code 2 |
| ≥500 | Retry |
