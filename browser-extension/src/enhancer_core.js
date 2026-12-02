import { resolveModeAndTemplate } from "./meta_prompt.js";

const COMMON_TYPOS = new Map([
  ["rsme", "resume"],
  ["resme", "resume"],
  ["resueme", "resume"],
  ["teh", "the"],
  ["adn", "and"],
  ["wiht", "with"],
  ["taht", "that"],
  ["plz", "please"],
  ["pls", "please"],
  ["u", "you"],
  ["ur", "your"],
  ["evry", "every"],
  ["langauge", "language"],
  ["pyhton", "Python"],
  ["javscript", "JavaScript"],
  ["repsonse", "response"],
  ["optmize", "optimize"],
  ["enhnace", "enhance"]
]);

const VAGUE_TERM_QUESTIONS = new Map([
  ["better", "What specific improvement matters most (readability, accuracy, UX, or maintainability)?"],
  ["fast", "What latency or runtime target do you want to meet?"],
  ["faster", "What performance bottleneck or target speed should be optimized?"],
  ["good", "What acceptance criteria define a good result here?"],
  ["clean", "Which style or structure conventions should the output follow?"],
  ["cleaner", "What should be simplified or refactored without changing behavior?"],
  ["optimize", "What metric should be optimized (speed, memory, bundle size, or cost)?"]
]);

/**
 * Strip an optional trailing/inline #improve tag without altering core wording.
 */
