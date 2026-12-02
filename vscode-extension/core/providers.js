import {
  buildAnalyzePrompt,
  buildIterateMessages,
  buildOptimizationMessages,
  buildTokenOptimizerMessages,
  recommendModel,
  resolveModeAndTemplate
} from "./meta_prompt.js";
import {
  buildTokenStats,
  compactEnhancedPrompt,
  offlineAnalyze,
  offlineEnhance,
  parseAnalysisResponse,
  parseEnhancementResponse,
  stripImproveTag
} from "./enhancer_core.js";

export const DEFAULT_SETTINGS = {
  provider: "offline",
  apiKey: "",
  baseUrl: "",
  model: "",
  mode: "auto",
  template: "general"
};

export const PROVIDER_DEFAULTS = {
  offline: {
    label: "Built-in Offline (Typo & template only)",
    transport: "offline",
    baseUrl: "",
    model: ""
  },
  qwen_ollama: {
    label: "Qwen — Local Ollama (Free, no API key)",
    transport: "ollama",
    baseUrl: "http://localhost:11434",
    model: "qwen2.5:3b"
  },
  qwen_openrouter: {
    label: "Qwen — OpenRouter (Cloud API)",
    transport: "openai_compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    model: "qwen/qwen3-32b"
  },
  qwen_groq: {
    label: "Qwen — Groq (Fast Cloud API)",
    transport: "openai_compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    model: "qwen/qwen3-32b"
  },
  qwen_dashscope: {
    label: "Qwen — Alibaba DashScope",
    transport: "openai_compatible",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus"
  },
  openai_compatible: {
    label: "OpenAI / Custom OpenAI-compatible",
    transport: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  },
  gemini: {
    label: "Google Gemini",
    transport: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    model: "gemini-2.5-flash"
  },
  anthropic: {
    label: "Anthropic Claude",
    transport: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    model: "claude-3-5-haiku-latest"
  },
  ollama: {
    label: "Ollama — Other Local Model",
    transport: "ollama",
    baseUrl: "http://localhost:11434",
    model: "llama3.2"
  }
};

function trimTrailingSlash(url) {
  return String(url || "").replace(/\/+$/, "");
}

export function getTransport(provider) {
  return PROVIDER_DEFAULTS[provider]?.transport || provider || "offline";
}

/**
 * Build fetch(url, init) arguments for the selected AI provider.
 */
export function buildChatRequest({ systemPrompt = "", exampleMessages = [], userContent }, settings) {
  const provider = settings?.provider || "offline";
  const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.offline;
  const transport = getTransport(provider);
  const baseUrl = trimTrailingSlash(settings?.baseUrl || defaults.baseUrl);
  const model = (settings?.model || defaults.model).trim();
  const apiKey = (settings?.apiKey || "").trim();
  const validExamples = Array.isArray(exampleMessages)
    ? exampleMessages.filter((m) => m && m.role && typeof m.content === "string")
    : [];

  if (transport === "openai_compatible") {
    if (!apiKey && !baseUrl.includes("localhost") && !baseUrl.includes("127.0.0.1")) {
      throw new Error(`API key is required for ${defaults.label}.`);
    }
    const headers = { "Content-Type": "application/json" };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const messages = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push(...validExamples);
    messages.push({ role: "user", content: userContent });

    return {
      url: `${baseUrl}/chat/completions`,
      init: {
        method: "POST",
        headers,
        body: JSON.stringify({ model, temperature: 0, messages })
      }
    };
  }

  if (transport === "gemini") {
    if (!apiKey) throw new Error("API key is required for Google Gemini.");
    const url = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const contents = validExamples.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }]
    }));
    contents.push({ role: "user", parts: [{ text: userContent }] });
    const body = {
      contents,
      generationConfig: { temperature: 0 }
    };
    if (systemPrompt) body.systemInstruction = { parts: [{ text: systemPrompt }] };
    return {
      url,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }
    };
  }

  if (transport === "anthropic") {
    if (!apiKey) throw new Error("API key is required for Anthropic Claude.");
    const body = {
      model,
      max_tokens: 1024,
      temperature: 0,
      messages: [...validExamples, { role: "user", content: userContent }]
    };
    if (systemPrompt) body.system = systemPrompt;
    return {
      url: `${baseUrl}/messages`,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify(body)
      }
    };
  }

  if (transport === "ollama") {
    const messages = [];
    if (systemPrompt) messages.push({ role: "system", content: systemPrompt });
    messages.push(...validExamples);
    messages.push({ role: "user", content: userContent });
    return {
      url: `${baseUrl}/api/chat`,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          options: { temperature: 0, seed: 42 },
          messages
        })
      }
    };
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

