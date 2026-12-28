# Microcopy — Empty States

Part of [.aivv/standards/microcopy/](README.md) (MC-022..025).

### MC-022: Empty states explain what the user will see + how to create the first item (see UX-010)

Same rule as [UX-010](../ui-ux/state-handling.md); use and cite that one.

---

### MC-023: Empty states for filter/search results explain "what didn't match"

**Severity**: MINOR
**Rationale**: A bare "No results" after a search leaves users unsure whether they typed the query wrong, the data doesn't exist, or the system failed. Naming the query in the empty state confirms the system received and processed the input.
**Source**: https://www.nngroup.com/articles/search-no-results-serp/

**The rule**: Empty states for filtered/searched lists name the active filter or query and offer a clear "clear / reset" affordance.

**Code patterns to flag**:
- `{filtered.length === 0 && <p>No results</p>}` after a non-empty search query
- Empty states that don't offer a "clear filters" action

**Correct pattern**: `{filtered.length === 0 && <p>No results for "{query}". <button onClick={clear}>Clear search</button></p>}`

**Quick-fix hint**: The user should see "I searched for X" reflected in the empty-state copy.

---

### MC-024: Distinguish "you have no X yet" from "this list is empty for now (try later)"

**Severity**: POLISH
**Rationale**: Persistent empty state ("you've never created any projects") and transient empty state ("no notifications today") are different states with different affordances. Confusing them — implying permanence when the state is transient — frustrates users.
**Source**: https://www.nngroup.com/articles/empty-state-interface-design/

**The rule**: Persistent empty states focus on "create the first one". Transient empty states focus on "what would normally appear" and optionally a refresh affordance.

**Code patterns to flag**:
- Notification trays that say "No notifications yet" in a tone implying the user has never received any, when really they've cleared today's
- Activity feeds that conflate "no activity in this time range" with "no activity ever"

**Correct pattern**: "All caught up — no new notifications today." vs. "You don't have any projects yet. Create your first one."

**Quick-fix hint**: Will this empty state ever populate without user action? If yes, "for now" framing. If no, "create the first" framing.

---

### MC-025: Don't dead-end the user — empty states have a path forward (see UX-010)

Same rule as [UX-010](../ui-ux/state-handling.md); use and cite that one.
