import { PROMPT_MODES, getTemplatesForMode } from "./meta_prompt.js";
import { DEFAULT_SETTINGS, PROVIDER_DEFAULTS, getTransport } from "./providers.js";

const modeButtons = Array.from(document.querySelectorAll(".mode-btn[data-mode]"));
const providerBadge = document.getElementById("providerBadge");
const toggleSettingsBtn = document.getElementById("toggleSettingsBtn");
const settingsDrawer = document.getElementById("settingsDrawer");

const wsProvider = document.getElementById("wsProvider");
const wsBaseUrlWrap = document.getElementById("wsBaseUrlWrap");
const wsBaseUrl = document.getElementById("wsBaseUrl");
const wsModelWrap = document.getElementById("wsModelWrap");
const wsModel = document.getElementById("wsModel");
const wsApiKeyWrap = document.getElementById("wsApiKeyWrap");
const wsApiKey = document.getElementById("wsApiKey");
const wsSaveSettingsBtn = document.getElementById("wsSaveSettingsBtn");
const wsSettingsStatus = document.getElementById("wsSettingsStatus");

const wsOriginal = document.getElementById("wsOriginal");
const wsTemplate = document.getElementById("wsTemplate");
const wsAnalyzeBtn = document.getElementById("wsAnalyzeBtn");
const wsOptimizeBtn = document.getElementById("wsOptimizeBtn");
const wsStatus = document.getElementById("wsStatus");

const wsAnalysisCard = document.getElementById("wsAnalysisCard");
const wsOverallScore = document.getElementById("wsOverallScore");
const wsScorePills = document.getElementById("wsScorePills");
const wsIssuesList = document.getElementById("wsIssuesList");
const wsSuggestionsList = document.getElementById("wsSuggestionsList");

const wsOptimized = document.getElementById("wsOptimized");
const wsRateGoodBtn = document.getElementById("wsRateGoodBtn");
const wsRateBadBtn = document.getElementById("wsRateBadBtn");
const wsSaveEditBtn = document.getElementById("wsSaveEditBtn");
const wsIterateBtn = document.getElementById("wsIterateBtn");
const wsCopyBtn = document.getElementById("wsCopyBtn");
const wsMetaRow = document.getElementById("wsMetaRow");
const wsChangesList = document.getElementById("wsChangesList");
const wsQuestionsList = document.getElementById("wsQuestionsList");

const wsTestContent = document.getElementById("wsTestContent");
const wsRunAbBtn = document.getElementById("wsRunAbBtn");
const wsAbStatus = document.getElementById("wsAbStatus");
const wsOutputA = document.getElementById("wsOutputA");
const wsOutputB = document.getElementById("wsOutputB");

const wsHistoryList = document.getElementById("wsHistoryList");
const wsClearHistoryBtn = document.getElementById("wsClearHistoryBtn");
const wsTrainStats = document.getElementById("wsTrainStats");
const wsTrainStatus = document.getElementById("wsTrainStatus");
const wsExportSftBtn = document.getElementById("wsExportSftBtn");
const wsExportDpoBtn = document.getElementById("wsExportDpoBtn");
const wsContributeBtn = document.getElementById("wsContributeBtn");
const wsClearTrainBtn = document.getElementById("wsClearTrainBtn");

let currentMode = "auto";
let currentExampleId = "";

function syncTemplateOptions(mode, preferredTemplate) {
  const options = getTemplatesForMode(mode);
  wsTemplate.innerHTML = "";
  options.forEach(({ id, label }) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = label;
    wsTemplate.appendChild(opt);
  });
  const hasPreferred = options.some((o) => o.id === preferredTemplate);
  const nextTemplate = hasPreferred
    ? preferredTemplate
    : PROMPT_MODES[mode]?.defaultTemplate || options[0]?.id || "general";
  wsTemplate.value = nextTemplate;
  return nextTemplate;
}

function setMode(mode, preferredTemplate = wsTemplate.value) {
  currentMode = PROMPT_MODES[mode] ? mode : "auto";
  modeButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === currentMode);
  });
  const nextTemplate = syncTemplateOptions(currentMode, preferredTemplate);
  chrome.storage.local.set({ mode: currentMode, template: nextTemplate });
}

