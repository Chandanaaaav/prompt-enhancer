/**
 * Training dataset collection, local few-shot selection, and SFT/DPO JSONL export.
 */

export function createTrainingExample({
  id,
  originalPrompt,
  improvedPrompt,
  finalPrompt = "",
  systemPrompt = "",
  mode = "user",
  template = "general",
  provider = "qwen_ollama",
  rating = "accepted",
  timestamp = Date.now()
}) {
  const orig = String(originalPrompt || "").trim();
  const imp = String(improvedPrompt || "").trim();
  const fin = String(finalPrompt || imp).trim();
  return {
    id: id || `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    originalPrompt: orig,
    improvedPrompt: imp,
    finalPrompt: fin,
    systemPrompt: String(systemPrompt || "").trim(),
    mode: String(mode || "user"),
    template: String(template || "general"),
    provider: String(provider || "qwen_ollama"),
    rating,
    timestamp
  };
}

export function upsertTrainingExample(list, example, maxItems = 500) {
  const items = Array.isArray(list) ? [...list] : [];
  if (!example || !example.originalPrompt || !example.improvedPrompt) return items;

  const idx = items.findIndex((item) => item.id === example.id);
  if (idx >= 0) {
    items[idx] = { ...items[idx], ...example };
    return items.slice(0, maxItems);
  }
  return [example, ...items].slice(0, maxItems);
}

/**
 * Pick top user-approved examples for local in-context self-learning.
 */
export function selectFewShotExamples(
  list,
  { mode = "user", template = "general", limit = 2 } = {}
) {
  const items = Array.isArray(list) ? list : [];
  const approved = items.filter(
    (ex) =>
      (ex.rating === "good" || ex.rating === "edited") &&
      ex.originalPrompt &&
      (ex.finalPrompt || ex.improvedPrompt)
  );
  if (!approved.length) return [];

  const exact = approved.filter((ex) => ex.mode === mode && ex.template === template);
  const sameMode = approved.filter((ex) => ex.mode === mode && ex.template !== template);
  return [...exact, ...sameMode].slice(0, limit);
}

export function summarizeTrainingStats(list) {
  const items = Array.isArray(list) ? list : [];
  let positive = 0;
  let edited = 0;
  let negative = 0;
  let dpoPairs = 0;

  for (const item of items) {
    if (item.rating === "good") positive += 1;
    else if (item.rating === "edited") edited += 1;
    else if (item.rating === "bad") negative += 1;

    if (
      item.finalPrompt &&
      item.improvedPrompt &&
      item.finalPrompt.trim() !== item.improvedPrompt.trim()
    ) {
      dpoPairs += 1;
    }
  }

  return {
    total: items.length,
    positive,
    edited,
    negative,
    dpoPairs
  };
}

/**
 * Export approved/edited examples in OpenAI/Unsloth/TRL chat SFT JSONL format.
 */
export function toSftJsonl(list) {
  const items = Array.isArray(list) ? list : [];
  const lines = [];

  for (const item of items) {
    if (item.rating === "bad") continue;
    const answer = (item.finalPrompt || item.improvedPrompt || "").trim();
    if (!item.originalPrompt || !answer) continue;

    const messages = [];
    if (item.systemPrompt) {
      messages.push({ role: "system", content: item.systemPrompt });
    }
    messages.push({ role: "user", content: item.originalPrompt });
    messages.push({ role: "assistant", content: answer });

    lines.push(
      JSON.stringify({
        messages,
        meta: {
          mode: item.mode,
          template: item.template,
          provider: item.provider,
          rating: item.rating
        }
      })
    );
  }
  return lines.join("\n");
}

/**
 * Export user-edited preference pairs in TRL/Unsloth DPO JSONL format.
 */
export function toDpoJsonl(list) {
  const items = Array.isArray(list) ? list : [];
  const lines = [];

  for (const item of items) {
    const chosen = (item.finalPrompt || "").trim();
    const rejected = (item.improvedPrompt || "").trim();
    if (!item.originalPrompt || !chosen || !rejected || chosen === rejected) continue;

    lines.push(
      JSON.stringify({
        prompt: item.originalPrompt,
        chosen,
        rejected,
        meta: {
          mode: item.mode,
          template: item.template
        }
      })
    );
  }
  return lines.join("\n");
}
