# Codex: Before the First Separate Agent

<!-- Codex-SPECIFIC --> Only on Codex, before the first investigator, challenger or verifier. That `spawn_agent` is not in your list of tools
does not mean that it does not exist.

1. Look for the agent file, `aivv-investigator.toml` or `aivv-reviewer.toml`, in `<codex-home>/agents/` and in `.codex/agents/` of the
   project. Look in both before you say that it is missing.
2. If `spawn_agent` is not loaded, call `tool_search` with `multi-agent subagent dispatch codex agents spawn_agent wait_agent close_agent`.
3. If both are there, use them. A request for `/aivv-fix` or `$aivv-fix` includes the permission for these agents, which only read. Do not
   ask for it again. Without `close_agent`, they still work: add that to `capability_degradations`.
4. If Codex forbids it although the tools and the file are there, ask the user once for the permission, or stop with
   `codex-subagent-delegation-blocked`. Do not do the work yourself without saying so.
5. Only if the tools or the file do not exist, do the work yourself, as [Step 3](investigation-dispatch.md) says.

This is not about `codex exec`, which AIVV uses for reviews by several providers.
