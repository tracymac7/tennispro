"""Single-worker experimental service. Serve the matching UI on the same origin."""

import asyncio
from collections import deque
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
import os
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
import time
from typing import Literal

from fastapi import FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .pipeline import process
from .vision import DIST, MAX_BYTES, Rejected


@dataclass
class Job:
    directory: TemporaryDirectory
    status: str = "queued"
    message: str = "等待处理"
    percent: int = 0
    report: dict | None = None
    cancelled: bool = False
    expiry: float = 0

    @property
    def root(self):
        return Path(self.directory.name)

    def advance(self, message, percent):
        if self.cancelled:
            raise Rejected("已取消。")
        self.message = message
        self.percent = percent


def work(job, options, runner):
    job.status = "running"
    try:
        job.report = runner(
            job.root / "clip", job.root / "review.mp4", progress=job.advance, **options
        )
        job.advance("已完成", 100)
        job.status = "ready"
    except Rejected as exc:
        job.message = str(exc)
        job.status = "failed"
    except Exception:
        job.message = "服务端处理失败，请检查模型、中文字体和编码器。"
        job.status = "failed"
    finally:
        (job.root / "clip").unlink(missing_ok=True)
        if job.cancelled or job.status == "failed":
            job.directory.cleanup()
        job.expiry = time.monotonic() + 600


def create_app(runner=process, budget=None):
    jobs = {}
    started = deque()
    active = set()
    lock = asyncio.Lock()
    hourly = int(os.getenv("RALLY_HOURLY_LIMIT", "6")) if budget is None else budget

    def remove_old():
        now = time.monotonic()
        while started and now - started[0] >= 3600:
            started.popleft()
        for key, job in list(jobs.items()):
            if job.expiry and job.expiry <= now:
                jobs.pop(key).directory.cleanup()

    async def reap():
        while True:
            await asyncio.sleep(15)
            remove_old()

    async def run(job, options):
        async with lock:
            await asyncio.to_thread(work, job, options, runner)

    @asynccontextmanager
    async def lifetime(_app):
        timer = asyncio.create_task(reap())
        yield
        timer.cancel()
        with suppress(asyncio.CancelledError):
            await timer
        for task in list(active):
            await task
        for job in jobs.values():
            job.directory.cleanup()
        jobs.clear()

    app = FastAPI(lifespan=lifetime, docs_url=None, redoc_url=None, openapi_url=None)
    allowed = ["localhost", "127.0.0.1", "[::1]"]
    if extra := os.getenv("RALLY_HOST"):
        allowed.append(extra)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed)

    @app.middleware("http")
    async def keep_private(request, call_next):
        res = await call_next(request)
        res.headers["X-Content-Type-Options"] = "nosniff"
        res.headers["Referrer-Policy"] = "no-referrer"
        res.headers["X-Frame-Options"] = "DENY"
        if request.url.path.startswith("/api/") or request.url.path in ("/", "/index.html"):
            res.headers["Cache-Control"] = "private, no-store"
        return res

    @app.get("/")
    @app.get("/index.html")
    async def home():
        page = (DIST / "index.html").read_text(encoding="utf8")
        return HTMLResponse(
            page.replace('<html lang="zh-CN">', '<html lang="zh-CN" data-coach="enabled">', 1)
        )

    @app.post("/api/reviews", status_code=202)
    async def submit(
        request: Request,
        hand: Literal["left", "right"],
        contact: float = Query(ge=0.899, le=120),
        x: float | None = Query(None, ge=0, le=1),
        y: float | None = Query(None, ge=0, le=1),
        demo: bool = False,
    ):
        origin = request.headers.get("origin")
        if (
            request.headers.get("x-rally-consent") != "send-frames-v1"
            or (origin and origin != str(request.base_url).rstrip("/"))
            or request.headers.get("sec-fetch-site", "same-origin") != "same-origin"
        ):
            raise HTTPException(403, "请在本站确认发送画面。")
        if (x is None) != (y is None):
            raise HTTPException(422, "请完整指定选手位置。")
        if not demo:
            length = request.headers.get("content-length", "")
            if not length.isdecimal() or not 0 < int(length) <= MAX_BYTES:
                raise HTTPException(413, "请上传 100 MB 以内的短片。")
            if request.headers.get("content-type") != "application/octet-stream":
                raise HTTPException(415, "仅接受视频二进制内容。")
        remove_old()
        if len(started) >= hourly:
            raise HTTPException(429, "本小时的实验次数已用完，仍可使用本机分析。")
        if sum(not j.expiry for j in jobs.values()) >= 2:
            raise HTTPException(429, "分析队列已满，请稍后再试。")
        key = secrets.token_urlsafe(32)
        stamp = time.monotonic()
        started.append(stamp)
        job = Job(TemporaryDirectory(prefix="rallylens-job-"))
        jobs[key] = job
        try:
            if demo:
                (job.root / "clip").write_bytes((DIST / "assets/demo.mp4").read_bytes())
            else:
                size = 0
                async with asyncio.timeout(120):
                    with (job.root / "clip").open("xb") as dest:
                        async for chunk in request.stream():
                            size += len(chunk)
                            if size > MAX_BYTES:
                                raise HTTPException(413, "文件太大。")
                            dest.write(chunk)
                if size != int(length):
                    raise HTTPException(400, "视频传输不完整。")
        except BaseException as exc:
            jobs.pop(key).directory.cleanup()
            with suppress(ValueError):
                started.remove(stamp)
            if isinstance(exc, TimeoutError):
                raise HTTPException(408, "视频传输超时。") from exc
            raise
        task = asyncio.create_task(
            run(
                job,
                dict(hand=hand, contact=contact, tap=(x, y) if x is not None else None, demo=demo),
            )
        )
        active.add(task)
        task.add_done_callback(active.discard)
        return {"job": key}

    def lookup(token):
        remove_old()
        if token not in jobs or jobs[token].cancelled:
            raise HTTPException(404, "任务不存在或已经清理，请重新生成。")
        return jobs[token]

    @app.get("/api/review")
    async def status(x_job: str = Header(default="")):
        job = lookup(x_job)
        return dict(
            status=job.status,
            percent=job.percent,
            message=job.message,
            report=job.report if job.status == "ready" else None,
        )

    @app.get("/api/review/movie")
    async def movie(x_job: str = Header(default="")):
        job = lookup(x_job)
        if job.status != "ready":
            raise HTTPException(409, "视频尚未生成。")
        return FileResponse(
            job.root / "review.mp4", media_type="video/mp4", filename="RallyLens.mp4"
        )

    @app.delete("/api/review")
    async def delete(x_job: str = Header(default="")):
        job = lookup(x_job)
        job.cancelled = True
        if job.expiry:
            jobs.pop(x_job).directory.cleanup()
        return {"deleted": True}

    app.state.jobs = jobs
    return app


app = create_app()