export function buildProviderRequest(prompt, settings, options = {}) {
  const { systemPrompt, exampleMessages, userContent } = buildOptimizationMessages(
    stripImproveTag(prompt),
    options
  );
  return buildChatRequest({ systemPrompt, exampleMessages, userContent }, settings);
}

/**
 * Extract the text output from a provider JSON response.
 */
export function extractProviderText(provider, data) {
  const transport = getTransport(provider);
  if (transport === "openai_compatible") {
    return data?.choices?.[0]?.message?.content || "";
  }
  if (transport === "gemini") {
    const parts = data?.candidates?.[0]?.content?.parts || [];
    return parts.map((p) => p?.text || "").join("");
  }
  if (transport === "anthropic") {
    const blocks = data?.content || [];
    return blocks
      .filter((b) => b?.type === "text")
      .map((b) => b.text || "")
      .join("");
  }
  if (transport === "ollama") {
    return data?.message?.content || "";
  }
  return "";
}

async function callProvider(
  { systemPrompt, exampleMessages = [], userContent },
  settings,
  fetchImpl = fetch
) {
  const provider = settings?.provider || "offline";
  const transport = getTransport(provider);
  const { url, init } = buildChatRequest({ systemPrompt, exampleMessages, userContent }, settings);

  let response;
  try {
    response = await fetchImpl(url, init);
  } catch {
    if (transport === "ollama") {
      throw new Error(
        "Could not reach Ollama at localhost:11434. Install/start Ollama and pull Qwen (`ollama pull qwen2.5:3b`), or pick a cloud Qwen provider."
      );
    }
    throw new Error("Network request failed. Check your internet connection and Base URL.");
  }

  if (!response.ok) {
    if (transport === "ollama" && response.status === 403) {
      throw new Error(
        "Ollama blocked the browser extension (403). Set environment variable OLLAMA_ORIGINS=* and restart Ollama."
      );
    }
    const errBody = await response.text().catch(() => "");
    throw new Error(`Provider error (${response.status}): ${errBody.slice(0, 200) || response.statusText}`);
  }

  const data = await response.json();
  return extractProviderText(provider, data);
}

function attachEnhancementMeta(cleanPrompt, result, { effectiveMode = "user", effectiveTemplate = "general", systemPrompt } = {}) {
  const payload = {
    ...result,
    effectiveMode,
    effectiveTemplate,
    tokenStats: buildTokenStats(cleanPrompt, result?.improvedPrompt || ""),
    recommendedModel: recommendModel(cleanPrompt, { effectiveMode, effectiveTemplate })
  };
  if (systemPrompt !== undefined) payload.systemPrompt = systemPrompt;
  return payload;
}

/**
 * Enhance a prompt using the configured provider (or built-in offline mode).
 */
export async function enhanceWithSettings(
  prompt,
  settings = DEFAULT_SETTINGS,
  optionsOrFetch = {},
  maybeFetch = fetch
) {
  const fetchImpl = typeof optionsOrFetch === "function" ? optionsOrFetch : maybeFetch;
  const options =
    typeof optionsOrFetch === "function"
      ? {
          mode: settings?.mode || "auto",
          template: settings?.template || "general",
          pageHost: "",
          fewShotExamples: []
        }
      : {
          mode: optionsOrFetch?.mode || settings?.mode || "auto",
          template: optionsOrFetch?.template || settings?.template || "general",
          pageHost: optionsOrFetch?.pageHost || "",
          fewShotExamples: optionsOrFetch?.fewShotExamples || []
        };

  const cleanPrompt = stripImproveTag(prompt);
  if (!cleanPrompt) return attachEnhancementMeta("", offlineEnhance("", options), options);

  const transport = getTransport(settings?.provider || "offline");
  if (transport === "offline") {
    const resolved = resolveModeAndTemplate(cleanPrompt, options);
    return attachEnhancementMeta(cleanPrompt, offlineEnhance(cleanPrompt, options), resolved);
  }

  const { systemPrompt, exampleMessages, userContent, effectiveMode, effectiveTemplate } =
    buildOptimizationMessages(cleanPrompt, options);
  const rawText = await callProvider(
    { systemPrompt, exampleMessages, userContent },
    settings,
    fetchImpl
  );
  const parsed = parseEnhancementResponse(rawText, cleanPrompt, {
    mode: effectiveMode,
    template: effectiveTemplate
  });
  return attachEnhancementMeta(cleanPrompt, parsed, {
    effectiveMode,
    effectiveTemplate,
    systemPrompt
  });
}

