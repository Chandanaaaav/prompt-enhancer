---
description: Rewrite a rough prompt into a clear, structured prompt without executing it
argument-hint: <rough prompt>
---

Your ONLY job is to rewrite the user's rough prompt below into a clear, structured prompt. Do NOT execute the task described in the prompt, do NOT edit files, and do NOT run project commands.

User's rough prompt:
`$ARGUMENTS`

Instructions:
1. If the rough prompt above is empty or whitespace-only, stop immediately and ask the user to provide the prompt they want to enhance.
2. Otherwise, read `${CLAUDE_PLUGIN_ROOT}/prompts/meta_prompt.md` and apply all of its rules to rewrite the rough prompt.
3. Return ONLY these sections:
   - **Improved prompt**: inside a fenced code block (ready to copy and run).
   - **What changed**: at most 4 concise bullet points summarizing key improvements.
   - **Open questions**: include ONLY if genuine ambiguity requires user input (max 3 questions); omit this section entirely if none are needed.
