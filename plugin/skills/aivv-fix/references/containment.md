# Step 2.5: Stop the Harm First

Only for a finding that does harm right now: data or money is being lost, data is exposed, users are locked out. If the harm
needs something else to happen first, go on with Step 3.

1. Look for the least disruptive step that limits the harm and can be taken back. From mild to drastic: reject the bad
   input, switch off the affected feature, limit the number of requests, go back to the last good release, withdraw a
   secret that may be known to others.
2. Ask the user once for all such findings together. For each one, name the step and what it costs: "Withdrawing this key
   stops the nightly export until the fix is in." All other findings go on meanwhile.
3. Only the user's yes allows this write before Step 5. A change in the project needs no reproduction test and no
   challenge, but everything else: its intent ([Step 4.4](write-intents-and-prewrite-validation.md)), the readiness, with a
   command that shows that the harm has stopped, the name of the file, and the check before the write
   ([Step 5](execution-branches.md)). A step outside the project is for the user to take, unless the user tells you to do it.
4. Record it in `changes_summary` with the type `code-edit` and the text `CONTAINMENT: <what it does>. Temporary. Root cause
   fix follows.` Then go on with Step 3. The fix of the cause takes it back with an intent of its own.

In a dry run, only name the step.
