#!/usr/bin/env python3
"""UserPromptSubmit hook for the prompt-enhancer Claude Code plugin.

Supports:
- `#improve` (or `PROMPT_ENHANCER_MODE=always`): prompt enhancement via `prompts/meta_prompt.md`
- `#tokens`: local token compression + savings summary (disable via `/enhancer-toggle` or `PROMPT_ENHANCER_TOKENS=0`)
- `#optimize`: code optimization routing (`code-optimizer` agent on Sonnet)
- `#review`: code & test review routing (`test-reviewer` agent on Sonnet)
- `#route` (or `PROMPT_ENHANCER_AUTO_ROUTE=1`): Model Modulator routing to Haiku/Sonnet/Opus subagents
- `PROMPT_ENHANCER_DISABLED=1` or `~/.claude/prompt-enhancer-config.json`: disable all or specific features

Fails open (prints nothing, exits 0) on any error or bypass condition.
"""

from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

HOOK_DIR = Path(__file__).resolve().parent
if str(HOOK_DIR) not in sys.path:
    sys.path.insert(0, str(HOOK_DIR))

try:
    from model_modulator import recommend_model
except Exception:
    recommend_model = None  # type: ignore[assignment]

try:
    from token_optimizer import compress_prompt
except Exception:
    compress_prompt = None  # type: ignore[assignment]

TAG_PATTERN = re.compile(r"(?<!\w)#improve(?!\w)", re.IGNORECASE)
TOKENS_TAG_PATTERN = re.compile(r"(?<!\w)#tokens(?!\w)", re.IGNORECASE)
OPTIMIZE_TAG_PATTERN = re.compile(r"(?<!\w)#optimize(?!\w)", re.IGNORECASE)
REVIEW_TAG_PATTERN = re.compile(r"(?<!\w)#review(?!\w)", re.IGNORECASE)
ROUTE_TAG_PATTERN = re.compile(r"(?<!\w)#route(?!\w)", re.IGNORECASE)

WORD_PATTERN = re.compile(r"\S+")
MIN_ALWAYS_WORDS = 5
ACKNOWLEDGEMENTS = frozenset(
    {
        "yes",
        "yeah",
        "yep",
        "no",
        "nope",
        "ok",
        "okay",
        "thanks",
        "thank",
        "you",
        "thx",
        "continue",
        "please",
        "sure",
    }
)


def default_config_path() -> Path:
    return Path.home() / ".claude" / "prompt-enhancer-config.json"