function updateSettingsVisibility(provider, fillDefaults = false) {
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.offline;
  const transport = getTransport(provider);
  const isOffline = transport === "offline";
  const needsKey = transport !== "offline" && transport !== "ollama";

  wsBaseUrlWrap.classList.toggle("hidden", isOffline);
  wsModelWrap.classList.toggle("hidden", isOffline);
  wsApiKeyWrap.classList.toggle("hidden", !needsKey);
  wsBaseUrl.placeholder = defaults.baseUrl || "";
  wsModel.placeholder = defaults.model || "";
  if (fillDefaults) {
    wsBaseUrl.value = defaults.baseUrl || "";
    wsModel.value = defaults.model || "";
  }
  providerBadge.textContent = defaults.label;
}

function renderList(el, items) {
  el.innerHTML = "";
  (items || []).forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    el.appendChild(li);
  });
}

async function renderHistory() {
  const { promptHistory = [] } = await chrome.storage.local.get({ promptHistory: [] });
  wsHistoryList.innerHTML = "";
  if (!promptHistory.length) {
    const empty = document.createElement("div");
    empty.className = "status";
    empty.textContent = "No optimizations yet.";
    wsHistoryList.appendChild(empty);
    return;
  }

  promptHistory.forEach((entry) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "history-item";
    const title = document.createElement("div");
    title.textContent = entry.original.slice(0, 90);
    const meta = document.createElement("small");
    meta.textContent = `${entry.mode || "user"} • ${entry.template || "general"} • ${entry.provider || "offline"}`;
    item.appendChild(title);
    item.appendChild(meta);
    item.addEventListener("click", () => {
      wsOriginal.value = entry.original || "";
      wsOptimized.value = entry.improved || "";
      wsCopyBtn.disabled = !wsOptimized.value;
      wsIterateBtn.disabled = !wsOptimized.value;
      setMode(entry.mode || "auto", entry.template || "general");
    });
    wsHistoryList.appendChild(item);
  });
}

function updateTrainingStatsUI(stats) {
  if (!stats || !wsTrainStats) return;
  wsTrainStats.textContent = `${stats.total} saved examples • ${stats.positive} 👍 positive • ${stats.dpoPairs} DPO pairs`;
}

async function refreshTrainingStats() {
  const res = await chrome.runtime.sendMessage({ type: "GET_TRAINING_DATA" });
  if (res?.ok) updateTrainingStatsUI(res.stats);
}

function setResultButtonsEnabled(enabled) {
  [wsCopyBtn, wsIterateBtn, wsRateGoodBtn, wsRateBadBtn, wsSaveEditBtn, wsContributeBtn].forEach(
    (b) => {
      if (b) b.disabled = !enabled;
    }
  );
}

async function init() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  wsProvider.value = settings.provider;
  wsBaseUrl.value = settings.baseUrl || PROVIDER_DEFAULTS[settings.provider]?.baseUrl || "";
  wsModel.value = settings.model || PROVIDER_DEFAULTS[settings.provider]?.model || "";
  wsApiKey.value = settings.apiKey || "";
  setMode(settings.mode || "auto", settings.template || "general");
  updateSettingsVisibility(settings.provider, false);
  await renderHistory();
  await refreshTrainingStats();
}

modeButtons.forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});
toggleSettingsBtn.addEventListener("click", () => settingsDrawer.classList.toggle("hidden"));
wsProvider.addEventListener("change", () => updateSettingsVisibility(wsProvider.value, true));
wsTemplate.addEventListener("change", () => chrome.storage.local.set({ template: wsTemplate.value }));

wsSaveSettingsBtn.addEventListener("click", async () => {
  const provider = wsProvider.value;
  await chrome.storage.local.set({
    provider,
    baseUrl: wsBaseUrl.value.trim(),
    model: wsModel.value.trim(),
    apiKey: wsApiKey.value.trim()
  });
  updateSettingsVisibility(provider, false);
  wsSettingsStatus.classList.remove("error");
  wsSettingsStatus.textContent = "Saved!";
  setTimeout(() => {
    wsSettingsStatus.textContent = "";
  }, 2000);
});

