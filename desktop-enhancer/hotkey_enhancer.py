import ctypes
from ctypes import wintypes
import json
import os
import subprocess
import sys
import threading
import time
import tkinter as tk
from tkinter import ttk

# Win32 constants
MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
MOD_NOREPEAT = 0x4000

WM_HOTKEY = 0x0312
WM_QUIT = 0x0012

VK_SHIFT = 0x10
VK_CONTROL = 0x11
VK_MENU = 0x12  # Alt
VK_A = 0x41
VK_C = 0x43
VK_E = 0x45
VK_V = 0x56

INPUT_KEYBOARD = 1
KEYEVENTF_KEYUP = 0x0002

GWL_EXSTYLE = -20
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_NOACTIVATE = 0x08000000

HOTKEY_ID = 1

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

ULONG_PTR = ctypes.c_size_t


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [
        ("uMsg", wintypes.DWORD),
        ("wParamL", wintypes.WORD),
        ("wParamH", wintypes.WORD),
    ]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [
        ("ki", KEYBDINPUT),
        ("mi", MOUSEINPUT),
        ("hi", HARDWAREINPUT),
    ]


class INPUT(ctypes.Structure):
    _fields_ = [
        ("type", wintypes.DWORD),
        ("union", _INPUT_UNION),
    ]


user32.RegisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int, wintypes.UINT, wintypes.UINT]
user32.RegisterHotKey.restype = wintypes.BOOL
user32.UnregisterHotKey.argtypes = [wintypes.HWND, ctypes.c_int]
user32.UnregisterHotKey.restype = wintypes.BOOL
user32.GetMessageW.argtypes = [ctypes.POINTER(wintypes.MSG), wintypes.HWND, wintypes.UINT, wintypes.UINT]
user32.GetMessageW.restype = ctypes.c_int
user32.PostThreadMessageW.argtypes = [wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.PostThreadMessageW.restype = wintypes.BOOL
user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short
user32.GetClipboardSequenceNumber.argtypes = []
user32.GetClipboardSequenceNumber.restype = wintypes.DWORD
user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int]
user32.SendInput.restype = wintypes.UINT
user32.GetForegroundWindow.argtypes = []
user32.GetForegroundWindow.restype = wintypes.HWND
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.SetForegroundWindow.restype = wintypes.BOOL
user32.GetAncestor.argtypes = [wintypes.HWND, wintypes.UINT]
user32.GetAncestor.restype = wintypes.HWND
user32.MapVirtualKeyW.argtypes = [wintypes.UINT, wintypes.UINT]
user32.MapVirtualKeyW.restype = wintypes.UINT
kernel32.GetCurrentThreadId.argtypes = []
kernel32.GetCurrentThreadId.restype = wintypes.DWORD

GA_ROOT = 2

SHARED_STATE_FILE = os.path.join(os.path.expanduser("~"), ".prompt-enhancer-shared.json")

QUICK_PILL_MODES = [
    ("Auto", "auto", "general"),
    ("App", "user", "app_builder"),
    ("Image", "image", "image_general"),
    ("Video", "video", "video_single"),
    ("System", "system", "output_format"),
]

if hasattr(user32, "GetWindowLongPtrW"):
    user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
    user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
    user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
    user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t


def _make_key_input(vk: int, key_up: bool = False) -> INPUT:
    flags = KEYEVENTF_KEYUP if key_up else 0
    scan = user32.MapVirtualKeyW(vk, 0)
    return INPUT(
        type=INPUT_KEYBOARD,
        union=_INPUT_UNION(ki=KEYBDINPUT(wVk=vk, wScan=scan, dwFlags=flags, time=0, dwExtraInfo=0)),
    )


