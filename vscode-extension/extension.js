const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const vscode = require("vscode");

const SETTINGS_KEY = "promptEnhancer.settings";
const SECRET_API_KEY = "promptEnhancer.apiKey";
const HISTORY_KEY = "promptEnhancer.history";
const TRAINING_KEY = "promptEnhancer.training";
const MAX_HISTORY = 20;
const SHARED_STATE_FILE = path.join(os.homedir(), ".prompt-enhancer-shared.json");

function writeSharedState(patch) {
  try {
    let current = {};
    if (fs.existsSync(SHARED_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SHARED_STATE_FILE, "utf8"));
      if (parsed && typeof parsed === "object") current = parsed;
    }
    const next = { ...current, ...patch, updatedAt: Date.now() };
    fs.writeFileSync(SHARED_STATE_FILE, JSON.stringify(next, null, 2) + "\n", "utf8");
  } catch {
    // Shared state sync is best-effort and must never break IDE commands.
  }
}

let coreModulesPromise = null;

function loadCore() {
  if (!coreModulesPromise) {
    coreModulesPromise = Promise.all([
      import(pathToFileURL(path.join(__dirname, "core", "meta_prompt.js")).href),
      import(pathToFileURL(path.join(__dirname, "core", "providers.js")).href),
      import(pathToFileURL(path.join(__dirname, "core", "enhancer_core.js")).href),
      import(pathToFileURL(path.join(__dirname, "core", "training_data.js")).href)
    ]).then(([metaPrompt, providers, enhancerCore, trainingData]) => ({
      metaPrompt,
      providers,
      enhancerCore,
      trainingData
    }));
  }
  return coreModulesPromise;
}

async function getSettings(context) {
  const { providers } = await loadCore();
  const saved = context.globalState.get(SETTINGS_KEY, {});
  const apiKey = (await context.secrets.get(SECRET_API_KEY)) || "";
  const qwenDefault = providers.PROVIDER_DEFAULTS.qwen_ollama;
  return {
    ...providers.DEFAULT_SETTINGS,
    provider: "qwen_ollama",
    baseUrl: qwenDefault.baseUrl,
    model: qwenDefault.model,
    mode: "auto",
    template: "general",
    ...saved,
    apiKey
  };
}

async function saveSettings(context, next) {
  const { providers } = await loadCore();
  const defaults = providers.PROVIDER_DEFAULTS[next.provider] || providers.PROVIDER_DEFAULTS.offline;
  const toStore = {
    provider: next.provider || "qwen_ollama",
    baseUrl: (next.baseUrl ?? defaults.baseUrl ?? "").trim(),
    model: (next.model ?? defaults.model ?? "").trim(),
    mode: next.mode || "auto",
    template: next.template || "general"
  };
  await context.globalState.update(SETTINGS_KEY, toStore);
  writeSharedState(toStore);
  if (typeof next.apiKey === "string") {
    await context.secrets.store(SECRET_API_KEY, next.apiKey.trim());
  }
  return { ...toStore, apiKey: next.apiKey ?? (await context.secrets.get(SECRET_API_KEY)) ?? "" };
}

async function appendHistory(context, entry) {
  const history = context.globalState.get(HISTORY_KEY, []);
  const next = [{ ...entry, timestamp: Date.now() }, ...history].slice(0, MAX_HISTORY);
  await context.globalState.update(HISTORY_KEY, next);
  return next;
}

