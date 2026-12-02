import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compressWithSettings, enhanceWithSettings } from "../browser-extension/src/providers.js";
import { selectFewShotExamples } from "../browser-extension/src/training_data.js";

const SHARED_STATE_FILE = path.join(os.homedir(), ".prompt-enhancer-shared.json");

function readSharedState() {
  try {
    if (!fs.existsSync(SHARED_STATE_FILE)) return {};
    const parsed = JSON.parse(fs.readFileSync(SHARED_STATE_FILE, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function readStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
}

function parseArgs(argv) {
  const opts = {
    provider: "qwen_ollama",
    model: "qwen2.5:3b",
    baseUrl: "http://localhost:11434",
    mode: "auto",
    template: "general",
    fallbackOffline: true
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--provider" && next) {
      opts.provider = next;
      i += 1;
    } else if (arg === "--model" && next) {
      opts.model = next;
      i += 1;
    } else if (arg === "--base-url" && next) {
      opts.baseUrl = next;
      i += 1;
    } else if (arg === "--mode" && next) {
      opts.mode = next;
      i += 1;
    } else if (arg === "--template" && next) {
      opts.template = next;
      i += 1;
    } else if (arg === "--no-fallback") {
      opts.fallbackOffline = false;
    }
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const rawInput = (await readStdin()).trim();
  if (!rawInput) {
    process.stdout.write(
      JSON.stringify({ ok: false, error: "No prompt text provided." })
    );
    return;
  }

  const shared = readSharedState();
  const settings = {
    provider: opts.provider,
    model:
      shared.provider === opts.provider && shared.model ? shared.model : opts.model,
    baseUrl:
      shared.provider === opts.provider && shared.baseUrl ? shared.baseUrl : opts.baseUrl,
    mode: opts.mode,
    template: opts.template
  };
  const fewShotExamples = selectFewShotExamples(shared.training || [], {
    mode: opts.mode === "auto" ? "user" : opts.mode,
    template: opts.template
  });

  try {
    const result =
      opts.mode === "token_optimize"
        ? await compressWithSettings(rawInput, settings)
        : await enhanceWithSettings(rawInput, settings, {
            mode: opts.mode,
            template: opts.template,
            fewShotExamples
          });
    process.stdout.write(JSON.stringify({ ok: true, usedFallback: false, ...result }));
  } catch (err) {
    if (opts.fallbackOffline && opts.provider !== "offline") {
      const fallback = await enhanceWithSettings(
        rawInput,
        { provider: "offline", mode: opts.mode, template: opts.template },
        { mode: opts.mode, template: opts.template }
      );
      process.stdout.write(
        JSON.stringify({
          ok: true,
          usedFallback: true,
          fallbackReason: err?.message || String(err),
          ...fallback
        })
      );
      return;
    }
    process.stdout.write(
      JSON.stringify({ ok: false, error: err?.message || String(err) })
    );
    process.exitCode = 1;
  }
}

main();
