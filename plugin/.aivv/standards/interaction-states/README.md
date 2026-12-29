# States (IS-*)

Every control has a known set of states. Code that adds a control and forgets one of them leaves users without an answer.

| Control | States |
|---|---|
| Button | default, hover, focus, active, disabled, loading, success, error |
| Field | empty, typing, valid, invalid, disabled, read-only, submitting, submitted, error |
| List with loaded data | initial, loading, empty, filled, error, refreshing |
| Dialog | closed, opening, open, closing, error |

Look for a state without a branch that shows it, a state that is set but never read, and a request without anything on the screen while it runs. A state that a control cannot have needs no branch.

| File | About |
|---|---|
| [buttons-ctas.md](buttons-ctas.md) | Buttons |
| [form-fields.md](form-fields.md) | Fields |
| [async-lists.md](async-lists.md) | Lists and loaded data |
| [dialogs-modals.md](dialogs-modals.md) | Dialogs |
| [navigation.md](navigation.md) | Navigation |
| [notifications.md](notifications.md) | Short messages |

Where a rule here and a WCAG criterion are about the same defect, the criterion decides. IS-005 and IS-019 to IS-022 rest on WCAG.
