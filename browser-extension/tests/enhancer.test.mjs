import test from "node:test";
import assert from "node:assert/strict";

import {
  compactEnhancedPrompt,
  offlineAnalyze,
  offlineEnhance,
  parseAnalysisResponse,
  parseEnhancementResponse,
  stripImproveTag
} from "../src/enhancer_core.js";
import {
  analyzeWithSettings,
  buildChatRequest,
  buildProviderRequest,
  compressWithSettings,
  enhanceWithSettings,
  iterateWithSettings,
  runPromptWithSettings
} from "../src/providers.js";
import {
  buildOptimizationMessages,
  detectDeveloperIntent,
  detectPromptModality,
  recommendModel,
  resolveModeAndTemplate
} from "../src/meta_prompt.js";
import {
  createTrainingExample,
  selectFewShotExamples,
  summarizeTrainingStats,
  toDpoJsonl,
  toSftJsonl,
  upsertTrainingExample
} from "../src/training_data.js";

test("stripImproveTag removes #improve case-insensitively without breaking #improvement", () => {
  assert.equal(stripImproveTag("refactor auth #improve"), "refactor auth");
  assert.equal(stripImproveTag("fix bug #IMPROVE"), "fix bug");
  assert.equal(stripImproveTag("propose an #improvement"), "propose an #improvement");
});

test("offlineEnhance fixes typos, supports system mode, and respects templates", () => {
  const typoRes = offlineEnhance("rsme tips for rooman technologies");
  assert.equal(typoRes.mode, "offline");
  assert.match(typoRes.improvedPrompt, /^Resume tips for rooman technologies\./);
  assert.ok(typoRes.changes.some((c) => c.includes("typo")));

  const sysRes = offlineEnhance("help with code reviews", { mode: "system", template: "coding" });
  assert.match(sysRes.improvedPrompt, /^Role & Objective:/);
  assert.match(sysRes.improvedPrompt, /Instructions:/);

  const conciseRes = offlineEnhance("rsme tips for rooman technologies", { template: "concise" });
  assert.equal(conciseRes.improvedPrompt, "Resume tips for rooman technologies.");
});

test("offlineAnalyze scores clarity, specificity, context, structure, and spelling", () => {
  const analysis = offlineAnalyze("rsme tips faster");
  assert.ok(analysis.overallScore >= 1 && analysis.overallScore <= 10);
  assert.ok(analysis.scores.spelling < 10);
  assert.ok(analysis.issues.some((i) => i.includes("rsme -> resume")));
  assert.ok(analysis.issues.some((i) => i.includes("faster")));
});

test("parseEnhancementResponse and parseAnalysisResponse handle JSON responses", () => {
  const fenced = '```json\n{"improvedPrompt":"Give tailored resume tips for Rooman Technologies.","changes":["Fixed typo"],"openQuestions":[]}\n```';
  const parsed = parseEnhancementResponse(fenced, "x");
  assert.equal(parsed.mode, "ai");
  assert.equal(parsed.improvedPrompt, "Give tailored resume tips for Rooman Technologies.");

  const parsedAnalysis = parseAnalysisResponse(
    JSON.stringify({
      overallScore: 8,
      scores: { clarity: 8, specificity: 8, context: 7, structure: 8, spelling: 9 },
      strengths: ["Clear"],
      issues: [],
      suggestions: []
    }),
    "x"
  );
  assert.equal(parsedAnalysis.mode, "ai");
  assert.equal(parsedAnalysis.overallScore, 8);
});

test("buildProviderRequest builds valid requests for Qwen presets and other providers", () => {
  const qwenOllama = buildProviderRequest("rsme tips", {
    provider: "qwen_ollama",
    baseUrl: "http://localhost:11434",
    model: "qwen2.5:3b"
  });
  assert.equal(qwenOllama.url, "http://localhost:11434/api/chat");

  const qwenOpenRouter = buildProviderRequest("rsme tips", {
    provider: "qwen_openrouter",
    apiKey: "or-key"
  });
  assert.equal(qwenOpenRouter.url, "https://openrouter.ai/api/v1/chat/completions");

  const qwenGroq = buildProviderRequest("rsme tips", {
    provider: "qwen_groq",
    apiKey: "gsk-key"
  });
  assert.equal(qwenGroq.url, "https://api.groq.com/openai/v1/chat/completions");

  const qwenDashscope = buildProviderRequest("rsme tips", {
    provider: "qwen_dashscope",
    apiKey: "ds-key"
  });
  assert.equal(qwenDashscope.url, "https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions");
});

