# Laws of UX — Timing & Perception (HEU-LUX-*)

Part of [.aivv/standards/ux-heuristics/laws-of-ux/](README.md). 3 rules covering time-budget heuristics — response latency, target-acquisition time, time-to-complete.

### HEU-LUX-doherty: Doherty Threshold

**Severity**: MAJOR
**Rationale**: About 0.1 s feels instantaneous, 1 s keeps the user's flow of thought, 10 s is the limit of attention (Nielsen). 400 ms is a popular target from lawsofux.com, not a measured threshold.
**Source**: https://www.nngroup.com/articles/response-times-3-important-limits/, https://lawsofux.com/doherty-threshold/

**The rule**: An operation that changes what is on screen marks the pressed control at once and shows its result or a loading state within 1 s. After 10 s it shows how far it is (MC-032).

**Code patterns to flag**:
- Filter inputs where each keystroke triggers a roundtrip without debounce
- Search-as-you-type with no client-side preview while server response is pending
- Page transitions that wait for the full data while the old page looks idle

**Correct pattern**: debounced server calls (300–500 ms), a skeleton or spinner for longer waits, optimistic updates for predictable mutations.

**Quick-fix hint**: measure the interaction on a slow connection. If it often takes more than 1 s, make it faster or show progress.

---

### HEU-LUX-fitts: Fitts's Law

**Severity**: MINOR
**Rationale**: The time to reach a target depends on its distance and size. Small or distant targets cost time and cause mis-clicks, most of all on phones and for people with motor impairments.
**Source**: https://lawsofux.com/fittss-law/

**The rule**: targets meet A11Y-040, primary touch controls aim for 44×44 (VD-SPACE-04), and controls sit near where the user's attention or cursor already is.

**Code patterns to flag**:
- `<button>` / `<a>` with explicit `width`/`height` below 24px in CSS (Tailwind `w-5 h-5` or smaller)
- Click targets in dense tables with `padding: 0` and small font (effective hit area ≤ font height)

**Quick-fix hint**: a user with shaky hands, a small phone, or a trackpad — can they hit this target reliably?

---

### HEU-LUX-parkinson: Parkinson's Law

**Severity**: POLISH
**Rationale**: Work expands to fill the time available. Constraints (deadlines, character limits, time-boxes) drive focus and completion.
**Source**: https://lawsofux.com/parkinsons-law/

**The rule**: where appropriate, use mild constraints (character limits with counter, suggested time-to-complete, default-finish times) to support task completion.

**Code patterns to flag**:
- Free-form text fields without character counters where the destination has a limit
- Deadline-bearing tasks shown without due-date prominence
- "Quick poll" or "5-minute survey" promises followed by 20-question forms

**Correct pattern**: constraints with visible state; honest scope expectations.

**Quick-fix hint**: helpful constraints help; arbitrary constraints just frustrate.
