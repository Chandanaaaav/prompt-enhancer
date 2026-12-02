"""Task-based Model Modulator for Claude Code plugin routing."""

from __future__ import annotations

import re

OPUS_PATTERNS = re.compile(
    r"\b("
    r"architect(?:ure)?|system\s+design|distributed|migration|refactor\s+(?:all|entire|across|multi)|"
    r"security\s+audit|vulnerability|race\s+condition|deadlock|memory\s+leak|root\s+cause|"
    r"trade-?offs?|redesign|scalability|microservices|state\s+machine|compiler|concurren(?:t|cy)"
    r")\b",
    re.I,
)

HEAVY_CODE_PATTERNS = re.compile(
    r"\b("
    r"implement|build|create|debug|optimi[sz]e|test\s+review|review|unit\s+test|integration\s+test|"
    r"api|endpoint|component|hook|database|query|feature|bug|error|pull\s+request|pr|diff|"
    r"function|class|module|typescript|python|javascript|react|node|refactor|algorithm"
    r")\b",
    re.I,
)

SONNET_PATTERNS = re.compile(
    r"\b("
    r"fix|refactor|"
    r"implement|build|create|debug|optimi[sz]e|test\s+review|review|unit\s+test|integration\s+test|"
    r"api|endpoint|component|hook|database|query|feature|bug|error|pull\s+request|pr|diff|"
    r"function|class|module|typescript|python|javascript|react|node"
    r")\b",
    re.I,
)

HAIKU_PATTERNS = re.compile(
    r"\b("
    r"typo|rename|format|lint|summari[sz]e|summary|explain\s+(?:briefly|how)|what\s+does|"
    r"list\s+files|find\s+where|check\s+status|spelling|grammar|clean\s+up|"
    r"grep|search|comment|docstring|readme|translate|convert\s+json|compress|token"
    r")\b",
    re.I,
)

REVIEW_PATTERNS = re.compile(r"\b(test\s+review|review\s+tests?|code\s+review|audit\s+tests?)\b", re.I)
CODE_OPT_PATTERNS = re.compile(
    r"\b(optimi[sz]e\s+code|code\s+optimi[sz]er|speed\s+up|reduce\s+(?:latency|memory|complexity)|refactor\s+for\s+performance)\b",
    re.I,
)


def recommend_model(prompt: str) -> dict[str, str]:
    """Classify a task and map it to the best Claude Code model tier and plugin subagent."""
    text = str(prompt or "").strip()
    word_count = len(text.split())

    if REVIEW_PATTERNS.search(text):
        return {
            "model": "sonnet",
            "agent": "test-reviewer",
            "switchCommand": "/model sonnet",
            "reason": "Code & test review needs balanced code-reading accuracy and edge-case detection.",
        }

    if CODE_OPT_PATTERNS.search(text):
        return {
            "model": "sonnet",
            "agent": "code-optimizer",
            "switchCommand": "/model sonnet",
            "reason": "Code optimization benefits from strong algorithmic reasoning and clean edits.",
        }

    if OPUS_PATTERNS.search(text) or word_count >= 90:
        return {
            "model": "opus",
            "agent": "architect-opus",
            "switchCommand": "/model opus",
            "reason": "Complex architecture, deep debugging, or multi-part design benefits from Opus reasoning.",
        }

    if HAIKU_PATTERNS.search(text) and word_count <= 25 and not HEAVY_CODE_PATTERNS.search(text):
        return {
            "model": "haiku",
            "agent": "fast-haiku",
            "switchCommand": "/model haiku",
            "reason": "Lightweight formatting, lookup, or summarization runs fastest and cheapest on Haiku.",
        }

    if SONNET_PATTERNS.search(text) or word_count > 15:
        return {
            "model": "sonnet",
            "agent": "code-sonnet",
            "switchCommand": "/model sonnet",
            "reason": "Implementation, bug fixing, and testing are ideal for Sonnet.",
        }

    return {
        "model": "haiku",
        "agent": "fast-haiku",
        "switchCommand": "/model haiku",
        "reason": "Short, straightforward request suited for fast Haiku execution.",
    }
