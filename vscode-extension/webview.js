(() => {
  const vscode = acquireVsCodeApi();
  const state = {
    modes: {},
    templatesByMode: {},
    providerDefaults: {},
    settings: {},
    isStudio: document.body.classList.contains("studio")
  };

  const els = {
    modeBadge: document.getElementById("modeBadge"),
    openStudioBtn: document.getElementById("openStudioBtn"),
    tabOptimize: document.getElementById("tabOptimize"),
    tabSettings: document.getElementById("tabSettings"),
    panelOptimize: document.getElementById("panelOptimize"),
    panelSettings: document.getElementById("panelSettings"),
    modeSelect: document.getElementById("modeSelect"),
    templateSelect: document.getElementById("templateSelect"),
    roughPrompt: document.getElementById("roughPrompt"),
    pullEditorBtn: document.getElementById("pullEditorBtn"),
    analyzeBtn: document.getElementById("analyzeBtn"),
    enhanceBtn: document.getElementById("enhanceBtn"),
    statusMsg: document.getElementById("statusMsg"),
    analysisBox: document.getElementById("analysisBox"),
    analysisScore: document.getElementById("analysisScore"),
    analysisBars: document.getElementById("analysisBars"),
    analysisIssues: document.getElementById("analysisIssues"),
    resultBox: document.getElementById("resultBox"),
    improvedPrompt: document.getElementById("improvedPrompt"),
    rateGoodBtn: document.getElementById("rateGoodBtn"),
    rateBadBtn: document.getElementById("rateBadBtn"),
    saveEditBtn: document.getElementById("saveEditBtn"),
    iterateBtn: document.getElementById("iterateBtn"),
    insertBtn: document.getElementById("insertBtn"),
    copyBtn: document.getElementById("copyBtn"),
    changesList: document.getElementById("changesList"),
    providerSelect: document.getElementById("providerSelect"),
    remoteFields: document.getElementById("remoteFields"),
    baseUrlInput: document.getElementById("baseUrlInput"),
    modelInput: document.getElementById("modelInput"),
    apiKeyWrap: document.getElementById("apiKeyWrap"),
    apiKeyInput: document.getElementById("apiKeyInput"),
    saveSettingsBtn: document.getElementById("saveSettingsBtn"),
    settingsStatus: document.getElementById("settingsStatus"),
    testContent: document.getElementById("testContent"),
    runAbBtn: document.getElementById("runAbBtn"),
    abStatus: document.getElementById("abStatus"),
    outputA: document.getElementById("outputA"),
    outputB: document.getElementById("outputB"),
    historyList: document.getElementById("historyList"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    trainStats: document.getElementById("trainStats"),
    trainStatus: document.getElementById("trainStatus"),
    exportSftBtn: document.getElementById("exportSftBtn"),
    exportDpoBtn: document.getElementById("exportDpoBtn"),
    clearTrainBtn: document.getElementById("clearTrainBtn")
  };

  let currentExampleId = "";

  function updateTrainStats(stats) {
    if (!stats || !els.trainStats) return;
    els.trainStats.textContent = `${stats.total} saved examples • ${stats.positive} 👍 positive • ${stats.dpoPairs} DPO pairs`;
  }

  function setStatus(target, text, isError = false) {
    if (!target) return;
    target.textContent = text;
    target.classList.toggle("error", Boolean(isError));
  }

  function switchTab(name) {
    const showOptimize = name === "optimize";
    els.tabOptimize?.classList.toggle("active", showOptimize);
    els.tabSettings?.classList.toggle("active", !showOptimize);
    els.panelOptimize?.classList.toggle("hidden", !showOptimize);
    els.panelSettings?.classList.toggle("hidden", showOptimize);
  }

  function syncTemplates(mode, preferred) {
    const options = state.templatesByMode[mode] || state.templatesByMode.auto || [];
    els.templateSelect.innerHTML = "";
    options.forEach(({ id, label }) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = label;
      els.templateSelect.appendChild(opt);
    });
    const hasPreferred = options.some((o) => o.id === preferred);
    const fallback = state.modes[mode]?.defaultTemplate || options[0]?.id || "general";
    els.templateSelect.value = hasPreferred ? preferred : fallback;
  }

  function updateProviderFields(provider, fillDefaults) {
    const info = state.providerDefaults[provider] || state.providerDefaults.offline || {};
    const transport = info.transport || "offline";
    const isOffline = transport === "offline";
    const needsKey = !isOffline && transport !== "ollama";
    els.remoteFields.classList.toggle("hidden", isOffline);
    els.apiKeyWrap.classList.toggle("hidden", !needsKey);
    els.baseUrlInput.placeholder = info.baseUrl || "";
    els.modelInput.placeholder = info.model || "";
    if (fillDefaults) {
      els.baseUrlInput.value = info.baseUrl || "";
      els.modelInput.value = info.model || "";
    }
    els.modeBadge.textContent = info.label ? info.label.split(" (")[0] : provider;
  }

  function renderHistory(items) {
    if (!els.historyList) return;
    els.historyList.innerHTML = "";
    if (!items || !items.length) {
      els.historyList.innerHTML = '<div class="status">No optimizations yet.</div>';
      return;
    }
    items.forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "history-item";
      const title = document.createElement("div");
      title.textContent = (entry.original || "").slice(0, 90);
      const meta = document.createElement("small");
      meta.textContent = `${entry.mode || "auto"} • ${entry.template || "general"} • ${entry.provider || "offline"}`;
      btn.appendChild(title);
      btn.appendChild(meta);
      btn.addEventListener("click", () => {
        els.roughPrompt.value = entry.original || "";
        els.improvedPrompt.value = entry.improved || "";
        els.resultBox.classList.remove("hidden");
        els.copyBtn.disabled = !els.improvedPrompt.value;
        els.iterateBtn.disabled = !els.improvedPrompt.value;
        els.insertBtn.disabled = !els.improvedPrompt.value;
      });
      els.historyList.appendChild(btn);
    });
  }

  function setBusy(busy) {
    [els.analyzeBtn, els.enhanceBtn, els.iterateBtn, els.runAbBtn].forEach((btn) => {
      if (btn) btn.disabled = busy;
    });
  }

  els.tabOptimize?.addEventListener("click", () => switchTab("optimize"));
  els.tabSettings?.addEventListener("click", () => switchTab("settings"));
  els.openStudioBtn?.addEventListener("click", () => vscode.postMessage({ type: "OPEN_STUDIO" }));
  els.pullEditorBtn?.addEventListener("click", () => vscode.postMessage({ type: "PULL_EDITOR" }));

  els.modeSelect.addEventListener("change", () => {
    syncTemplates(els.modeSelect.value, els.templateSelect.value);
    vscode.postMessage({
      type: "UPDATE_MODE_TEMPLATE",
      mode: els.modeSelect.value,
      template: els.templateSelect.value
    });
  });

  els.templateSelect.addEventListener("change", () => {
    vscode.postMessage({
      type: "UPDATE_MODE_TEMPLATE",
      mode: els.modeSelect.value,
      template: els.templateSelect.value
    });
  });

  els.providerSelect.addEventListener("change", () => {
    updateProviderFields(els.providerSelect.value, true);
  });

  els.saveSettingsBtn.addEventListener("click", () => {
    vscode.postMessage({
      type: "SAVE_SETTINGS",
      settings: {
        provider: els.providerSelect.value,
        baseUrl: els.baseUrlInput.value.trim(),
        model: els.modelInput.value.trim(),
        apiKey: els.apiKeyInput.value.trim()
      }
    });
  });

  els.analyzeBtn.addEventListener("click", () => {
    const prompt = els.roughPrompt.value.trim();
    if (!prompt) return setStatus(els.statusMsg, "Enter a prompt first.", true);
    setBusy(true);
    setStatus(els.statusMsg, "Analyzing...");
    vscode.postMessage({
      type: "ANALYZE",
      prompt,
      mode: els.modeSelect.value,
      template: els.templateSelect.value
    });
  });

  els.enhanceBtn.addEventListener("click", () => {
    const prompt = els.roughPrompt.value.trim();
    if (!prompt) return setStatus(els.statusMsg, "Enter a prompt first.", true);
    setBusy(true);
    setStatus(els.statusMsg, "Optimizing...");
    vscode.postMessage({
      type: "ENHANCE",
      prompt,
      mode: els.modeSelect.value,
      template: els.templateSelect.value
    });
  });

  els.iterateBtn.addEventListener("click", () => {
    const prompt = els.improvedPrompt.value.trim();
    if (!prompt) return;
    setBusy(true);
    setStatus(els.statusMsg, "Refining further...");
    vscode.postMessage({
      type: "ITERATE",
      prompt,
      mode: els.modeSelect.value,
      template: els.templateSelect.value
    });
  });

  els.copyBtn.addEventListener("click", () => {
    if (!els.improvedPrompt.value) return;
    vscode.postMessage({ type: "COPY", text: els.improvedPrompt.value });
  });

  els.insertBtn.addEventListener("click", () => {
    if (!els.improvedPrompt.value) return;
    vscode.postMessage({ type: "INSERT_EDITOR", text: els.improvedPrompt.value });
  });

  els.runAbBtn?.addEventListener("click", () => {
    const originalPrompt = els.roughPrompt.value.trim();
    const improvedPrompt = els.improvedPrompt.value.trim();
    if (!originalPrompt || !improvedPrompt) {
      return setStatus(els.abStatus, "Optimize a prompt first before A/B testing.", true);
    }
    setBusy(true);
    setStatus(els.abStatus, "Running Original (A) vs Optimized (B)...");
    els.outputA.textContent = "Running...";
    els.outputB.textContent = "Running...";
    vscode.postMessage({
      type: "AB_TEST",
      originalPrompt,
      improvedPrompt,
      testContent: els.testContent.value,
      mode: els.modeSelect.value
    });
  });

  els.clearHistoryBtn?.addEventListener("click", () => {
    vscode.postMessage({ type: "CLEAR_HISTORY" });
  });

  els.rateGoodBtn?.addEventListener("click", () => {
    if (!currentExampleId) return;
    vscode.postMessage({
      type: "RATE_TRAINING",
      exampleId: currentExampleId,
      rating: "good",
      finalPrompt: els.improvedPrompt.value
    });
  });

  els.rateBadBtn?.addEventListener("click", () => {
    if (!currentExampleId) return;
    vscode.postMessage({
      type: "RATE_TRAINING",
      exampleId: currentExampleId,
      rating: "bad"
    });
  });

  els.saveEditBtn?.addEventListener("click", () => {
    if (!currentExampleId) return;
    vscode.postMessage({
      type: "RATE_TRAINING",
      exampleId: currentExampleId,
      rating: "edited",
      finalPrompt: els.improvedPrompt.value
    });
  });

  els.exportSftBtn?.addEventListener("click", () => {
    vscode.postMessage({ type: "EXPORT_TRAINING", format: "sft" });
  });

  els.exportDpoBtn?.addEventListener("click", () => {
    vscode.postMessage({ type: "EXPORT_TRAINING", format: "dpo" });
  });

  els.clearTrainBtn?.addEventListener("click", () => {
    vscode.postMessage({ type: "CLEAR_TRAINING" });
  });

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg || !msg.type) return;

    if (msg.type === "STATE") {
      state.modes = msg.modes || {};
      state.templatesByMode = msg.templatesByMode || {};
      state.providerDefaults = msg.providerDefaults || {};
      state.settings = msg.settings || {};

      els.modeSelect.innerHTML = "";
      Object.entries(state.modes).forEach(([id, info]) => {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = info.label;
        els.modeSelect.appendChild(opt);
      });
      const mode = state.modes[state.settings.mode] ? state.settings.mode : "auto";
      els.modeSelect.value = mode;
      syncTemplates(mode, state.settings.template || "general");

      els.providerSelect.innerHTML = "";
      Object.entries(state.providerDefaults).forEach(([id, info]) => {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = info.label;
        els.providerSelect.appendChild(opt);
      });
      els.providerSelect.value = state.settings.provider || "qwen_ollama";
      els.baseUrlInput.value = state.settings.baseUrl || "";
      els.modelInput.value = state.settings.model || "";
      els.apiKeyInput.value = state.settings.apiKey || "";
      updateProviderFields(els.providerSelect.value, false);
      renderHistory(msg.history || []);
      updateTrainStats(msg.trainingStats);
    } else if (msg.type === "PULLED_EDITOR") {
      if (msg.text) {
        els.roughPrompt.value = msg.text;
        setStatus(els.statusMsg, "Loaded text from active editor.");
      } else {
        setStatus(els.statusMsg, "No active editor text found.", true);
      }
    } else if (msg.type === "ANALYZE_RESULT") {
      setBusy(false);
      if (!msg.ok) return setStatus(els.statusMsg, msg.error || "Analysis failed.", true);
      const res = msg.result;
      els.analysisScore.textContent = String(res.overallScore ?? 0);
      els.analysisBars.innerHTML = "";
      Object.entries(res.scores || {}).forEach(([k, v]) => {
        const span = document.createElement("span");
        span.className = "pill";
        span.textContent = `${k}: ${v}/10`;
        els.analysisBars.appendChild(span);
      });
      els.analysisIssues.innerHTML = "";
      [...(res.issues || []), ...(res.suggestions || [])].forEach((item) => {
        const li = document.createElement("li");
        li.textContent = item;
        els.analysisIssues.appendChild(li);
      });
      els.analysisBox.classList.remove("hidden");
      setStatus(els.statusMsg, "Analysis ready.");
    } else if (msg.type === "ENHANCE_RESULT") {
      setBusy(false);
      if (!msg.ok) return setStatus(els.statusMsg, msg.error || "Optimization failed.", true);
      const res = msg.result;
      els.improvedPrompt.value = res.improvedPrompt || "";
      currentExampleId = res.exampleId || "";
      els.resultBox.classList.remove("hidden");
      const hasOut = Boolean(els.improvedPrompt.value);
      [els.copyBtn, els.iterateBtn, els.insertBtn].forEach((b) => {
        if (b) b.disabled = !hasOut;
      });
      [els.rateGoodBtn, els.rateBadBtn, els.saveEditBtn].forEach((b) => {
        if (b) b.disabled = !hasOut || !currentExampleId;
      });
      els.changesList.innerHTML = "";
      const items = [...(res.changes || [])];
      if (res.tokenStats?.improvedTokens) {
        items.push(`Tokens: ~${res.tokenStats.improvedTokens} tok (raw: ~${res.tokenStats.originalTokens})`);
      }
      if (res.recommendedModel?.tier) {
        items.push(
          `Model: ${res.recommendedModel.tier} (${res.recommendedModel.agent}) — ${res.recommendedModel.reason}`
        );
      }
      items.forEach((c) => {
        const li = document.createElement("li");
        li.textContent = c;
        els.changesList.appendChild(li);
      });
      if (msg.history) renderHistory(msg.history);
      updateTrainStats(msg.trainingStats);
      const tokStr = res.tokenStats?.improvedTokens ? ` • ~${res.tokenStats.improvedTokens} tok` : "";
      const modStr = res.recommendedModel?.tier ? ` • Use: ${res.recommendedModel.tier}` : "";
      setStatus(
        els.statusMsg,
        res.mode === "offline"
          ? `Enhanced using offline fallback${tokStr}${modStr}`
          : `Optimized${tokStr}${modStr}`
      );
    } else if (msg.type === "AB_RESULT") {
      setBusy(false);
      if (!msg.ok) {
        setStatus(els.abStatus, msg.error || "A/B test failed.", true);
        els.outputA.textContent = msg.error || "Error";
        els.outputB.textContent = msg.error || "Error";
        return;
      }
      els.outputA.textContent = msg.result.originalOut || "(empty)";
      els.outputB.textContent = msg.result.improvedOut || "(empty)";
      setStatus(els.abStatus, "A/B test complete.");
    } else if (msg.type === "SETTINGS_SAVED") {
      updateProviderFields(msg.settings.provider, false);
      setStatus(els.settingsStatus, "Saved!");
      setTimeout(() => setStatus(els.settingsStatus, ""), 2000);
    } else if (msg.type === "STATUS_NOTE") {
      setStatus(els.statusMsg, msg.text || "", Boolean(msg.isError));
    } else if (msg.type === "HISTORY_UPDATED") {
      renderHistory(msg.history || []);
    } else if (msg.type === "TRAINING_UPDATED") {
      updateTrainStats(msg.trainingStats);
      setStatus(els.trainStatus, msg.note || "");
    }
  });

  vscode.postMessage({ type: "READY" });
})();
