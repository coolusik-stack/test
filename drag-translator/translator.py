#!/usr/bin/env python3
"""드래그 번역기 — 드래그한 글을 단축키 한 번으로 번역해 마우스 옆 작은 창에 보여줍니다.

실행:  python translator.py
설정:  ~/.drag_translator.json  (언어는 창에서 바로 바꿀 수 있고, 단축키는 이 파일에서 바꿉니다)
"""
import json
import queue
import sys
import threading
import tkinter as tk
import urllib.parse
import urllib.request
from pathlib import Path
from tkinter import ttk

from pynput import keyboard, mouse

CONFIG_PATH = Path.home() / ".drag_translator.json"
DEFAULTS = {"source": "auto", "target": "ko", "hotkey": "<ctrl>+<alt>+d"}
MAX_CHARS = 5000

LANGUAGES = {
    "auto": "자동 감지",
    "ko": "한국어",
    "en": "영어",
    "ja": "일본어",
    "zh-CN": "중국어(간체)",
    "zh-TW": "중국어(번체)",
    "es": "스페인어",
    "fr": "프랑스어",
    "de": "독일어",
    "ru": "러시아어",
    "pt": "포르투갈어",
    "it": "이탈리아어",
    "vi": "베트남어",
    "th": "태국어",
    "id": "인도네시아어",
    "ar": "아랍어",
    "hi": "힌디어",
    "tr": "터키어",
    "nl": "네덜란드어",
    "pl": "폴란드어",
    "uk": "우크라이나어",
}
NAME_TO_CODE = {name: code for code, name in LANGUAGES.items()}

BG, BAR, FG, DIM, ACCENT = "#1f2430", "#2a3040", "#e8eaf0", "#8b93a7", "#6ea8fe"
IS_MAC = sys.platform == "darwin"
IS_LINUX = sys.platform.startswith("linux")


def load_config():
    cfg = dict(DEFAULTS)
    try:
        cfg.update(json.loads(CONFIG_PATH.read_text(encoding="utf-8")))
    except (OSError, ValueError):
        pass
    if cfg["source"] not in LANGUAGES:
        cfg["source"] = DEFAULTS["source"]
    if cfg["target"] not in LANGUAGES or cfg["target"] == "auto":
        cfg["target"] = DEFAULTS["target"]
    return cfg


def save_config(cfg):
    try:
        CONFIG_PATH.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass


def translate(text, source, target):
    """구글 번역 웹 엔드포인트 호출. (번역문, 감지된 언어 코드)를 돌려줍니다."""
    body = urllib.parse.urlencode(
        {"client": "gtx", "sl": source, "tl": target, "dt": "t", "q": text}
    ).encode()
    req = urllib.request.Request(
        "https://translate.googleapis.com/translate_a/single",
        data=body,
        headers={"User-Agent": "Mozilla/5.0"},
    )
    with urllib.request.urlopen(req, timeout=10) as res:
        data = json.loads(res.read().decode("utf-8"))
    translated = "".join(seg[0] for seg in data[0] if seg and seg[0])
    detected = data[2] if len(data) > 2 and isinstance(data[2], str) else source
    return translated, detected


def hotkey_label(hotkey):
    return "+".join(p.strip("<>").capitalize() for p in hotkey.split("+"))


