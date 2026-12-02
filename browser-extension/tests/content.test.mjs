import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const contentJsPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../src/content.js"
);
const CONTENT_JS = fs.readFileSync(contentJsPath, "utf8");

function createMockEnv({ hostname = "claude.ai", initialPrompt = "" } = {}) {
  class MockHTMLElement {
    constructor(tagName) {
      this.tagName = tagName.toUpperCase();
      this.id = "";
      this.className = "";
      this.style = {};
      this.children = [];
      this.parentElement = null;
      this.listeners = new Map();
      this.attributes = new Map();
      this.isConnected = false;
      this.isContentEditable = false;
      this.disabled = false;
      this.readOnly = false;
      this.textContent = "";
      this.innerText = "";
      this.value = "";
      this._rect = { top: 200, bottom: 260, left: 100, right: 600, width: 500, height: 60 };
    }
    set innerHTML(val) {
      if (val === "") this.children = [];
    }
    setAttribute(k, v) {
      this.attributes.set(k, String(v));
      if (k === "contenteditable" && v !== "false") this.isContentEditable = true;
    }
    getAttribute(k) {
      return this.attributes.get(k) ?? null;
    }
    getBoundingClientRect() {
      return this._rect;
    }
    appendChild(child) {
      child.parentElement = this;
      child.isConnected = this.isConnected || this.tagName === "BODY";
      const markConnected = (node, state) => {
        node.isConnected = state;
        node.children.forEach((c) => markConnected(c, state));
      };
      markConnected(child, child.isConnected);
      this.children.push(child);
      return child;
    }
    contains(el) {
      if (!el) return false;
      if (el === this) return true;
      return this.children.some((c) => c.contains(el));
    }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (sel.startsWith("#") && cur.id === sel.slice(1)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    async trigger(type, event = { preventDefault() {} }) {
      const list = this.listeners.get(type) || [];
      for (const fn of list) {
        await fn(event);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    focus() {
      doc.activeElement = this;
    }
    dispatchEvent() {}
  }

  const body = new MockHTMLElement("body");
  body.isConnected = true;

  const composer = new MockHTMLElement("div");
  composer.setAttribute("contenteditable", "true");
  composer.setAttribute("role", "textbox");
  composer.innerText = initialPrompt;
  const nestedParagraph = new MockHTMLElement("p");
  nestedParagraph.isContentEditable = true;
  nestedParagraph.innerText = initialPrompt;
  composer.appendChild(nestedParagraph);
  body.appendChild(composer);

  const docListeners = new Map();
  const doc = {
    body,
    activeElement: null,
    createElement: (tag) => new MockHTMLElement(tag),
    createRange: () => ({ selectNodeContents() {} }),
    querySelectorAll: () => [composer],
    execCommand: (_cmd, _ui, text) => {
      composer.innerText = text;
      nestedParagraph.innerText = text;
      return true;
    },
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    }
  };

  const sentMessages = [];
  let runtimeResponder = async () => ({
    ok: true,
    result: {
      improvedPrompt: "Enhanced prompt output.",
      changes: ["Optimized user prompt"],
      openQuestions: [],
      mode: "ai",
      exampleId: "ex-1"
    }
  });

  const win = {
    location: { hostname },
    innerWidth: 1200,
    innerHeight: 800,
    HTMLElement: MockHTMLElement,
    HTMLTextAreaElement: MockHTMLElement,
    HTMLInputElement: MockHTMLElement,
    InputEvent: class InputEvent {},
    Event: class Event {},
    getSelection: () => ({ removeAllRanges() {}, addRange() {} }),
    addEventListener() {},
    document: doc
  };
  win.window = win;

  const chrome = {
    runtime: {
      sendMessage: async (msg) => {
        sentMessages.push(msg);
        return runtimeResponder(msg);
      },
      onMessage: { addListener() {} }
    }
  };

  vm.runInNewContext(CONTENT_JS, {
    window: win,
    document: doc,
    HTMLElement: MockHTMLElement,
    HTMLTextAreaElement: MockHTMLElement,
    HTMLInputElement: MockHTMLElement,
    InputEvent: win.InputEvent,
    Event: win.Event,
    chrome,
    navigator: {},
    setTimeout: (fn, ms, ...args) => {
      const t = setTimeout(fn, ms, ...args);
      if (typeof t.unref === "function") t.unref();
      return t;
    },
    clearTimeout
  });

  const bar = body.children.find((c) => c.id === "pe-universal-bar");
  const toast = body.children.find((c) => c.id === "pe-universal-toast");
  const modeBtn = bar.children.find((c) => c.id === "pe-mode-cycle");
  const enhanceBtn = bar.children.find((c) => c.id === "pe-universal-btn");

  return {
    composer,
    nestedParagraph,
    bar,
    toast,
    modeBtn,
    enhanceBtn,
    sentMessages,
    setResponder(fn) {
      runtimeResponder = fn;
    },
    async focusNested() {
      const listeners = docListeners.get("focusin") || [];
      for (const fn of listeners) await fn({ target: nestedParagraph });
    }
  };
}

test("content.js attaches floating Enhance pill on claude.ai and enhances with Undo & rating", async () => {
  const env = createMockEnv({ hostname: "claude.ai", initialPrompt: "i need to do testing" });
  assert.equal(env.bar.style.display, "inline-flex");
  assert.equal(env.modeBtn.textContent, "Auto");

  await env.focusNested();
  await env.modeBtn.trigger("click");
  assert.equal(env.modeBtn.textContent, "App");

  await env.enhanceBtn.trigger("click");
  assert.equal(env.sentMessages[0].pageHost, "claude.ai");
  assert.equal(env.sentMessages[0].template, "app_builder");
  assert.equal(env.composer.innerText, "Enhanced prompt output.");
  assert.equal(env.toast.style.display, "block");

  const header = env.toast.children[0];
  const actions = header.children[1];
  const labels = actions.children.map((b) => b.textContent);
  assert.deepEqual(labels, ["👍", "👎", "Undo", "×"]);

  const undoBtn = actions.children.find((b) => b.textContent === "Undo");
  await undoBtn.trigger("click");
  assert.equal(env.composer.innerText, "i need to do testing");
});

test("content.js handles empty input and invalidated extension context errors cleanly", async () => {
  const env = createMockEnv({ hostname: "claude.ai", initialPrompt: "   " });
  await env.enhanceBtn.trigger("click");
  assert.equal(env.toast.className, "pe-error");
  assert.match(env.toast.children[1].textContent, /Type or select a prompt first/);

  env.composer.innerText = "build todo app";
  env.setResponder(async () => {
    throw new Error("Extension context invalidated.");
  });
  await env.enhanceBtn.trigger("click");
  assert.equal(env.toast.className, "pe-error");
  assert.match(env.toast.children[1].textContent, /refresh this page/i);
});
