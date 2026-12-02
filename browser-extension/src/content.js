(() => {
  if (window.__promptEnhancerLoaded) return;
  window.__promptEnhancerLoaded = true;

  let activeTarget = null;
  let lastOriginal = null;
  let toastTimer = null;
  let quickModeIndex = 0;

  const QUICK_MODES = [
    { label: "Auto", mode: null, template: null },
    { label: "App", mode: "user", template: "app_builder" },
    { label: "Image", mode: "image", template: "image_general" },
    { label: "Video", mode: "video", template: "video_single" },
    { label: "System", mode: "system", template: "output_format" }
  ];

  const bar = document.createElement("div");
  bar.id = "pe-universal-bar";
  bar.style.display = "none";

  const modeBtn = document.createElement("button");
  modeBtn.id = "pe-mode-cycle";
  modeBtn.type = "button";
  modeBtn.textContent = QUICK_MODES[0].label;
  modeBtn.title = "Click to switch mode (Auto / App / Image / Video / System)";

  const btn = document.createElement("button");
  btn.id = "pe-universal-btn";
  btn.type = "button";
  btn.textContent = "✨ Enhance";
  btn.title = "Enhance prompt (Alt+E)";

  bar.appendChild(modeBtn);
  bar.appendChild(btn);

  const toast = document.createElement("div");
  toast.id = "pe-universal-toast";
  toast.style.display = "none";

  function ensureMounted() {
    if (!document.body) return;
    if (!bar.isConnected) document.body.appendChild(bar);
    if (!toast.isConnected) document.body.appendChild(toast);
  }

  function resolveEditableTarget(el) {
    if (!el || !(el instanceof HTMLElement)) return null;
    if (bar.contains(el) || toast.contains(el)) return null;
    if (el.tagName === "TEXTAREA") return !el.disabled && !el.readOnly ? el : null;
    if (el.tagName === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      return (t === "text" || t === "search") && !el.disabled && !el.readOnly ? el : null;
    }
    if (el.isContentEditable || el.getAttribute("role") === "textbox") {
      let root = el;
      while (
        root.parentElement &&
        root.parentElement.isContentEditable &&
        root.parentElement.getAttribute("contenteditable") !== "false"
      ) {
        root = root.parentElement;
      }
      return root.getAttribute("contenteditable") !== "false" ? root : null;
    }
    return null;
  }

  function findPrimaryEditable() {
    const active = resolveEditableTarget(document.activeElement);
    if (active) return active;
    if (activeTarget && activeTarget.isConnected) {
      const resolved = resolveEditableTarget(activeTarget);
      if (resolved) return resolved;
    }
    const candidates = Array.from(
      document.querySelectorAll(
        'textarea, [contenteditable="true"], [role="textbox"]'
      )
    ).filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width >= 160 && rect.height >= 24 && resolveEditableTarget(el);
    });
    return candidates[candidates.length - 1] || null;
  }

  function getPromptText(el) {
    if (!el) return "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      return el.value || "";
    }
    return el.innerText || el.textContent || "";
  }

  function setPromptText(el, text) {
    if (!el) return;
    el.focus();

    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto =
        el.tagName === "TEXTAREA"
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      if (descriptor && typeof descriptor.set === "function") {
        descriptor.set.call(el, text);
      } else {
        el.value = text;
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return;
    }

    // Contenteditable editors (ProseMirror on ChatGPT/Claude, Quill on Gemini, etc.)
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(el);
      selection.removeAllRanges();
      selection.addRange(range);
    }

    let inserted = false;
    try {
      inserted = document.execCommand("insertText", false, text);
    } catch {
      inserted = false;
    }

    if (!inserted || getPromptText(el).trim() !== text.trim()) {
      el.innerText = text;
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          cancelable: true,
          inputType: "insertText",
          data: text
        })
      );
    }
  }

  function positionButton() {
    ensureMounted();
    if (!activeTarget || !activeTarget.isConnected) {
      bar.style.display = "none";
      return;
    }
    const rect = activeTarget.getBoundingClientRect();
    if (rect.width < 120 || rect.height < 20) {
      bar.style.display = "none";
      return;
    }

    bar.style.display = "inline-flex";
    const barWidth = bar.offsetWidth || 148;
    const top =
      rect.top >= 38
        ? rect.top - 34
        : Math.min(window.innerHeight - 38, rect.bottom + 6);
    const left = Math.max(8, Math.min(window.innerWidth - barWidth - 8, rect.right - barWidth));
    bar.style.top = `${top}px`;
    bar.style.left = `${left}px`;
  }

  function showToast({ title, body, canUndo = false, isError = false, exampleId = "" }) {
    ensureMounted();
    toast.innerHTML = "";
    toast.className = isError ? "pe-error" : "";

    const header = document.createElement("div");
    header.className = "pe-toast-header";
    const titleEl = document.createElement("strong");
    titleEl.textContent = title;
    header.appendChild(titleEl);

    const actions = document.createElement("div");
    actions.className = "pe-toast-actions";
    if (exampleId) {
      const rateGood = document.createElement("button");
      rateGood.type = "button";
      rateGood.textContent = "👍";
      rateGood.title = "Save as good training example";
      rateGood.addEventListener("click", () => {
        chrome.runtime
          .sendMessage({ type: "RATE_TRAINING_EXAMPLE", exampleId, rating: "good" })
          .catch(() => {});
        rateGood.textContent = "👍 Saved";
        rateGood.disabled = true;
      });
      actions.appendChild(rateGood);

      const rateBad = document.createElement("button");
      rateBad.type = "button";
      rateBad.textContent = "👎";
      rateBad.title = "Mark as needs improvement";
      rateBad.addEventListener("click", () => {
        chrome.runtime
          .sendMessage({ type: "RATE_TRAINING_EXAMPLE", exampleId, rating: "bad" })
          .catch(() => {});
        rateBad.textContent = "👎 Noted";
        rateBad.disabled = true;
      });
      actions.appendChild(rateBad);
    }

    if (canUndo && lastOriginal) {
      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.textContent = "Undo";
      undoBtn.addEventListener("click", () => {
        if (lastOriginal?.el?.isConnected) {
          setPromptText(lastOriginal.el, lastOriginal.text);
        }
        if (exampleId) {
          chrome.runtime
            .sendMessage({ type: "RATE_TRAINING_EXAMPLE", exampleId, rating: "bad" })
            .catch(() => {});
        }
        toast.style.display = "none";
      });
      actions.appendChild(undoBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => {
      toast.style.display = "none";
    });
    actions.appendChild(closeBtn);

    header.appendChild(actions);
    toast.appendChild(header);

    if (body) {
      const bodyEl = document.createElement("div");
      bodyEl.className = "pe-toast-body";
      bodyEl.textContent = body;
      toast.appendChild(bodyEl);
    }

    toast.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.display = "none";
    }, 9000);
  }

  async function enhanceTarget(target, fallbackText = "") {
    const el = target || findPrimaryEditable();
    const rawText = (el ? getPromptText(el) : "") || fallbackText;
    if (!rawText.trim()) {
      showToast({
        title: "Prompt Enhancer",
        body: "Type or select a prompt first.",
        isError: true
      });
      return;
    }

    btn.disabled = true;
    modeBtn.disabled = true;
    btn.textContent = "Enhancing...";

    try {
      const quick = QUICK_MODES[quickModeIndex];
      const payload = {
        type: "ENHANCE_PROMPT",
        prompt: rawText,
        pageHost: window.location.hostname || ""
      };
      if (quick?.mode) payload.mode = quick.mode;
      if (quick?.template) payload.template = quick.template;

      const response = await chrome.runtime.sendMessage(payload);

      if (!response?.ok || !response.result?.improvedPrompt) {
        throw new Error(response?.error || "Could not enhance prompt.");
      }

      const { improvedPrompt, changes, openQuestions, mode, exampleId, tokenStats, recommendedModel } =
        response.result;
      if (el) {
        lastOriginal = { el, text: rawText };
        setPromptText(el, improvedPrompt);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(improvedPrompt);
      }

      const summaryParts = [];
      if (tokenStats?.improvedTokens) {
        summaryParts.push(`~${tokenStats.improvedTokens} tokens`);
      }
      if (recommendedModel?.tier) {
        summaryParts.push(`Model: ${recommendedModel.tier} (${recommendedModel.switchCommand})`);
      }
      if (changes?.length) summaryParts.push(changes.slice(0, 2).join(" • "));
      if (openQuestions?.length) summaryParts.push(`Questions: ${openQuestions.join(" ")}`);

      showToast({
        title:
          mode === "offline"
            ? "Offline fallback (connect Qwen in popup)"
            : "Enhanced with AI",
        body:
          summaryParts.join("\n") ||
          (el ? "Prompt updated in box." : "Copied improved prompt to clipboard."),
        canUndo: Boolean(el),
        exampleId: exampleId || ""
      });
    } catch (err) {
      const rawMsg =
        err && typeof err.message === "string" && err.message
          ? err.message
          : "Enhancement failed.";
      const friendlyMsg = /Extension context invalidated/i.test(rawMsg)
        ? "Extension was updated — refresh this page (Ctrl+R) to reconnect."
        : rawMsg;
      showToast({
        title: "Prompt Enhancer Error",
        body: friendlyMsg,
        isError: true
      });
    } finally {
      btn.disabled = false;
      modeBtn.disabled = false;
      btn.textContent = "✨ Enhance";
      positionButton();
    }
  }

  bar.addEventListener("mousedown", (event) => {
    // Prevent stealing focus from the target editor before reading it.
    event.preventDefault();
  });

  modeBtn.addEventListener("click", () => {
    quickModeIndex = (quickModeIndex + 1) % QUICK_MODES.length;
    modeBtn.textContent = QUICK_MODES[quickModeIndex].label;
    positionButton();
  });

  btn.addEventListener("click", () => {
    enhanceTarget(activeTarget);
  });

  const AI_CHAT_HOST_RE =
    /(?:^|\.)(claude\.ai|chatgpt\.com|chat\.openai\.com|gemini\.google\.com|perplexity\.ai|chat\.deepseek\.com|deepseek\.com|copilot\.microsoft\.com|grok\.com|poe\.com)$/i;

  function isAiChatHost() {
    return AI_CHAT_HOST_RE.test(window.location.hostname || "");
  }

  function syncActiveTarget() {
    const focused = resolveEditableTarget(document.activeElement);
    if (focused) {
      activeTarget = focused;
      positionButton();
      return;
    }
    if (activeTarget && activeTarget.isConnected) {
      const resolved = resolveEditableTarget(activeTarget);
      if (resolved) {
        activeTarget = resolved;
        positionButton();
        return;
      }
    }
    if (isAiChatHost()) {
      const primary = findPrimaryEditable();
      if (primary) {
        activeTarget = primary;
        positionButton();
        return;
      }
    }
    activeTarget = null;
    bar.style.display = "none";
  }

  document.addEventListener(
    "focusin",
    (event) => {
      const target = event.target;
      const resolved = resolveEditableTarget(target);
      if (resolved) {
        activeTarget = resolved;
        positionButton();
      } else if (!bar.contains(target) && !toast.contains(target)) {
        if (isAiChatHost()) {
          const primary = findPrimaryEditable();
          if (primary) {
            activeTarget = primary;
            positionButton();
            return;
          }
        }
        activeTarget = null;
        bar.style.display = "none";
      }
    },
    true
  );

  window.addEventListener("scroll", positionButton, true);
  window.addEventListener("resize", positionButton, true);
  document.addEventListener("input", positionButton, true);

  if (typeof MutationObserver === "function" && isAiChatHost() && document.body) {
    let syncTimer = null;
    const observer = new MutationObserver(() => {
      if (syncTimer) return;
      syncTimer = setTimeout(() => {
        syncTimer = null;
        if (!activeTarget || !activeTarget.isConnected) {
          syncActiveTarget();
        }
      }, 180);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  syncActiveTarget();

  if (chrome?.runtime?.onMessage?.addListener) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message?.type === "TRIGGER_ENHANCE_ACTIVE") {
        enhanceTarget(activeTarget, message.selectionText || "");
      }
    });
  }
})();