class App:
    def __init__(self):
        self.cfg = load_config()
        self.events = queue.Queue()
        self.kb = keyboard.Controller()
        self.text = ""       # 마지막으로 가져온 원문
        self.pos = (0, 0)    # 번역 창의 현재 위치
        self.request_id = 0  # 늦게 도착한 이전 번역 결과를 버리기 위한 번호

        self.root = tk.Tk()
        self.root.withdraw()
        self.build_popup()

        try:
            self.hotkeys = keyboard.GlobalHotKeys(
                {self.cfg["hotkey"]: lambda: self.events.put("hotkey")}
            )
        except ValueError:
            self.cfg["hotkey"] = DEFAULTS["hotkey"]
            self.hotkeys = keyboard.GlobalHotKeys(
                {self.cfg["hotkey"]: lambda: self.events.put("hotkey")}
            )
        self.hotkeys.start()
        self.mouse = mouse.Listener(
            on_click=lambda x, y, b, pressed: pressed and self.events.put("click")
        )
        self.mouse.start()

        self.root.after(50, self.poll)
        self.show(f"실행 중입니다.\n글을 드래그한 뒤 {hotkey_label(self.cfg['hotkey'])} 를 누르세요.", info=True)

    # ---------- 화면 ----------
    def build_popup(self):
        win = self.win = tk.Toplevel(self.root)
        win.withdraw()
        win.overrideredirect(True)
        win.attributes("-topmost", True)
        win.configure(bg=ACCENT, padx=1, pady=1)
        win.bind("<Escape>", lambda e: self.hide())

        style = ttk.Style(win)
        style.theme_use("clam")
        style.configure("T.TCombobox", fieldbackground=BAR, background=BAR,
                        foreground=FG, arrowcolor=FG, bordercolor=BAR,
                        lightcolor=BAR, darkcolor=BAR)
        style.map("T.TCombobox", fieldbackground=[("readonly", BAR)],
                  foreground=[("readonly", FG)], selectbackground=[("readonly", BAR)],
                  selectforeground=[("readonly", FG)])
        win.option_add("*TCombobox*Listbox.background", BAR)
        win.option_add("*TCombobox*Listbox.foreground", FG)
        win.option_add("*TCombobox*Listbox.selectBackground", ACCENT)

        bar = tk.Frame(win, bg=BAR)
        bar.pack(fill="x")
        self.src_var = tk.StringVar(value=LANGUAGES[self.cfg["source"]])
        self.tgt_var = tk.StringVar(value=LANGUAGES[self.cfg["target"]])
        names = list(LANGUAGES.values())
        src = ttk.Combobox(bar, textvariable=self.src_var, values=names, width=12,
                           state="readonly", style="T.TCombobox")
        tgt = ttk.Combobox(bar, textvariable=self.tgt_var, values=names[1:], width=12,
                           state="readonly", style="T.TCombobox")
        arrow = tk.Label(bar, text="→", bg=BAR, fg=DIM)
        src.pack(side="left", padx=(6, 2), pady=5)
        arrow.pack(side="left")
        tgt.pack(side="left", padx=2, pady=5)
        src.bind("<<ComboboxSelected>>", self.on_language_change)
        tgt.bind("<<ComboboxSelected>>", self.on_language_change)

        def flat_button(text, command):
            b = tk.Label(bar, text=text, bg=BAR, fg=DIM, padx=6, cursor="hand2")
            b.bind("<Button-1>", lambda e: command())
            b.bind("<Enter>", lambda e: b.configure(fg=FG))
            b.bind("<Leave>", lambda e: b.configure(fg=DIM))
            b.pack(side="right")
            return b

        flat_button("✕", self.hide)
        flat_button("종료", self.quit)
        self.copy_btn = flat_button("복사", self.copy_result)

        # 제목 줄의 빈 곳을 잡고 끌면 창이 움직입니다.
        for w in (bar, arrow):
            w.bind("<Button-1>", self.drag_start)
            w.bind("<B1-Motion>", self.drag_move)

        self.out = tk.Text(win, width=44, height=2, wrap="word", bg=BG, fg=FG,
                           relief="flat", padx=10, pady=8, highlightthickness=0,
                           insertwidth=0, font=("", 11), spacing1=2, spacing3=2)
        self.out.pack(fill="both", expand=True)
        self.out.tag_configure("dim", foreground=DIM)

    def set_output(self, text, dim=False):
        self.out.configure(state="normal")
        self.out.delete("1.0", "end")
        self.out.insert("1.0", text, "dim" if dim else ())
        self.out.configure(state="disabled")

    def fit_height(self):
        # 줄바꿈된 줄 수는 창이 화면에 그려진 뒤에야 정확히 셀 수 있습니다.
        self.win.update_idletasks()
        lines = self.out.count("1.0", "end", "update", "displaylines")
        lines = lines[0] if isinstance(lines, tuple) else (lines or 1)
        self.out.configure(height=max(1, min(lines, 14)))
        self.win.update_idletasks()

    def show(self, text, info=False, reposition=True):
        win = self.win
        was_visible = bool(win.winfo_viewable())
        self.set_output(text, dim=info)
        if not was_visible:
            win.geometry("+%d+%d" % self.root.winfo_pointerxy())
            win.deiconify()
        self.fit_height()
        w, h = win.winfo_reqwidth(), win.winfo_reqheight()
        sw, sh = win.winfo_screenwidth(), win.winfo_screenheight()
        if reposition or not was_visible:
            px, py = self.root.winfo_pointerxy()
            x = px + 16 if px + 16 + w <= sw else px - 16 - w
            y = py + 18 if py + 18 + h <= sh else py - 18 - h
        else:
            # 언어를 바꿔 다시 번역할 때는 자리를 지키되, 화면 아래로 넘치지 않게만 합니다.
            x, y = self.pos[0], min(self.pos[1], sh - h)
        win.geometry(f"+{max(0, x)}+{max(0, y)}")
        self.pos = (max(0, x), max(0, y))
        win.lift()
        win.focus_force()

    def hide(self):
        self.win.withdraw()

    def drag_start(self, e):
        self._drag = (e.x_root - self.pos[0], e.y_root - self.pos[1])

    def drag_move(self, e):
        self.pos = (e.x_root - self._drag[0], e.y_root - self._drag[1])
        self.win.geometry("+%d+%d" % self.pos)

    def copy_result(self):
        result = self.out.get("1.0", "end-1c")
        self.root.clipboard_clear()
        self.root.clipboard_append(result)
        self.copy_btn.configure(text="복사됨")
        self.root.after(1000, lambda: self.copy_btn.configure(text="복사"))

    def on_language_change(self, _event=None):
        self.cfg["source"] = NAME_TO_CODE[self.src_var.get()]
        self.cfg["target"] = NAME_TO_CODE[self.tgt_var.get()]
        save_config(self.cfg)
        self.win.focus_force()
        if self.text:
            self.start_translation(reposition=False)

    # ---------- 이벤트 ----------
    def poll(self):
        try:
            while True:
                event = self.events.get_nowait()
                if event == "hotkey":
                    self.capture()
                elif event == "click" and self.win.winfo_viewable():
                    # 번역 창(과 언어 목록) 바깥을 누르면 닫습니다.
                    try:
                        inside = self.root.winfo_containing(*self.root.winfo_pointerxy())
                    except KeyError:  # 콤보박스 목록처럼 tkinter가 이름을 모르는 창
                        inside = True
                    if not inside:
                        self.hide()
                elif isinstance(event, tuple):
                    self.on_result(*event)
        except queue.Empty:
            pass
        self.root.after(50, self.poll)

    # ---------- 선택한 글 가져오기 ----------
    def clipboard(self):
        try:
            return self.root.clipboard_get()
        except tk.TclError:
            return ""

    def capture(self):
        if IS_LINUX:
            # X11에서는 드래그만 해도 PRIMARY 선택 영역에 글이 들어 있습니다.
            try:
                text = self.root.selection_get(selection="PRIMARY")
            except tk.TclError:
                text = ""
            if text.strip():
                return self.got_text(text)
        # 단축키에서 손을 뗄 시간을 조금 준 뒤 복사 키를 대신 눌러 줍니다.
        self.root.after(150, self.copy_selection)

    def copy_selection(self):
        saved = self.clipboard()
        self.root.clipboard_clear()
        self.root.update()
        try:
            # 단축키에 쓰인 조합 키가 아직 눌려 있으면 복사 키와 섞이므로 먼저 떼어 줍니다.
            for key in keyboard.HotKey.parse(self.cfg["hotkey"]):
                if isinstance(key, keyboard.Key):
                    self.kb.release(key)
            mod = keyboard.Key.cmd if IS_MAC else keyboard.Key.ctrl
            with self.kb.pressed(mod):
                self.kb.press("c")
                self.kb.release("c")
        except Exception as exc:
            if saved:
                self.root.clipboard_append(saved)
            self.show(f"선택한 글을 복사하지 못했습니다: {exc}", info=True)
            return
        self.wait_for_copy(saved, tries=16)

    def wait_for_copy(self, saved, tries):
        text = self.clipboard()
        if not text and tries > 0:
            self.root.after(50, self.wait_for_copy, saved, tries - 1)
            return
        # 원래 클립보드 내용(텍스트)을 되돌려 놓습니다.
        self.root.clipboard_clear()
        if saved:
            self.root.clipboard_append(saved)
        self.got_text(text)

    def got_text(self, text):
        self.text = text.strip()[:MAX_CHARS]
        if not self.text:
            self.show("선택한 글이 없습니다. 글을 드래그한 뒤 다시 눌러 주세요.", info=True)
            return
        self.start_translation(reposition=True)

    # ---------- 번역 ----------
    def start_translation(self, reposition):
        self.request_id += 1
        rid, text = self.request_id, self.text
        source, target = self.cfg["source"], self.cfg["target"]
        self.show("번역 중…", info=True, reposition=reposition)

        def work():
            try:
                result, _detected = translate(text, source, target)
                self.events.put((rid, result, False))
            except Exception as exc:  # 네트워크 오류 등은 창에 그대로 보여 줍니다.
                self.events.put((rid, f"번역에 실패했습니다: {exc}", True))

        threading.Thread(target=work, daemon=True).start()

    def on_result(self, rid, text, is_error):
        if rid == self.request_id:
            self.show(text or "(번역 결과가 없습니다)", info=is_error, reposition=False)

    def quit(self):
        self.hotkeys.stop()
        self.mouse.stop()
        self.root.destroy()

    def run(self):
        self.root.mainloop()


if __name__ == "__main__":
    if sys.platform == "win32":
        try:  # 고해상도 화면에서 마우스 좌표와 창 좌표가 어긋나지 않게 합니다.
            import ctypes
            ctypes.windll.shcore.SetProcessDpiAwareness(1)
        except Exception:
            pass
    App().run()