wsAnalyzeBtn.addEventListener("click", async () => {
  const text = wsOriginal.value.trim();
  if (!text) {
    wsStatus.classList.add("error");
    wsStatus.textContent = "Enter a prompt first.";
    return;
  }
  wsAnalyzeBtn.disabled = true;
  wsStatus.classList.remove("error");
  wsStatus.textContent = "Analyzing...";
  try {
    const res = await chrome.runtime.sendMessage({
      type: "ANALYZE_PROMPT",
      prompt: text,
      mode: currentMode,
      template: wsTemplate.value
    });
    if (!res?.ok || !res.result) throw new Error(res?.error || "Analysis failed.");

    const { overallScore, scores, issues, suggestions } = res.result;
    wsOverallScore.textContent = String(overallScore ?? 0);
    wsScorePills.innerHTML = "";
    Object.entries(scores || {}).forEach(([k, v]) => {
      const span = document.createElement("span");
      span.className = "pill";
      span.textContent = `${k}: ${v}/10`;
      wsScorePills.appendChild(span);
    });
    renderList(wsIssuesList, issues);
    renderList(wsSuggestionsList, suggestions);
    wsAnalysisCard.classList.remove("hidden");
    wsStatus.textContent = "Analysis complete.";
  } catch (err) {
    wsStatus.classList.add("error");
    wsStatus.textContent = err instanceof Error ? err.message : "Analysis failed.";
  } finally {
    wsAnalyzeBtn.disabled = false;
  }
});

wsOptimizeBtn.addEventListener("click", async () => {
  const text = wsOriginal.value.trim();
  if (!text) {
    wsStatus.classList.add("error");
    wsStatus.textContent = "Enter a prompt first.";
    return;
  }
  wsOptimizeBtn.disabled = true;
  wsStatus.classList.remove("error");
  wsStatus.textContent = "Optimizing...";
  try {
    const res = await chrome.runtime.sendMessage({
      type: "ENHANCE_PROMPT",
      prompt: text,
      mode: currentMode,
      template: wsTemplate.value
    });
    if (!res?.ok || !res.result) throw new Error(res?.error || "Optimization failed.");

    wsOptimized.value = res.result.improvedPrompt || "";
    currentExampleId = res.result.exampleId || "";
    setResultButtonsEnabled(Boolean(wsOptimized.value));
    renderList(wsChangesList, res.result.changes);
    renderList(wsQuestionsList, res.result.openQuestions);
    wsMetaRow.classList.remove("hidden");
    wsStatus.textContent = "Optimized!";
    await renderHistory();
    await refreshTrainingStats();
  } catch (err) {
    wsStatus.classList.add("error");
    wsStatus.textContent = err instanceof Error ? err.message : "Optimization failed.";
  } finally {
    wsOptimizeBtn.disabled = false;
  }
});

wsIterateBtn.addEventListener("click", async () => {
  const current = wsOptimized.value.trim();
  if (!current) return;
  wsIterateBtn.disabled = true;
  wsStatus.classList.remove("error");
  wsStatus.textContent = "Refining further...";
  try {
    const res = await chrome.runtime.sendMessage({
      type: "ITERATE_PROMPT",
      prompt: current,
      mode: currentMode,
      template: wsTemplate.value
    });
    if (!res?.ok || !res.result) throw new Error(res?.error || "Refinement failed.");
    wsOptimized.value = res.result.improvedPrompt || "";
    wsCopyBtn.disabled = !wsOptimized.value;
    renderList(wsChangesList, res.result.changes);
    renderList(wsQuestionsList, res.result.openQuestions);
    wsMetaRow.classList.remove("hidden");
    wsStatus.textContent = "Refined!";
    await renderHistory();
  } catch (err) {
    wsStatus.classList.add("error");
    wsStatus.textContent = err instanceof Error ? err.message : "Refinement failed.";
  } finally {
    wsIterateBtn.disabled = !wsOptimized.value.trim();
  }
});

wsCopyBtn.addEventListener("click", async () => {
  if (!wsOptimized.value) return;
  await navigator.clipboard.writeText(wsOptimized.value);
  wsStatus.classList.remove("error");
  wsStatus.textContent = "Copied!";
});