test("enhanceWithSettings, analyzeWithSettings, and runPromptWithSettings handle Qwen and errors", async () => {
  const ollama403Fetch = async () => ({ ok: false, status: 403, statusText: "Forbidden", text: async () => "" });
  await assert.rejects(
    () => enhanceWithSettings("rsme tips", { provider: "qwen_ollama" }, {}, ollama403Fetch),
    /OLLAMA_ORIGINS=\*/
  );

  await assert.rejects(
    () => runPromptWithSettings({ promptText: "hi" }, { provider: "offline" }),
    /Connect an AI model/
  );

  const mockQwenFetch = async () => ({
    ok: true,
    json: async () => ({
      message: {
        content: JSON.stringify({
          improvedPrompt: "Provide tailored resume tips for applying to Rooman Technologies.",
          changes: ["Corrected spelling"],
          openQuestions: []
        })
      }
    })
  });

  const aiRes = await enhanceWithSettings(
    "rsme tips for rooman technologies",
    { provider: "qwen_ollama" },
    { mode: "user", template: "writing" },
    mockQwenFetch
  );
  assert.equal(aiRes.mode, "ai");
  assert.match(aiRes.improvedPrompt, /Rooman Technologies/);

  const analyzeRes = await analyzeWithSettings("rsme tips", { provider: "offline" });
  assert.equal(analyzeRes.mode, "offline");
  assert.ok(analyzeRes.scores.spelling < 10);

  const runOut = await runPromptWithSettings(
    { promptText: "Give resume tips", testContent: "Java backend role" },
    { provider: "qwen_ollama" },
    async () => ({ ok: true, json: async () => ({ message: { content: "1. Highlight Java APIs" } }) })
  );
  assert.equal(runOut, "1. Highlight Java APIs");
});

test("auto modality detection, image/video templates, direct text parsing, and iterate work", async () => {
  assert.equal(detectPromptModality("draw a cyberpunk cat photo in 16:9"), "image");
  assert.equal(detectPromptModality("create a cinematic video clip with camera pan"), "video");
  assert.equal(detectPromptModality("build me a todo app"), "user");

  const resolvedImg = resolveModeAndTemplate("make a portrait photo of an astronaut", {
    mode: "auto",
    template: "general"
  });
  assert.deepEqual(resolvedImg, { effectiveMode: "image", effectiveTemplate: "image_general" });

  const resolvedVid = resolveModeAndTemplate("generate a sora video of waves crashing", {
    mode: "auto",
    template: "general"
  });
  assert.deepEqual(resolvedVid, { effectiveMode: "video", effectiveTemplate: "video_single" });

  const resolvedApp = resolveModeAndTemplate("build me an expense tracker app", {
    mode: "auto",
    template: "general"
  });
  assert.deepEqual(resolvedApp, { effectiveMode: "user", effectiveTemplate: "app_builder" });

  const resolvedHostImg = resolveModeAndTemplate("neon alley cat", {
    mode: "auto",
    template: "general",
    pageHost: "www.midjourney.com"
  });
  assert.deepEqual(resolvedHostImg, { effectiveMode: "image", effectiveTemplate: "image_general" });

  const resolvedHostApp = resolveModeAndTemplate("expense tracker", {
    mode: "auto",
    template: "general",
    pageHost: "bolt.new"
  });
  assert.deepEqual(resolvedHostApp, { effectiveMode: "user", effectiveTemplate: "app_builder" });

  const directParsed = parseEnhancementResponse(
    "Optimized prompt: \"A red fox resting in dappled morning forest light.\"",
    "fox",
    { mode: "image" }
  );
  assert.equal(directParsed.mode, "ai");
  assert.equal(directParsed.improvedPrompt, "A red fox resting in dappled morning forest light.");

  const mirroredJson = parseEnhancementResponse(
    JSON.stringify({ optimizedPrompt: "Build a clean todo app with tests." }),
    "todo",
    { mode: "user" }
  );
  assert.equal(mirroredJson.mode, "ai");
  assert.equal(mirroredJson.improvedPrompt, "Build a clean todo app with tests.");

  const offlineImg = offlineEnhance("a cozy cabin in snow", { mode: "image", template: "image_general" });
  assert.match(offlineImg.improvedPrompt, /directional lighting/i);

  const offlineVid = offlineEnhance("drone flying over ocean cliffs", {
    mode: "video",
    template: "video_storyboard"
  });
  assert.match(offlineVid.improvedPrompt, /Visual continuity:/);
  assert.match(offlineVid.improvedPrompt, /Shot 1:/);

  const iterated = await iterateWithSettings(
    "A cat on a windowsill.",
    "Add golden hour lighting",
    { provider: "qwen_ollama" },
    { mode: "image" },
    async () => ({
      ok: true,
      json: async () => ({
        message: { content: "A ginger cat curled on a sunlit windowsill in warm golden hour light." }
      })
    })
  );
  assert.match(iterated.improvedPrompt, /golden hour/i);
});

