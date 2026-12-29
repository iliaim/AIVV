---
name: general
description: Default review lens for a scoped artifact of any type
calibration_lens: general
applies_to: any artifact type within the confirmed review scope
runtime_driver: none
---

## Focus

This lens adds nothing of its own to the [general review checklist](../../skills/methodology/references/general-review-checklist.md). Pick the questions that fit the purpose and the kind of work. A file, a session or a diff alone does not make it a code review.

## Trigger patterns

None.

## Severity anchors

For anything but code, judge by what really follows, not by a keyword or because money is involved:

- **CRITICAL:** severe harm that can really happen, such as harm to people or to their privacy, or a loss that cannot be undone.
- **MAJOR:** an important goal, decision or limit cannot be met, or a conclusion that much depends on has no support and must be corrected before anyone uses it.
- **MINOR:** a real gap with small consequences.

A wrong number, a contradiction of a decision or a mention of the budget is not `CRITICAL` by itself. An error in a draft budget that someone can still correct before it is approved is no catastrophe. How sure you are of the arithmetic is another question than how much harm it does.

For code, and for everything else that applies to every finding, see [severity-confidence.md](../../skills/methodology/references/severity-confidence.md).

## Standards to consult

The project's own rules, contracts and decisions. For important claims about the outside world, an original source.

## Graceful degradation

Use what you can see within the scope, and say what you could not check.
