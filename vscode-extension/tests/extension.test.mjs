import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { enhanceWithSettings } from "../core/providers.js";
import { PROMPT_MODES, getTemplatesForMode } from "../core/meta_prompt.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("VS Code manifest, icons, and webview assets exist and are valid", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  assert.equal(pkg.main, "./extension.js");
  assert.ok(fs.existsSync(path.join(rootDir, pkg.icon)));
  assert.ok(fs.existsSync(path.join(rootDir, "media/activity-icon.svg")));
  assert.ok(fs.existsSync(path.join(rootDir, "webview.js")));
  assert.ok(fs.existsSync(path.join(rootDir, "webview.css")));

  const cmdIds = pkg.contributes.commands.map((c) => c.command);
  assert.deepEqual(cmdIds, [
    "promptEnhancer.enhanceEditor",
    "promptEnhancer.enhanceClipboard",
    "promptEnhancer.openStudio"
  ]);
});

test("VS Code extension core modules enhance app, image, and video prompts", async () => {
  assert.ok(PROMPT_MODES.auto);
  assert.ok(PROMPT_MODES.image);
  assert.ok(PROMPT_MODES.video);
  assert.ok(getTemplatesForMode("auto").some((t) => t.id === "app_builder"));

  const res = await enhanceWithSettings(
    "build me an expense tracker app",
    { provider: "offline" },
    { mode: "auto", template: "general" }
  );
  assert.equal(res.mode, "offline");
  assert.match(res.improvedPrompt, /core features/i);
});
