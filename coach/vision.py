"""Sample a short, time-aligned stroke and produce per-frame 2D evidence."""

import json
import math
from pathlib import Path
from statistics import median
import subprocess as sp

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
CONTACT = 27
KEYS = (15, 22, 27, 39)
NAMES = ("屈膝蓄力", "髋肩衔接", "触球空间", "随挥回位")
STAMPS = (0, 6, 12, 15, 18, 22, 25, 27, 29, 33, 39, 46)
FORMATS = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm,mp4"]
MAX_BYTES = 100 * 1024**2


class Rejected(ValueError):
    """Safe message for display to the operator."""


def sample(src, contact, dest):
    if not 0 < src.stat().st_size <= MAX_BYTES:
        raise Rejected("服务端只处理 100 MB 以内的短视频。")
    try:
        data = json.loads(
            sp.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    *FORMATS,
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "format=duration:stream=width,height,codec_name",
                    "-of",
                    "json",
                    str(src),
                ],
                stderr=sp.DEVNULL,
                timeout=12,
            )
        )
        stream = data["streams"][0]
        duration = float(data["format"]["duration"])
        if not (1.7 <= duration <= 120.1 and 0.899 <= contact <= duration - 0.73):
            raise Rejected("请在触球前后各保留一秒，片长最多两分钟。")
        if (
            max(stream["width"], stream["height"]) > 4096
            or stream["width"] * stream["height"] > 4096 * 2304
            or stream["codec_name"] not in {"h264", "hevc", "vp8", "vp9", "av1", "mpeg4"}
        ):
            raise Rejected("请换用 4K 以内的 H.264 MP4 文件。")
        sp.run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-threads",
                "2",
                *FORMATS,
                "-ss",
                f"{max(contact - 0.9, 0):.6f}",
                "-i",
                str(src),
                "-map",
                "0:v:0",
                "-an",
                "-sn",
                "-dn",
                "-map_metadata",
                "-1",
                "-vf",
                "fps=30,scale=960:960:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
                "-frames:v",
                "49",
                "-q:v",
                "2",
                "-threads",
                "2",
                "-start_number",
                "0",
                str(dest / "f%02d.jpg"),
            ],
            check=True,
            timeout=40,
            stderr=sp.DEVNULL,
        )
        if not (dest / "f48.jpg").exists():
            raise Rejected("可用画面不足，请在击球前后各多保留一点时间。")
    except Rejected:
        raise
    except (sp.SubprocessError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise Rejected("这段视频无法读取，请换用 MP4 或 WebM。") from exc


def mean(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def center(p):
    return mean(mean(p[11], p[12]), mean(p[23], p[24]))


def size(p):
    return math.dist(mean(p[11], p[12]), mean(p[23], p[24]))


def ok(p, *ids):
    return bool(p) and all(p[j][2] >= 0.5 for j in ids)


def track(raw, shape, tap=None):
    w, h = shape
    poses = [None] * 49
    for step in (-1, 1):
        anchor = (tap[0] * w, tap[1] * h) if tap else None
        scale = None
        for index in range(CONTACT, 49 if step == 1 else -1, step):
            people = [
                p
                for p in raw[index]
                if ok(p, 11, 12, 23, 24) and size(p) > h * 0.05 and p[0][1] < center(p)[1]
            ]
            if not people:
                continue
            p = (
                min(people, key=lambda q: math.dist(center(q), anchor))
                if anchor
                else max(people, key=size)
            )
            if anchor and math.dist(center(p), anchor) > 1.3 * (scale or size(p)):
                continue
            if scale and not 0.50 < size(p) / scale < 1.7:
                continue
            poses[index] = p
            anchor = center(p)
            scale = size(p) if not scale else 0.75 * scale + 0.25 * size(p)
    if not poses[CONTACT] or sum(map(bool, poses)) < 30:
        raise Rejected("无法持续跟踪同一个人，请点选自己的躯干，或换一个更近的机位。")
    return poses


def estimate(folder, tap):
    import mediapipe as mp

    vision = mp.tasks.vision
    opts = vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(
            model_asset_path=str(DIST / "engine/pose_landmarker_lite.task")
        ),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=2,
        min_pose_detection_confidence=0.37,
        min_pose_presence_confidence=0.40,
        min_tracking_confidence=0.45,
    )
    raw = []
    with vision.PoseLandmarker.create_from_options(opts) as detector:
        for i in range(49):
            with Image.open(folder / f"f{i:02d}.jpg") as opened:
                img = opened.convert("RGB")
            w, h = img.size
            detected = detector.detect_for_video(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=np.asarray(img)),
                round(i * 1000 / 30),
            )
            raw.append(
                [
                    [(p.x * w, p.y * h, p.visibility or 0.0) for p in person]
                    for person in detected.pose_landmarks
                ]
            )
    return track(raw, (w, h), tap)