async function enhanceSmart(context, rawPrompt, overrides = {}) {
  const { providers, enhancerCore, trainingData } = await loadCore();
  const settings = await getSettings(context);
  const trainingList = context.globalState.get(TRAINING_KEY, []);
  const reqMode = overrides.mode || settings.mode || "auto";
  const reqTpl = overrides.template || settings.template || "general";
  const fewShotExamples = trainingData.selectFewShotExamples(trainingList, {
    mode: reqMode === "auto" ? "user" : reqMode,
    template: reqTpl
  });
  const options = {
    mode: reqMode,
    template: reqTpl,
    fewShotExamples
  };

  try {
    const result = await providers.enhanceWithSettings(rawPrompt, settings, options);
    let history = context.globalState.get(HISTORY_KEY, []);
    if (result?.improvedPrompt) {
      history = await appendHistory(context, {
        original: String(rawPrompt || "").trim(),
        improved: result.improvedPrompt,
        mode: result.effectiveMode || options.mode,
        template: result.effectiveTemplate || options.template,
        provider: settings.provider
      });
      const ex = trainingData.createTrainingExample({
        originalPrompt: rawPrompt,
        improvedPrompt: result.improvedPrompt,
        systemPrompt: result.systemPrompt || "",
        mode: result.effectiveMode || options.mode,
        template: result.effectiveTemplate || options.template,
        provider: settings.provider,
        rating: "accepted"
      });
      await context.globalState.update(
        TRAINING_KEY,
        trainingData.upsertTrainingExample(trainingList, ex)
      );
      result.exampleId = ex.id;
    }
    return { result, history, usedFallback: false };
  } catch (err) {
    if (settings.provider !== "offline") {
      const fallback = enhancerCore.offlineEnhance(rawPrompt, options);
      return {
        result: { ...fallback, fallbackReason: err?.message || String(err) },
        history: context.globalState.get(HISTORY_KEY, []),
        usedFallback: true
      };
    }
    throw err;
  }
}

async function buildStatePayload(context) {
  const { metaPrompt, providers, trainingData } = await loadCore();
  const settings = await getSettings(context);
  const templatesByMode = {};
  Object.keys(metaPrompt.PROMPT_MODES).forEach((mode) => {
    templatesByMode[mode] = metaPrompt.getTemplatesForMode(mode);
  });
  const trainingList = context.globalState.get(TRAINING_KEY, []);
  return {
    type: "STATE",
    modes: metaPrompt.PROMPT_MODES,
    templatesByMode,
    providerDefaults: providers.PROVIDER_DEFAULTS,
    settings,
    history: context.globalState.get(HISTORY_KEY, []),
    trainingStats: trainingData.summarizeTrainingStats(trainingList)
  };
}

function buildWebviewHtml(webview, extensionUri, { isStudio = false } = {}) {
  const nonce = crypto.randomBytes(16).toString("hex");
  const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "webview.css"));
  const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "webview.js"));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Prompt Enhancer Universal</title>
  <link rel="stylesheet" href="${cssUri}" />
