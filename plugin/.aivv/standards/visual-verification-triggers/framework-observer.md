# Framework Boundaries and Observers (VVT-*)

How to use these rules and how to look: [README.md](README.md).

### VVT-043: React Suspense boundary additions / changes (explicit + implicit)

**When**: `<Suspense>`, `React.lazy`, a lazy import (`next/dynamic`, `defineAsyncComponent` in Vue, `lazy` in Solid), `loading.tsx`, `error.tsx` or `'use client'` is new, changed or moved.

**Look at**:
- On a slow network, only the part that waits shows its `fallback`. The nearest `<Suspense>` above decides, and what was visible there disappears again
- The `fallback` is as large as the content (layout shift), and there are not several of them one after the other
- When the content comes fast, the `fallback` does not flash
- A part that the server sends later (SSR, streaming) does not jump or change when the page becomes usable (hydration)
- A screen reader says that something loads

**Source**: https://react.dev/reference/react/Suspense

### VVT-044: Shadow DOM encapsulation (imperative `attachShadow` + Declarative Shadow DOM) + Custom Element lifecycle

**When**: `attachShadow`, `<template shadowrootmode>`, Lit, Stencil with `shadow: true`, `::part`, `::slotted`, `<slot>`, `formAssociated` or `attachInternals` is new or changed. A web component without a shadow root (`customElements.define` alone) does not count.

**Look at**:
- Inside it, colors, fonts and spacing fit the page. CSS variables and inherited styles get in, classes and other rules of the page do not
- What the page puts into its slots is styled too
- A form sends and checks its value: a field in a shadow root does not count by itself
- A click or key inside it still does what the page wants. Outside, `event.target` is the whole component
- A screen reader says name, role and state
- It works when the framework removes it and puts it in again, and a version from the server does not show twice

**Source**: https://developer.mozilla.org/en-US/docs/Web/Web_Components

### VVT-045: `IntersectionObserver`-driven UI changes

**When**: `IntersectionObserver`, `react-intersection-observer` or `useIntersectionObserver` is new or changed, for example for lazy loading, an infinite scroll or a part that fades in.

**Look at**:
- It starts at the right place while scrolling, also in a nested scroll container. In `rootMargin`, `0px 0px -100px 0px` means 100 px later when scrolling down
- Fast scrolling loads nothing twice and leaves nothing out
- It also works after leaving the page and coming back
- Content is visible when one gets to it by a link to its place or by "Back", without scrolling

**Source**: https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver

### VVT-046: `ResizeObserver`-driven UI changes

**When**: `ResizeObserver`, `react-use-measure` or `useResizeObserver` is new or changed.

**Look at**:
- While one drags the window or the part wider and narrower, nothing flickers and nothing grows without end
- The console does not say "ResizeObserver loop completed with undelivered notifications"
- After the part is closed, no error appears in the console
- A chart or other SVG has the right size: for SVG shapes the observer reports their bounding box

**Source**: https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver
