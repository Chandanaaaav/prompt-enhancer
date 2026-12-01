import {
  DEFAULT_SETTINGS,
  analyzeWithSettings,
  enhanceWithSettings,
  iterateWithSettings,
  runPromptWithSettings
} from "./providers.js";

const CONTEXT_MENU_ID = "prompt-enhancer-selection";
const HISTORY_KEY = "promptHistory";
const MAX_HISTORY = 20;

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
  if (!["ENHANCE_PROMPT", "ITERATE_PROMPT", "ANALYZE_PROMPT", "AB_TEST_PROMPTS"].includes(type)) {
    return false;
  }

  (async () => {
    try {
      const settings = await getSettings();
      const options = {
        mode: message.mode || settings.mode || "auto",
        template: message.template || settings.template || "general",
        pageHost: message.pageHost || ""
      };

      if (type === "ENHANCE_PROMPT") {
        const result = await enhanceWithSettings(message.prompt || "", settings, options);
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