export function stripImproveTag(text) {
  return String(text || "")
    .replace(/(^|\s)#improve\b/gi, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function fixCommonTypos(text) {
  let fixedCount = 0;
  const matched = [];
  const fixed = text.replace(/\b[a-zA-Z]+\b/g, (word) => {
    const replacement = COMMON_TYPOS.get(word.toLowerCase());
    if (!replacement) return word;
    fixedCount += 1;
    matched.push(`${word} -> ${replacement}`);
    if (word[0] === word[0].toUpperCase() && replacement[0] === replacement[0].toLowerCase()) {
      return replacement[0].toUpperCase() + replacement.slice(1);
    }
    return replacement;
  });
  return { fixed, fixedCount, matched };
}

function extractSteps(prompt) {
  const parts = prompt
    .split(/\s*(?:;|\bthen\b|\band then\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) return parts;

  const andParts = prompt
    .split(/\s+and\s+/i)
    .map((p) => p.trim())
    .filter((p) => p.split(/\s+/).length >= 3);
  return andParts.length > 1 ? andParts : [];
}

function collectVagueTerms(text) {
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  const questions = [];
  const foundTerms = [];
  for (const word of words) {
    const question = VAGUE_TERM_QUESTIONS.get(word);
    if (question && !questions.includes(question)) {
      questions.push(question);
      foundTerms.push(word);
      if (questions.length >= 3) break;
    }
  }
  return { questions, foundTerms };
}

/**
 * Built-in offline enhancer supporting text, system, image, and video modes.
 */
export function offlineEnhance(
  rawPrompt,
  { mode = "user", template = "general", pageHost = "" } = {}
) {
  const cleaned = stripImproveTag(rawPrompt);
  if (!cleaned) {
    return {
      improvedPrompt: "",
      changes: [],
      openQuestions: ["Please enter a prompt to enhance."],
      mode: "offline"
    };
  }

  const { effectiveMode, effectiveTemplate } = resolveModeAndTemplate(cleaned, {
    mode,
    template,
    pageHost
  });
  const { fixed, fixedCount } = fixCommonTypos(cleaned);
  const capitalized = fixed.charAt(0).toUpperCase() + fixed.slice(1);
  const { questions: openQuestions } = collectVagueTerms(fixed);
  const steps = extractSteps(capitalized);
  const baseSentence = capitalized.replace(/[.?!]+$/, "");

  let improvedPrompt = "";
  if (effectiveMode === "system") {
    const body =
      steps.length > 1
        ? steps.map((s, i) => `${i + 1}. ${s.charAt(0).toUpperCase() + s.slice(1)}`).join("\n")
        : baseSentence;
    improvedPrompt = [
      "Role & Objective:",
      `You are a focused assistant helping with: ${baseSentence}.`,
      "",
      "Instructions:",
      body,
      "",
      "Output Requirements:",
      "- Keep responses accurate, concise, and strictly within the stated scope.",
      "- Ask brief clarifying questions if critical details are missing."
    ].join("\n");
  } else if (effectiveMode === "image") {
    if (effectiveTemplate === "image_edit") {
      improvedPrompt = `${baseSentence}, while preserving the original subject identity, natural lighting, perspective, and unaffected background details.`;
    } else if (effectiveTemplate === "image_photography") {
      improvedPrompt = `${baseSentence}, captured in a natural-light composition with crisp subject focus, shallow depth of field, authentic surface textures, and balanced color tones.`;
    } else {
      improvedPrompt = `${baseSentence}, set within a clearly layered foreground and background environment, illuminated by soft directional lighting with natural textures, cohesive colors, and balanced composition.`;
    }
  } else if (effectiveMode === "video") {
    if (effectiveTemplate === "video_storyboard") {
      improvedPrompt = [
        `Visual continuity: Keep the primary subject, setting, lighting direction, and color palette consistent across cuts for: ${baseSentence}.`,
        `Shot 1: Establish the scene with a wide framing and natural ambient motion as the main action begins.`,
        `Shot 2: Cut smoothly to a closer tracking shot highlighting physical texture, expression, and purposeful movement.`
      ].join("\n");
    } else if (effectiveTemplate === "video_i2v") {
      improvedPrompt = `Animate the reference scene naturally: ${baseSentence}, starting smoothly from the initial pose with subtle ambient motion in hair, fabric, or surroundings and a slow, steady camera push-in.`;
    } else {
      improvedPrompt = `${baseSentence}, framed with clear foreground-to-background depth, natural directional lighting, subtle environmental motion, and one slow, steady camera movement from start to finish.`;
    }
  } else if (effectiveTemplate === "concise") {
    improvedPrompt = `${baseSentence}.`;
  } else if (steps.length > 1) {
    const numbered = steps
      .map((s, i) => `${i + 1}. ${s.charAt(0).toUpperCase() + s.slice(1)}`)
      .join("\n");
    improvedPrompt = [
      "Please complete these steps in order:",
      numbered,
      "",
      effectiveTemplate === "coding"
        ? "Include edge-case handling and explain how to verify the result."
        : "Provide a clear, structured final answer."
    ].join("\n");
  } else {
    const suffixByTemplate = {
      general: "Provide clear, structured, actionable recommendations tailored specifically to this request.",
      app_builder:
        "Specify core features, user flows, UI/data structure, edge cases & validation, clean modular code organization, and verification steps or tests.",
      professional: "Address all requirements precisely with concrete criteria, constraints, and a structured output format.",
      planning: "Break the task into clear numbered steps, key milestones, potential risks, and expected deliverables.",
      coding: "State assumptions, cover key edge cases, and include verification steps or tests.",
      writing: "Use clear, audience-appropriate tone and organize the response with actionable bullet points.",
      analytical: "Break down your reasoning step by step and summarize concrete conclusions."
    };
    improvedPrompt = [
      `${baseSentence}.`,
      suffixByTemplate[effectiveTemplate] || suffixByTemplate.general
    ].join("\n");
  }

  const changes = [];
  if (fixedCount > 0) changes.push(`Fixed ${fixedCount} typo(s)`);
  if (effectiveMode === "system") changes.push("Formatted as a structured system prompt");
  if (effectiveMode === "image") changes.push("Expanded with visual composition, lighting & texture cues");
  if (effectiveMode === "video") changes.push("Structured with framing, motion & camera direction");
  if (steps.length > 1 && effectiveMode === "user") {
    changes.push(`Split request into ${steps.length} numbered steps`);
  } else if (effectiveMode === "user") {
    changes.push(`Applied ${effectiveTemplate} template framing`);
  }
  if (openQuestions.length > 0 && effectiveMode === "user") {
    changes.push("Flagged vague terms as open questions");
  }

  return {
    improvedPrompt,
    changes: changes.slice(0, 4),
    openQuestions: effectiveMode === "user" ? openQuestions : [],
    mode: "offline"
  };
}

/**
 * Deterministic offline prompt analyzer returning 1-10 dimension scores and tips.
 */
export function offlineAnalyze(rawPrompt) {
  const cleaned = stripImproveTag(rawPrompt);
  if (!cleaned) {
    return {
      overallScore: 0,
      scores: { clarity: 0, specificity: 0, context: 0, structure: 0, spelling: 0 },
      strengths: [],
      issues: ["Prompt is empty."],
      suggestions: ["Enter a prompt to analyze."],
      mode: "offline"
    };
  }

  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const { fixedCount, matched } = fixCommonTypos(cleaned);
  const { foundTerms } = collectVagueTerms(cleaned);
  const hasSteps = extractSteps(cleaned).length > 1 || /\n/.test(cleaned);

  const spelling = Math.max(3, 10 - fixedCount * 3);
  const clarity = Math.min(9, Math.max(3, 4 + Math.floor(wordCount / 4) - foundTerms.length));
  const specificity = Math.min(9, Math.max(2, 3 + Math.floor(wordCount / 5) - foundTerms.length * 2));
  const context = wordCount >= 15 ? 7 : wordCount >= 8 ? 5 : 3;
  const structure = hasSteps ? 8 : wordCount <= 8 ? 5 : 4;
  const overallScore = Math.round((clarity + specificity + context + structure + spelling) / 5);

  const strengths = [];
  if (fixedCount === 0) strengths.push("No common spelling mistakes detected");
  if (hasSteps) strengths.push("Contains multi-part structure");
  if (wordCount >= 12) strengths.push("Provides reasonable prompt length");
  if (!strengths.length) strengths.push("Clear core topic");

  const issues = [];
  if (matched.length) issues.push(`Possible typos: ${matched.join(", ")}`);
  if (foundTerms.length) issues.push(`Vague terms: ${foundTerms.join(", ")}`);
  if (wordCount < 8) issues.push("Very short prompt; missing context and output format");
  if (!hasSteps && wordCount > 15) issues.push("Dense block of text without numbered steps");

  const suggestions = [];
  if (matched.length) suggestions.push("Fix spelling mistakes before running");
  if (foundTerms.length) suggestions.push("Replace vague words with measurable targets");
  if (wordCount < 15) suggestions.push("Specify audience, constraints, or expected output format");
  if (!suggestions.length) suggestions.push("Connect an AI model (like Qwen) for deep semantic analysis");

  return {
    overallScore,
    scores: { clarity, specificity, context, structure, spelling },
    strengths: strengths.slice(0, 3),
    issues: issues.slice(0, 4),
    suggestions: suggestions.slice(0, 4),
    mode: "offline"
  };
}

const ENHANCED_FILLER_PATTERNS = [
  [/\b(?:please\s+kindly|kindly\s+please|kindly)\b/gi, ""],
  [/\b(?:in\s+order\s+to)\b/gi, "to"],
  [/\b(?:at\s+this\s+point\s+in\s+time)\b/gi, "now"],
  [/\b(?:due\s+to\s+the\s+fact\s+that)\b/gi, "because"],
  [/\b(?:for\s+the\s+purpose\s+of)\b/gi, "to"],
  [/\b(?:in\s+the\s+event\s+that)\b/gi, "if"],
  [/\b(?:with\s+regard\s+to)\b/gi, "about"]
];

/**
 * Estimate LLM token count (~4 chars/token with word-floor guard).
 */
export function estimateTokens(text) {
  const cleaned = String(text || "").trim();
  if (!cleaned) return 0;
  const charEst = Math.ceil(cleaned.length / 4);
  const wordEst = Math.ceil(cleaned.split(/\s+/).length * 1.3);
  return Math.max(1, Math.round((charEst + wordEst) / 2));
}

/**
 * Tighten filler phrasing without touching fenced code, inline code, or {{placeholders}}.
 */
export function compactEnhancedPrompt(text) {
  const original = String(text || "").trim();
  if (!original) return "";

  const fenced = [];
  const inline = [];
  let working = original.replace(/```[\s\S]*?```/g, (m) => {
    fenced.push(m);
    return `__PE_FENCE_${fenced.length - 1}__`;
  });
  working = working.replace(/(`[^`\n]+`|\{\{[^{}]+\}\})/g, (m) => {
    inline.push(m);
    return `__PE_INLINE_${inline.length - 1}__`;
  });

  for (const [pattern, repl] of ENHANCED_FILLER_PATTERNS) {
    working = working.replace(pattern, repl);
  }
  working = working
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .trim();

  inline.forEach((val, idx) => {
    working = working.replace(`__PE_INLINE_${idx}__`, val);
  });
  fenced.forEach((val, idx) => {
    working = working.replace(`__PE_FENCE_${idx}__`, val);
  });
  return working;
}

/**
 * Compute token counts for original vs enhanced prompts.
 */
export function buildTokenStats(originalText, improvedText) {
  const originalTokens = estimateTokens(originalText);
  const improvedTokens = estimateTokens(improvedText);
  const savedTokens = Math.max(0, originalTokens - improvedTokens);
  const savedPercent = originalTokens ? Number(((savedTokens / originalTokens) * 100).toFixed(1)) : 0;
  return { originalTokens, improvedTokens, savedTokens, savedPercent };
}

function stripCodeFences(text) {
  return String(text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

function cleanDirectPromptText(rawText) {
  let inner = String(rawText || "").trim();
  const resultMatch = inner.match(/<result>([\s\S]*?)<\/result>/i);
  if (resultMatch) {
    inner = resultMatch[1].trim();
  } else {
    inner = inner.replace(/^<result>\s*/i, "").replace(/\s*<\/result>$/i, "").trim();
  }

  let cleaned = stripCodeFences(inner)
    .replace(/^(?:here\s+is\s+(?:the\s+)?(?:optimized|improved|refined|compressed)\s+prompt\s*:?\s*)/i, "")
    .replace(/^(?:optimized|improved|refined|compressed)\s+prompt\s*:?\s*/i, "")
    .trim();

  if (
    cleaned.length >= 2 &&
    ((cleaned.startsWith('"') && cleaned.endsWith('"')) ||
      (cleaned.startsWith("'") && cleaned.endsWith("'")))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

/**
 * Parse JSON or direct-text output returned by an LLM provider.
 */
export function parseEnhancementResponse(rawText, fallbackPrompt = "", options = {}) {
  const text = String(rawText || "").trim();
  if (!text) {
    return offlineEnhance(fallbackPrompt, options);
  }

  try {
    const parsed = JSON.parse(stripCodeFences(text));
    if (parsed && typeof parsed === "object") {
      const candidate =
        parsed.improvedPrompt ??
        parsed.optimizedPrompt ??
        parsed.refinedPrompt ??
        parsed.prompt ??
        parsed.originalPrompt;
      if (typeof candidate === "string" && candidate.trim()) {
        return {
          improvedPrompt: compactEnhancedPrompt(cleanDirectPromptText(candidate)),
          changes: Array.isArray(parsed.changes)
            ? parsed.changes.slice(0, 4).map(String)
            : ["Optimized with AI"],
          openQuestions: Array.isArray(parsed.openQuestions)
            ? parsed.openQuestions.slice(0, 3).map(String)
            : [],
          mode: "ai"
        };
      }
    }
  } catch {
    // Direct-output mode (prompt-optimizer style) returns plain prompt text directly.
  }

  const codeBlockMatch = text.match(/```(?:\w+)?\n([\s\S]*?)```/);
  const improvedPrompt = cleanDirectPromptText(codeBlockMatch ? codeBlockMatch[1] : text);
  const modeLabelMap = {
    image: "Optimized for image generation",
    video: "Optimized for video generation",
    system: "Structured as system prompt",
    user: "Optimized user prompt"
  };
  return {
    improvedPrompt: compactEnhancedPrompt(improvedPrompt),
    changes: [modeLabelMap[options?.mode] || "Optimized with connected AI model"],
    openQuestions: [],
    mode: "ai"
  };
}

/**
 * Parse prompt analysis JSON returned by an LLM provider.
 */
export function parseAnalysisResponse(rawText, fallbackPrompt = "") {
  const text = String(rawText || "").trim();
  if (!text) return offlineAnalyze(fallbackPrompt);

  try {
    const parsed = JSON.parse(stripCodeFences(text));
    if (parsed && typeof parsed.overallScore === "number" && parsed.scores) {
      return {
        overallScore: parsed.overallScore,
        scores: parsed.scores,
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 3).map(String) : [],
        issues: Array.isArray(parsed.issues) ? parsed.issues.slice(0, 4).map(String) : [],
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 4).map(String) : [],
        mode: "ai"
      };
    }
  } catch {
    // Fall back to offline analysis if JSON parsing fails.
  }
  return offlineAnalyze(fallbackPrompt);
}
