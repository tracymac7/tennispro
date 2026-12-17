"""Render a fixed, auditable video layout from validated text and actual frame pairs."""

from functools import lru_cache
import os
import subprocess as sp

from PIL import Image, ImageDraw, ImageFont
from .director import CODES, validate
from .vision import CONTACT, KEYS, NAMES, ok, Rejected

W, H, FPS = 720, 1080, 24
TIMES = (5, 14, 23, 32)
END = 50
BG = "#081f1b"
WHITE = "#f5faf5"
DIM = "#c2d6d0"
MINT = "#64e4cb"
LIME = "#d6fa58"
GUIDES = (
    [(192, 227), (237, 251), (207, 290)],
    [(151, 131), (179, 136), None, (150, 194), (176, 198)],
    [(170, 105), (200, 117), (228, 116)],
    [(148, 132), (162, 199), None, (105, 300), (232, 300)],
)


@lru_cache(maxsize=40)
def font(size, bold=False):
    path = os.getenv(
        "RALLY_FONT_BOLD" if bold else "RALLY_FONT",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-" + ("Bold" if bold else "Regular") + ".ttc",
    )
    if not os.path.isfile(path) and os.path.isfile("/System/Library/Fonts/PingFang.ttc"):
        path = "/System/Library/Fonts/PingFang.ttc"
    index = 2 if "NotoSansCJK" in path and path.lower().endswith(".ttc") else 0
    return ImageFont.truetype(path, size, index=int(os.getenv("RALLY_FONT_INDEX", index)))


def write(draw, text, x, y, size, color=WHITE, wide=664, lines=1, bold=False):
    # Measure and wrap CJK captions. Never pass model text to a shell or filter graph.
    while size >= 15:
        face = font(size, bold)
        chunks = [""]
        for char in text:
            if draw.textlength(chunks[-1] + char, font=face) > wide and chunks[-1]:
                if char in "，。？！、）" and len(chunks[-1]) > 1:
                    end = chunks[-1][-1]
                    chunks[-1] = chunks[-1][:-1]
                    chunks.append(end + char)
                else:
                    chunks.append(char)
            else:
                chunks[-1] += char
        if len(chunks) <= lines:
            break
        size -= 1
    if len(chunks) > lines:
        raise Rejected("字幕太长，未能完整排版，请重试。")
    for j, line in enumerate(chunks):
        draw.text((x, y + j * (size + 9)), line, font=face, fill=color, anchor="lt")


def measurement(rows, hand):
    by = {r["帧"]: r for r in rows}
    a, b, c, d = (by[k] for k in KEYS)

    def diff(field, start, end):
        vals = [start[field], end[field]]
        return abs(vals[1] - vals[0]) if None not in vals else None

    knees = [k for k in ("左膝角", "右膝角") if a[k] is not None and c[k] is not None]
    load = "膝踝遮挡，无法比较屈伸幅度"
    if knees:
        knee = min(knees, key=lambda k: a[k])
        load = f"{knee[:2]}投影角   蓄力 {a[knee]}°    触球 {c[knee]}°"
    shoulder, hip = (diff(k, a, b) for k in ("肩水平间距", "髋水平间距"))
    rotation = (
        "髋肩标记不全，无法量化"
        if None in (shoulder, hip)
        else f"间距变化   肩 {shoulder}%    髋 {hip}%  躯干长"
    )
    arm = c["持拍肘角"]
    contact = (
        "持拍肘被遮挡，暂不判断肘角"
        if arm is None
        else ("右" if hand == "right" else "左") + f"肘投影角   触球附近 {arm}°"
    )
    offset = d["躯干相对两踝中点水平偏移"]
    recovery = (
        "双脚未同时识别，回位需复拍"
        if offset is None
        else f"躯干与两踝中点横向相差 {abs(offset)}% 躯干长"
    )
    return [load, rotation, contact, recovery]


def diagram(draw, pts):
    prev = None
    for pt in pts:
        if pt and prev:
            draw.line((prev, pt), fill="#113926", width=7)
            draw.line((prev, pt), fill=LIME, width=4)
        prev = pt
    for pt in pts:
        if pt:
            x, y = pt
            draw.ellipse((x - 6, y - 6, x + 6, y + 6), fill=LIME, outline=BG, width=2)


