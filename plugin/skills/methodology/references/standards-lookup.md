# Standards Lookup

Read this when a review needs a standard. Start with applicable guidance in the
target project; it remains authoritative. Use AIVV's bundled catalog only as a
supplement, and open only the relevant rule file.

Before emitting `rule_id`, confirm the exact catalog ID and read the rule to
check that its documented pattern matches the finding's evidence. Use the
read-only verification path your reviewer actually has:

1. **Node helper, when exposed and allowed.** Use the injected absolute path to
   `standards-lookup.mjs` in the pinned runtime root. Use `--id` to verify the
   exact ID and locate the rule; the other queries help discover candidates.
   `--grep-title` returns rules whose title has all your words, or, when there
   are none, rules whose text contains your phrase. A message on stderr says
   when nothing matches: try another word before you decide that no rule applies.

   ```bash
   node "<absolute-path-to-standards-lookup.mjs>" --id <RULE-ID>
   node "<absolute-path-to-standards-lookup.mjs>" --grep-title "<phrase>"
   node "<absolute-path-to-standards-lookup.mjs>" --family <family>
   ```

   Read the located rule, not just the helper's index entry. Do not assume
   `AIVV_ROOT` is exported or try to bypass a tool guard.
2. **Native Grep/Read, when the helper cannot be used.** In the pinned runtime
   root's [`.aivv/standards/`](../../../.aivv/standards/README.md), follow the
   relevant family index or use native Grep to locate the exact
   `### <RULE-ID>: <title>` heading. Read that rule's body and verify its match
   to the evidence. An index entry or heading alone is not enough.
3. **Prompt only, when neither lookup route is available.** Use a supplied
   complete excerpt of the relevant catalog rule, including its exact ID
   heading and rule text. A local path, title, partial excerpt, or remembered
   ID is not verification. If you cannot verify the rule, omit `rule_id`
   rather than guessing. Still report any otherwise grounded finding under
   the usual evidence and qualification requirements.

Do not load every catalog or rule file. If no AIVV rule applies, omit `rule_id`
and use relevant project guidance and evidence-based judgment. The catalog has
no rules for race conditions, injection, N+1 queries, missing cleanup, list keys
or stale closures; report those without a `rule_id`. Catalog lookup
does not verify external legal, standards, API, or research claims; use
[source-grounding.md](source-grounding.md) for those claims.
