---
description: Enable, disable, or check status of Prompt Enhancer hooks, Token Optimizer, and Model Modulator
argument-hint: <status | on | off | tokens on | tokens off | route on | route off>
---

Run the config toggle helper for `${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py`:

Requested action:
`$ARGUMENTS`

Map the argument to one of these flags and run it via Bash:
- `status` (or empty) → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --status`
- `on` → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --enable`
- `off` → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --disable`
- `tokens off` → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --tokens-off`
- `tokens on` → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --tokens-on`
- `route on` → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --route-on`
- `route off` → `python "${CLAUDE_PLUGIN_ROOT}/hooks/improve_prompt.py" --route-off`

Report the resulting JSON config clearly in one short line.