def render(folder, frames, poses, rows, plan, hand, demo, source, progress):
    validate(plan)
    metrics = measurement(rows, hand)
    top = CODES.index(plan["priority"])
    arm = 16 if hand == "right" else 15
    knee = 26 if metrics[0].startswith("右") else 25
    guides = [
        (knee - 2, knee, knee + 2),
        (11, 12, None, 23, 24),
        (arm - 4, arm - 2, arm),
        (11, 12, None, 23, 24, None, 27, 28),
    ]
    out = folder / "review.mp4"

    # 49 real samples, ordered by relative time. The reference is mirrored for right-handed players.
    def scene(section, tile, held):
        pic = Image.new("RGB", (W, H), BG)
        d = ImageDraw.Draw(pic)
        write(d, "RallyLens    /    拍序", 24, 23, 28, LIME, bold=True)
        write(d, source, 449, 26, 22, DIM, 245)
        for j in range(4):
            color = LIME if section == j or section == 4 and j == top else "#33584a"
            d.rounded_rectangle((22 + j * 171, 76, 184 + j * 171, 81), radius=2, fill=color)
        write(d, "莎拉波娃  ·  示例" if demo else "你的正手", 23, 103, 24, MINT)
        write(d, "罗拉  ·  " + ("镜像右手" if hand == "right" else "左手实拍"), 370, 103, 24, LIME)
        left, right, (x, y, side) = frames[tile]
        pic.paste(left, (0, 147))
        pic.paste(right, (360, 147))
        d.line((360, 147, 360, 506), fill=BG, width=4)
        idx = top if section == 4 else section
        if held:
            p = poses[tile]
            pts = [
                ((p[n][0] - x) * 360 / side, 147 + (p[n][1] - y) * 360 / side)
                if n is not None and ok(p, n)
                else None
                for n in guides[idx]
            ]
            if idx != 0 or "遮挡" not in metrics[0]:
                diagram(d, [z if z and 3 < z[0] < 357 and 150 < z[1] < 504 else None for z in pts])
            diagram(
                d,
                [
                    (
                        360 + (368 - z[0] if hand == "right" else z[0] - 16) * 360 / 352,
                        147 + z[1] * 360 / 352,
                    )
                    if z
                    else None
                    for z in GUIDES[idx]
                ],
            )
        ms = round((tile - CONTACT) * 1000 / 30)
        write(
            d,
            "触球附近" if not ms else f"触球{'前' if ms < 0 else '后'} {abs(ms)} 毫秒",
            24,
            529,
            23,
            DIM,
        )
        write(d, "关键帧定格" if held else "同步慢放", 553, 529, 22, DIM)
        if section < 0:
            write(d, "这一次正手，先看" + NAMES[top], 22, 607, 45, WHITE, bold=True)
            write(d, plan["reason"], 23, 700, 32, MINT, 660, 3)
            write(
                d,
                "以你确认的触球时刻对齐两段实拍。对照动作顺序，留意来球和机位的差异。",
                23,
                867,
                27,
                DIM,
                666,
                3,
            )
        elif section == 4:
            write(d, "下一组练习  /  " + NAMES[top], 25, 594, 38, LIME, bold=True)
            write(d, plan["drill"], 25, 673, 30, WHITE, 665, 4)
            write(d, "回放自查", 25, 851, 24, MINT, bold=True)
            write(d, plan["check"], 25, 899, 27, WHITE, 665, 2)
        else:
            piece = plan[CODES[section]]
            write(d, NAMES[section], 23, 583, 36, WHITE, bold=True)
            write(d, metrics[section], 212, 593, 23, MINT, 485)
            for n, (k, title) in enumerate(
                [("observation", "你"), ("difference", "对照"), ("cue", "练习")]
            ):
                if n == 2:
                    d.rounded_rectangle((15, 864, 705, 985), radius=16, fill="#143d32")
                yy = 663 + n * 111
                write(d, title, 33, yy, 24, LIME if n == 2 else MINT, bold=True)
                write(d, piece[k], 111, yy, 28, WHITE, 567, 2)
        write(d, "单机位投影估计   /   无法测定实际力量和三维转角", 24, 1002, 19, DIM)
        write(
            d,
            "Blaž Rola NCAAs 2013 · ZooTennis.com · CC BY 3.0 · 裁切慢放及标注",
            24,
            1033,
            17,
            DIM,
        )
        write(
            d,
            "Maria Sharapova on Amelia Island · Jack Kennard · CC BY 2.0 · 节选"
            if demo
            else "creativecommons.org/licenses/by/3.0/    ·    训练回看",
            24,
            1058,
            15,
            DIM,
        )
        return pic.tobytes()

    # Encode in a streaming pipe. Only the last still needs to stay in memory.
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{W}x{H}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "3",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-g",
        "48",
        "-movflags",
        "+faststart",
        str(out),
    ]
    proc = sp.Popen(cmd, stdin=sp.PIPE, stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    prev = None
    try:
        for n in range(FPS * END):
            if n % FPS == 0:
                progress("合成中文分析视频", 60 + int(38 * n / (FPS * END)))
            if n < 5 * FPS:
                key = (-1, min(48, n * 10 // FPS), False)
            elif n < 41 * FPS:
                section = (n - 5 * FPS) // (9 * FPS)
                advance = min(12, (n - TIMES[section] * FPS) * 6 // FPS)
                key = (section, KEYS[section] - 12 + advance, advance == 12)
            else:
                key = (4, KEYS[top], True)
            if key != prev:
                rgb = scene(*key)
                prev = key
            proc.stdin.write(rgb)
        proc.stdin.close()
        if proc.wait(timeout=45) != 0:
            raise Rejected("编码器未能完成视频。")
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
    return out
