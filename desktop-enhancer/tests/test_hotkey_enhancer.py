"""Unit tests for desktop-enhancer/hotkey_enhancer.py."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

DESKTOP_DIR = Path(__file__).resolve().parent.parent
if str(DESKTOP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_DIR))

import hotkey_enhancer as h  # noqa: E402


class TestDesktopEnhancer(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp_dir = tempfile.TemporaryDirectory()
        self._shared_patch = mock.patch.object(
            h, "SHARED_STATE_FILE", os.path.join(self._tmp_dir.name, "shared.json")
        )
        self._shared_patch.start()

    def tearDown(self) -> None:
        self._shared_patch.stop()
        self._tmp_dir.cleanup()

    def test_pill_modes_match_mode_templates(self) -> None:
        for _label, mode, template in h.QUICK_PILL_MODES:
            self.assertIn(mode, h.MODE_TEMPLATES)
            self.assertIn(template, h.MODE_TEMPLATES[mode])

    def test_cycle_pill_mode_updates_mode_and_template(self) -> None:
        app = h.DesktopPromptEnhancerApp()
        try:
            app.root.update()
            self.assertEqual(app.pill_mode_btn.cget("text"), "Auto")
            app._cycle_pill_mode()
            self.assertEqual(app.pill_mode_btn.cget("text"), "App")
            self.assertEqual(app.mode_var.get(), "user")
            self.assertEqual(app.template_var.get(), "app_builder")
        finally:
            app._on_close()

    def test_capture_active_text_falls_back_to_ctrl_a(self) -> None:
        app = h.DesktopPromptEnhancerApp()
        try:
            seqs = iter([10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 11])
            with (
                mock.patch.object(app, "_get_clipboard", side_effect=["prev", "captured prompt"]),
                mock.patch.object(h, "send_chord") as mock_chord,
                mock.patch.object(h.user32, "GetClipboardSequenceNumber", side_effect=lambda: next(seqs, 11)),
                mock.patch.object(h.time, "sleep"),
            ):
                text, prev, used_select_all = app._capture_active_text()
                self.assertEqual(text, "captured prompt")
                self.assertEqual(prev, "prev")
                self.assertTrue(used_select_all)
                chords = [call.args for call in mock_chord.call_args_list]
                self.assertIn((h.VK_CONTROL, h.VK_A), chords)
                self.assertIn((h.VK_CONTROL, h.VK_C), chords)
        finally:
            app._on_close()

    def test_run_enhance_cli_handles_empty_output_and_valid_json(self) -> None:
        app = h.DesktopPromptEnhancerApp()
        try:
            ok_proc = mock.Mock(stdout=json.dumps({"ok": True, "improvedPrompt": "Better prompt"}), stderr="")
            with mock.patch.object(h.subprocess, "run", return_value=ok_proc):
                res = app._run_enhance_cli("rough prompt")
                self.assertTrue(res["ok"])
                self.assertEqual(res["improvedPrompt"], "Better prompt")

            empty_proc = mock.Mock(stdout="", stderr="node failed")
            with mock.patch.object(h.subprocess, "run", return_value=empty_proc):
                with self.assertRaisesRegex(RuntimeError, "node failed"):
                    app._run_enhance_cli("rough prompt")
        finally:
            app._on_close()

    def test_shared_state_syncs_mode_and_template(self) -> None:
        app = h.DesktopPromptEnhancerApp()
        try:
            app._apply_shared_state({"mode": "image", "template": "image_general", "provider": "offline"})
            self.assertEqual(app.mode_var.get(), "image")
            self.assertEqual(app.template_var.get(), "image_general")
            self.assertEqual(app.provider_var.get(), "offline")
            self.assertEqual(app.pill_mode_btn.cget("text"), "Image")
        finally:
            app._on_close()


if __name__ == "__main__":
    unittest.main()
