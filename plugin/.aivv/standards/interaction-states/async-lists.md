# Interaction States — Async Lists & Data Fetching

Part of [.aivv/standards/interaction-states/](README.md) (IS-013..018).

### IS-013: Async list must handle initial / loading / empty / populated / error (see UX-008, UX-010, UX-011)

Use and cite the rule for the state that is missing, in [state-handling.md](../ui-ux/state-handling.md): UX-008 (loading), UX-010 (empty), UX-011 (error).

---

### IS-014: Empty states must guide the user toward content creation (see UX-010)

Same rule as [UX-010](../ui-ux/state-handling.md); use and cite that one.

---

### IS-015: Loading states should match the shape of the loaded content

**Severity**: POLISH
**Rationale**: Skeleton loaders that approximate the final layout reduce perceived layout shift and content jump; generic spinners cause perceived jank when content snaps into place. CLS contribution affects Core Web Vitals.
**Source**: https://web.dev/articles/cls/ + Material Design skeleton patterns

**The rule**: for predictable layouts (lists, cards, tables), use skeleton loaders sized like the final content. For indeterminate operations (background sync), spinners are acceptable.

**Code patterns to flag**:
- Pages using a single centered spinner that snaps to a complex layout
- Skeleton elements with placeholder dimensions wildly different from real content
- List components with one centered spinner instead of N skeleton rows

**Correct pattern**: row-shaped skeleton loaders matching expected list-item dimensions; sized image placeholders.

**Quick-fix hint**: load the page on slow 3G. Does the layout snap or settle gracefully?

---

### IS-016: Stale data should be marked while refreshing

**Severity**: MINOR
**Rationale**: After "Refresh" or a new filter, old rows that stay on the screen look like the answer.
**Source**: https://swr.vercel.app/docs/getting-started + TanStack Query patterns

**The rule**: when the user asks for newer data and the old data stays visible, show that it is being updated: a thin bar on top, dimmed rows, "Updating…". A refetch in the background, on focus or by a timer, needs no sign.

**Code patterns to flag**:
- A refresh button, filter or sort whose request leaves the old rows as they are and shows nothing (`isFetching` never used)

**Correct pattern**: `{isFetching && <RefreshingBar />}` at top of list; subtle dimming of stale rows.

---

### IS-017: Error states must offer recovery, not dead-end (see UX-011)

Same rule as [UX-011](../ui-ux/state-handling.md); use and cite that one.

---

### IS-018: Pagination must preserve scroll position on back-nav

**Severity**: MINOR
**Rationale**: Users who navigate from list page N to a detail and back expect to land on page N at the scroll position they left — common UX expectation broken by SPAs that reset state.
**Source**: GOV.UK Design System pagination + general SPA back-nav best practice

**The rule**: after going back from a detail page, the list is at the scroll position the user left. Page and filters come from the URL (UX-022 in `ui-ux/data-performance.md`).

**Code patterns to flag**:
- List components that scroll to top on every render

**Correct pattern**: page in URL (`?page=3`); scroll restoration via history API or framework support.

**Quick-fix hint**: open page 3, click an item, hit back. Are you on page 3, scroll restored?
