# Prompt Enhancer Universal (Chrome / Edge Extension)

Enhance rough prompts into clear, structured ones directly inside **ChatGPT**, **Claude.ai**, **Gemini**, **Perplexity**, **DeepSeek**, **Copilot**, or **any web text box** — plus a popup enhancer you can copy into any desktop app.

## Install in Chrome or Edge (3 steps)

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Turn on **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select this `browser-extension` folder.

## Using Qwen for real AI rewriting & spelling fixes

By default, the extension starts in **Built-in Offline** mode (simple typo & structure fallback without an LLM). For true AI rewriting (fixing spelling like `rsme` → `resume` and tailoring the prompt naturally), connect **Qwen** in the extension popup → **Connect AI**:

### Option A: Qwen via Cloud API (fastest setup, works right away)
1. Pick **Qwen — OpenRouter**, **Qwen — Groq**, or **Qwen — Alibaba DashScope** in **Connect AI**.
2. Paste your API key and click **Save Settings**.

### Option B: Qwen locally via Ollama (free, private, no API key)
1. Install Ollama and pull Qwen:
   ```powershell
   winget install Ollama.Ollama
   ollama pull qwen2.5:3b
   ```
2. Allow browser extensions to call local Ollama (required so Chrome gets `200` instead of `403`):
   ```powershell
   setx OLLAMA_ORIGINS "*"
   ```
   Restart Ollama after setting `OLLAMA_ORIGINS`.
3. In the extension popup → **Connect AI**, choose **Qwen — Local Ollama** and click **Save Settings**.

## Features

- **In-page ✨ Enhance button & `Alt+E`:** Works inside ChatGPT, Claude.ai, Gemini, Perplexity, DeepSeek, Copilot, or any web input box, with one-click **Undo**.
- **Prompt Modes & Templates:** Switch between **User Prompt** / **System Prompt** and templates (*General*, *Coding*, *Writing / Resume*, *Analytical*, *Concise*).
- **Analyze & Score:** Score prompts on clarity, specificity, context, structure, and spelling before optimizing.
- **Full Prompt Studio (`↗ Studio`):** Opens a full-page workspace with **Original vs. Optimized**, **A/B Test Arena** (compare both prompts side-by-side against your connected model), and **Prompt History**.

## How to use

- **Inside any AI web chat:** Click inside the prompt box, then click the floating **✨ Enhance** button above the box (or press `Alt+E`, or right-click → **Enhance prompt with Prompt Enhancer**). An **Undo** button appears in the bottom-right toast.
- **For desktop apps:** Click the extension icon in your browser toolbar, paste your rough prompt, click **✨ Enhance Prompt**, and click **Copy**.

## Tests

```bash
node --test tests/enhancer.test.mjs
```