wsRunAbBtn.addEventListener("click", async () => {
  const originalPrompt = wsOriginal.value.trim();
  const improvedPrompt = wsOptimized.value.trim();
  if (!originalPrompt || !improvedPrompt) {
    wsAbStatus.classList.add("error");
    wsAbStatus.textContent = "Optimize a prompt first before running an A/B test.";
    return;
  }

  wsRunAbBtn.disabled = true;
  wsAbStatus.classList.remove("error");
  wsAbStatus.textContent = "Running both prompts against your connected AI model...";
  wsOutputA.textContent = "Running...";
  wsOutputB.textContent = "Running...";

  try {
    const res = await chrome.runtime.sendMessage({
      type: "AB_TEST_PROMPTS",
      originalPrompt,
      improvedPrompt,
      testContent: wsTestContent.value,
      mode: currentMode
    });
    if (!res?.ok || !res.result) throw new Error(res?.error || "A/B test failed.");

    wsOutputA.textContent = res.result.originalOut || "(empty response)";
    wsOutputB.textContent = res.result.improvedOut || "(empty response)";
    wsAbStatus.textContent = "A/B test complete.";
  } catch (err) {
    const msg = err instanceof Error ? err.message : "A/B test failed.";
    wsAbStatus.classList.add("error");
    wsAbStatus.textContent = msg;
    wsOutputA.textContent = msg;
    wsOutputB.textContent = msg;
  } finally {
    wsRunAbBtn.disabled = false;
  }
});

wsClearHistoryBtn.addEventListener("click", async () => {
  await chrome.storage.local.set({ promptHistory: [] });
  await renderHistory();
});

async function submitFeedback(rating, finalPrompt = "") {
  if (!currentExampleId) return;
  const res = await chrome.runtime.sendMessage({
    type: "RATE_TRAINING_EXAMPLE",
    exampleId: currentExampleId,
    rating,
    finalPrompt
  });
  if (res?.ok) {
    updateTrainingStatsUI(res.stats);
    wsTrainStatus.textContent =
      rating === "edited"
        ? "Saved your edit as an SFT + DPO training pair!"
        : `Saved feedback (${rating}) for training & self-learning.`;
  }
}

wsRateGoodBtn.addEventListener("click", () => submitFeedback("good", wsOptimized.value));
wsRateBadBtn.addEventListener("click", () => submitFeedback("bad"));
wsSaveEditBtn.addEventListener("click", () => submitFeedback("edited", wsOptimized.value));

function downloadJsonl(filename, text) {
  const blob = new Blob([text], { type: "application/jsonl;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function handleExport(format) {
  const res = await chrome.runtime.sendMessage({ type: "EXPORT_TRAINING_DATA", format });
  if (!res?.ok || !res.jsonl) {
    wsTrainStatus.textContent =
      format === "dpo"
        ? "No edited DPO preference pairs yet (edit an optimized output and click 💾 Save Edit)."
        : "No approved training examples yet.";
    return;
  }
  downloadJsonl(`prompt-enhancer-${format}.jsonl`, res.jsonl);
  wsTrainStatus.textContent = `Downloaded prompt-enhancer-${format}.jsonl`;
}

wsExportSftBtn.addEventListener("click", () => handleExport("sft"));
wsExportDpoBtn.addEventListener("click", () => handleExport("dpo"));

wsClearTrainBtn.addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "CLEAR_TRAINING_DATA" });
  if (res?.ok) {
    updateTrainingStatsUI(res.stats);
    wsTrainStatus.textContent = "Cleared saved training data.";
  }
});

wsContributeBtn.addEventListener("click", () => {
  const orig = wsOriginal.value.trim();
  const imp = wsOptimized.value.trim();
  if (!orig || !imp) return;
  const title = encodeURIComponent(`[Training Example] ${currentMode}: ${orig.slice(0, 50)}`);
  const body = encodeURIComponent(
    `### Training Contribution\n- **Mode:** ${currentMode}\n- **Template:** ${wsTemplate.value}\n\n**Original Prompt:**\n\`\`\`\n${orig}\n\`\`\`\n\n**Approved Prompt:**\n\`\`\`\n${imp}\n\`\`\`\n`
  );
  chrome.tabs.create({
    url: `https://github.com/Chandanaaaav/prompt-enhancer-universal/issues/new?title=${title}&body=${body}`
  });
});

init();
