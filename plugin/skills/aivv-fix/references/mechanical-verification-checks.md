# Step 5.7: Run New Check Scripts

Only with the setting `enable_step_57_execution` or the option `--enable-step-57-execution`. It runs the check scripts that this run
has added, so that Step 6 sees what they really do. They run with your rights, so read each one first. Do not run one that changes
or sends something outside the project.

For each change of the type `build-script`, `ci-gate` or `verification-method`, except the reproduction test:

1. It has to be a normal file whose real path (`realpath`) is inside `P`, and no symbolic link. Otherwise do not run it.
2. Run `.sh` with `bash`, `.mjs` and `.js` with `node`, and `.py` with `python3`. Give your shell a limit of 60 seconds for it: macOS
   has no command `timeout`. Give the script the arguments that it is made for, or the project folder. A CI workflow (`.yml`) cannot be
   run here: say so.

   ```bash
   node scripts/check-bundle.mjs "$P"
   ```

3. Add the result to its entry in `changes_summary`:

   ```json
   "execution_evidence": { "command": "node scripts/check-bundle.mjs .", "command_argv": ["node", "scripts/check-bundle.mjs", "."], "exit": 0, "stdout_excerpt": "12 files checked", "stderr_excerpt": "", "timed_out": false }
   ```

4. Another exit code than 0 does not stop the run: look whether the script found something real. One that ends well without any output may
   have checked nothing. Write a script that you did not run, that failed or that took too long into `warnings`.