def send_chord(mod_vk: int, key_vk: int) -> None:
    """Send a two-key shortcut chord (e.g. Ctrl+C, Ctrl+A, Ctrl+V) with Electron-safe pacing."""
    steps = (
        _make_key_input(mod_vk, False),
        _make_key_input(key_vk, False),
        _make_key_input(key_vk, True),
        _make_key_input(mod_vk, True),
    )
    for item in steps:
        user32.SendInput(1, ctypes.byref(item), ctypes.sizeof(INPUT))
        time.sleep(0.015)


def wait_modifiers_released(timeout_sec: float = 0.6) -> None:
    """Wait until user releases Ctrl/Alt/Shift after triggering the global hotkey."""
    deadline = time.monotonic() + timeout_sec
    while time.monotonic() < deadline:
        held = any(
            user32.GetAsyncKeyState(vk) & 0x8000
            for vk in (VK_CONTROL, VK_MENU, VK_SHIFT)
        )
        if not held:
            return
        time.sleep(0.015)


MODE_TEMPLATES = {
    "auto": ["general", "app_builder", "output_format", "professional", "planning", "coding", "writing", "analytical", "concise"],
    "user": ["general", "app_builder", "output_format", "professional", "planning", "coding", "writing", "analytical", "concise"],
    "system": ["output_format", "app_builder", "general", "analytical", "coding", "concise"],
    "image": ["image_general", "image_photography", "image_edit"],
    "video": ["video_single", "video_storyboard", "video_i2v"],
}


