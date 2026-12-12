# Release notes

## 0.6.7 — consistent review readiness and archive reopening

- Multi-model reviews use the same resolved authentication mode for readiness, prompt rendering, and dispatch.
- Opening a copied nested archived review finds its saved decision and fix companions even without a wont-fix registry.

## 0.6.6 — honor explicit Claude CLI authentication

- Anthropic readiness checks and dispatch honor explicit CLI mode. A missing or failed Claude CLI produces a CLI-specific error, even when an API key is configured. Automatic and explicit API-key selection retain their existing behavior.

## 0.6.5 — reliable review publication and handoff

- Explicit review files open with decisions, fix logs, and registry entries from their own store, including archived reviews and symlink aliases.
- Review publication validates the bound target and refuses to overwrite an existing review. Fix backlinks use a locked update that preserves the rest of the review.
- Native solo reviews bind the confirmed scope and workspace evidence to the reviewer result before saving. The two review builders now generate finding fingerprints with the same recipe.
- Fix help exits before state resolution, and fix workflows keep one preflighted runtime. The Antigravity guidance distinguishes in-session rendering from commands that have been verified in a fresh session.
- Native runtime discovery follows symlinked skill folders to find the installed runtime.

## 0.6.4 — root-cause analysis that removes before it adds; Antigravity support

- `/aivv-fix` investigators now test competing explanations before settling on a cause, unless a single cause is directly evidenced. They record each hypothesis with a check that could refute it, diagnose to the deepest evidenced cause, and fix at the shallowest point that removes the cause for every sibling instance. A deeper cause outside the run's scope is reported as a follow-up.
- Fix proposals prefer removing or merging what made the failure possible over adding a guard around it. Each proposal states its `net_complexity` (moving pieces added and removed), and a guard is chosen only when the thing it protects can't be changed or comes from outside the system. Before anything is removed, the investigator must show why it was added; without that, it stays.
- The Step 4.5 challenger now sees the investigator's why-chain and hypotheses. It flags a diagnosis whose favoured cause was never tested against the alternatives, and it checks that the exact edits implement the approved proposal and nothing more: every edited file is one the proposal names, and doc text matches the proposed wording.
- Step 4.4 is the only author of write intents. The read-only investigator only diagnoses, and the write-intent contract lives in one place.
- Repeat repairs to the same files reach the investigator as a question about whether the design is the cause. They no longer send the finding to the decision queue.
- When an investigator can't reach the target project (no native Grep/Glob, and the shell is confined to the working directory), it records that in its evidence and leaves sibling discovery to the orchestrator's variant scan.
- Antigravity (AGY) is a supported native host. See the Antigravity section of INSTALL.md and the new platform adapter.
- `/aivv` builds its review log with a new helper, `aivv-review-log.mjs`, which validates the record before it is written. A validator-tested schema example documents the format. The helper removes duplicate lenses, computes `replication_count`, and defaults the prompt profile.

## 0.6.3 — reliable Codex runtime repair

- The standalone Codex installer validates the source and staged runtime against all AIVV preflight profiles before replacing installed files. Incomplete runtimes, including a missing `session-continuity.md`, now fail before an upgrade can replace the existing installation.
- Forced upgrades can use the installed standalone runtime as their source because the replacement is staged before live paths are changed.

## 0.6.2 — lighter /aivv-fix reading load

- `/aivv-fix`'s SKILL.md is 17 KB instead of 39 KB, so the whole file survives context compaction (Claude Code keeps the first 5,000 tokens of a skill). The rules that hold for the whole run are in a "Standing rules" block at the top; each step points to the reference that owns it.
- The orchestrator builds investigator, fix-challenger and verifier prompts with `aivv-fix-records.mjs` instead of reading the templates itself.
- Rare routes moved to their own references, read only when taken: Branches B–F, wont-fix registry handlers, lifecycle routing, the reproducibility gate, and the Codex dispatch preflight.
- Repeated rules now have one home each, and long references have a table of contents. A normal one-finding fix reads about 283 KB of instructions instead of about 394 KB; a dry run about 136 KB instead of 190 KB.
- The verifier template has a Predecessor Review slot, so the predecessor values the dispatch step already filled now reach the verifier.
- Two links to moved `/aivv` sections are repaired.

