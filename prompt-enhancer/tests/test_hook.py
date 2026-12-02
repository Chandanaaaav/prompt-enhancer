"""Unit tests for hooks/improve_prompt.py."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PLUGIN_ROOT = Path(__file__).resolve().parent.parent
HOOK_SCRIPT = PLUGIN_ROOT / "hooks" / "improve_prompt.py"
META_PROMPT_PATH = PLUGIN_ROOT / "prompts" / "meta_prompt.md"


def run_hook(
    stdin_text: str,
    env_overrides: dict[str, str] | None = None,
    script_path: Path = HOOK_SCRIPT,
) -> subprocess.CompletedProcess[bytes]:
    """Run improve_prompt.py as a subprocess with UTF-8 stdin."""
    env = os.environ.copy()
    env.pop("PROMPT_ENHANCER_MODE", None)
    if env_overrides:
        env.update(env_overrides)
    return subprocess.run(
        [sys.executable, str(script_path)],
        input=stdin_text.encode("utf-8"),
        capture_output=True,
        env=env,
        check=False,
    )


class TestImprovePromptHook(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.meta_prompt_text = META_PROMPT_PATH.read_text(encoding="utf-8").strip()

    def test_improve_tag_injects_meta_prompt(self) -> None:
        payload = json.dumps({"prompt": "Refactor the auth module #improve"})
        result = run_hook(payload)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stderr, b"")

        data = json.loads(result.stdout.decode("utf-8"))
        hook_out = data["hookSpecificOutput"]
        self.assertEqual(hook_out["hookEventName"], "UserPromptSubmit")
        self.assertIn("Improved prompt", hook_out["additionalContext"])
        self.assertIn(self.meta_prompt_text, hook_out["additionalContext"])

    def test_case_insensitive_tag_and_word_boundary(self) -> None:
        upper_payload = json.dumps({"prompt": "Fix caching bug #IMPROVE"})
        upper_res = run_hook(upper_payload)
        self.assertEqual(upper_res.returncode, 0)
        data = json.loads(upper_res.stdout.decode("utf-8"))
        self.assertIn(self.meta_prompt_text, data["hookSpecificOutput"]["additionalContext"])

        non_match_payload = json.dumps({"prompt": "Propose an #improvement to caching"})
        non_match_res = run_hook(non_match_payload)
        self.assertEqual(non_match_res.returncode, 0)
        self.assertEqual(non_match_res.stdout, b"")

    def test_no_tag_bypasses_cleanly(self) -> None:
        payload = json.dumps({"prompt": "Explain how UserPromptSubmit hooks work"})
        result = run_hook(payload)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b"")
        self.assertEqual(result.stderr, b"")

    def test_fail_open_on_slash_empty_and_invalid_json(self) -> None:
        cases = [
            json.dumps({"prompt": "/enhance write tests #improve"}),
            json.dumps({"prompt": "   "}),
            json.dumps({}),
            "{not valid json",
            "",
        ]
        for stdin_text in cases:
            with self.subTest(stdin_text=stdin_text):
                result = run_hook(stdin_text)
                self.assertEqual(result.returncode, 0)
                self.assertEqual(result.stdout, b"")

    def test_fail_open_when_meta_prompt_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            temp_hooks_dir = Path(tmpdir) / "hooks"
            temp_hooks_dir.mkdir(parents=True, exist_ok=True)
            copied_script = temp_hooks_dir / "improve_prompt.py"
            shutil.copy2(HOOK_SCRIPT, copied_script)

            payload = json.dumps({"prompt": "Add logging to API #improve"})
            result = run_hook(payload, script_path=copied_script)
            self.assertEqual(result.returncode, 0)
            self.assertEqual(result.stdout, b"")

    def test_always_mode_filters_short_ack_and_slash(self) -> None:
        env = {"PROMPT_ENHANCER_MODE": "always"}

        normal_res = run_hook(
            json.dumps({"prompt": "Add unit tests for the login handler"}),
            env_overrides=env,
        )
        self.assertEqual(normal_res.returncode, 0)
        data = json.loads(normal_res.stdout.decode("utf-8"))
        self.assertIn(self.meta_prompt_text, data["hookSpecificOutput"]["additionalContext"])

        for bypassed in ("ok thanks", "/help", "yes", "yes ok thanks please continue"):
            with self.subTest(prompt=bypassed):
                res = run_hook(json.dumps({"prompt": bypassed}), env_overrides=env)
                self.assertEqual(res.returncode, 0)
                self.assertEqual(res.stdout, b"")

    def test_utf8_prompt_input(self) -> None:
        payload = json.dumps(
            {"prompt": "Résume ce fichier café 🚀 #improve"},
            ensure_ascii=False,
        )
        result = run_hook(payload)
        self.assertEqual(result.returncode, 0)
        data = json.loads(result.stdout.decode("utf-8"))
        self.assertIn(self.meta_prompt_text, data["hookSpecificOutput"]["additionalContext"])

    def test_token_optimizer_compresses_filler_and_preserves_code(self) -> None:
        sys.path.insert(0, str(PLUGIN_ROOT / "hooks"))
        from token_optimizer import compress_prompt

        verbose = (
            "Could you please kindly in order to fix `auth_fn` for {{target_env}}?\n"
            "Could you please kindly in order to fix `auth_fn` for {{target_env}}?\n"
            "```python\ndef add(a, b):\n    return a + b\n```"
        )
        res = compress_prompt(verbose)
        self.assertLess(res["compressedTokens"], res["originalTokens"])
        self.assertIn("`auth_fn`", res["compressed"])
        self.assertIn("{{target_env}}", res["compressed"])
        self.assertIn("def add(a, b):", res["compressed"])
        self.assertEqual(res["compressed"].count("`auth_fn`"), 1)

    def test_disable_flags_turn_off_hook_or_token_optimizer(self) -> None:
        disabled_res = run_hook(
            json.dumps({"prompt": "Fix bug #improve #tokens"}),
            env_overrides={"PROMPT_ENHANCER_DISABLED": "1"},
        )
        self.assertEqual(disabled_res.returncode, 0)
        self.assertEqual(disabled_res.stdout, b"")

        no_tokens_res = run_hook(
            json.dumps({"prompt": "Fix bug #tokens"}),
            env_overrides={"PROMPT_ENHANCER_TOKENS": "0"},
        )
        self.assertEqual(no_tokens_res.returncode, 0)
        self.assertEqual(no_tokens_res.stdout, b"")

    def test_model_modulator_routes_by_task_complexity(self) -> None:
        sys.path.insert(0, str(PLUGIN_ROOT / "hooks"))
        from model_modulator import recommend_model

        self.assertEqual(recommend_model("fix typo in readme")["model"], "haiku")
        self.assertEqual(recommend_model("run test review on auth")["agent"], "test-reviewer")
        self.assertEqual(recommend_model("optimize code for lower latency")["agent"], "code-optimizer")
        self.assertEqual(
            recommend_model("redesign distributed architecture and fix race condition")["model"],
            "opus",
        )

    def test_hook_supports_tokens_optimize_review_and_auto_route_tags(self) -> None:
        tok_res = run_hook(json.dumps({"prompt": "Could you please kindly fix bug #tokens"}))
        tok_ctx = json.loads(tok_res.stdout.decode("utf-8"))["hookSpecificOutput"]["additionalContext"]
        self.assertIn("Token Optimizer analysis:", tok_ctx)

        opt_res = run_hook(json.dumps({"prompt": "Speed up parser #optimize"}))
        opt_ctx = json.loads(opt_res.stdout.decode("utf-8"))["hookSpecificOutput"]["additionalContext"]
        self.assertIn("code-optimizer", opt_ctx)

        rev_res = run_hook(json.dumps({"prompt": "Check auth tests #review"}))
        rev_ctx = json.loads(rev_res.stdout.decode("utf-8"))["hookSpecificOutput"]["additionalContext"]
        self.assertIn("test-reviewer", rev_ctx)

        route_res = run_hook(
            json.dumps({"prompt": "Redesign distributed system architecture for high scalability"}),
            env_overrides={"PROMPT_ENHANCER_AUTO_ROUTE": "1"},
        )
        route_ctx = json.loads(route_res.stdout.decode("utf-8"))["hookSpecificOutput"]["additionalContext"]
        self.assertIn("architect-opus", route_ctx)
        self.assertIn("opus", route_ctx)

        imp_res = run_hook(
            json.dumps({"prompt": "Could you please give me a summary of README.md #improve"})
        )
        imp_ctx = json.loads(imp_res.stdout.decode("utf-8"))["hookSpecificOutput"]["additionalContext"]
        self.assertIn("Token Optimizer analysis:", imp_ctx)
        self.assertIn("fast-haiku", imp_ctx)
        self.assertIn("/model haiku", imp_ctx)

    def test_cli_route_toggle_persists_auto_route(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            env = os.environ.copy()
            env["HOME"] = tmpdir
            env["USERPROFILE"] = tmpdir
            on_res = subprocess.run(
                [sys.executable, str(HOOK_SCRIPT), "--route-on"],
                capture_output=True,
                env=env,
                check=False,
            )
            self.assertEqual(on_res.returncode, 0)
            self.assertTrue(json.loads(on_res.stdout.decode("utf-8"))["auto_route"])

            off_res = subprocess.run(
                [sys.executable, str(HOOK_SCRIPT), "--route-off"],
                capture_output=True,
                env=env,
                check=False,
            )
            self.assertEqual(off_res.returncode, 0)
            self.assertFalse(json.loads(off_res.stdout.decode("utf-8"))["auto_route"])


if __name__ == "__main__":
    unittest.main()
