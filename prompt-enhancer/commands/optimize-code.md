---
description: Optimize code for performance, readability, and edge cases using the Sonnet code-optimizer agent
argument-hint: <file path or function/goal>
---

Delegate this task to the `code-optimizer` subagent (pinned to `sonnet`).

Target / Goal:
`$ARGUMENTS`

Instructions:
1. If `$ARGUMENTS` is empty, ask which file, function, or module to optimize.
2. Invoke `code-optimizer` with the exact target and ask it to:
   - Baseline-check tests first,
   - Identify concrete bottlenecks or duplicated logic,
   - Apply clean, behavior-preserving optimizations,
   - Re-run tests and report verified results.