def angle(p, j):
    if not ok(p, j - 2, j, j + 2):
        return None
    a, b, c = (np.array(p[k][:2]) for k in [j - 2, j, j + 2])
    d = np.linalg.norm(a - b) * np.linalg.norm(c - b)
    if d < 1:
        return None
    return round(math.degrees(math.acos(float(np.clip(((a - b) @ (c - b)) / d, -1, 1)))))


def metrics(poses, hand):
    scale = median(size(p) for p in poses if p)
    wrist = 16 if hand == "right" else 15
    offsets = [
        ((p[wrist][0] - center(p)[0]) / scale, (p[wrist][1] - center(p)[1]) / scale)
        for p in poses[12:39]
        if ok(p, wrist)
    ]
    if len(offsets) < 6 or max(math.dist(offsets[0], pt) for pt in offsets) < 0.22:
        raise Rejected("看不清持拍手的挥动，请核对击球时刻、持拍手或换段视频。")

    def measure(i, fn):
        values = [fn(p) for p in poses[max(0, i - 1) : i + 2] if p]
        valid = [x for x in values if x is not None and math.isfinite(x)]
        return round(median(valid)) if len(valid) >= 2 else None

    rows = []
    for i in STAMPS:
        row = {"帧": i, "相对毫秒": round((i - CONTACT) * 1000 / 30)}
        for j, key in [(25, "左膝角"), (26, "右膝角"), (wrist - 2, "持拍肘角")]:
            row[key] = measure(i, lambda p: angle(p, j))
        for a, b, k in [(11, 12, "肩水平间距"), (23, 24, "髋水平间距")]:
            row[k] = measure(i, lambda p: abs(p[a][0] - p[b][0]) * 100 / scale)
        row["肩腕距离"] = measure(
            i,
            lambda p: (
                math.dist(p[wrist][:2], p[wrist - 4][:2]) * 100 / scale if ok(p, wrist) else None
            ),
        )
        row["躯干相对两踝中点水平偏移"] = measure(
            i,
            lambda p: (
                (center(p)[0] - mean(p[27], p[28])[0]) * 100 / scale if ok(p, 27, 28) else None
            ),
        )
        rows.append(row)
    return rows, scale


def crop(picture, poses, i, scale):
    points = [center(p) for p in poses[max(0, i - 3) : i + 4] if p] or [center(poses[CONTACT])]
    cx, cy = map(median, zip(*points))
    width, height = picture.size
    side = round(scale * 5.35)
    x = round(cx - side / 2)
    y = round(cy + 0.34 * scale - side / 2)
    x = min(max(x, min(0, width - side)), max(width - side, 0))
    y = min(max(y, min(0, height - side)), max(height - side, 0))
    return picture.crop((x, y, x + side, y + side)).resize((360, 360), Image.Resampling.LANCZOS), (
        x,
        y,
        side,
    )


def prepare(folder, poses, scale, hand):
    """The model sees these cropped pairs only. Frame numbers refer to the sampled window."""
    atlas = Image.open(DIST / "assets/rola.webp").convert("RGB")
    frames = []
    for i in range(49):
        with Image.open(folder / f"f{i:02d}.jpg") as im:
            user, coords = crop(im.convert("RGB"), poses, i, scale)
        x = i % 7 * 384 + 16
        y = i // 7 * 352
        pro = atlas.crop((x, y, x + 352, y + 352)).resize((360, 360), Image.Resampling.LANCZOS)
        if hand == "right":
            pro = ImageOps.mirror(pro)
        frames.append((user, pro, coords))
    sheets = []
    for j in range(3):
        board = Image.new("RGB", (1440, 810), "#092b25")
        draw = ImageDraw.Draw(board)
        for k, i in enumerate(STAMPS[4 * j : 4 * j + 4]):
            x, y = k % 2 * 720, k // 2 * 405
            draw.text(
                (x + 15, y + 9),
                f"#{i:02}    {round((i - CONTACT) * 1000 / 30):+d} ms     A  |  B",
                font=ImageFont.load_default(size=23),
                fill="#d4fb53",
            )
            for pos in (0, 1):
                board.paste(frames[i][pos], (x + pos * 360, y + 40))
            draw.line((x + 719, y, x + 719, y + 404), fill="#d4fb53", width=3)
        dest = folder / f"pairs{j}.jpg"
        board.save(dest, quality=91)
        sheets.append(dest)
    return frames, sheets
