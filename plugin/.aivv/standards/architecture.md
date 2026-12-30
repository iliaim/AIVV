# Structure (AS-*)

Signs that files and folders are cut in the wrong place. Look here when files are new or moved, when one part imports another, or when a file or folder keeps growing. For the inside of a file see [code-quality.md](code-quality.md).

These are improvements, not defects: `POLISH`, with the category `improvement`, and only if they pass the [improvement check](../../skills/methodology/references/severity-confidence.md#improvement-articulation-pass). Name what calls for the change today, what exactly would be better, and why that is worth it. Otherwise leave it out. If the structure has already made something go wrong, such as a build that fails because of a cycle, report what goes wrong and judge the harm.

`/aivv-fix` does not restructure several files by itself. It lists such findings as advice. The project's own structure comes first (CQ-005).

## Files and Their Borders

### AS-001: Oversized module — god-file mixing separable responsibilities

**Severity**: POLISH
**Source**: https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html: "Gather together the things that change for the same reasons. Separate those things that change for different reasons." On size, https://eslint.org/docs/latest/rules/max-lines says that a file "should not be in the thousands" of lines, and https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign that "Size doesn't really matter that much".

**The rule**: A file is too big when it does three or more separate things that change for different reasons. The number of lines alone is not a finding. A long file with one purpose is fine.

**How to check**: Look closer when a file passes about 1,000 lines, or keeps growing beyond them. `git diff --numstat <base>...HEAD` shows by how much it grew. (The number follows https://github.com/cursor/plugins/tree/1e072c7612402c736c2612ee2341712a87397eb2/cursor-team-kit/skills/thermo-nuclear-code-quality-review)

**Code patterns to flag**:
- A new, separate feature put into an already large file
- One file that reads input, holds the rules, saves the data and builds the page
- A `utils`, `helpers` or `misc` file that collects everything

**See also**: AS-007, CQ-013, CQ-025.

---

### AS-002: Module-boundary fit — information leakage across files

**Severity**: POLISH
**Source**: https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=modularDesign: "When you see information leakage, look for a way to bring all the information together in one place." The idea is David Parnas's: https://en.wikipedia.org/wiki/Information_hiding

**The rule**: A decision, such as the format of a file or the steps of a protocol, is known in one place. If two files have to change together because of it, the border between them is wrong.

**Code patterns to flag**:
- The same detail of a format or protocol changed in two modules in one diff
- A module that hands out its internal data, so that callers have to know how it is built
- A "manager" that reaches into the parts it manages
- Code that always changes together, spread over distant files

**See also**: AS-003, AS-006.

---

### AS-007: Mixed-responsibility file — one file, multiple actors

**Severity**: POLISH
**Source**: https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html (the principle "is about people": what one group asks for should not touch what another group uses)

**The rule**: A file serves one group of people. If two groups change it for different reasons, each has to work around the other.

**Code patterns to flag**:
- A README for users that also holds rules for those who develop the project
- A file with settings for users and with internal structure that only maintainers touch
- A file of constants with both public values and private limits

**See also**: AS-001.

## Knowledge in Several Files

### AS-003: Cross-file knowledge duplication — one fact in N files

**Severity**: POLISH
**Source**: https://en.wikipedia.org/wiki/Don%27t_repeat_yourself: "Every piece of knowledge must have a single, unambiguous, authoritative representation within a system."

**The rule**: The same list of values, limit, pattern or rule stands in several files that have to change together. Sooner or later one is forgotten. Keep it in one place and let the others read it.

**Code patterns to flag**:
- The same list of allowed values in a schema, in the code and in a document
- A copy that already differs from the original
- The same pattern in two modules that read the same kind of data
- A new check that compares copies. Ask whether one source would make it unnecessary

**Not**: values that are equal by chance and change for different reasons (CQ-021).

**See also**: AS-002, CQ-021.

## Folders and Dependencies

### AS-004: File-tree fights the domain

**Severity**: POLISH
**Source**: https://blog.cleancoder.com/uncle-bob/2011/09/30/Screaming-Architecture.html (the top folders should say what the program is for, not which framework it uses)

**The rule**: Someone who knows the subject finds a file where they expect it, and a change to one feature stays in few places. Folders by feature and folders by kind are both fine, as long as the code really changes that way.

**Code patterns to flag**:
- One feature spread over so many folders that every change touches them all
- A new file put where the import was short, not where its subject belongs
- A folder whose files no longer have anything in common

**See also**: AS-007, AS-008.

---

### AS-005: Cyclic dependency between modules

**Severity**: POLISH
**Source**: https://en.wikipedia.org/wiki/Acyclic_dependencies_principle ("the dependency graph of packages or components should have no cycles"), https://en.wikipedia.org/wiki/Circular_dependency

**The rule**: Two modules that need each other, directly or through others, can only be understood, tested and reused together. An import cycle can also mean that one of them is not ready yet when the other one starts.

**Code patterns to flag**:
- A new `import` or `require` that closes a circle: A needs B, and B needs A
- An `index` file that exports modules which import from it

**Not**: `import type`, which is gone when the program runs.

**See also**: AS-006.

---

### AS-006: Dependency-direction / layering inversion

**Severity**: POLISH
**Source**: https://en.wikipedia.org/wiki/Dependency_inversion_principle: "High-level modules should not import anything from low-level modules. Both should depend on abstractions (e.g., interfaces)."

**The rule**: The core of a program does not import details such as a page, a database or a framework. Otherwise the core has to change whenever a detail does.

**Code patterns to flag**:
- A module with rules of the business that imports a component, a database client or a web framework
- A module that many others use and that now imports one that changes often
- A file of constants or settings that imports running code

**Not**: a small program without layers.

**See also**: AS-002, AS-005.

---

### AS-008: Missing index/registry for a file collection

**Severity**: POLISH
**Source**: https://web.stanford.edu/~ouster/cgi-bin/cs190-winter18/lecture.php?topic=complexity: "there's important information you need to know before making a change, but not obvious where to find it"

**The rule**: A folder with many files of the same kind has a page or a list that names them. Otherwise one has to open them all to learn what is there.

**Code patterns to flag**:
- One more file in a large collection of adapters, plugins, rules or samples without an overview
- A new member that the overview does not name
- Several settings or schema files, and nothing says which one counts

**Not**: two or three files with clear names.

**See also**: AS-004.
