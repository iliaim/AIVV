# Step 3: The Fast Path

For a small fix with an obvious cause, you investigate yourself. This is the only way to go without the investigator. All of
this must be true; if you are in doubt about one point, use the investigator:

- The finding is `MINOR` or `POLISH`. For several findings, one cause explains them all.
- It is a `code-bug`, an `improvement` with the effort `trivial`, or a `documentation-gap` whose new text is known word for word.
- One place in one file has to change, and there is only one way to do it.
- The cause can be seen in that place. It is no pattern that other places can have too, it did not come back after an earlier
  fix, and nothing points to the design.
- The file is not under one of the `shared_interface_patterns` (Step 4), and the finding is not [L1](polish-and-l1-source-policy.md).
- A test, a command or a search can show that the fix works.

Write the same answer that the investigator would give into the finding's entry in `fix_plans`, in the form of
[json-schema.md](json-schema.md), and add `"investigation_route": "fast_path_inline"`. For code, `class_assessment` says why no
other place can have the mistake, with the pattern you searched for. For a document, the three fields for documents are needed.

Everything after that is the same as for any other finding: Step 4, the exact change, the test, the check before the write and
Step 6. Only the challenge can be left out ([Step 4.5](challenge-loop.md)).
