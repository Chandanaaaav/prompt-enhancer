# prompt-enhancer

An all-in-one Claude Code plugin for **Prompt Optimization**, **Token Optimization**, **Code Optimization**, **Test & Code Review**, and **Automatic Model Modulation** (`haiku` / `sonnet` / `opus` subagent routing).

## Install

### Option A: Local (for trying or developing)
```bash
claude --plugin-dir ./prompt-enhancer
```

### Option B: Marketplace (local path or Git repo)
1. Add the marketplace in Claude Code:
   ```text
   /plugin marketplace add ./prompt-enhancer
   ```
   *(Or replace `./prompt-enhancer` with `owner/repo` on GitHub so anyone can install it.)*
2. Install the plugin:
   ```text
   /plugin install prompt-enhancer@prompt-enhancer-marketplace
   ```
3. Restart or reload plugins in Claude Code if prompted.

## Slash Commands & Inline Tags

| Capability | Slash Command | Inline Hook Tag | Model Tier |
|---|---|---|---|
| **Prompt Optimization** | `/enhance <prompt>` | `#improve` | Main session |
| **Token Optimizer** | `/token-optimize <prompt or file>` | `#tokens` | Local compression + main session |
| **Code Optimizer** | `/optimize-code <file or goal>` | `#optimize` | `code-optimizer` (`sonnet`) |
| **Test & Code Review** | `/test-review [scope]` | `#review` | `test-reviewer` (`sonnet`) |
| **Model Modulator** | `/modulate <task>` | `#route` | Auto-picks `haiku` / `sonnet` / `opus` |

## Automatic Mode & Auto Model Routing

Set environment variables before launching `claude`:
- `PROMPT_ENHANCER_MODE=always`: auto-enhances every prompt >= 5 words (skipping `/...` slash commands and short acknowledgements like `ok`, `thanks`).
- `PROMPT_ENHANCER_AUTO_ROUTE=1`: automatically recommends and delegates tasks to `fast-haiku` (`haiku`), `code-sonnet` (`sonnet`), or `architect-opus` (`opus`) based on what you are solving.

```powershell
$env:PROMPT_ENHANCER_MODE = "always"
$env:PROMPT_ENHANCER_AUTO_ROUTE = "1"
claude --plugin-dir ./prompt-enhancer
```

## Note on Automatic Model Switching in Claude Code

Claude Code `UserPromptSubmit` hooks cannot directly mutate the main conversation's `/model` setting mid-turn. Instead, this plugin achieves **automatic per-task model switching** by routing tasks to model-pinned plugin subagents (`agents/fast-haiku.md`, `agents/code-sonnet.md`, `agents/code-optimizer.md`, `agents/test-reviewer.md`, `agents/architect-opus.md`), while letting you keep `/model` for the main thread if desired.

## Testing

```bash
python -m unittest discover tests
```
