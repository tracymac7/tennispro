"""Offline diagnostics. No credentials or network calls are required."""

import os
from pathlib import Path
import shutil
import subprocess as sp
import sys
from .vision import DIST
from .movie import font

if __name__ == "__main__":
    errors = []
    for name in ["ffmpeg", "ffprobe", "codex"]:
        if not shutil.which(name):
            errors.append("未安装 " + name)
    if shutil.which("ffmpeg"):
        if b"libx264" not in sp.check_output(
            ["ffmpeg", "-hide_banner", "-encoders"], stderr=sp.DEVNULL
        ):
            errors.append("FFmpeg 缺少 libx264")
    if shutil.which("codex"):
        cli = sp.check_output(["codex", "exec", "--help"], stderr=sp.DEVNULL)
        for flag in ["--ignore-user-config", "--output-schema", "--image", "--ephemeral"]:
            if flag.encode() not in cli:
                errors.append("当前 Codex CLI 不支持 " + flag)
        if sp.run(["codex", "login", "status"], stdout=sp.DEVNULL, stderr=sp.DEVNULL).returncode:
            errors.append("请先在本机运行 codex login")
        home = Path(os.getenv("CODEX_HOME", str(Path.home() / ".codex")))
        if home.is_dir() and not os.access(home, os.W_OK):
            errors.append("Codex 运行目录只读，实验调用可能在初始化时失败")
    try:
        font(22)
        font(22, True)
    except OSError:
        errors.append("请安装 Noto Sans CJK，或设置 RALLY_FONT 和 RALLY_FONT_BOLD")
    for filename in ["engine/pose_landmarker_lite.task", "assets/rola.webp", "assets/demo.mp4"]:
        if not (DIST / filename).is_file():
            errors.append("缺少 " + filename)
    try:
        import mediapipe

        print("MediaPipe", mediapipe.__version__)
    except ImportError:
        errors.append("请安装 coach/requirements.txt 中的依赖")
    for line in errors:
        print("·", line)
    if errors:
        sys.exit(1)
    print("本机依赖检查通过。此检查不会调用模型。")
