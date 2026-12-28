# UI/UX — Progressive Enhancement

Part of [.aivv/standards/ui-ux/](README.md) (UX-027..029).

### UX-027: Forms target a real `action` / server handler, not only JS

**Severity**: MAJOR
**Rationale**: JS-only form submission breaks on script errors, network blips, or users with JS disabled (corporate firewalls, mobile data savers). Progressive enhancement preserves function.
**Source**: https://developer.mozilla.org/en-US/docs/Learn_web_development/Extensions/Forms/Sending_and_retrieving_form_data

**The rule**: Server-rendered / non-SPA apps ship a working `<form action method>` that POSTs to a real handler; JS enhances it (client validation, inline loading) but doesn't replace it.

**Code patterns to flag**:
- `<form onSubmit={e => { e.preventDefault(); ... }}>` with no `action` attribute in a server-rendered page
- `<button type="button">` inside a form where the intent is "submit"
- Server actions / form endpoints that only accept JSON/XHR, not standard form-encoded POST

**Correct pattern**:
```jsx
<form action="/api/contact" method="post" onSubmit={enhance}>
  …
  <button type="submit">Send message</button>
</form>
```

**Quick-fix hint**: Add `action` + `method`; enhance with JS, don't replace.

---

### UX-028: Error wording: plain, short and without blame

**Severity**: POLISH
**Rationale**: Any wording works that says what happened and what to do next without blaming the reader.
**Source**: https://design-system.service.gov.uk/components/error-message/, https://www.nngroup.com/articles/error-message-guidelines/
**See also**: UX-005 (`forms.md`, what the message must contain)

**The rule**: "We couldn't save your changes. Try again." and "Your changes didn't save. Try again." are both fine; do not report an opening such as "Could not" or "Failed to". Leave out "please": GOV.UK says it implies a choice. Do not blame the user. Do not write in capitals.

**Code patterns to flag**:
- "Please try again", "Please check"
- "You forgot to…", "You did it wrong"
- Error text in all capitals

**Quick-fix hint**: Read the message as someone who is already annoyed.

---

### UX-029: Retry failed reads; retry a write only when repeating it is safe

**Severity**: MAJOR
**Rationale**: A failed read can be repeated without harm, and a second attempt often succeeds before the user notices. A failed write may still have reached the server: sending it again can create a second order or payment.
**Source**: https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2 ("A client SHOULD NOT automatically retry a request with a non-idempotent method unless it has some means to know that the request semantics are actually idempotent, regardless of the method, or some means to detect that the original request was never applied."); https://tanstack.com/query/latest/docs/framework/react/guides/mutations ("By default, TanStack Query will not retry a mutation on error")

**The rule**: Retry reads (GET, HEAD) once or twice with exponential backoff and jitter when the failure is transient: a network error, a timeout, 408, 429 or 5xx. Honor `Retry-After`. Do not retry a write automatically unless repeating it is known to be safe: the endpoint is idempotent, or every attempt carries the same idempotency key. Otherwise keep the user's input, say that the result is unknown, and let the user check or retry. An `AbortError` from a deliberate cancel is not a failure: do not retry it or show it.

**Code patterns to flag**:
- An automatic retry around a POST, a PATCH or a payment call with no idempotency key
- A read that shows an error on the first transient failure
- `retry: false` for all queries with no reason given
- `AbortError` handled as a failure

**Correct pattern**:
```typescript
// Reads: retry transient errors only
retry: (failureCount, error) => failureCount < 2 && isTransientError(error)

// Writes: one key per order, reused by every attempt and by the user's own "Try again"
const [orderKey] = useState(() => crypto.randomUUID());
const placeOrder = useMutation({
  mutationFn: (order) =>
    api.post("/orders", order, { headers: { "Idempotency-Key": orderKey } }),
  retry: (failureCount, error) => failureCount < 2 && isTransientError(error),
});
```
The server must store the key and return the first result when it sees the key again. Do not create the key in the click handler. The next order needs a new key.

**Quick-fix hint**: Retry reads. For a write, add an idempotency key first or do not retry.
