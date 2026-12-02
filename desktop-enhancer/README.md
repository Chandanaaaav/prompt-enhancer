# Prompt Enhancer Desktop (Global Windows Hotkey)

Use the same **Qwen (`qwen2.5:3b`)** + **offline fallback** prompt enhancer in **every Windows app** (Antigravity IDE, VS Code, Cursor, ChatGPT Desktop, Claude Desktop, terminal editors, Slack, or any browser).

## Start

Double-click `start_enhancer.bat` (or run from PowerShell):

```powershell
.\desktop-enhancer\start_enhancer.bat
```

It automatically starts Ollama (if not already running) with `OLLAMA_ORIGINS=*` and opens the compact **Prompt Enhancer** window (you can minimize it to the taskbar).

## How to use anywhere

1. Click inside **any** AI chat box or text field (Antigravity's `Ask anything` box, Cursor, VS Code, ChatGPT/Claude Desktop, terminal, etc.).
2. Either:
   - Drag the floating **`⋮⋮ | Auto | ✨ Enhance`** pill right above the text box and click **`✨ Enhance`** (just like in Chrome—click **`Auto`** to switch `Auto / App / Image / Video / System`), **or**
   - Press **`Ctrl+Alt+E`**.
3. Your rough prompt is enhanced with Qwen and pasted right back in place (`Ctrl+Z` undoes in most apps).

## Optional: Auto-start with Windows

Press `Win + R`, type `shell:startup`, and drop a shortcut to `start_enhancer.bat` inside that folder.