</head>
<body class="${isStudio ? "studio" : ""}">
  <header class="header">
    <div>
      <h1>${isStudio ? "✨ Prompt Enhancer Studio" : "✨ Prompt Enhancer"}</h1>
    </div>
    <div class="row" style="margin-top:0">
      <span id="modeBadge" class="badge">Qwen</span>
      ${isStudio ? "" : '<button id="openStudioBtn" class="btn" type="button">↗ Studio</button>'}
    </div>
  </header>

  <nav class="tabs">
    <button id="tabOptimize" class="tab active" type="button">Optimize</button>
    <button id="tabSettings" class="tab" type="button">Connect AI</button>
  </nav>

  <section id="panelOptimize">
    <div class="studio-grid">
      <div>
        <div class="card">
          <div class="grid-2">
            <div>
              <label for="modeSelect">Mode</label>
              <select id="modeSelect"></select>
            </div>
            <div>
              <label for="templateSelect">Template</label>
              <select id="templateSelect"></select>
            </div>
          </div>

          <label for="roughPrompt">Original Prompt</label>
          <textarea id="roughPrompt" rows="5" placeholder="e.g. build me an expense tracker app, cyberpunk cat in rain, or I need to do some testing..."></textarea>

          <div class="row">
            <button id="pullEditorBtn" class="btn" type="button">From Editor</button>
            <button id="analyzeBtn" class="btn" type="button">Analyze</button>
            <button id="enhanceBtn" class="btn primary" type="button">✨ Optimize</button>
          </div>
          <div id="statusMsg" class="status"></div>
        </div>

        <div id="analysisBox" class="card hidden">
          <strong>Analysis Score: <span id="analysisScore">0</span>/10</strong>
          <div id="analysisBars" class="pills"></div>
          <ul id="analysisIssues"></ul>
        </div>

        <div id="resultBox" class="card hidden">
          <label for="improvedPrompt">Optimized Prompt</label>
          <textarea id="improvedPrompt" rows="7"></textarea>
          <div class="row">
            <button id="rateGoodBtn" class="btn" type="button" disabled>👍 Good</button>
            <button id="rateBadBtn" class="btn" type="button" disabled>👎 Bad</button>
            <button id="saveEditBtn" class="btn" type="button" disabled>💾 Save Edit</button>
            <button id="iterateBtn" class="btn" type="button" disabled>↻ Refine Further</button>
            <button id="insertBtn" class="btn" type="button" disabled>Insert in Editor</button>
            <button id="copyBtn" class="btn primary" type="button" disabled>Copy</button>
          </div>
          <ul id="changesList"></ul>
        </div>
      </div>

      ${
        isStudio
          ? `<div>
        <div class="card">
          <label for="testContent">A/B Test Input / Context (optional)</label>
          <textarea id="testContent" rows="3" placeholder="Optional context to compare Original (A) vs Optimized (B) against your model..."></textarea>
          <div class="row">
            <button id="runAbBtn" class="btn primary" type="button">▶ Run A/B Test</button>
          </div>
          <div id="abStatus" class="status"></div>
          <div style="margin-top:8px">
            <strong>A: Original Output</strong>
            <pre id="outputA" class="ab-out">Run an A/B test to compare outputs...</pre>
          </div>
          <div style="margin-top:8px">
            <strong>B: Optimized Output</strong>
            <pre id="outputB" class="ab-out">Run an A/B test to compare outputs...</pre>
          </div>
        </div>

        <div class="card">
          <div class="header" style="margin-bottom:6px">
            <strong>Recent History</strong>
            <button id="clearHistoryBtn" class="btn" type="button">Clear</button>
          </div>
          <div id="historyList"></div>
        </div>

        <div class="card">
          <div class="header" style="margin-bottom:6px">
            <strong>Training Dataset &amp; Self-Learning</strong>
            <button id="clearTrainBtn" class="btn" type="button">Clear</button>
          </div>
          <div id="trainStats" class="status">0 saved examples • 0 👍 positive • 0 DPO pairs</div>
          <div class="row">
            <button id="exportSftBtn" class="btn primary" type="button">Export SFT (.jsonl)</button>
            <button id="exportDpoBtn" class="btn" type="button">Export DPO (.jsonl)</button>
          </div>
          <div id="trainStatus" class="status"></div>
        </div>
      </div>`
          : ""
      }
    </div>
  </section>

  <section id="panelSettings" class="card hidden">
    <label for="providerSelect">AI Provider</label>
    <select id="providerSelect"></select>
    <div id="remoteFields" style="margin-top:8px">
      <label for="baseUrlInput">Base URL</label>
      <input id="baseUrlInput" type="text" />
      <label for="modelInput" style="margin-top:8px">Model</label>
      <input id="modelInput" type="text" />
      <div id="apiKeyWrap" style="margin-top:8px">
        <label for="apiKeyInput">API Key (stored in VS Code SecretStorage)</label>
        <input id="apiKeyInput" type="password" placeholder="sk-..." />
      </div>
    </div>
    <div class="row">
      <button id="saveSettingsBtn" class="btn primary" type="button">Save Settings</button>
    </div>
    <div id="settingsStatus" class="status"></div>
  </section>

  <script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
}

