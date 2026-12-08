# Step 2 TRIAGE — classification, smart batching, and the triage summary

Canonical home for the `/aivv-fix` Step 2 classification (severity / disposition / category / investigation-mode), the smart-batching heuristics, and the triage-summary surface. Do not improvise the classification dimensions, the batch-independence rule, or the triage-table columns. Cross-step routing from this triage output is centralized in [execution-decisioning.md](execution-decisioning.md).

#### Before triage: `authorized_scope` snapshot

Before triage, create one immutable `authorized_scope` snapshot from the source request: the user's goal, selected finding IDs and locations, included boundaries, and explicit exclusions. For `--review-id`, derive it from the selected review's scope and only the findings selected for this fix; for a conversation, literal, or task-file route, from that source and the parsed findings. Record a project-wide boundary only when the request authorizes remediation across the target project; keep narrower files, topics, or exclusions explicit. A discovered sibling is actionable only inside this boundary. Persist the snapshot in every new fix log.

Encode explicit file or directory boundaries in the snapshot's `included_paths` and `excluded_paths` as specified in [fix-log-contract.md](fix-log-contract.md); the fix-log validator enforces them. Do not infer path limits from finding locations alone. If a stated path limit cannot be represented safely, do not write outside it; report the affected finding unresolved.

Alternatives may change implementation while staying inside this scope. An alternative that changes the goal or crosses an excluded boundary is a proposed scope change: do not adopt it or ask to reopen scope in this invocation; report the finding unresolved. A new top-level user request is a new invocation.

#### 2a. Classify each finding

For each finding, determine:
- **Severity**: CRITICAL > MAJOR > MINOR, or POLISH for non-defect improvements (from source, or inferred)
- **Disposition**: read `recommended_next_step` when present; otherwise derive a legacy fallback from severity (`CRITICAL`/`MAJOR` → `fix-now`, `MINOR` → `defer-with-rationale`, `POLISH` → `document`). DISPOSITION is the action gate; severity is the intrinsic impact signal.
- **Type**: `code-bug` | `design-flaw` | `process-violation` | `documentation-gap` | `clarification-needed` | `improvement`. *(Internal attribute name: `category`, matching the envelope schema [`.aivv/schemas/finding.json`](../../../.aivv/schemas/finding.json). The user-facing triage column stays "Type" for readability; the field name on every machine-readable record — envelope, approved-finding, session-log entries — is `category`. Step 5 dispatches on this field. `improvement` marks a behaviour-preserving betterment — clarity, complexity reduction, redundancy removal, ergonomics — rather than a defect; it dispatches to Branch F.)*
- **Investigation Mode**: `skip-permitted | standard | instrumentation-first | containment-first`
  Classification heuristic:
  - `skip-permitted`: single-file, single-location, fix is mechanically obvious (typo, null check, missing guard) → the finding may use the low-risk fast path at Step 3 when every [fast-path.md](fast-path.md) eligibility gate passes; otherwise it gets the investigator.
  - `standard`: multi-file but well-understood architecture, clear contributing subsystems → standard investigator dispatch.
  - `instrumentation-first`: spans >2 subsystems, involves async/timing, environment-dependent, or symptom is far from likely source, OR previous investigations of similar patterns returned low-confidence → investigation should be preceded by diagnostic instrumentation (see the Diagnostic instrumentation lens in the investigator role). The investigator conditions its behavior on this value (see the dispatch semantics note below); orchestrator Step 2.5/Step 3 dispatch control-flow is unchanged by it.
  - `containment-first`: CRITICAL + data-integrity/financial/security/availability impact, actively ongoing → containment (Step 2.5) is recommended before investigation. Advisory for orchestrator triage — Step 2.5's own trigger covers most such cases; `containment-first` makes the recommendation explicit. No new Step 2.5/Step 3 dispatch control-flow is wired by this value.

  Legacy `complexity` values in older state files map as follows; `containment-first` has no legacy equivalent:

  | Legacy `complexity` value | New `investigation_mode` value |
  |---|---|
  | `simple` | `skip-permitted` |
  | `moderate` | `standard` |
  | `complex` | `instrumentation-first` |

  CRITICAL findings with active data-integrity, security, or availability impact that were previously `complex` should be re-classified to `containment-first` rather than the default `instrumentation-first` mapping.

  **Dispatch semantics note:** `investigation_mode` values do NOT modify the orchestrator's Step 2.5 containment trigger or Step 3 dispatch logic — those remain governed by their own triggers. However, `investigation_mode: instrumentation-first` DOES condition investigator behavior: it is a Diagnostic Instrumentation trigger and gates `problem_specification` completion. Orchestrator dispatch is unchanged; investigator behavior is conditioned.

  **Triage-table visibility:** `investigation_mode` is NOT surfaced as a triage-table column. It is an internal orchestrator classification — consumed at the Step 3 decision gate and passed as investigator dispatch context, not shown to the user in Step 2c output.

#### 2b. Smart batching — context-aware clustering

Before spawning investigators, cluster findings into batches using these heuristics (in order):

1. **Same file/function** — Findings in the same file or function always go together
2. **Same subsystem/module** — Findings in related files (same directory, same import graph) batch together
3. **Same category** — Findings of the same type (e.g., multiple "missing error handling") likely share a root cause — batch them
4. **Causal dependency** — If fixing finding A would likely affect finding B (shared data flow, same API surface), batch them
5. **Shared context** — If understanding one finding requires reading code that another finding also references, batch them

**Batch independence rule**: Two batches should have **no shared files or functions**. If batches overlap, merge them.

**Mandatory batching**: If >5 total findings, batching is required before spawning.

#### 2c. Present triage summary

Show the user a summary table before proceeding:

```
## Findings Triage

| ID | Severity | Source | Type | Description | Batch |
|----|----------|--------|------|-------------|-------|
| F001 | CRITICAL | [ivv] | code-bug | SQL injection in api/routes.py:45 | Batch 1 |
| F002 | MAJOR | [user-reported] | code-bug | "save_task crashes on empty input" | Batch 1 |
| F003 | MAJOR | [deferred] | design-flaw | No error handling pattern in utils/ | Batch 2 |
| F004 | MINOR | [agent-noted] | documentation-gap | Missing docstring on public API | Batch 3 |

**Batching rationale:**
- Batch 1: F001 + F002 — same file, likely shared root cause (input handling)
- Batch 2: F003 — independent subsystem
- Batch 3: F004 — independent, low severity

Estimated investigator cost: N independent investigator runs x ~25 turns each
```

Auto-proceed immediately unless any batch contains findings where the proposed fix has significant trade-offs (e.g., fixing one issue would overcomplicate another area, require architectural changes, or degrade performance). In those cases, pause and ask the user how to proceed. For straightforward fixes, do not wait for acknowledgement.

> **Note**: These batch assignments are **provisional** — Step 4 reconciles batches after investigators return their declared `files_to_modify` fields. If two batches turn out to both modify the same file, Step 4 will merge them and re-present an updated triage table with a `[RECONCILED]` marker. This is expected, not a contradiction of the Step 2c auto-proceed.
