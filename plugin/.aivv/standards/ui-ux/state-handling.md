# UI/UX — State Handling

Part of [.aivv/standards/ui-ux/](README.md) (UX-008..011).

### UX-008: Async views must render a distinct loading state

**Severity**: MAJOR
**Rationale**: A blank screen while data loads looks broken; users reload or leave.
**Source**: https://www.nngroup.com/articles/progress-indicators/

**The rule**: A component whose data can take longer than a second branches on `isLoading` and renders a skeleton, spinner, or progress bar — never the same UI as "empty results".

**Code patterns to flag**:
- `return data ? <List /> : null` with no loading branch
- A component that renders `data.map(...)` without a guard for `data === undefined`
- Loading state re-using the empty-state component (ambiguous to user)

Do not flag a component whose data cannot be missing when it renders: under a `<Suspense>` boundary, from a route loader, in a server component, or a static array. The same goes for data that is there at once, such as from the browser's own storage: a spinner would only flash.

**Correct pattern**:
```jsx
if (isLoading) return <Skeleton rows={5} />;
if (error) return <ErrorState onRetry={refetch} />;
if (!data.length) return <EmptyState ctaHref="/new" />;
return <List items={data} />;
```

**Quick-fix hint**: Use explicit `isLoading` / `error` / `isEmpty` branches; distinct UI per state.

---

### UX-009: Skeletons for full-page loads under 10s; spinners for 2-10s actions; progress bars for >10s

**Severity**: MINOR
**Rationale**: The wrong indicator misleads users about progress and perceived duration.
**Source**: https://www.nngroup.com/articles/skeleton-screens/

**The rule**: Skeletons preview layout on initial loads; spinners signal activity on short ops; progress bars show measurable progress on long ops.

**Code patterns to flag**:
- A spinner used for a determinate multi-second file upload (should be progress bar)
- A skeleton used for a non-layout operation (e.g., "deleting…")
- A spinner shown for >10s with no percentage/progress info

**Correct pattern**: Match the indicator to the operation type and known duration.

**Quick-fix hint**: If you have a byte count or step index, use a `<progress>` element.

---

### UX-010: Empty states must say what belongs here and offer the next step

**Severity**: MINOR; MAJOR on the first screen of a new user when nothing on it shows how to begin
**Rationale**: New users see every list empty at first. If nothing says what to do, some leave.
**Source**: https://www.nngroup.com/articles/empty-state-interface-design/

**The rule**: An empty view says what will appear here and offers the next step: create the first item, invite teammates, read the help page. If the user can do nothing yet, say what will fill it ("New messages appear here"). For a search or filter with no matches, cite MC-023 (`microcopy/empty-states.md`). A block that nobody misses, such as "Related articles", may stay away when it is empty.

**Code patterns to flag**:
- `{items.length === 0 && <p>No items</p>}`, or `return null` for a list that the user came to see
- Empty state with only an illustration
- Text with no button or link where the user could act

**Correct pattern**:
```jsx
<EmptyState
  title="No projects yet"
  description="Create your first project to get started."
  action={<Button onClick={openCreate}>New project</Button>}
/>
```

**Quick-fix hint**: Ask what a new user should do on this screen, and put that action here.

---

### UX-011: Error states must offer a recovery path

**Severity**: MAJOR
**Rationale**: An error with no retry/back/contact action leaves the user stuck; they refresh blindly or bail.
**Source**: https://www.nngroup.com/articles/error-message-guidelines/

**The rule**: Error UI exposes at least one actionable affordance: retry, back, reload, contact support, or navigation home.

**Code patterns to flag**:
- `if (error) return <p>Something went wrong</p>;`
- Error boundaries, or 404 and 500 pages, that render only a message
- A toast-only error for a failed critical action with no inline retry

**Correct pattern**:
```jsx
<ErrorState
  title="Couldn't load projects"
  onRetry={refetch}
  supportHref="/help" />
```

**Quick-fix hint**: Expose `onRetry` or a visible link to unblock the user.