/**
 * Compress a verbose prompt into fewer tokens using the Token Optimizer system prompt.
 */
export async function compressWithSettings(
  prompt,
  settings = DEFAULT_SETTINGS,
  fetchImpl = fetch
) {
  const cleanPrompt = stripImproveTag(prompt);
  if (!cleanPrompt) {
    return attachEnhancementMeta("", offlineEnhance("", { mode: "user", template: "concise" }), {
      effectiveMode: "user",
      effectiveTemplate: "concise"
    });
  }

  const transport = getTransport(settings?.provider || "offline");
  if (transport === "offline") {
    const compacted = compactEnhancedPrompt(cleanPrompt);
    return attachEnhancementMeta(
      cleanPrompt,
      {
        improvedPrompt: compacted,
        changes: ["Compressed prompt offline"],
        openQuestions: [],
        mode: "offline"
      },
      { effectiveMode: "user", effectiveTemplate: "concise" }
    );
  }

  const { systemPrompt, exampleMessages, userContent, effectiveMode, effectiveTemplate } =
    buildTokenOptimizerMessages(cleanPrompt);
  const rawText = await callProvider(
    { systemPrompt, exampleMessages, userContent },
    settings,
    fetchImpl
  );
  const parsed = parseEnhancementResponse(rawText, cleanPrompt, {
    mode: effectiveMode,
    template: effectiveTemplate
  });
  return attachEnhancementMeta(cleanPrompt, parsed, {
    effectiveMode,
    effectiveTemplate,
    systemPrompt
  });
}

/**
 * Iteratively refine an already-optimized prompt using user feedback.
 */
export async function iterateWithSettings(
  currentPrompt,
  feedback = "",
  settings = DEFAULT_SETTINGS,
  options = {},
  fetchImpl = fetch
) {
  const cleanPrompt = stripImproveTag(currentPrompt);
  if (!cleanPrompt) return attachEnhancementMeta("", offlineEnhance("", options), options);

  const transport = getTransport(settings?.provider || "offline");
  if (transport === "offline") {
    const resolved = resolveModeAndTemplate(cleanPrompt, options);
    return attachEnhancementMeta(cleanPrompt, offlineEnhance(cleanPrompt, options), resolved);
  }

  const { systemPrompt, userContent, effectiveMode, effectiveTemplate } =
    buildIterateMessages(cleanPrompt, feedback, options);
  const rawText = await callProvider({ systemPrompt, userContent }, settings, fetchImpl);
  const parsed = parseEnhancementResponse(rawText, cleanPrompt, {
    mode: effectiveMode,
    template: effectiveTemplate
  });
  return attachEnhancementMeta(cleanPrompt, parsed, { effectiveMode, effectiveTemplate });
}

/**
 * Analyze a prompt's clarity, specificity, context, structure, and spelling.
 */
export async function analyzeWithSettings(
  prompt,
  settings = DEFAULT_SETTINGS,
  options = {},
  fetchImpl = fetch
) {
  const cleanPrompt = stripImproveTag(prompt);
  if (!cleanPrompt) return offlineAnalyze("");

  const transport = getTransport(settings?.provider || "offline");
  if (transport === "offline") return offlineAnalyze(cleanPrompt);

  const rawText = await callProvider(
    { systemPrompt: buildAnalyzePrompt(options), userContent: `Prompt to analyze:\n${cleanPrompt}` },
    settings,
    fetchImpl
  );
  return parseAnalysisResponse(rawText, cleanPrompt);
}

/**
 * Run a prompt directly against the connected AI model (used for A/B comparison).
 */
export async function runPromptWithSettings(
  { promptText, mode = "user", testContent = "" },
  settings = DEFAULT_SETTINGS,
  fetchImpl = fetch
) {
  const transport = getTransport(settings?.provider || "offline");
  if (transport === "offline") {
    throw new Error("Connect an AI model (like Qwen) in Settings to run live A/B tests.");
  }

  const systemPrompt = mode === "system" ? promptText : "";
  const userContent =
    mode === "system"
      ? testContent.trim() || "Respond according to your system prompt."
      : testContent.trim()
        ? `${promptText}\n\nContext / Input:\n${testContent.trim()}`
        : promptText;

  return callProvider({ systemPrompt, userContent }, settings, fetchImpl);
}
