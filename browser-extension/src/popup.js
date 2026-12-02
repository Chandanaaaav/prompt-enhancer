import { PROMPT_MODES, getTemplatesForMode } from "./meta_prompt.js";
import { DEFAULT_SETTINGS, PROVIDER_DEFAULTS, getTransport } from "./providers.js";

const tabEnhance = document.getElementById("tabEnhance");
const tabSettings = document.getElementById("tabSettings");
const panelEnhance = document.getElementById("panelEnhance");
const panelSettings = document.getElementById("panelSettings");
const modeBadge = document.getElementById("modeBadge");
const openWorkspaceBtn = document.getElementById("openWorkspaceBtn");

const promptModeSelect = document.getElementById("promptModeSelect");
const templateSelect = document.getElementById("templateSelect");
const roughPrompt = document.getElementById("roughPrompt");
const analyzeBtn = document.getElementById("analyzeBtn");
const enhanceBtn = document.getElementById("enhanceBtn");
const copyBtn = document.getElementById("copyBtn");
const statusMsg = document.getElementById("statusMsg");

const analysisBox = document.getElementById("analysisBox");
const analysisScore = document.getElementById("analysisScore");
const analysisBars = document.getElementById("analysisBars");
const analysisIssues = document.getElementById("analysisIssues");

const resultBox = document.getElementById("resultBox");
const improvedPrompt = document.getElementById("improvedPrompt");
const changesWrap = document.getElementById("changesWrap");
const changesList = document.getElementById("changesList");
const questionsWrap = document.getElementById("questionsWrap");
const questionsList = document.getElementById("questionsList");

const providerSelect = document.getElementById("providerSelect");
const remoteFields = document.getElementById("remoteFields");
const baseUrlInput = document.getElementById("baseUrlInput");
const modelInput = document.getElementById("modelInput");
const apiKeyWrap = document.getElementById("apiKeyWrap");
const apiKeyInput = document.getElementById("apiKeyInput");
const saveBtn = document.getElementById("saveBtn");
const settingsStatus = document.getElementById("settingsStatus");

function switchTab(target) {
  const showEnhance = target === "enhance";
  tabEnhance.classList.toggle("active", showEnhance);
  tabSettings.classList.toggle("active", !showEnhance);
  panelEnhance.classList.toggle("active", showEnhance);
  panelSettings.classList.toggle("active", !showEnhance);
}

function renderList(container, listEl, items) {
  listEl.innerHTML = "";
  if (!items || !items.length) {
    container?.classList.add("hidden");
    return;
  }
  items.forEach((item) => {
    const li = document.createElement("li");
    li.textContent = item;
    listEl.appendChild(li);
  });
  container?.classList.remove("hidden");
}

function updateProviderVisibility(provider, fillDefaults = false) {
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.offline;
  const transport = getTransport(provider);
  const isOffline = transport === "offline";
  const needsKey = transport !== "offline" && transport !== "ollama";

  remoteFields.classList.toggle("hidden", isOffline);
  apiKeyWrap.classList.toggle("hidden", !needsKey);
  baseUrlInput.placeholder = defaults.baseUrl || "";
  modelInput.placeholder = defaults.model || "";

  if (fillDefaults) {
    baseUrlInput.value = defaults.baseUrl || "";
    modelInput.value = defaults.model || "";
  }
}

function updateBadge(provider) {
  const map = {
    offline: "Offline",
    qwen_ollama: "Qwen (Local)",
    qwen_openrouter: "Qwen (OpenRouter)",
    qwen_groq: "Qwen (Groq)",
    qwen_dashscope: "Qwen (DashScope)",
    openai_compatible: "OpenAI / API",
    gemini: "Gemini",
    anthropic: "Claude API",
    ollama: "Ollama"
  };
  modeBadge.textContent = map[provider] || "Offline";
}

function syncTemplateOptions(mode, preferredTemplate) {
  const options = getTemplatesForMode(mode);
  templateSelect.innerHTML = "";
  options.forEach(({ id, label }) => {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = label;
    templateSelect.appendChild(opt);
  });
  const hasPreferred = options.some((o) => o.id === preferredTemplate);
  const nextTemplate = hasPreferred
    ? preferredTemplate
    : PROMPT_MODES[mode]?.defaultTemplate || options[0]?.id || "general";
  templateSelect.value = nextTemplate;
  return nextTemplate;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  providerSelect.value = settings.provider;
  baseUrlInput.value = settings.baseUrl || PROVIDER_DEFAULTS[settings.provider]?.baseUrl || "";
  modelInput.value = settings.model || PROVIDER_DEFAULTS[settings.provider]?.model || "";
  apiKeyInput.value = settings.apiKey || "";
  const mode = PROMPT_MODES[settings.mode] ? settings.mode : "auto";
  promptModeSelect.value = mode;
  syncTemplateOptions(mode, settings.template || "general");
  updateProviderVisibility(settings.provider, false);
  updateBadge(settings.provider);
}

openWorkspaceBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("src/workspace.html") });
});

tabEnhance.addEventListener("click", () => switchTab("enhance"));
tabSettings.addEventListener("click", () => switchTab("settings"));

promptModeSelect.addEventListener("change", () => {
  const nextTemplate = syncTemplateOptions(promptModeSelect.value, templateSelect.value);
  chrome.storage.local.set({ mode: promptModeSelect.value, template: nextTemplate });
});

templateSelect.addEventListener("change", () => {
  chrome.storage.local.set({ template: templateSelect.value });
});

providerSelect.addEventListener("change", () => {
  updateProviderVisibility(providerSelect.value, true);
});

saveBtn.addEventListener("click", async () => {
  const provider = providerSelect.value;
  await chrome.storage.local.set({
    provider,
    baseUrl: baseUrlInput.value.trim(),
    model: modelInput.value.trim(),
    apiKey: apiKeyInput.value.trim()
  });
  updateBadge(provider);
  settingsStatus.classList.remove("error");
  settingsStatus.textContent = "Saved!";
  setTimeout(() => {
    settingsStatus.textContent = "";
  }, 2000);
});

analyzeBtn.addEventListener("click", async () => {
  const text = roughPrompt.value.trim();
  if (!text) {
    statusMsg.classList.add("error");
    statusMsg.textContent = "Enter a prompt first.";
    return;
  }

  analyzeBtn.disabled = true;
  statusMsg.classList.remove("error");
  statusMsg.textContent = "Analyzing...";

  try {
    const response = await chrome.runtime.sendMessage({
      type: "ANALYZE_PROMPT",
      prompt: text,
      mode: promptModeSelect.value,
      template: templateSelect.value
    });
    if (!response?.ok || !response.result) {
      throw new Error(response?.error || "Failed to analyze prompt.");
    }

    const { overallScore, scores, issues, suggestions } = response.result;
    analysisScore.textContent = String(overallScore ?? 0);
    analysisBars.innerHTML = "";
    Object.entries(scores || {}).forEach(([key, val]) => {
      const span = document.createElement("span");
      span.className = "pill";
      span.textContent = `${key}: ${val}/10`;
      analysisBars.appendChild(span);
    });
    renderList(null, analysisIssues, [...(issues || []), ...(suggestions || [])]);
    analysisBox.classList.remove("hidden");
    statusMsg.textContent = "Analysis ready.";
  } catch (err) {
    statusMsg.classList.add("error");
    statusMsg.textContent = err instanceof Error ? err.message : "Analysis failed.";
  } finally {
    analyzeBtn.disabled = false;
  }
});

enhanceBtn.addEventListener("click", async () => {
  const text = roughPrompt.value.trim();
  if (!text) {
    statusMsg.classList.add("error");
    statusMsg.textContent = "Enter a prompt first.";
    return;
  }

  enhanceBtn.disabled = true;
  statusMsg.classList.remove("error");
  statusMsg.textContent = "Optimizing...";

  try {
    const response = await chrome.runtime.sendMessage({
      type: "ENHANCE_PROMPT",
      prompt: text,
      mode: promptModeSelect.value,
      template: templateSelect.value
    });
    if (!response?.ok || !response.result) {
      throw new Error(response?.error || "Failed to optimize prompt.");
    }

    const { improvedPrompt: out, changes, openQuestions, tokenStats, recommendedModel } =
      response.result;
    improvedPrompt.value = out;
    copyBtn.disabled = !out;
    resultBox.classList.remove("hidden");
    const items = [...(changes || [])];
    if (tokenStats?.improvedTokens) {
      items.push(`Tokens: ~${tokenStats.improvedTokens} tok (raw: ~${tokenStats.originalTokens})`);
    }
    if (recommendedModel?.tier) {
      items.push(`Model: ${recommendedModel.tier} (${recommendedModel.agent}) — ${recommendedModel.reason}`);
    }
    renderList(changesWrap, changesList, items);
    renderList(questionsWrap, questionsList, openQuestions);
    statusMsg.textContent = recommendedModel?.tier
      ? `Ready (~${tokenStats?.improvedTokens || "?"} tok • Model: ${recommendedModel.tier}).`
      : "Ready to copy.";
  } catch (err) {
    statusMsg.classList.add("error");
    statusMsg.textContent = err instanceof Error ? err.message : "Optimization failed.";
  } finally {
    enhanceBtn.disabled = false;
  }
});

copyBtn.addEventListener("click", async () => {
  if (!improvedPrompt.value) return;
  await navigator.clipboard.writeText(improvedPrompt.value);
  statusMsg.classList.remove("error");
  statusMsg.textContent = "Copied to clipboard!";
});

loadSettings();
