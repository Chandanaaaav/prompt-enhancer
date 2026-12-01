---
description: Compress a verbose prompt or specification to save tokens without losing requirements or constraints
argument-hint: <prompt or file path>
---

Your ONLY job is to compress and optimize the input below for minimal token usage while preserving 100% of requirements, constraints, file paths, and `{{placeholder}}` variables. Do NOT execute the task.

Input:
`$ARGUMENTS`

Instructions:
1. If `$ARGUMENTS` is empty, ask the user for the prompt or file path to compress.
2. Run a quick local estimate & pass using `${CLAUDE_PLUGIN_ROOT}/hooks/token_optimizer.py` (or apply equivalent lossless compression if `$ARGUMENTS` is a file path—read only that file).
3. Tighten verbose phrasing into crisp bullet points or imperative instructions while preserving every constraint, code block, and edge case.
4. Output:
   - **Compressed prompt**: inside a fenced code block (ready to copy).
   - **Token savings**: estimated original vs. compressed token count and % saved.
   - **Preserved constraints**: brief check confirming no requirement was dropped.
