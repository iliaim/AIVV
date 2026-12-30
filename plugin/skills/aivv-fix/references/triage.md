# Step 2: Sort the Findings

`start` has written the `category`, the `severity` and the `disposition` of each finding into `decision_ledger`. Read the
code at each place and correct what is clearly wrong.

- `category` decides later what kind of change is made. Its values are in
  [json-schema.md](json-schema.md#every-finding).
- `disposition` is the reviewer's advice: `fix-now`, `investigate-first`, `document`, `defer-with-rationale` or
  `accept-risk`. Without advice, `CRITICAL` and `MAJOR` become `fix-now`, `MINOR` becomes `defer-with-rationale` and
  `POLISH` becomes `document`. It decides how much checking a finding needs, not whether it is fixed: a `MINOR` defect
  is fixed like any other.

**Group them.** Findings in the same function or file, and findings that probably have one cause, are investigated by
one agent, because it then sees the connection. Two groups never have a file in common. Keep a group small enough for one
investigation.

Show the user this table and go on without waiting:

```text
## Findings Triage

| ID | Severity | Source | Type | Description | Group |
|----|----------|--------|------|-------------|-------|
| F001 | CRITICAL | review | code-bug | Tasks are saved without a name, tasks.py:142 | 1 |
| F002 | MAJOR | user | code-bug | The task page crashes on an empty list | 1 |
| F003 | MINOR | review | documentation-gap | The README names a removed option | 2 |
```

If two groups turn out in Step 4 to change the same file, plan them together.
