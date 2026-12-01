"""Lightweight local token estimator and lossless-intent prompt compressor."""

from __future__ import annotations

import math
import re

FILLER_PATTERNS = [
    re.compile(r"\b(?:please\s+kindly|kindly\s+please|if\s+you\s+don'?t\s+mind)\b", re.I),
    re.compile(r"\b(?:could\s+you\s+please|would\s+you\s+please|can\s+you\s+please)\b", re.I),
    re.compile(r"\b(?:i\s+would\s+really\s+appreciate\s+it\s+if\s+you\s+could)\b", re.I),
    re.compile(r"\b(?:thank\s+you\s+(?:so\s+much|very\s+much)\s+in\s+advance)\b", re.I),
    re.compile(r"\b(?:basically|actually|honestly|literally|just\s+wanted\s+to\s+say\s+that)\b", re.I),
    re.compile(r"\b(?:in\s+order\s+to)\b", re.I),
    re.compile(r"\b(?:due\s+to\s+the\s+fact\s+that)\b", re.I),
    re.compile(r"\b(?:at\s+this\s+point\s+in\s+time)\b", re.I),
]

REPLACEMENTS = [
    (re.compile(r"\bin\s+order\s+to\b", re.I), "to"),
    (re.compile(r"\bdue\s+to\s+the\s+fact\s+that\b", re.I), "because"),
    (re.compile(r"\bat\s+this\s+point\s+in\s+time\b", re.I), "now"),
    (re.compile(r"\bi\s+would\s+like\s+you\s+to\b", re.I), ""),
    (re.compile(r"\bplease\s+help\s+me\s+(?:to\s+)?\b", re.I), ""),
]


def estimate_tokens(text: str) -> int:
    """Estimate LLM token count (~4 chars/token with word-floor guard)."""
    cleaned = text.strip()
    if not cleaned:
        return 0
    char_est = math.ceil(len(cleaned) / 4)
    word_est = math.ceil(len(cleaned.split()) * 1.3)
    return max(1, round((char_est + word_est) / 2))


def compress_prompt(text: str) -> dict[str, object]:
    """Compress redundant filler and duplicate lines while preserving code/placeholders."""
    original = str(text or "").strip()
    if not original:
        return {
            "compressed": "",
            "originalTokens": 0,
            "compressedTokens": 0,
            "savedTokens": 0,
            "savedPercent": 0.0,
        }

    # Preserve fenced code blocks untouched.
    blocks: list[str] = []

    def _stash_code(match: re.Match[str]) -> str:
        blocks.append(match.group(0))
        return f"__CODE_BLOCK_{len(blocks) - 1}__"

    working = re.sub(r"```[\s\S]*?```", _stash_code, original)

    for pattern, repl in REPLACEMENTS:
        working = pattern.sub(repl, working)
    for pattern in FILLER_PATTERNS[:5]:
        working = pattern.sub("", working)

    # Deduplicate identical non-empty prose lines while keeping order.
    seen_lines: set[str] = set()
    deduped: list[str] = []
    for line in working.splitlines():
        compact_line = re.sub(r"[ \t]+", " ", line).strip()
        if not compact_line:
            if deduped and deduped[-1] != "":
                deduped.append("")
            continue
        key = compact_line.lower()
        if key not in seen_lines or compact_line.startswith("__CODE_BLOCK_"):
            seen_lines.add(key)
            deduped.append(compact_line)

    compressed = "\n".join(deduped).strip()
    compressed = re.sub(r"\s+([,.;:!?])", r"\1", compressed)
    compressed = re.sub(r"([.?!])\1{2,}", r"\1", compressed)

    for idx, block in enumerate(blocks):
        compressed = compressed.replace(f"__CODE_BLOCK_{idx}__", block)

    orig_tokens = estimate_tokens(original)
    comp_tokens = estimate_tokens(compressed)
    saved = max(0, orig_tokens - comp_tokens)
    pct = round((saved / orig_tokens) * 100, 1) if orig_tokens else 0.0

    return {
        "compressed": compressed,
        "originalTokens": orig_tokens,
        "compressedTokens": comp_tokens,
        "savedTokens": saved,
        "savedPercent": pct,
    }
