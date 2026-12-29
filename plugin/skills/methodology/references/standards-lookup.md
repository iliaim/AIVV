# Standards Lookup

Read this before you cite a rule. The project's own rules come first. AIVV's catalog in [`.aivv/standards/`](../../../.aivv/standards/README.md) adds to them. Read only the rules you need: its files are long.

Give a `rule_id` only if you have read that rule and it describes what you saw. A title, an index entry, a part of the text or your memory is not enough. If no rule fits, or you cannot read it, leave `rule_id` out and report the finding on its evidence.

- **If your host lets you run `node`**, take the plugin root from your prompt:

  ```bash
  node "<plugin root>/tools/standards-lookup.mjs" --id <RULE-ID>
  node "<plugin root>/tools/standards-lookup.mjs" --grep-title "<words>"
  node "<plugin root>/tools/standards-lookup.mjs" --family <family>
  ```

  `--grep-title` finds the rules whose title has all your words or, when there are none, the rules whose text contains the phrase. If it says that nothing matches, try another word. `--id` prints the whole rule, so you do not have to open its file.
- **If not**, the catalog's index names the file of each family. Read the rule there, under its heading `### <RULE-ID>: <title>`.
- **If you have nothing but a prompt**, only a rule whose whole text is in it counts.

The catalog has no rules for race conditions, injection, N+1 queries, missing cleanup, list keys or stale closures. It does not prove what a law, a standard or an interface says either: for that see [source-grounding.md](source-grounding.md).
