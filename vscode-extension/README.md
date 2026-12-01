# Prompt Enhancer Universal (VS Code Extension)

Optimize rough prompts for **Apps**, **Text**, **System Prompts**, **Images**, and **Videos** directly inside **VS Code** using your local **Qwen (`qwen2.5:3b`)** via Ollama (`$0`), any Cloud API, or built-in offline mode.

## Features

- **Sidebar Panel (`✨` icon in Activity Bar):** Pick Mode (`Auto`, `User`, `System`, `Image`, `Video`) & Template (`App & Software Builder`, `General Optimization with Output Format`, `Text-to-Image`, `Cinematic Single Shot`, etc.), pull text from the active editor, analyze, optimize, refine further, or insert back.
- **Studio Tab (`↗ Studio` or Status Bar `✨ Prompt Enhancer`):** Full workspace with **Original vs Optimized**, **Refine Further**, **A/B Test Arena**, and **History**.
- **Keyboard Shortcuts:**
  - `Ctrl+Alt+E` (editor focused): Enhance selected text (or whole file) in place.
  - `Ctrl+Alt+Shift+E` (anywhere in VS Code, including Chat/Terminal): Enhance the clipboard prompt and copy the result back.
- **Chat Participant (`@enhancer`):** In VS Code Chat, type `@enhancer build me an expense tracker app` to get an optimized prompt right in chat.
- **Right-click Menu:** Select text in any editor → **Prompt Enhancer: Enhance Selection or Active File**.

## Install locally into VS Code

Copy or link this folder to `%USERPROFILE%\.vscode\extensions\chandana.prompt-enhancer-universal-0.1.0` and reload VS Code (`Ctrl+Shift+P` → **Developer: Reload Window**).
