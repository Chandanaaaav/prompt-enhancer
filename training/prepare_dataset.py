"""Merge, deduplicate, and split exported Prompt Enhancer JSONL files for SFT/DPO training."""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def prepare_sft(input_paths: list[Path], out_dir: Path, eval_ratio: float = 0.1) -> dict[str, int]:
    """Validate, deduplicate, and split SFT chat JSONL files into train/eval splits."""
    seen: set[tuple[str, str]] = set()
    cleaned: list[str] = []

    for path in input_paths:
        if not path.exists():
            continue
        for raw_line in path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line:
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue
            messages = record.get("messages")
            if not isinstance(messages, list) or len(messages) < 2:
                continue
            user_msg = next((m.get("content", "") for m in messages if m.get("role") == "user"), "")
            asst_msg = next(
                (m.get("content", "") for m in messages if m.get("role") == "assistant"), ""
            )
            key = (str(user_msg).strip(), str(asst_msg).strip())
            if not key[0] or not key[1] or key in seen:
                continue
            seen.add(key)
            cleaned.append(json.dumps({"messages": messages}, ensure_ascii=False))

    out_dir.mkdir(parents=True, exist_ok=True)
    eval_count = max(1, int(len(cleaned) * eval_ratio)) if len(cleaned) >= 10 else 0
    eval_items = cleaned[:eval_count]
    train_items = cleaned[eval_count:]

    (out_dir / "train_sft.jsonl").write_text(
        "\n".join(train_items) + ("\n" if train_items else ""), encoding="utf-8"
    )
    (out_dir / "eval_sft.jsonl").write_text(
        "\n".join(eval_items) + ("\n" if eval_items else ""), encoding="utf-8"
    )
    return {"total": len(cleaned), "train": len(train_items), "eval": len(eval_items)}


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare exported JSONL files for Qwen training.")
    parser.add_argument("inputs", nargs="+", type=Path, help="Input .jsonl file(s)")
    parser.add_argument("--out-dir", type=Path, default=Path("prepared"), help="Output folder")
    args = parser.parse_args()
    stats = prepare_sft(args.inputs, args.out_dir)
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
