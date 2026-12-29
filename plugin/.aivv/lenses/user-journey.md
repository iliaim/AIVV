---
name: user-journey
description: Can someone who has never seen this feature find it, use it and see that it worked?
detect_paths: "**/*.tsx, **/*.jsx, **/*.vue, **/*.svelte, **/*.html, **/*onboarding*, **/*wizard*, **/*flow*, **/*journey*"
---

## Focus

Would someone who knows nothing about this feature succeed with it? That the code does what the task description asks is a question for `code`. How good the texts and states are once people have found the feature is a question for `ux`.

It fits work that people see and use: a screen, a page, a program with commands, or the task that describes one. For a feature that only agents or administrators use, take them as the people who meet it for the first time.

Answer these four questions, in this order. The rules are in [user-journey.md](../standards/user-journey.md).

### 1. Does the task describe what people get?

Look at the acceptance criteria, the plan or the request. "The state is set to X" and "function Y is called" describe the program. "The user sees X" describes a result. If the criteria describe only the program, the feature can meet them all and still be useless: UJ-AC-01a. If a criterion promises something to see but its proof is only code or a changed variable, nobody has shown it: UJ-AC-01b. Report these against the task or the plan, not against the code.

When nothing is built yet, this is the only question you answer.

### 2. Can they find it?

Without the task, the documents and the code: what on the screen tells them that the feature exists? Quote the text or name the picture. If there is only a keyboard shortcut, something that appears under the mouse, or a word that one has to know, use UJ-DISC-01 to UJ-DISC-04.

### 3. Do they see that it worked?

Say in one sentence what changes on the screen after the main action, from the code or from two screenshots. If nothing changes, it is out of sight, or it is too small to notice, use UJ-ACT-01 to UJ-ACT-03. An answer within about 0.1 seconds feels direct. After 1 second people lose the thread, after 10 seconds their patience. Do not cite 400 ms as a limit.

### 4. Do they reach the goal?

Put aside what you know about the project. Write down, step by step, what a first-time user sees and does until the goal is reached. If a step needs a document, a colleague or a hidden shortcut, use UJ-TFS-01. If there are several steps and nothing says what comes next, use UJ-TFS-02.

Skip questions 2 and 4 when the feature was easy to find before and the change adds no new way in, such as a new style, a new text or a change inside the code.

## Severity anchors

The severity in a rule is the usual one. What counts is who gets stuck and how often. A failure on every try is worse than a doubt on the first day.

With the severity model `impact_likelihood`, use these levels. Otherwise they only help you to judge.

**`impact_tier`**

- `CATASTROPHIC`: people cannot do something that they have to do, or they do something harmful because its consequence is hidden.
- `SEVERE`: an important feature cannot be found, seems to do nothing, or needs someone to explain it.
- `MODERATE`: they succeed, but have to guess or go a second way.
- `NEGLIGIBLE`: a word or an order could be better.

**`likelihood`**

- `CERTAIN`: everybody meets it on the main way.
- `PROBABLE`: many meet it when they start, use or finish.
- `POSSIBLE`: only some people, or an unusual starting point.
- `UNLIKELY`: an experiment that is hidden, or a way in that will soon be gone.

## Standards to consult

- [user-journey.md](../standards/user-journey.md): UJ-*
- [ux-heuristics/nielsen.md](../standards/ux-heuristics/nielsen.md): HEU-NN1 (see what happens) and HEU-NN6 (recognize instead of remember)
- [interaction-states/](../standards/interaction-states/README.md): IS-*, which states a control can have