def load_config(config_path: Path | None = None) -> dict[str, bool]:
    """Load persisted toggle settings with env-var overrides."""
    cfg = {"enabled": True, "token_optimizer": True, "auto_route": False}
    target = config_path or default_config_path()
    if target.exists():
        try:
            loaded = json.loads(target.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                for key in cfg:
                    if isinstance(loaded.get(key), bool):
                        cfg[key] = loaded[key]
        except Exception:
            pass

    if os.environ.get("PROMPT_ENHANCER_DISABLED", "").strip().lower() in {"1", "true", "yes"}:
        cfg["enabled"] = False
    if os.environ.get("PROMPT_ENHANCER_TOKENS", "").strip().lower() in {"0", "false", "no"}:
        cfg["token_optimizer"] = False
    if os.environ.get("PROMPT_ENHANCER_AUTO_ROUTE", "").strip().lower() in {"1", "true", "yes"}:
        cfg["auto_route"] = True
    return cfg


def save_config(updates: dict[str, bool], config_path: Path | None = None) -> dict[str, bool]:
    """Persist toggle changes to ~/.claude/prompt-enhancer-config.json."""
    target = config_path or default_config_path()
    cfg = load_config(target)
    cfg.update({k: bool(v) for k, v in updates.items() if k in cfg})
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    return cfg


def is_plain_acknowledgement(text: str) -> bool:
    """Return True if all tokens in text are simple acknowledgement words."""
    tokens = [re.sub(r"^[^\w]+|[^\w]+$", "", tok.lower()) for tok in text.split()]
    tokens = [tok for tok in tokens if tok]
    if not tokens:
        return True
    return all(tok in ACKNOWLEDGEMENTS for tok in tokens)


def strip_control_tags(prompt: str) -> str:
    """Remove control hashtags (#improve, #tokens, #optimize, #review, #route) cleanly."""
    cleaned = prompt
    for pat in (
        TAG_PATTERN,
        TOKENS_TAG_PATTERN,
        OPTIMIZE_TAG_PATTERN,
        REVIEW_TAG_PATTERN,
        ROUTE_TAG_PATTERN,
    ):
        cleaned = pat.sub("", cleaned)
    return re.sub(r"[ \t]+", " ", cleaned).strip()


def should_enhance(prompt: str, mode: str) -> bool:
    """Determine whether the hook should inject enhancement context."""
    stripped = prompt.strip()
    if not stripped or stripped.startswith("/"):
        return False

    if TAG_PATTERN.search(stripped):
        return True

    if mode == "always":
        if len(WORD_PATTERN.findall(stripped)) < MIN_ALWAYS_WORDS:
            return False
        if is_plain_acknowledgement(stripped):
            return False
        return True

    return False


def build_additional_context(meta_prompt: str) -> str:
    """Build the additionalContext string embedding the meta-prompt rules."""
    return (
        "Prompt Enhancer instructions:\n"
        "1. Silently rewrite the user's request using the rules below, "
        "ignoring any `#improve` tag.\n"
        '2. Show the rewritten version in a short block labelled "Improved prompt".\n'
        "3. Then carry out the improved version.\n\n"
        f"{meta_prompt}"
    )


def build_combined_context(
    prompt: str,
    mode: str,
    meta_prompt_text: str,
    auto_route: bool = False,
    token_optimizer_enabled: bool = True,
) -> str:
    """Compose additionalContext for enhancement, token compression, review, optimization, and routing."""
    stripped = prompt.strip()
    if not stripped or stripped.startswith("/"):
        return ""

    sections: list[str] = []
    clean_prompt = strip_control_tags(stripped)
    enhance_active = bool(should_enhance(stripped, mode) and meta_prompt_text)

    if token_optimizer_enabled and (TOKENS_TAG_PATTERN.search(stripped) or enhance_active) and compress_prompt is not None:
        stats = compress_prompt(clean_prompt)
        sections.append(
            "Token Optimizer analysis:\n"
            f"- Estimated tokens: {stats['originalTokens']} -> {stats['compressedTokens']} "
            f"(saved {stats['savedTokens']} tokens / {stats['savedPercent']}%).\n"
            f"- Compressed prompt:\n{stats['compressed']}\n"
            "Use the compressed prompt as your working request and keep your response concise."
        )

    if OPTIMIZE_TAG_PATTERN.search(stripped):
        sections.append(
            "Code Optimizer directive:\n"
            "Delegate the code optimization to the `code-optimizer` plugin subagent (pinned to `sonnet`). "
            "Focus on algorithmic complexity, redundant loops/queries, memory allocation, readability, "
            "and verify behavior stays intact with tests."
        )

    if REVIEW_TAG_PATTERN.search(stripped):
        sections.append(
            "Test & Code Review directive:\n"
            "Delegate the review to the `test-reviewer` plugin subagent (pinned to `sonnet`). "
            "Inspect code and tests for bugs, unhandled edge cases, missing assertions, and security gaps; "
            "report findings by severity and add missing test coverage if requested."
        )

    want_route = bool(ROUTE_TAG_PATTERN.search(stripped)) or enhance_active or (
        auto_route
        and len(WORD_PATTERN.findall(clean_prompt)) >= MIN_ALWAYS_WORDS
        and not is_plain_acknowledgement(clean_prompt)
    )
    if (
        want_route
        and recommend_model is not None
        and not OPTIMIZE_TAG_PATTERN.search(stripped)
        and not REVIEW_TAG_PATTERN.search(stripped)
    ):
        rec = recommend_model(clean_prompt)
        switch_cmd = rec.get("switchCommand") or f"/model {rec['model']}"
        sections.append(
            "Model Modulator recommendation:\n"
            f"- Recommended tier: `{rec['model']}` via plugin subagent `{rec['agent']}` (or switch session with `{switch_cmd}`).\n"
            f"- Reason: {rec['reason']}\n"
            f"Delegate execution to the `{rec['agent']}` subagent so it automatically runs on `{rec['model']}`."
        )

    if enhance_active:
        sections.append(build_additional_context(meta_prompt_text))

    return "\n\n---\n\n".join(sections)


def _handle_cli_flag(argv: list[str]) -> int | None:
    if not argv:
        return None
    flag = argv[0]
    actions = {
        "--status": lambda: load_config(),
        "--enable": lambda: save_config({"enabled": True}),
        "--disable": lambda: save_config({"enabled": False}),
        "--tokens-on": lambda: save_config({"token_optimizer": True}),
        "--tokens-off": lambda: save_config({"token_optimizer": False}),
        "--route-on": lambda: save_config({"auto_route": True}),
        "--route-off": lambda: save_config({"auto_route": False}),
    }
    fn = actions.get(flag)
    if not fn:
        return None
    sys.stdout.write(json.dumps(fn()) + "\n")
    return 0


def main() -> int:
    try:
        cli_code = _handle_cli_flag(sys.argv[1:])
        if cli_code is not None:
            return cli_code

        cfg = load_config()
        if not cfg["enabled"]:
            return 0

        raw_input = sys.stdin.buffer.read().decode("utf-8")
        if not raw_input.strip():
            return 0

        payload = json.loads(raw_input)
        if not isinstance(payload, dict):
            return 0

        prompt = payload.get("prompt")
        if not isinstance(prompt, str):
            return 0

        mode = os.environ.get("PROMPT_ENHANCER_MODE", "tag").strip().lower()

        meta_prompt_path = (
            Path(__file__).resolve().parent.parent / "prompts" / "meta_prompt.md"
        )
        meta_prompt = (
            meta_prompt_path.read_text(encoding="utf-8").strip()
            if meta_prompt_path.exists()
            else ""
        )

        # Preserve fail-open behavior when enhancement is requested without meta_prompt.md.
        if should_enhance(prompt, mode) and not meta_prompt:
            return 0

        context = build_combined_context(
            prompt,
            mode,
            meta_prompt,
            auto_route=cfg["auto_route"],
            token_optimizer_enabled=cfg["token_optimizer"],
        )
        if not context:
            return 0

        output = {
            "hookSpecificOutput": {
                "hookEventName": "UserPromptSubmit",
                "additionalContext": context,
            }
        }
        sys.stdout.write(json.dumps(output) + "\n")
        return 0
    except Exception:
        # Fail open: never block the user's prompt on unexpected errors.
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
