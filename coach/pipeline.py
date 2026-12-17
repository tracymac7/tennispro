"""Use from a private server job or from the batch entry point."""

from pathlib import Path
import shutil
import tempfile

from .vision import sample, estimate, metrics, prepare, NAMES
from .director import CODES, direct, validate
from .movie import render, TIMES, font


def process(
    source,
    output,
    contact,
    hand,
    tap=None,
    *,
    demo=False,
    progress=lambda *_: None,
    reviewed=None,
    director=None,
):
    with tempfile.TemporaryDirectory(prefix="rallylens-stroke-") as tmp:
        folder = Path(tmp)
        # Fail before spending inference quota if the host is missing a renderer prerequisite.
        font(28)
        font(28, True)
        if not all(shutil.which(name) for name in ("ffprobe", "ffmpeg")):
            raise RuntimeError("FFmpeg tools unavailable")
        progress("抽取触球前后 49 帧", 8)
        sample(source, contact, folder)
        progress("跟踪膝、髋、肩和持拍手", 18)
        poses = estimate(folder, tap)
        rows, scale = metrics(poses, hand)
        frames, images = prepare(folder, poses, scale, hand)
        if reviewed is None:
            progress("Codex 正在对照 12 组实拍", 38)
            plan = validate((director or direct)(rows, hand, images))
            label = "Codex  /  正手复盘"
        else:
            # Explicit CLI-only replay. HTTP requests cannot provide scripts or code.
            plan = validate(reviewed)
            label = "审阅样片  /  正手"
        progress("校验纠错建议和训练目标", 57)
        movie = render(folder, frames, poses, rows, plan, hand, demo, label, progress)
        progress("准备视频", 99)
        shutil.move(str(movie), str(output))
        sections = [
            dict(title=name, time=t, **plan[key]) for name, t, key in zip(NAMES, TIMES, CODES)
        ]
        top = sections[CODES.index(plan["priority"])]
        return dict(
            sections=sections,
            top=dict(title=top["title"], drill=plan["drill"]),
            check=plan["check"],
            reason=plan["reason"],
            label=label,
        )