function attachWebviewBridge(webview, context, openStudioFn) {
  webview.onDidReceiveMessage(async (msg) => {
    if (!msg || !msg.type) return;
    const { providers, trainingData } = await loadCore();

    if (msg.type === "READY") {
      const payload = await buildStatePayload(context);
      writeSharedState({
        provider: payload.settings.provider,
        baseUrl: payload.settings.baseUrl,
        model: payload.settings.model,
        mode: payload.settings.mode,
        template: payload.settings.template,
        training: context.globalState.get(TRAINING_KEY, [])
      });
      webview.postMessage(payload);
    } else if (msg.type === "OPEN_STUDIO") {
      openStudioFn();
    } else if (msg.type === "PULL_EDITOR") {
      const editor = vscode.window.activeTextEditor;
      const text = editor
        ? editor.document.getText(editor.selection.isEmpty ? undefined : editor.selection)
        : "";
      webview.postMessage({ type: "PULLED_EDITOR", text });
    } else if (msg.type === "UPDATE_MODE_TEMPLATE") {
      const current = await getSettings(context);
      await saveSettings(context, {
        ...current,
        mode: msg.mode,
        template: msg.template
      });
    } else if (msg.type === "SAVE_SETTINGS") {
      const current = await getSettings(context);
      const saved = await saveSettings(context, { ...current, ...msg.settings });
      webview.postMessage({ type: "SETTINGS_SAVED", settings: saved });
    } else if (msg.type === "ANALYZE") {
      try {
        const settings = await getSettings(context);
        const result = await providers.analyzeWithSettings(msg.prompt || "", settings, {
          mode: msg.mode,
          template: msg.template
        });
        webview.postMessage({ type: "ANALYZE_RESULT", ok: true, result });
      } catch (err) {
        webview.postMessage({ type: "ANALYZE_RESULT", ok: false, error: err.message });
      }
    } else if (msg.type === "ENHANCE") {
      try {
        const { result, history } = await enhanceSmart(context, msg.prompt || "", {
          mode: msg.mode,
          template: msg.template
        });
        const trainingStats = trainingData.summarizeTrainingStats(
          context.globalState.get(TRAINING_KEY, [])
        );
        webview.postMessage({
          type: "ENHANCE_RESULT",
          ok: true,
          result,
          history,
          trainingStats
        });
      } catch (err) {
        webview.postMessage({ type: "ENHANCE_RESULT", ok: false, error: err.message });
      }
    } else if (msg.type === "ITERATE") {
      try {
        const settings = await getSettings(context);
        const result = await providers.iterateWithSettings(
          msg.prompt || "",
          msg.feedback || "",
          settings,
          { mode: msg.mode, template: msg.template }
        );
        const history = result?.improvedPrompt
          ? await appendHistory(context, {
              original: String(msg.prompt || "").trim(),
              improved: result.improvedPrompt,
              mode: msg.mode,
              template: msg.template,
              provider: settings.provider
            })
          : context.globalState.get(HISTORY_KEY, []);
        webview.postMessage({ type: "ENHANCE_RESULT", ok: true, result, history });
      } catch (err) {
        webview.postMessage({ type: "ENHANCE_RESULT", ok: false, error: err.message });
      }
    } else if (msg.type === "AB_TEST") {
      try {
        const settings = await getSettings(context);
        const [originalOut, improvedOut] = await Promise.all([
          providers.runPromptWithSettings(
            { promptText: msg.originalPrompt, mode: msg.mode, testContent: msg.testContent || "" },
            settings
          ),
          providers.runPromptWithSettings(
            { promptText: msg.improvedPrompt, mode: msg.mode, testContent: msg.testContent || "" },
            settings
          )
        ]);
        webview.postMessage({
          type: "AB_RESULT",
          ok: true,
          result: { originalOut, improvedOut }
        });
      } catch (err) {
        webview.postMessage({ type: "AB_RESULT", ok: false, error: err.message });
      }
    } else if (msg.type === "COPY") {
      await vscode.env.clipboard.writeText(msg.text || "");
      webview.postMessage({ type: "STATUS_NOTE", text: "Copied to clipboard!" });
    } else if (msg.type === "INSERT_EDITOR") {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        webview.postMessage({
          type: "STATUS_NOTE",
          text: "No active editor focused.",
          isError: true
        });
        return;
      }
      const range = editor.selection.isEmpty
        ? new vscode.Range(
            editor.document.positionAt(0),
            editor.document.positionAt(editor.document.getText().length)
          )
        : editor.selection;
      await editor.edit((eb) => eb.replace(range, msg.text || ""));
      webview.postMessage({ type: "STATUS_NOTE", text: "Inserted into active editor!" });
    } else if (msg.type === "CLEAR_HISTORY") {
      await context.globalState.update(HISTORY_KEY, []);
      webview.postMessage({ type: "HISTORY_UPDATED", history: [] });
    } else if (msg.type === "RATE_TRAINING") {
      const list = context.globalState.get(TRAINING_KEY, []);
      const existing = list.find((item) => item.id === msg.exampleId);
      let updated = list;
      if (existing) {
        const nextRating =
          msg.finalPrompt &&
          msg.finalPrompt.trim() &&
          msg.finalPrompt.trim() !== existing.improvedPrompt
            ? "edited"
            : msg.rating || existing.rating;
        updated = trainingData.upsertTrainingExample(list, {
          ...existing,
          rating: nextRating,
          finalPrompt: (msg.finalPrompt || existing.finalPrompt || existing.improvedPrompt).trim()
        });
        await context.globalState.update(TRAINING_KEY, updated);
        writeSharedState({ training: updated });
      }
      webview.postMessage({
        type: "TRAINING_UPDATED",
        trainingStats: trainingData.summarizeTrainingStats(updated),
        note: "Saved feedback for self-learning & training!"
      });
    } else if (msg.type === "CLEAR_TRAINING") {
      await context.globalState.update(TRAINING_KEY, []);
      writeSharedState({ training: [] });
      webview.postMessage({
        type: "TRAINING_UPDATED",
        trainingStats: trainingData.summarizeTrainingStats([]),
        note: "Cleared training data."
      });
    } else if (msg.type === "EXPORT_TRAINING") {
      const list = context.globalState.get(TRAINING_KEY, []);
      const format = msg.format === "dpo" ? "dpo" : "sft";
      const content = format === "dpo" ? trainingData.toDpoJsonl(list) : trainingData.toSftJsonl(list);
      if (!content) {
        webview.postMessage({
          type: "TRAINING_UPDATED",
          trainingStats: trainingData.summarizeTrainingStats(list),
          note:
            format === "dpo"
              ? "No edited DPO pairs yet (edit output and click 💾 Save Edit)."
              : "No approved training examples yet."
        });
        return;
      }
      const uri = await vscode.window.showSaveDialog({
        defaultUri: vscode.Uri.file(`prompt-enhancer-${format}.jsonl`),
        filters: { JSONL: ["jsonl"] }
      });
      if (uri) {
        await vscode.workspace.fs.writeFile(uri, Buffer.from(content, "utf8"));
        webview.postMessage({
          type: "TRAINING_UPDATED",
          trainingStats: trainingData.summarizeTrainingStats(list),
          note: `Exported ${uri.fsPath}`
        });
      }
    }
  });
}