test("training_data collects feedback, injects few-shot examples, and exports SFT/DPO JSONL", () => {
  let list = [];
  const ex1 = createTrainingExample({
    id: "ex-1",
    originalPrompt: "build todo app",
    improvedPrompt: "Build a todo app.",
    finalPrompt: "Build a clean todo app with persistence and tests.",
    systemPrompt: "sys",
    mode: "user",
    template: "app_builder",
    rating: "edited"
  });
  const ex2 = createTrainingExample({
    id: "ex-2",
    originalPrompt: "bad input",
    improvedPrompt: "bad output",
    mode: "user",
    template: "general",
    rating: "bad"
  });
  list = upsertTrainingExample(list, ex1);
  list = upsertTrainingExample(list, ex2);

  const stats = summarizeTrainingStats(list);
  assert.equal(stats.total, 2);
  assert.equal(stats.edited, 1);
  assert.equal(stats.negative, 1);
  assert.equal(stats.dpoPairs, 1);

  const fewShot = selectFewShotExamples(list, { mode: "user", template: "app_builder" });
  assert.equal(fewShot.length, 1);
  const msgs = buildOptimizationMessages("build notes app", {
    mode: "user",
    template: "app_builder",
    fewShotExamples: fewShot
  });
  assert.match(msgs.systemPrompt, /User-Approved Example 1/);

  const sft = toSftJsonl(list);
  assert.match(sft, /Build a clean todo app with persistence and tests/);
  assert.doesNotMatch(sft, /bad output/);

  const dpo = toDpoJsonl(list);
  assert.match(dpo, /"chosen":"Build a clean todo app with persistence and tests\."/);
  assert.match(dpo, /"rejected":"Build a todo app\."/);
});

test("recommendModel and compactEnhancedPrompt provide automatic model routing and token compaction", async () => {
  assert.equal(recommendModel("summarize README.md briefly").tier, "haiku");
  assert.equal(
    recommendModel("build todo app", { effectiveMode: "user", effectiveTemplate: "app_builder" }).tier,
    "sonnet"
  );
  assert.equal(
    recommendModel("redesign distributed architecture and fix race condition").tier,
    "opus"
  );
  assert.equal(recommendModel("sunset", { effectiveMode: "image" }).tier, "image");

  const compacted = compactEnhancedPrompt(
    "Please kindly fix `auth.js` for {{env}} in order to stop crashes."
  );
  assert.equal(compacted, "fix `auth.js` for {{env}} to stop crashes.");

  const res = await enhanceWithSettings("summarize README", { provider: "offline" }, { mode: "auto" });
  assert.equal(res.recommendedModel.tier, "haiku");
  assert.ok(res.tokenStats.improvedTokens >= 1);
});

test("developer XML prompt wrapping, example turn injection, and <result> extraction work", async () => {
  assert.equal(detectDeveloperIntent("fix my login bug its not working after i added jwt"), "debug");

  const msgs = buildOptimizationMessages("fix my login bug its not working after i added jwt", {
    mode: "auto",
    template: "general"
  });
  assert.match(msgs.systemPrompt, /You are Prompt Enhancer, a rewriting tool for developers/);
  assert.match(msgs.systemPrompt, /separate "Needed:" line/);
  assert.match(msgs.systemPrompt, /overview, main components, data flow/);
  assert.equal(msgs.exampleMessages.length, 2);
  assert.match(msgs.userContent, /^INTENT: debug\n<prompt>/);

  const explainMsgs = buildOptimizationMessages("tell me how this project works", {
    mode: "auto",
    template: "general"
  });
  assert.equal(explainMsgs.intent, "explain");
  assert.match(explainMsgs.exampleMessages[0].content, /^INTENT: explain/);

  const req = buildChatRequest(msgs, { provider: "qwen_ollama" });
  const parsedBody = JSON.parse(req.init.body);
  assert.equal(parsedBody.options.temperature, 0);
  assert.equal(parsedBody.messages.length, 4); // system + 2 example turns + real prompt

  const xmlRes = parseEnhancementResponse(
    "<result>Debug and fix the login failure after adding JWT authentication.</result>",
    "login bug"
  );
  assert.equal(
    xmlRes.improvedPrompt,
    "Debug and fix the login failure after adding JWT authentication."
  );

  const compressed = await compressWithSettings(
    "Could you please kindly explain how auth works? Thank you in advance!",
    { provider: "qwen_ollama" },
    async () => ({
      ok: true,
      json: async () => ({
        message: { content: "<result>Explain how auth works.</result>" }
      })
    })
  );
  assert.equal(compressed.improvedPrompt, "Explain how auth works.");

  const offlineComp = await compressWithSettings(
    "Kindly fix `auth.js` in order to work.",
    { provider: "offline" }
  );
  assert.equal(offlineComp.improvedPrompt, "fix `auth.js` to work.");
});
