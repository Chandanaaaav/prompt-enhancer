"""Lightweight local token estimator and lossless-intent prompt compressor."""

from __future__ import annotations

import json
import math
import re
import sys

PHRASE_REPLACEMENTS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"\b(?:please\s+kindly|kindly\s+please|kindly|if\s+you\s+don'?t\s+mind)\b", re.I), ""),
    (
        re.compile(
            r"^\s*(?:could\s+you(?:\s+please)?|would\s+you(?:\s+please)?|"
            r"can\s+you(?:\s+please)?|i\s+would\s+really\s+appreciate\s+it\s+if\s+you\s+could|"
            r"i\s+would\s+like\s+you\s+to|i\s+(?:want|need)\s+you\s+to|"
            r"(?:please\s+)?make\s+sure\s+to|go\s+ahead\s+and|"
            r"please\s+help\s+me\s+(?:to\s+)?|please)\s*",
            re.I | re.M,
        ),
        "",
    ),
    (re.compile(r"\bthank\s+you\s+(?:so\s+much|very\s+much)?\s*in\s+advance[.!]?", re.I), ""),
    (re.compile(r"\b(?:basically|actually|honestly|literally|essentially|simply|obviously|just\s+wanted\s+to\s+say\s+that)\b", re.I), ""),
    (re.compile(r"^\s*in\s+order\s+to\s+", re.I | re.M), ""),
    (re.compile(r"\bin\s+order\s+to\b", re.I), "to"),
    (re.compile(r"\bdue\s+to\s+the\s+fact\s+that\b", re.I), "because"),
    (re.compile(r"\bat\s+this\s+point\s+in\s+time\b", re.I), "now"),
    (re.compile(r"\bfor\s+the\s+purpose\s+of\b", re.I), "to"),
    (re.compile(r"\bin\s+the\s+event\s+that\b", re.I), "if"),
    (re.compile(r"\bwith\s+regard\s+to\b", re.I), "about"),
    (re.compile(r"\b(?:is\s+able\s+to|has\s+the\s+ability\s+to)\b", re.I), "can"),
    (re.compile(r"\ba\s+(?:large\s+number|lot)\s+of\b", re.I), "many"),
    (re.compile(r"\bprior\s+to\b", re.I), "before"),
    (re.compile(r"\bsubsequent\s+to\b", re.I), "after"),
    (re.compile(r"\bwhether\s+or\s+not\b", re.I), "whether"),
    (re.compile(r"\btake\s+into\s+consideration\b", re.I), "consider"),
    (re.compile(r"\bprovide\s+an\s+explanation\s+of\b", re.I), "explain"),
    (re.compile(r"\bgive\s+(?:me\s+)?a\s+summary\s+of\b", re.I), "summarize"),
]

FENCED_CODE_RE = re.compile(r"```[\s\S]*?```")
INLINE_PROTECT_RE = re.compile(r"(`[^`\n]+`|\{\{[^{}]+\}\})")


def estimate_tokens(text: str) -> int:
    """Estimate LLM token count (~4 chars/token with word-floor guard)."""
    cleaned = text.strip()
    if not cleaned:
        return 0
    char_est = math.ceil(len(cleaned) / 4)
    word_est = math.ceil(len(cleaned.split()) * 1.3)
    return max(1, round((char_est + word_est) / 2))


def compress_prompt(text: str) -> dict[str, object]:
    """Compress filler and duplicate lines while preserving code blocks, inline code, and placeholders."""
    original = str(text or "").strip()
    if not original:
        return {
            "compressed": "",
            "originalTokens": 0,
            "compressedTokens": 0,
            "savedTokens": 0,
            "savedPercent": 0.0,
        }

    fenced_blocks: list[str] = []
    inline_tokens: list[str] = []

    def _stash_fenced(match: re.Match[str]) -> str:
        fenced_blocks.append(match.group(0))
        return f"__FENCED_BLOCK_{len(fenced_blocks) - 1}__"

    def _stash_inline(match: re.Match[str]) -> str:
        inline_tokens.append(match.group(0))
        return f"__INLINE_{len(inline_tokens) - 1}__"

    working = FENCED_CODE_RE.sub(_stash_fenced, original)
    working = INLINE_PROTECT_RE.sub(_stash_inline, working)

    for pattern, repl in PHRASE_REPLACEMENTS:
        working = pattern.sub(repl, working)

    for idx, token_val in enumerate(inline_tokens):
        working = working.replace(f"__INLINE_{idx}__", token_val)

    seen_lines: set[str] = set()
    deduped: list[str] = []
    for line in working.splitlines():
        indent_match = re.match(r"^(\s*)", line)
        indent = indent_match.group(1) if indent_match else ""
        body = re.sub(r"[ \t]+", " ", line[len(indent) :]).strip()
        if not body:
            if deduped and deduped[-1] != "":
                deduped.append("")
            continue
        body = re.sub(r"\s+([,.;:!?])", r"\1", body)
        body = re.sub(r"([.?!])\1{2,}", r"\1", body)
        if body[0].islower() and not body.startswith(("__FENCED_BLOCK_", "`", "{{")):
            body = body[0].upper() + body[1:]
        key = body.lower()
        if key not in seen_lines or body.startswith("__FENCED_BLOCK_"):
            seen_lines.add(key)
            deduped.append(f"{indent}{body}")

    compressed = "\n".join(deduped).strip()
    for idx, block in enumerate(fenced_blocks):
        compressed = compressed.replace(f"__FENCED_BLOCK_{idx}__", block)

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


if __name__ == "__main__":
    raw = sys.stdin.buffer.read().decode("utf-8", errors="replace")
    sys.stdout.write(json.dumps(compress_prompt(raw), ensure_ascii=False) + "\n")
