import {
  DEFAULT_SETTINGS,
  analyzeWithSettings,
  enhanceWithSettings,
  iterateWithSettings,
  runPromptWithSettings
} from "./providers.js";
import {
  createTrainingExample,
  selectFewShotExamples,
  summarizeTrainingStats,
  toDpoJsonl,
  toSftJsonl,
  upsertTrainingExample
} from "./training_data.js";

const CONTEXT_MENU_ID = "prompt-enhancer-selection";
const HISTORY_KEY = "promptHistory";
const TRAINING_KEY = "trainingExamples";
const MAX_HISTORY = 20;

async function getTrainingList() {
  const data = await chrome.storage.local.get({ [TRAINING_KEY]: [] });
  return Array.isArray(data[TRAINING_KEY]) ? data[TRAINING_KEY] : [];
}

async function saveTrainingList(list) {
  await chrome.storage.local.set({ [TRAINING_KEY]: list });
}

async function getSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function appendHistory(entry) {
  const data = await chrome.storage.local.get({ [HISTORY_KEY]: [] });
  const list = Array.isArray(data[HISTORY_KEY]) ? data[HISTORY_KEY] : [];
  list.unshift({ ...entry, timestamp: Date.now() });
  await chrome.storage.local.set({ [HISTORY_KEY]: list.slice(0, MAX_HISTORY) });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: "Enhance prompt with Prompt Enhancer",
      contexts: ["editable", "selection"]
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !tab?.id) return;
  chrome.tabs
    .sendMessage(tab.id, {
      type: "TRIGGER_ENHANCE_ACTIVE",
      selectionText: info.selectionText || ""
    })
    .catch(() => {});
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "enhance-active-prompt") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "TRIGGER_ENHANCE_ACTIVE" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;
  const handled = [
    "ENHANCE_PROMPT",
    "ITERATE_PROMPT",
    "ANALYZE_PROMPT",
    "AB_TEST_PROMPTS",
    "RATE_TRAINING_EXAMPLE",
    "GET_TRAINING_DATA",
    "EXPORT_TRAINING_DATA",
    "CLEAR_TRAINING_DATA"
  ];
  if (!handled.includes(type)) {
    return false;
  }

  (async () => {
    try {
      if (type === "GET_TRAINING_DATA") {
        const list = await getTrainingList();
        sendResponse({ ok: true, stats: summarizeTrainingStats(list) });
        return;
      }

      if (type === "CLEAR_TRAINING_DATA") {
        await saveTrainingList([]);
        sendResponse({ ok: true, stats: summarizeTrainingStats([]) });
        return;
      }

      if (type === "EXPORT_TRAINING_DATA") {
        const list = await getTrainingList();
        const format = message.format === "dpo" ? "dpo" : "sft";
        const jsonl = format === "dpo" ? toDpoJsonl(list) : toSftJsonl(list);
        sendResponse({
          ok: true,
          format,
          jsonl,
          stats: summarizeTrainingStats(list)
        });
        return;
      }

      if (type === "RATE_TRAINING_EXAMPLE") {
        const list = await getTrainingList();
        const existing = list.find((item) => item.id === message.exampleId);
        let updated = list;
        if (existing) {
          const nextRating =
            message.finalPrompt &&
            message.finalPrompt.trim() &&
            message.finalPrompt.trim() !== existing.improvedPrompt
              ? "edited"
              : message.rating || existing.rating;
          updated = upsertTrainingExample(list, {
            ...existing,
            rating: nextRating,
            finalPrompt: (message.finalPrompt || existing.finalPrompt || existing.improvedPrompt).trim()
          });
          await saveTrainingList(updated);
        }
        sendResponse({ ok: true, stats: summarizeTrainingStats(updated) });
        return;
      }

      const settings = await getSettings();
      const options = {
        mode: message.mode || settings.mode || "auto",
        template: message.template || settings.template || "general",
        pageHost: message.pageHost || ""
      };

      if (type === "ENHANCE_PROMPT") {
        const trainingList = await getTrainingList();
        const fewShotExamples = selectFewShotExamples(trainingList, {
          mode: options.mode === "auto" ? "user" : options.mode,
          template: options.template
        });
        const result = await enhanceWithSettings(message.prompt || "", settings, {
          ...options,
          fewShotExamples
        });
        if (result?.improvedPrompt) {
          await appendHistory({
            original: String(message.prompt || "").trim(),
            improved: result.improvedPrompt,
            mode: result.effectiveMode || options.mode,
            template: result.effectiveTemplate || options.template,
            provider: settings.provider
          });
          const ex = createTrainingExample({
            originalPrompt: message.prompt || "",
            improvedPrompt: result.improvedPrompt,
            systemPrompt: result.systemPrompt || "",
            mode: result.effectiveMode || options.mode,
            template: result.effectiveTemplate || options.template,
            provider: settings.provider,
            rating: "accepted"
          });
          await saveTrainingList(upsertTrainingExample(trainingList, ex));
          result.exampleId = ex.id;
        }
        sendResponse({ ok: true, result });
        return;
      }

      if (type === "ITERATE_PROMPT") {
        const result = await iterateWithSettings(
          message.prompt || "",
          message.feedback || "",
          settings,
          options
        );
        if (result?.improvedPrompt) {
          await appendHistory({
            original: String(message.prompt || "").trim(),
            improved: result.improvedPrompt,
            mode: options.mode,
            template: options.template,
            provider: settings.provider
          });
        }
        sendResponse({ ok: true, result });
        return;
      }

      if (type === "ANALYZE_PROMPT") {
        const result = await analyzeWithSettings(message.prompt || "", settings, options);
        sendResponse({ ok: true, result });
        return;
      }

      if (type === "AB_TEST_PROMPTS") {
        const [originalOut, improvedOut] = await Promise.all([
          runPromptWithSettings(
            {
              promptText: message.originalPrompt || "",
              mode: options.mode,
              testContent: message.testContent || ""
            },
            settings
          ),
          runPromptWithSettings(
            {
              promptText: message.improvedPrompt || "",
              mode: options.mode,
              testContent: message.testContent || ""
            },
            settings
          )
        ]);
        sendResponse({ ok: true, result: { originalOut, improvedOut } });
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : "Request failed."
      });
    }
  })();

  return true;
});
