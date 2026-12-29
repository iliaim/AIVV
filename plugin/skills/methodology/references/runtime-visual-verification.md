# How It Looks and Runs

Read this when the work changes what people see, or when only a run would show whether it is right. You read; you do not start the program.

## What Only a Run Shows

Type checks, linters and compilers check structure. For every change that is not trivial, ask what the browser, the framework or the service on the other side will do with it: the order of events, states that exclude each other, defaults that nobody wrote down, what happens when a part appears or goes away. "It compiles" answers none of this.

If your prompt names results of a run, such as a screenshot or a test report, use them as evidence of the kind `runtime`.

## What Someone Has to Look At

A change to markup, styles, images, icons, forms, states or navigation, or a new major version of a package for them, can look wrong although the code reads well. If one of the [triggers](../../../.aivv/standards/visual-verification-triggers/README.md) fits, say what to look at, where, and the ID of the trigger. For example:

> How the header behaves while scrolling and under an open dialog, on a phone and on a desktop (`src/Navbar.module.css`, VVT-001, VVT-002)

This is something you could not check, not a finding. In an answer without findings it goes into `not_checked`, otherwise into your text, where you say what you could not check. If no trigger fits, say nothing about it.

## A Subject Without a Diff

A session, a plan or a design about a user interface has to meet the same rules. Open the file for its topic in [`.aivv/standards/`](../../../.aivv/standards/README.md):

| Topic | File |
|---|---|
| Error messages | `microcopy/errors.md`, `ui-ux/forms.md` |
| Notifications | `ui-ux/feedback-confirmation.md` |
| Forms | `ui-ux/forms.md`, `accessibility/forms.md` |
| Checkout and payment | `ui-ux/checkout-payment.md` |
| Tables and pages of results | `ui-ux/tables-pagination.md` |
| Search and filters | `ui-ux/search-filter-status.md` |