function activate(context) {
  let studioPanel = null;

  const openStudio = () => {
    if (studioPanel) {
      studioPanel.reveal(vscode.ViewColumn.Beside);
      return;
    }
    studioPanel = vscode.window.createWebviewPanel(
      "promptEnhancer.studio",
      "Prompt Enhancer Studio",
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [context.extensionUri]
      }
    );
    studioPanel.webview.html = buildWebviewHtml(studioPanel.webview, context.extensionUri, {
      isStudio: true
    });
    attachWebviewBridge(studioPanel.webview, context, openStudio);
    studioPanel.onDidDispose(() => {
      studioPanel = null;
    });
  };

  const sidebarProvider = {
    resolveWebviewView(webviewView) {
      webviewView.webview.options = {
        enableScripts: true,
        localResourceRoots: [context.extensionUri]
      };
      webviewView.webview.html = buildWebviewHtml(webviewView.webview, context.extensionUri, {
        isStudio: false
      });
      attachWebviewBridge(webviewView.webview, context, openStudio);
    }
  };

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider("promptEnhancer.sidebarView", sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("promptEnhancer.openStudio", openStudio),

    vscode.commands.registerCommand("promptEnhancer.enhanceEditor", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showInformationMessage("Open a file or select text to enhance.");
        return;
      }
      const targetRange = editor.selection.isEmpty
        ? new vscode.Range(
            editor.document.positionAt(0),
            editor.document.positionAt(editor.document.getText().length)
          )
        : editor.selection;
      const rawText = editor.document.getText(targetRange).trim();
      if (!rawText) {
        vscode.window.showWarningMessage("No prompt text found in selection or file.");
        return;
      }

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Prompt Enhancer: Optimizing prompt...",
          cancellable: false
        },
        async () => {
          const { result, usedFallback } = await enhanceSmart(context, rawText);
          if (result?.improvedPrompt) {
            await editor.edit((eb) => eb.replace(targetRange, result.improvedPrompt));
            vscode.window.showInformationMessage(
              usedFallback
                ? "Prompt enhanced using offline fallback (start Ollama for Qwen)."
                : "Prompt enhanced!"
            );
          }
        }
      );
    }),

    vscode.commands.registerCommand("promptEnhancer.enhanceClipboard", async () => {
      const rawText = (await vscode.env.clipboard.readText()).trim();
      if (!rawText) {
        vscode.window.showWarningMessage("Clipboard is empty. Copy your rough prompt first.");
        return;
      }
      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "Prompt Enhancer: Optimizing clipboard...",
          cancellable: false
        },
        async () => {
          const { result, usedFallback } = await enhanceSmart(context, rawText);
          if (result?.improvedPrompt) {
            await vscode.env.clipboard.writeText(result.improvedPrompt);
            vscode.window.showInformationMessage(
              usedFallback
                ? "Enhanced prompt copied (offline fallback — start Ollama for Qwen)."
                : "Enhanced prompt copied to clipboard! Paste with Ctrl+V."
            );
          }
        }
      );
    })
  );

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.text = "$(sparkle) Prompt Enhancer";
  statusBar.tooltip = "Open Prompt Enhancer Studio (Ctrl+Alt+E in editor, Ctrl+Alt+Shift+E on clipboard)";
  statusBar.command = "promptEnhancer.openStudio";
  statusBar.show();
  context.subscriptions.push(statusBar);

  if (vscode.chat && typeof vscode.chat.createChatParticipant === "function") {
    const participant = vscode.chat.createChatParticipant(
      "prompt-enhancer.enhancer",
      async (request, _chatContext, stream) => {
        const promptText = (request.prompt || "").trim();
        if (!promptText) {
          stream.markdown("Type a rough prompt after `@enhancer`, e.g. `@enhancer build me an expense tracker app`.");
          return;
        }
        stream.progress("Optimizing prompt with Prompt Enhancer...");
        const { result, usedFallback } = await enhanceSmart(context, promptText);
        stream.markdown(
          `${result.improvedPrompt}\n\n${
            usedFallback
              ? "_Enhanced via offline fallback (start Ollama for Qwen)._"
              : "_Optimized with your connected AI model._"
          }`
        );
      }
    );
    context.subscriptions.push(participant);
  }
}

function deactivate() {}

module.exports = { activate, deactivate };