class DesktopPromptEnhancerApp:
    """System-wide Windows hotkey prompt enhancer reusing the extension's Qwen/offline core."""

    def __init__(self) -> None:
        self.base_dir = os.path.dirname(os.path.abspath(__file__))
        self.cli_path = os.path.join(self.base_dir, "enhance_cli.mjs")

        self.root = tk.Tk()
        self.root.title("Prompt Enhancer — Every AI Tool")
        self.root.geometry("560x430")
        self.root.minsize(480, 360)

        self.provider_var = tk.StringVar(value="qwen_ollama")
        self.mode_var = tk.StringVar(value="auto")
        self.template_var = tk.StringVar(value="general")
        self.show_pill_var = tk.BooleanVar(value=True)
        self.status_var = tk.StringVar(value="Starting global hotkey listener...")

        self.hotkey_thread_id = None
        self.hotkey_label = "Ctrl+Alt+E"
        self.busy_lock = threading.Lock()
        self.toast_win = None
        self.toast_hide_job = None
        self.pill_win = None
        self.pill_mode_idx = 0
        self._last_external_hwnd = None
        self._drag_offset = (0, 0)
        self._shared_mtime = self._get_shared_mtime()
        self._track_job = None
        self._sync_job = None

        self._build_ui()
        self._build_floating_pill()
        self._sync_shared_state({"mode": self.mode_var.get(), "template": self.template_var.get()})
        self._track_foreground()
        self._poll_shared_state()
        self._start_hotkey_thread()
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

    def _build_ui(self) -> None:
        pad = {"padx": 12, "pady": 6}

        header = ttk.Frame(self.root)
        header.pack(fill="x", **pad)
        ttk.Label(
            header,
            text="Prompt Enhancer (Every Windows App)",
            font=("Segoe UI", 12, "bold"),
        ).pack(side="left")
        ttk.Label(
            header,
            text="Hotkey: Ctrl+Alt+E",
            font=("Segoe UI", 9, "bold"),
        ).pack(side="right")

        controls = ttk.Frame(self.root)
        controls.pack(fill="x", padx=12, pady=2)

        ttk.Label(controls, text="AI:").grid(row=0, column=0, sticky="w", padx=(0, 4))
        provider_box = ttk.Combobox(
            controls,
            textvariable=self.provider_var,
            state="readonly",
            width=18,
            values=["qwen_ollama", "offline"],
        )
        provider_box.grid(row=0, column=1, sticky="w", padx=(0, 10))

        ttk.Label(controls, text="Mode:").grid(row=0, column=2, sticky="w", padx=(0, 4))
        mode_box = ttk.Combobox(
            controls,
            textvariable=self.mode_var,
            state="readonly",
            width=8,
            values=list(MODE_TEMPLATES.keys()),
        )
        mode_box.grid(row=0, column=3, sticky="w", padx=(0, 10))
        mode_box.bind("<<ComboboxSelected>>", self._on_mode_change)

        ttk.Label(controls, text="Style:").grid(row=0, column=4, sticky="w", padx=(0, 4))
        self.tpl_box = ttk.Combobox(
            controls,
            textvariable=self.template_var,
            state="readonly",
            width=18,
            values=MODE_TEMPLATES["auto"],
        )
        self.tpl_box.grid(row=0, column=5, sticky="w")

        status_bar = ttk.Label(
            self.root,
            textvariable=self.status_var,
            foreground="#0b57d0",
            wraplength=510,
        )
        status_bar.pack(fill="x", padx=12, pady=(4, 4))

        ttk.Label(
            self.root,
            text="How to use: Click inside ANY AI chat box (Antigravity, Cursor, ChatGPT, Claude, VS Code, browser) and press Ctrl+Alt+E.",
            wraplength=510,
        ).pack(fill="x", padx=12, pady=(0, 6))

        ttk.Label(self.root, text="Last Enhanced Prompt:").pack(anchor="w", padx=12)
        self.output_text = tk.Text(self.root, height=11, wrap="word", font=("Segoe UI", 10))
        self.output_text.pack(fill="both", expand=True, padx=12, pady=(2, 8))

        actions = ttk.Frame(self.root)
        actions.pack(fill="x", padx=12, pady=(0, 10))
        ttk.Button(actions, text="Enhance Clipboard Now", command=self._enhance_clipboard_manual).pack(side="left")
        ttk.Button(actions, text="Copy Output", command=self._copy_output).pack(side="left", padx=8)
        ttk.Checkbutton(
            actions,
            text="Floating ✨ Pill",
            variable=self.show_pill_var,
            command=self._toggle_pill,
        ).pack(side="left", padx=6)
        ttk.Button(actions, text="Minimize", command=self.root.iconify).pack(side="right")

    def _on_mode_change(self, _event=None, sync_shared: bool = True) -> None:
        choices = MODE_TEMPLATES.get(self.mode_var.get(), MODE_TEMPLATES["auto"])
        self.tpl_box["values"] = choices
        if self.template_var.get() not in choices:
            self.template_var.set(choices[0])
        self._refresh_pill_mode_label()
        if sync_shared:
            self._sync_shared_state(
                {"mode": self.mode_var.get(), "template": self.template_var.get()}
            )

    def _get_shared_mtime(self) -> float:
        try:
            return os.path.getmtime(SHARED_STATE_FILE)
        except OSError:
            return 0.0

    def _sync_shared_state(self, patch: dict) -> None:
        try:
            current = {}
            if os.path.exists(SHARED_STATE_FILE):
                with open(SHARED_STATE_FILE, encoding="utf-8") as fh:
                    loaded = json.load(fh)
                if isinstance(loaded, dict):
                    current = loaded
            current.update(patch)
            current["updatedAt"] = int(time.time() * 1000)
            with open(SHARED_STATE_FILE, "w", encoding="utf-8") as fh:
                json.dump(current, fh, indent=2)
                fh.write("\n")
            self._shared_mtime = self._get_shared_mtime()
        except Exception:
            pass

    def _refresh_pill_mode_label(self) -> None:
        if not hasattr(self, "pill_mode_btn") or not self.pill_mode_btn:
            return
        cur_mode = self.mode_var.get()
        cur_tpl = self.template_var.get()
        for idx, (label, mode, tpl) in enumerate(QUICK_PILL_MODES):
            if mode == cur_mode and tpl == cur_tpl:
                self.pill_mode_idx = idx
                self.pill_mode_btn.config(text=label)
                return
        self.pill_mode_btn.config(text="Auto" if cur_mode == "auto" else cur_mode.capitalize())

    def _apply_shared_state(self, data: dict) -> None:
        mode = data.get("mode")
        template = data.get("template")
        provider = data.get("provider")
        if provider in ("qwen_ollama", "offline"):
            self.provider_var.set(provider)
        if mode in MODE_TEMPLATES:
            self.mode_var.set(mode)
            choices = MODE_TEMPLATES[mode]
            self.tpl_box["values"] = choices
            self.template_var.set(template if template in choices else choices[0])
            self._refresh_pill_mode_label()

    def _poll_shared_state(self) -> None:
        try:
            mtime = self._get_shared_mtime()
            if mtime > self._shared_mtime:
                self._shared_mtime = mtime
                with open(SHARED_STATE_FILE, encoding="utf-8") as fh:
                    loaded = json.load(fh)
                if isinstance(loaded, dict):
                    self._apply_shared_state(loaded)
        except Exception:
            pass
        self._sync_job = self.root.after(800, self._poll_shared_state)

    def _call_on_ui(self, fn):
        done = threading.Event()
        box = {}

        def wrapper():
            try:
                box["value"] = fn()
            except Exception as exc:
                box["error"] = exc
            finally:
                done.set()

        self.root.after(0, wrapper)
        done.wait(timeout=2.0)
        if "error" in box:
            raise box["error"]
        return box.get("value")

    def _get_clipboard(self) -> str:
        def _read():
            try:
                return self.root.clipboard_get()
            except tk.TclError:
                return ""

        return self._call_on_ui(_read) or ""

    def _set_clipboard(self, text: str) -> None:
        def _write():
            self.root.clipboard_clear()
            if text:
                self.root.clipboard_append(text)
            self.root.update_idletasks()

        self._call_on_ui(_write)

    def _apply_noactivate(self, win: tk.Toplevel) -> None:
        win.update_idletasks()
        if hasattr(user32, "GetWindowLongPtrW"):
            wid = win.winfo_id()
            root_hwnd = user32.GetAncestor(wid, GA_ROOT)
            for hwnd in {wid, root_hwnd} - {0, None}:
                ex_style = user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE)
                user32.SetWindowLongPtrW(
                    hwnd, GWL_EXSTYLE, ex_style | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
                )

    def _pill_pos_file(self) -> str:
        folder = os.path.join(
            os.environ.get("LOCALAPPDATA", self.base_dir), "PromptEnhancer"
        )
        os.makedirs(folder, exist_ok=True)
        return os.path.join(folder, "pill_pos.json")

    def _load_pill_pos(self, pill_w: int, pill_h: int) -> tuple[int, int]:
        sw = self.root.winfo_screenwidth()
        sh = self.root.winfo_screenheight()
        default_pos = (max(20, sw - pill_w - 28), max(20, sh - pill_h - 115))
        try:
            with open(self._pill_pos_file(), encoding="utf-8") as fh:
                data = json.load(fh)
            x = max(0, min(sw - pill_w, int(data["x"])))
            y = max(0, min(sh - pill_h, int(data["y"])))
            return (x, y)
        except Exception:
            return default_pos

    def _save_pill_pos(self, x: int, y: int) -> None:
        try:
            with open(self._pill_pos_file(), "w", encoding="utf-8") as fh:
                json.dump({"x": x, "y": y}, fh)
        except Exception:
            pass

    def _build_floating_pill(self) -> None:
        pill = tk.Toplevel(self.root)
        pill.overrideredirect(True)
        pill.attributes("-topmost", True)
        pill.configure(bg="#4f46e5")

        inner = tk.Frame(pill, bg="#111827", padx=4, pady=3)
        inner.pack(padx=1, pady=1)

        grip = tk.Label(
            inner,
            text="⋮⋮",
            bg="#111827",
            fg="#9ca3af",
            font=("Segoe UI", 9, "bold"),
            cursor="fleur",
            padx=4,
        )
        grip.pack(side="left")
        grip.bind("<ButtonPress-1>", self._on_pill_drag_start)
        grip.bind("<B1-Motion>", self._on_pill_drag_move)
        grip.bind("<ButtonRelease-1>", self._on_pill_drag_end)

        self.pill_mode_btn = tk.Label(
            inner,
            text=QUICK_PILL_MODES[0][0],
            bg="#1e1b4b",
            fg="#c7d2fe",
            font=("Segoe UI", 8, "bold"),
            padx=8,
            pady=3,
            cursor="hand2",
        )
        self.pill_mode_btn.pack(side="left", padx=(2, 3))
        self.pill_mode_btn.bind("<Enter>", lambda _e: self.pill_mode_btn.config(bg="#312e81"))
        self.pill_mode_btn.bind("<Leave>", lambda _e: self.pill_mode_btn.config(bg="#1e1b4b"))
        self.pill_mode_btn.bind("<ButtonRelease-1>", lambda _e: self._cycle_pill_mode())

        self.pill_enhance_btn = tk.Label(
            inner,
            text="✨ Enhance",
            bg="#4f46e5",
            fg="#ffffff",
            font=("Segoe UI", 9, "bold"),
            padx=10,
            pady=3,
            cursor="hand2",
        )
        self.pill_enhance_btn.pack(side="left")
        self.pill_enhance_btn.bind("<Enter>", lambda _e: self.pill_enhance_btn.config(bg="#4338ca"))
        self.pill_enhance_btn.bind("<Leave>", lambda _e: self.pill_enhance_btn.config(bg="#4f46e5"))
        self.pill_enhance_btn.bind("<ButtonRelease-1>", lambda _e: self._on_pill_enhance_click())

        self.pill_close_btn = tk.Label(
            inner,
            text="×",
            bg="#111827",
            fg="#9ca3af",
            font=("Segoe UI", 10, "bold"),
            padx=6,
            pady=2,
            cursor="hand2",
        )
        self.pill_close_btn.pack(side="left", padx=(3, 0))
        self.pill_close_btn.bind("<Enter>", lambda _e: self.pill_close_btn.config(fg="#ffffff"))
        self.pill_close_btn.bind("<Leave>", lambda _e: self.pill_close_btn.config(fg="#9ca3af"))
        self.pill_close_btn.bind("<ButtonRelease-1>", lambda _e: self._hide_pill())

        pill.update_idletasks()
        pw = pill.winfo_reqwidth()
        ph = pill.winfo_reqheight()
        px, py = self._load_pill_pos(pw, ph)
        pill.geometry(f"{pw}x{ph}+{px}+{py}")
        self._apply_noactivate(pill)
        self.pill_win = pill

    def _hide_pill(self) -> None:
        self.show_pill_var.set(False)
        self._toggle_pill()

    def _toggle_pill(self) -> None:
        if not self.pill_win:
            return
        if self.show_pill_var.get():
            self.pill_win.deiconify()
            self._apply_noactivate(self.pill_win)
        else:
            self.pill_win.withdraw()

    def _on_pill_drag_start(self, event) -> None:
        self._drag_offset = (event.x_root - self.pill_win.winfo_x(), event.y_root - self.pill_win.winfo_y())

    def _on_pill_drag_move(self, event) -> None:
        nx = event.x_root - self._drag_offset[0]
        ny = event.y_root - self._drag_offset[1]
        self.pill_win.geometry(f"+{nx}+{ny}")

    def _on_pill_drag_end(self, _event) -> None:
        self._save_pill_pos(self.pill_win.winfo_x(), self.pill_win.winfo_y())

    def _cycle_pill_mode(self) -> None:
        self.pill_mode_idx = (self.pill_mode_idx + 1) % len(QUICK_PILL_MODES)
        label, mode, tpl = QUICK_PILL_MODES[self.pill_mode_idx]
        self.mode_var.set(mode)
        self._on_mode_change(sync_shared=False)
        self.template_var.set(tpl)
        self.pill_mode_btn.config(text=label)
        self._sync_shared_state({"mode": mode, "template": tpl})

    def _track_foreground(self) -> None:
        try:
            fg = user32.GetForegroundWindow()
            if fg:
                fg_root = user32.GetAncestor(fg, GA_ROOT) or fg
                own_hwnds = self._own_hwnds()
                if fg_root not in own_hwnds and fg not in own_hwnds:
                    self._last_external_hwnd = fg
        except Exception:
            pass
        self._track_job = self.root.after(200, self._track_foreground)

    def _on_pill_enhance_click(self) -> None:
        threading.Thread(target=self._handle_hotkey, args=(True,), daemon=True).start()

    def _show_toast(self, message: str, duration_ms: int = 2400) -> None:
        def _render():
            if self.toast_hide_job is not None:
                self.root.after_cancel(self.toast_hide_job)
                self.toast_hide_job = None

            if self.toast_win is None or not self.toast_win.winfo_exists():
                win = tk.Toplevel(self.root)
                win.overrideredirect(True)
                win.attributes("-topmost", True)
                win.configure(bg="#111827")
                lbl = tk.Label(
                    win,
                    text="",
                    bg="#111827",
                    fg="#f9fafb",
                    font=("Segoe UI", 10, "bold"),
                    padx=14,
                    pady=8,
                )
                lbl.pack()
                win._label = lbl
                self._apply_noactivate(win)
                self.toast_win = win

            self.toast_win._label.config(text=message)
            self.toast_win.update_idletasks()
            sw = self.toast_win.winfo_screenwidth()
            sh = self.toast_win.winfo_screenheight()
            ww = self.toast_win.winfo_reqwidth()
            wh = self.toast_win.winfo_reqheight()
            self.toast_win.geometry(f"{ww}x{wh}+{sw - ww - 20}+{sh - wh - 64}")
            self.toast_win.deiconify()

            if duration_ms > 0:
                self.toast_hide_job = self.root.after(duration_ms, self.toast_win.withdraw)

        self.root.after(0, _render)

    def _start_hotkey_thread(self) -> None:
        thread = threading.Thread(target=self._hotkey_loop, daemon=True)
        thread.start()

    def _hotkey_loop(self) -> None:
        self.hotkey_thread_id = kernel32.GetCurrentThreadId()
        registered = user32.RegisterHotKey(
            None, HOTKEY_ID, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, VK_E
        )
        if not registered:
            registered = user32.RegisterHotKey(
                None, HOTKEY_ID, MOD_CONTROL | MOD_ALT | MOD_SHIFT | MOD_NOREPEAT, VK_E
            )
            self.hotkey_label = "Ctrl+Alt+Shift+E"

        if not registered:
            self.root.after(
                0,
                lambda: self.status_var.set(
                    "Could not register global hotkey (Ctrl+Alt+E in use). Use 'Enhance Clipboard Now'."
                ),
            )
            return

        self.root.after(
            0,
            lambda: self.status_var.set(
                f"Ready! Press {self.hotkey_label} inside any AI app to enhance your prompt."
            ),
        )

        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            if msg.message == WM_HOTKEY and msg.wParam == HOTKEY_ID:
                threading.Thread(target=self._handle_hotkey, daemon=True).start()

        user32.UnregisterHotKey(None, HOTKEY_ID)

    def _capture_active_text(self) -> tuple[str, str, bool]:
        prev_clip = self._get_clipboard()
        seq_before = user32.GetClipboardSequenceNumber()
        used_select_all = False

        send_chord(VK_CONTROL, VK_C)
        for _ in range(12):
            time.sleep(0.02)
            if user32.GetClipboardSequenceNumber() != seq_before:
                break

        if user32.GetClipboardSequenceNumber() == seq_before:
            used_select_all = True
            send_chord(VK_CONTROL, VK_A)
            time.sleep(0.08)
            send_chord(VK_CONTROL, VK_C)
            for _ in range(25):
                time.sleep(0.02)
                if user32.GetClipboardSequenceNumber() != seq_before:
                    break

        if user32.GetClipboardSequenceNumber() == seq_before:
            return "", prev_clip, used_select_all

        return self._get_clipboard(), prev_clip, used_select_all

    def _run_enhance_cli(self, raw_prompt: str) -> dict:
        cmd = [
            "node",
            self.cli_path,
            "--provider",
            self.provider_var.get(),
            "--mode",
            self.mode_var.get(),
            "--template",
            self.template_var.get(),
        ]
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        proc = subprocess.run(
            cmd,
            input=raw_prompt,
            text=True,
            encoding="utf-8",
            capture_output=True,
            timeout=90,
            cwd=self.base_dir,
            creationflags=creationflags,
        )
        if not proc.stdout.strip():
            raise RuntimeError(proc.stderr.strip() or "Enhancer returned empty output.")
        return json.loads(proc.stdout)

    def _set_pill_busy(self, busy: bool) -> None:
        def _apply():
            if self.pill_win and self.pill_win.winfo_exists():
                self.pill_enhance_btn.config(
                    text="Enhancing..." if busy else "✨ Enhance",
                    bg="#3730a3" if busy else "#4f46e5",
                )

        self.root.after(0, _apply)

    def _own_hwnds(self) -> set[int]:
        hwnds = set()
        for win in (self.root, self.pill_win, self.toast_win):
            if win and win.winfo_exists():
                wid = win.winfo_id()
                root_hwnd = user32.GetAncestor(wid, GA_ROOT)
                hwnds.add(wid)
                if root_hwnd:
                    hwnds.add(root_hwnd)
        return hwnds

    @staticmethod
    def _format_result_meta(result: dict) -> str:
        parts = []
        tok = (result.get("tokenStats") or {}).get("improvedTokens")
        if tok:
            parts.append(f"~{tok} tok")
        rec = result.get("recommendedModel") or {}
        if rec.get("tier"):
            parts.append(f"Model: {rec['tier']} ({rec.get('agent', rec['tier'])})")
        return " • ".join(parts)

    def _handle_hotkey(self, from_pill: bool = False) -> None:
        if not self.busy_lock.acquire(blocking=False):
            return
        self._set_pill_busy(True)
        try:
            wait_modifiers_released()
            if from_pill and self._last_external_hwnd:
                cur_fg = user32.GetForegroundWindow()
                cur_root = user32.GetAncestor(cur_fg, GA_ROOT) or cur_fg if cur_fg else None
                own = self._own_hwnds()
                if not cur_fg or cur_fg in own or cur_root in own:
                    user32.SetForegroundWindow(self._last_external_hwnd)
                    time.sleep(0.08)
            raw_text, prev_clip, used_select_all = self._capture_active_text()
            if not raw_text.strip():
                self._set_clipboard(prev_clip)
                self._show_toast("Click inside the prompt box first, then click ✨ Enhance")
                return

            self._show_toast("✨ Enhancing prompt...", duration_ms=0)
            self.root.after(0, lambda: self.status_var.set("Enhancing prompt..."))

            result = self._run_enhance_cli(raw_text)
            improved = (result.get("improvedPrompt") or "").strip()
            if not result.get("ok") or not improved:
                self._set_clipboard(prev_clip)
                err = result.get("error") or "Enhancement failed"
                self._show_toast(f"Enhance failed: {err}")
                self.root.after(0, lambda: self.status_var.set(err))
                return

            self._set_clipboard(improved)
            time.sleep(0.04)
            if used_select_all:
                send_chord(VK_CONTROL, VK_A)
                time.sleep(0.05)
            send_chord(VK_CONTROL, VK_V)

            used_fallback = bool(result.get("usedFallback"))
            mode_label = "Offline fallback" if used_fallback else result.get("mode", "Qwen")
            meta_suffix = self._format_result_meta(result)
            status_tail = f" • {meta_suffix}" if meta_suffix else ""
            self._update_output_ui(improved, f"Enhanced via {mode_label} ({self.hotkey_label}){status_tail}")
            self._show_toast(
                ("✨ Offline fallback" if used_fallback else "✨ Prompt enhanced!") + status_tail
            )
        except Exception as exc:
            self._show_toast(f"Error: {exc}")
            self.root.after(0, lambda e=str(exc): self.status_var.set(f"Error: {e}"))
        finally:
            self._set_pill_busy(False)
            self.busy_lock.release()

    def _enhance_clipboard_manual(self) -> None:
        def _worker():
            if not self.busy_lock.acquire(blocking=False):
                return
            try:
                raw_text = self._get_clipboard()
                if not raw_text.strip():
                    self.root.after(0, lambda: self.status_var.set("Clipboard is empty."))
                    return
                self.root.after(0, lambda: self.status_var.set("Enhancing clipboard..."))
                result = self._run_enhance_cli(raw_text)
                improved = (result.get("improvedPrompt") or "").strip()
                if result.get("ok") and improved:
                    self._set_clipboard(improved)
                    meta_suffix = self._format_result_meta(result)
                    tail = f" ({meta_suffix})" if meta_suffix else ""
                    self._update_output_ui(improved, f"Clipboard enhanced & copied!{tail}")
                else:
                    err = result.get("error") or "Enhancement failed."
                    self.root.after(0, lambda: self.status_var.set(err))
            except Exception as exc:
                self.root.after(0, lambda e=str(exc): self.status_var.set(f"Error: {e}"))
            finally:
                self.busy_lock.release()

        threading.Thread(target=_worker, daemon=True).start()

    def _update_output_ui(self, improved: str, status: str) -> None:
        def _apply():
            self.output_text.delete("1.0", "end")
            self.output_text.insert("1.0", improved)
            self.status_var.set(status)

        self.root.after(0, _apply)

    def _copy_output(self) -> None:
        text = self.output_text.get("1.0", "end").strip()
        if text:
            self.root.clipboard_clear()
            self.root.clipboard_append(text)
            self.status_var.set("Copied enhanced prompt to clipboard.")

    def _on_close(self) -> None:
        for job_attr in ("_track_job", "_sync_job", "toast_hide_job"):
            job = getattr(self, job_attr, None)
            if job is not None:
                try:
                    self.root.after_cancel(job)
                except Exception:
                    pass
                setattr(self, job_attr, None)
        if self.hotkey_thread_id:
            user32.PostThreadMessageW(self.hotkey_thread_id, WM_QUIT, 0, 0)
        self.root.destroy()

    def run(self) -> None:
        self.root.mainloop()


def _replace_previous_instance() -> None:
    """Ensure only one hotkey_enhancer.py process runs so floating pills never stack."""
    folder = os.path.join(os.environ.get("LOCALAPPDATA", os.path.dirname(os.path.abspath(__file__))), "PromptEnhancer")
    os.makedirs(folder, exist_ok=True)
    pid_file = os.path.join(folder, "enhancer.pid")
    my_pid = os.getpid()
    if os.path.exists(pid_file):
        try:
            old_pid = int(open(pid_file, encoding="utf-8").read().strip())
            if old_pid and old_pid != my_pid:
                creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
                subprocess.run(
                    ["taskkill", "/F", "/PID", str(old_pid)],
                    capture_output=True,
                    creationflags=creationflags,
                )
        except Exception:
            pass
    with open(pid_file, "w", encoding="utf-8") as fh:
        fh.write(str(my_pid))


if __name__ == "__main__":
    _replace_previous_instance()
    DesktopPromptEnhancerApp().run()
