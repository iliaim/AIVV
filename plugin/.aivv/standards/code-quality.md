# Simple Code (CQ-*)

Signs that code is harder to read or to change than it has to be. For the shape of files and folders see [architecture.md](architecture.md).

These are improvements, not defects: `POLISH`, with the category `improvement`, and only if they pass the [improvement check](../../skills/methodology/references/severity-confidence.md#improvement-articulation-pass). Name what calls for the change today, what exactly would be better, and why that is worth it. Otherwise leave it out. If such a sign has already made something go wrong, report what goes wrong and judge the harm. Only CQ-002 is `MAJOR` from the start.

The project's own conventions win (CQ-005). Say what is wrong and what would be simpler. How to build it is the author's decision.

## How Code Is Simplified

### CQ-001: Chesterton's Fence — understand before changing

**Severity**: POLISH
**Source**: https://en.wikipedia.org/wiki/G._K._Chesterton#Chesterton's_Fence: "If you don't see the use of it, I certainly won't let you clear it away."

**The rule**: Whoever removes or restructures code has understood what it was for: who calls it, and which cases it handles.

**Code patterns to flag**:
- A special case is gone (an empty value, an error, an old format), and neither the commit message nor a test says why it cannot happen any more
- A function whose name holds a rule of the business was renamed or taken apart, and the rule is no longer visible
- A larger part was deleted, and nothing says what it did

---

### CQ-002: Behavior preservation — tests pass unmodified

**Severity**: MAJOR
**Source**: https://martinfowler.com/bliki/DefinitionOfRefactoring.html: a refactoring changes the structure of software "without changing its observable behavior"

**The rule**: A simplification leaves the tests as they are. When a test is changed, weakened or deleted together with the code, nothing shows any more that the behavior stayed the same.

**Code patterns to flag**:
- A weaker assertion next to restructured code: `expect(total).toBe(42)` became `expect(total).toBeTruthy()`
- A test that was deleted, skipped or commented out in something called a cleanup
- Another expected value, although the change claims that nothing changes

**Not**: a test that follows a renamed function and still checks the same thing, the test of code that was deleted because nothing uses it (CQ-020), or a change of behavior that was asked for.

---

### CQ-003: Scope to what changed — no drive-by refactors

**Severity**: POLISH
**Source**: https://google.github.io/eng-practices/review/developer/small-cls.html: "It's usually best to do refactorings in a separate CL from feature changes or bug fixes." (CL means a change.)

**The rule**: A change does what it says and leaves other code alone. A cleanup mixed into a fix hides the fix from the reviewer and is hard to take back.

**Code patterns to flag**:
- Changed files that have nothing to do with the task, without an explanation
- A bug fix together with the restructuring of another module
- "While I was here …" in the commit message

**Not**: something small right at the change, such as the name of a local variable. The source allows that too.

---

### CQ-004: Incremental application — one simplification per commit

**Severity**: POLISH
**Source**: https://google.github.io/eng-practices/review/developer/small-cls.html: small changes are reviewed more thoroughly and are "simpler to roll back"

**The rule**: One commit holds one kind of simplification, so that each can be checked and taken back alone.

**Code patterns to flag**:
- One commit that renames, extracts, moves and deletes in several files
- A large cleanup without any step in between

**Not**: the same mechanical change in many places, for example by a tool.

---

### CQ-005: Project conventions over external preferences

**Severity**: POLISH
**Source**: https://google.github.io/eng-practices/review/reviewer/standard.html: "If no other rule applies, then the reviewer may ask the author to be consistent with what is in the current codebase, as long as that doesn't worsen the overall code health of the system."

**The rule**: What the project does everywhere counts more than what someone finds nicer. That holds for the author and for you.

**Code patterns to flag**:
- Loops rewritten as `map` and `reduce` in code that uses loops everywhere
- Another way to export, to name things or to handle errors than in the files around it, and no guide or setting asks for it

**Not**: "cleaner" or "more modern" as the only reason for a finding. Name the harm, or the rule of the project.

## Hard to Follow

### CQ-010: Cognitive complexity — deep nesting >3 levels

**Severity**: POLISH
**Source**: https://www.sonarsource.com/blog/cognitive-complexity-because-testability-understandability/ (the deeper a condition is nested, the more it counts), https://refactoring.com/catalog/replaceNestedConditionalWithGuardClauses.html

**The rule**: Loops, conditions, `try` and callbacks inside each other, four levels deep or more, are hard to follow. Often an early `return` makes them flat.

**Code patterns to flag**:
- `if` → `for` → `if` → `try`
- An `else` that indents the rest of a function, although the first case could return early
- Callbacks or `.then` chains more than three levels deep

**See also**: CQ-014 (nested ternaries), CQ-015 (conditions that are spread out).

---

### CQ-011: Long parameter list >4 — options object or data clump

**Severity**: POLISH
**Source**: https://refactoring.guru/smells/long-parameter-list ("More than three or four parameters for a method."), https://thoughtbot.com/blog/sandi-metz-rules-for-developers (at most four, and the keys of an options object count as well)

**The rule**: Too many parameters, five or more, say that a function does too much or that some of them belong together in one named object.

**Code patterns to flag**:
- `createOrder(id, name, type, status, createdAt, updatedAt)`
- Calls that pass `null` or `undefined` only to reach a later parameter
- The same three or four values passed together through several functions

---

### CQ-012: Boolean flag arguments — separate functions or options object

**Severity**: POLISH
**Source**: https://martinfowler.com/bliki/FlagArgument.html: "Rather than use a flag argument, I prefer to define separate methods."

**The rule**: A `true` or `false` that picks one of two behaviors makes one function out of two, and the call does not say which one it is.

**Code patterns to flag**:
- `render(item, true, false)`
- A function that consists of `if (flag) { … } else { … }`

**Not**: a named option that only adds something, such as `{ verbose: true }`.

---

### CQ-013: Function size — very long and very short functions

**Severity**: POLISH
**Source**: Experts disagree. https://thoughtbot.com/blog/sandi-metz-rules-for-developers: "Methods can be no longer than five lines of code." https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign: "Size doesn't really matter that much", and small parts that do little cost more to learn than they save. https://martinfowler.com/bliki/FunctionLength.html: what counts is "the separation between intention and implementation".

**The rule**: The length of a function alone is never a finding. Report it when the function does several unrelated things, or when one has to work out what a part of it does and a name could say it.

**Code patterns to flag**:
- A long function that loads data, applies the rules and also builds the page
- A part that needs a comment to say what it does
- The opposite: many tiny functions that one has to open one after another to understand a single step

**See also**: AS-001 (large files), CQ-025.

---

### CQ-014: Nested ternaries — replace with if/else, switch, or lookup object

**Severity**: POLISH
**Source**: https://github.com/airbnb/javascript#comparison--nested-ternaries: "Ternaries should not be nested"

**The rule**: A `? :` inside another `? :` is hard to read. `if`, `switch` or a table of values says the same clearly.

**Code patterns to flag**:
- `a ? (b ? c : d) : e`
- A chain that picks one of several values: `isAdmin ? 'Admin' : isEditor ? 'Editor' : 'Viewer'`

**Not**: chains in a project that uses them throughout (CQ-005).

---

### CQ-015: Spaghetti-condition growth — scattered special-cases signal a missing model

**Severity**: POLISH
**Source**: https://refactoring.guru/smells/switch-statements: "When a new condition is added, you have to find all the switch code and modify it."

**The rule**: The same distinction is made again in several places. A new case then has to be added in all of them, and one is forgotten. One table, type or function should hold the distinction.

**Code patterns to flag**:
- A new `if (type === 'X')` or `case 'X':` for the same thing in two or more functions
- A special case for one kind of input, put into the middle of an existing flow
- One more flag in a condition that already has several

**See also**: CQ-010 (depth), CQ-012, CQ-021.

## Too Much Code

### CQ-020: Dead code — delete, don't comment out

**Severity**: POLISH
**Source**: https://refactoring.guru/smells/dead-code

**The rule**: Code that nobody uses is deleted. The history of the repository keeps it.

**Code patterns to flag**:
- Functions, variables and imports that nothing uses, and blocks that are commented out
- Code after `return` or `throw`, or behind `if (false)`

**Not**: what a published package exports, what a framework calls (routes, hooks, tests), and what is looked up by name or injected. Search for uses before you report it.

**See also**: CQ-001, CQ-023.

---

### CQ-021: Duplication vs wrong abstraction — DRY is about knowledge

**Severity**: POLISH
**Source**: https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction: "duplication is far cheaper than the wrong abstraction". https://verraes.net/2014/08/dry-is-about-knowledge/: "If two pieces of code represent the exact same knowledge, they will always change together." The authors of the rule say so too: https://media.pragprog.com/titles/tpp20/dry.pdf

**The rule**: Duplicate code is a problem when it holds the same knowledge, such as a rule of the business, so that all copies always have to change together. Lines that only look alike are none. Merging them ties things together that change for different reasons.

**Code patterns to flag**:
- The same rule, formula or limit written twice in a file
- A shared function that has grown parameters and conditions for its different callers. Take it apart
- A helper made only because some lines look alike

**See also**: AS-003 (the same knowledge in several files), CQ-023.

---

### CQ-022: Comments — what (delete) vs why (keep)

**Severity**: POLISH
**Source**: https://google.github.io/eng-practices/review/reviewer/looking-for.html: "Usually comments are useful when they explain why some code exists, and should not be explaining what some code is doing." https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=comments: "Comments should describe things that are not obvious from the code."

**The rule**: A comment that repeats the code can go. One that gives a reason, a limit, a unit or what a caller has to know stays, and is missed where there is none.

**Code patterns to flag**:
- `// increment counter` above `count++`
- A comment that no longer fits the code
- A number, a workaround or an unusual order of steps without the reason for it
- A public function that one cannot use without reading its code

---

### CQ-023: Speculative generality / YAGNI

**Severity**: POLISH
**Source**: https://martinfowler.com/bliki/Yagni.html (at least two of three such features turn out to be unnecessary, and all of them are in the way), https://refactoring.guru/smells/speculative-generality

**The rule**: Layers, settings and extension points that nobody needs today cost something today, and may never pay off.

**Code patterns to flag**:
- An interface or a base class with a single implementation, without a reason for it
- A factory that creates one kind of thing
- A setting or parameter that nobody sets, or `// for future use`
- A mechanism for plugins before there is a plugin

**Not**: an interface that a framework, another package or a test needs.

**See also**: CQ-020, CQ-021.

---

### CQ-025: Refactor relocates complexity rather than removing it

**Severity**: POLISH
**Source**: https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=complexity (complexity comes from dependencies and from what is not obvious; moving both around removes neither). The check below follows https://github.com/cursor/plugins/tree/1e072c7612402c736c2612ee2341712a87397eb2/cursor-team-kit/skills/thermo-nuclear-code-quality-review

**The rule**: After a cleanup there are fewer branches, parameters, layers or dependencies than before. If there are as many, they have only moved. Ask whether something could be deleted instead.

**How to check**: `git diff --numstat <base>...HEAD` shows added and removed lines. More lines than before are a reason to look closer, not a finding: new names, line breaks and types add lines too. Count the branches, parameters and layers yourself.

**Code patterns to flag**:
- A cleanup that adds lines and keeps every condition
- A new wrapper or adapter with one caller
- A block moved into a helper that needs all the same parameters

**Not**: a helper that several callers really share.

**See also**: CQ-013, CQ-020, CQ-023, AS-001.

## Not in Use

### CQ-024: Premature optimization (not in use)

Do not cite this rule. Whether code may be harder to read because it is faster takes a measurement, and AIVV has no tested rule for that. If nothing shows that the speed is needed, CQ-010, CQ-015 or CQ-023 may fit.
