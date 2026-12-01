---
description: Review code changes and test coverage for bugs, edge cases, and missing assertions
argument-hint: [file path, PR/branch, or blank for git diff]
---

Delegate this review to the `test-reviewer` subagent (pinned to `sonnet`).

Scope:
`$ARGUMENTS`

Instructions:
1. Invoke `test-reviewer` on the specified scope (or `git diff` / `git status` if blank).
2. Have it run existing tests, audit both production code and test assertions for gaps, and return severity-ranked findings (`Critical`, `High`, `Medium`, `Low`) plus concrete test cases to add.
