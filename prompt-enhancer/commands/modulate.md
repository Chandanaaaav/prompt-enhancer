---
description: Automatically route your task to the optimal Claude model tier (Haiku, Sonnet, or Opus) via pinned subagents
argument-hint: <task description>
---

Use the Model Modulator (`${CLAUDE_PLUGIN_ROOT}/hooks/model_modulator.py`) logic to route the task below to the best-fit model tier and execute it via the corresponding plugin subagent:

Task:
`$ARGUMENTS`

Routing rules:
- **Simple / fast (`fast-haiku`, `model: haiku`):** typos, formatting, quick searches, summaries, translations, simple edits.
- **Coding / testing (`code-sonnet`, `code-optimizer`, `test-reviewer`, `model: sonnet`):** features, bug fixes, unit/integration tests, code optimization, test & code review.
- **Deep architecture / complex debugging (`architect-opus`, `model: opus`):** multi-file system design, race conditions, security audits, hard root-cause analysis.

Instructions:
1. If `$ARGUMENTS` is empty, ask the user for the task to route.
2. State the selected tier (`haiku` / `sonnet` / `opus`) and one-line reason, then immediately invoke the matching subagent (`fast-haiku`, `code-sonnet`, `code-optimizer`, `test-reviewer`, or `architect-opus`) to complete the task.
3. Also note: if the user wants the main conversation itself switched permanently, they can run `/model haiku|sonnet|opus`.
