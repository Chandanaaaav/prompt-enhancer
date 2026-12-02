# Prompt Enhancer Universal

Turn rough prompts into clear, structured prompts across **every AI tool**—completely free (`$0`) with local **Qwen via Ollama**, any Cloud API key, or built-in offline mode.

## Included Tools

| Tool | Folder | What it does |
|---|---|---|
| **Chrome / Edge Extension** | [`browser-extension/`](./browser-extension) | Floating `Auto \| ✨ Enhance` pill + `Alt+E` in ChatGPT, Claude, Gemini, Midjourney, Sora, Runway, or any web box + Studio & A/B testing |
| **VS Code / Antigravity Extension** | [`vscode-extension/`](./vscode-extension) | Sidebar panel, Studio tab, `Ctrl+Alt+E` in editors, `Ctrl+Alt+Shift+E` on clipboard, and `@enhancer` Chat participant |
| **Claude Code Plugin** | [`prompt-enhancer/`](./prompt-enhancer) | `/enhance`, `/token-optimize`, `/optimize-code`, `/test-review`, `/modulate`, plus `#improve` / `#tokens` / `#optimize` / `#review` / `#route` hooks |
| **Windows Global Hotkey** | [`desktop-enhancer/`](./desktop-enhancer) | System-wide `Ctrl+Alt+E` enhancer for any desktop app (Cursor, Antigravity, ChatGPT/Claude Desktop, terminals, Notepad) |
| **Training & Self-Learning** | [`training/`](./training) | `👍` / `👎` / edited-output dataset capture, automatic local few-shot learning, SFT/DPO `.jsonl` export, and Qwen LoRA fine-tuning |

---

## Install (For Users)

### 1. Chrome / Edge Extension
1. Download or clone this repo (or unzip `prompt-enhancer-chrome-extension.zip`).
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
3. Turn on **Developer mode** → click **Load unpacked** → select `browser-extension/`.
4. Click the extension icon → **Connect AI** to pick:
   - **Built-in Offline** (works immediately, zero setup),
   - **Qwen — Local Ollama (`$0`)**: install [Ollama](https://ollama.com), run `ollama pull qwen2.5:3b`, set `OLLAMA_ORIGINS=*`, and restart Ollama, or
   - **Cloud API**: paste your own OpenRouter / Groq / Gemini / OpenAI / Anthropic key.

### 2. VS Code / Antigravity IDE Extension
- Install the packaged `.vsix`:
  ```bash
  code --install-extension vscode-extension/prompt-enhancer-universal-0.1.0.vsix
  antigravity-ide --install-extension vscode-extension/prompt-enhancer-universal-0.1.0.vsix
  ```
  *(Or in VS Code / Antigravity IDE: **Extensions → `⋯` → Install from VSIX...**)*

### 3. Claude Code Plugin
```text
/plugin marketplace add <owner>/<repo>
/plugin install prompt-enhancer@prompt-enhancer-marketplace
```
Or try locally:
```bash
claude --plugin-dir ./prompt-enhancer
```

### 4. Windows Desktop Hotkey (`Ctrl+Alt+E`)
Double-click `desktop-enhancer/start_enhancer.bat` (requires Python 3 and Node.js).

---

## Tests

```bash
node --test browser-extension/tests/enhancer.test.mjs
node --test vscode-extension/tests/extension.test.mjs
python -m unittest discover -s prompt-enhancer/tests
```