## 0.6.1 — owner decisions from issue #26

- A failing reproduction test written in the project's existing test framework is not "generated verification", so it no longer blocks the early red run before the plan challenge. New check scripts, CI and build gates, and hooks still need approval.
- For one test-backed bug fix (one non-test file, plan challenger approved the exact bytes, failing-then-passing test, no hard-approval category), the after-fix check may be a same-agent pass instead of a fresh agent. The plan challenger is unchanged.
- The Gate 1 second-opinion investigator gives an independent assessment: it disagrees only by naming another cause with evidence, and an unsupported disagreement no longer stops the run.
- On a re-check, the fix-plan challenger is told its earlier per-finding verdict, and a repaired test intent is re-hashed and re-checked before it is written.
- The records helper no longer reports literal brace examples as placeholders, can fill a placeholder whose description contains braces, lists per-entry loop sections under `loop_sections`, and refuses a `storage_context` that is a file path instead of the identity object.
- The preflight step says where `runtime-root.mjs` lives (the installation's `.aivv/`), after two live runs looked under `tools/` first.

## 0.6.0 — safer gates, simpler skills

Changes that can affect existing setups:

- The provider dispatch tool needs Node 22 or newer.
- `incident-github-sync` requires `--repo`, and blocks when it cannot tell whether the repository is public.
- The pre-write validator's `--fixture` mode halts unless it gets a complete `/aivv-fix` batch: `command: "aivv-fix"` and a non-empty `write_intents[]` with the required fields and content. It used to pass empty input.
- The read-only agents must run `git diff` with `--no-optional-locks -c core.fsmonitor=false`, like `git status`, so a repository's configured fsmonitor program cannot run.

Safety fixes:

- Every command-line tool now runs when installed through a symlink or a path containing a space. Before, some exited 0 without doing anything, which a caller could read as a pass.
- The pre-write validator reads cited files and parent schemas from the target project, not the folder it was run from, and halts on an expired bypass approval.
- A syntax checker or storage lookup that times out under load halts with its own retryable reason instead of reporting invalid syntax or changing the storage identity.
- The investigator's Bash guard blocks more grep, ls and wc options that read outside the working directory.

Simpler skills and docs:

- `/aivv`, `/aivv-fix`, `/aivv-view` and `/aivv-calibrate` instructions are shorter, and each rule now lives in one place.
- Removed unused schemas, tools and dead references, and fixed contradictions between references.
- Tests check that each documented rule is present instead of pinning exact sentences.

## 0.5.5 — later decisions and run-wide checks

- A completed or failed fix log can now record a decision made after the run on a finding it left `deferred` or `needs_evidence`, such as an owner approval days later. The entry is changed in place and keeps a copy of what it replaces; nothing else in the log can change.
- Each finding closed on evidence still needs its own evidence, but the run's required checks are proven once for the run. A finding no longer has to carry copies of the checks that prove the other findings. A halt now names the check that no evidence proves.

## 0.5.4 — notice repeated repairs

- At Step 4, `/aivv-fix` notes when earlier fix runs on the same project already changed the files it plans to change, newest first, so a loop that starts a fresh run each round can see it is repairing the same area again. The note is report only: it blocks nothing, sets no threshold, and does not count against the rework limit.

## 0.5.3 — nested hand-back and symlinked installs

- `/aivv --fix` and outer-loop chains now return control from the nested fix run to the run that started it, so the outer run closes its progress items and restores the paused step. Progress items are again marked in progress as each phase begins, and the workflow outline maps each phase to its step numbers.
- Resolve symlinks in the loaded skill directory before locating the runtime, so a copy linked into a project's skills folder uses its own runtime instead of a separate, possibly older, Codex install.
- Make the cross-process storage tests use a reliable checkout fixture so they pass on Linux CI.

## 0.5.2 — keep the session's task list

- `/aivv` and `/aivv-fix` add a fixed set of AIVV progress items to the session's existing task list at the current step instead of replacing it, and never rewrite a list they cannot fully reproduce.
- When the outermost run ends, AIVV restores the paused step and continues with the remaining steps only after a clean outcome; otherwise it stops and names the next step.
- Update the Claude Code, Codex, and Hermes adapters with each host's progress-tool behavior.

## 0.5.1 — experimental Hermes skills discovery

- Add an experimental Hermes skills-only adapter with portable instructions for installing canonical skills from a clone of the public `main` branch; discovery does not imply verified review or remediation support.
- Remove the obsolete Hermes-specific adapter and proof artifacts in favor of the documented external-skills route.

## 0.5.0 — provider-neutral runtime

- Centralize provider, model, authentication, and prompt-source metadata; select providers and models through the shared runtime contract.
- Keep shared roles and guidance provider-neutral, with transport, authentication, and host capability details in adapters.
- Add provider-neutrality and adapter-registry coverage to public CI.

## 0.4.2 — skill metadata and CI maintenance

- Keep Claude Code skill metadata required for its plugin UX and document the host-specific validation path.
- Remove repeated `/aivv-fix` reference callouts where the progressive-disclosure index already defines the trigger.
- Upgrade CI actions to their current Node 24-compatible major versions.

## 0.4.1 — readable review scope

- Show a clear scope and method proposal before review dispatch, and repeat the resolved scope after clarification.
- Bind procedure loading to the installed plugin layout.

## 0.4.0 — streamlined scope resolution

- Proceed with clearly scoped review requests without a second approval; clarify material ambiguity and use `--ask-scope` when explicit approval is wanted.
- Resolve reviewer count and provider consent after applying the final confidence floor and review shape.
- Simplify shared skill guidance by routing detailed procedures to canonical references.

## 0.3.1 — scope announcements and routine edits

- Announce resolved scope and method for clear explicit read-only reviews by default; ask for genuine ambiguity, missing authority, material scope expansion, or an explicit ask preference.
- Keep per-intent approval for explicitly unknown risky shapes, while ordinary source/config language labels and inert prompt-shaped fixture text use the existing write-intent, challenge, target-path, and verification gates.

## 0.3.0 — general review and confirmed scope

- Default to the `general` lens for documents, research, plans, designs, workflows, decisions, and code. Explicit configured lenses remain unchanged; historical findings retain their original lens semantics.
- Confirm the subject, boundaries, and review approach before every review pass, including clear file requests and outer-loop passes. Legacy `announce` settings and `--auto-scope` warn and require confirmation; unavailable prompts leave the review pending.
- Select relevant evidence, standards, and review methods using a shared checklist that covers accuracy, completeness, fitness for purpose, design, alternatives, and proportionate improvements.
- Include the checklist in portable reviewer prompts and distinguish general and code reviews in report labels.
- Rate non-code general findings by their consequences; code-era financial and keyword shortcuts do not automatically make a bounded document error CRITICAL. Software severity policies remain in effect.

## 0.2.2 — cross-agent plugin packaging

- Add native plugin package manifests for Codex and Claude Code around the shared AIVV skills and runtime.
- Document the shared review core and host-specific adapter boundary.
- Prefer the active packaged runtime over a legacy Codex runtime when both are installed.
- Make the Codex profile installer runnable as documented and verify its generated profiles stay read-only.

## 0.2.1 — guard and prompt-boundary fixes

- Clarify how investigator probes follow each host's tool restrictions.
- Keep newline-terminated prompt values inside their nonce fences without an extra blank line.
- Tighten path confinement for dash-prefixed paths and clarify guard regression coverage.
- Remove an unsupported Git flag from the guard's deny pattern.

## 0.2.0 — public preview

- Publish the AIVV plugin source and user documentation under the MIT License.
- Provide review, remediation, calibration, methodology, and read-only report-viewing commands.
- Add per-invocation boundaries around untrusted prompt content and enforce a read-only Bash policy for investigator and reviewer agents.
- Include an experimental Codex installer; Claude Code remains the primary supported host.

This release is a preview. See the README and platform adapter documentation for current limitations and host support.
