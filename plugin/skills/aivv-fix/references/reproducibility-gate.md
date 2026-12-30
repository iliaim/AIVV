# Step 3: Is It Really There?

A review has checked its findings. A problem from somewhere else has to be seen first, before anybody looks for its cause.

**Can you see it?** Read the code it is about, or run an existing test, script or command that shows it.

- You can see the condition that triggers it, or you saw it happen: write what you saw into `known`, and go on.
- It is not there: show the evidence. If somebody has fixed it since, the finding ends as `closed`. If it never was there, it
  ends as `false_positive`.
- Neither: ask the user for the exact input, what happened and what should have happened, and the circumstances. Without an
  answer, the finding ends as `needs_evidence`. If the user wants you to go on anyway, say in `known` that nobody has seen
  the problem.

**A finding from the lens `sec`** also needs the way in, no matter where it comes from. Read the code from the outside to the
weak place, and do not attack a running system: "The name from the form reaches the query in search.py:40 through
build_query()."

- There is such a way: write it into `known`, and go on. This is enough even if you cannot tell how easily it can be
  used.
- There is none: nothing from outside can reach the place. Show the user the way you followed. If the user agrees to leave
  it as it is, [write it down](wont-fix-registry-handlers.md#accept-a-finding). Never decide this yourself.
