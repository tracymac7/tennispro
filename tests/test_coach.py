"""Operator-free transport, script and validation tests. No Codex login is needed."""

import json
import os
from pathlib import Path
import subprocess as sp
import tempfile
import time
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from coach.director import direct, validate, CODES
from coach.vision import DIST, sample, Rejected
from coach.server import create_app

ORIGIN = "http://localhost:8080"
CONSENT = {
    "Origin": ORIGIN,
    "X-Rally-Consent": "send-frames-v1",
    "Content-Type": "application/octet-stream",
}
SUBMIT = "/api/reviews?hand=right&contact=1.7"
DEMO = SUBMIT + "&demo=1"


def fixture():
    return dict(
        priority="load",
        reason="测试理由",
        drill="测试动作",
        check="检查步骤",
        **{
            key: dict(observation="测试观察", difference="测试差异", cue="测试提示")
            for key in CODES
        },
    )


def fake(source, output, *, progress, **options):
    assert source.read_bytes() == b"fixed"
    progress("测试中", 50)
    output.write_bytes(b"0000ftyp" + bytes(20))
    return {"test": True}


def wait_ready(c, job, limit=3):
    deadline = time.monotonic() + limit
    while time.monotonic() < deadline:
        state = c.get("/api/review", headers=job).json()
        if state["status"] in ("ready", "failed"):
            return state
        time.sleep(0.025)
    raise TimeoutError()


class Tests(unittest.TestCase):
    def test_schema_no_code_or_html(self):
        self.assertEqual(validate(fixture())["priority"], "load")
        for plan in [
            dict(fixture(), command="never"),
            dict(fixture(), priority="fake"),
            dict(fixture(), reason="<img src=x>"),
            dict(fixture(), reason="a" * 99),
        ]:
            with self.assertRaises(ValueError):
                validate(plan)

    def test_cli_boundary(self):
        def run(args, **kw):
            self.assertEqual(args[:2], ["codex", "exec"])
            self.assertEqual(args.count("--image"), 3)
            self.assertEqual(args[args.index("--sandbox") + 1], "read-only")
            self.assertFalse(kw.get("shell"))
            self.assertTrue(kw["input"].endswith(b"[]"))
            path = Path(args[args.index("-o") + 1])
            path.write_text(json.dumps(fixture()))
            return sp.CompletedProcess(args, 0)

        with (
            patch("coach.director.shutil.which", return_value="/unused"),
            patch("coach.director.subprocess.run", side_effect=run),
        ):
            self.assertEqual(direct([], "left", [Path("pair.jpg")] * 3), fixture())

    def test_cli_failure_no_fake_review(self):
        with (
            patch("coach.director.shutil.which", return_value="/unused"),
            patch(
                "coach.director.subprocess.run",
                return_value=sp.CompletedProcess([], 1, stderr=b"secret"),
            ),
        ):
            with self.assertRaisesRegex(Rejected, "Codex") as response:
                direct([], "right", [])
            self.assertNotIn("secret", str(response.exception))

    def test_same_origin_consent_and_limits(self):
        with TestClient(create_app(fake), base_url=ORIGIN) as c:
            self.assertIn('data-coach="enabled"', c.get("/").text)
            self.assertNotIn('data-coach="enabled"', (DIST / "index.html").read_text())
            self.assertEqual(c.post(DEMO).status_code, 403)
            self.assertEqual(
                c.post(DEMO, headers={**CONSENT, "Origin": "https://wrong.example"}).status_code,
                403,
            )
            self.assertEqual(c.post(SUBMIT, headers=CONSENT).status_code, 413)
            self.assertEqual(c.post(DEMO + "&x=1.4", headers=CONSENT).status_code, 422)
            self.assertEqual(c.post(DEMO + "&y=.3", headers=CONSENT).status_code, 422)
            self.assertEqual(c.get("/api/review/movie").status_code, 404)

    def test_lifecycle_and_scope(self):
        with TestClient(create_app(fake, budget=1), base_url=ORIGIN) as c:
            r = c.post(SUBMIT, headers=CONSENT, content=b"fixed")
            self.assertEqual(r.status_code, 202)
            job = {"X-Job": r.json()["job"]}
            self.assertEqual(wait_ready(c, job)["status"], "ready")
            self.assertEqual(
                c.get("/api/review/movie", headers={"X-Job": "other"}).status_code, 404
            )
            res = c.get("/api/review/movie", headers=job)
            self.assertEqual(res.status_code, 200)
            self.assertIn("no-store", res.headers["cache-control"])
            self.assertEqual(
                c.get("/api/review/movie", headers={**job, "Range": "bytes=0-5"}).status_code, 206
            )
            self.assertEqual(c.post(DEMO, headers=CONSENT).status_code, 429)
            self.assertEqual(c.delete("/api/review", headers=job).status_code, 200)
            self.assertEqual(c.get("/api/review/movie", headers=job).status_code, 404)

    def test_real_decoder_rejects_text(self):
        with tempfile.TemporaryDirectory() as folder:
            dest = Path(folder)
            src = dest / "clip"
            src.write_bytes(b"Not a video")
            with self.assertRaises(Rejected):
                sample(src, 1.7, dest)

    def test_real_decoder_demo(self):
        with tempfile.TemporaryDirectory() as folder:
            sample(DIST / "assets/demo.mp4", 2.302, Path(folder))
            self.assertEqual(len(list(Path(folder).glob("f??.jpg"))), 49)

    @unittest.skipUnless(os.getenv("RALLY_E2E") == "1", "opt-in full CPU encode")
    def test_full_pipeline_offline(self):
        from coach.pipeline import process

        def runner(*args, **kwargs):
            return process(*args, **kwargs, reviewed=fixture())

        with TestClient(create_app(runner), base_url=ORIGIN) as c:
            r = c.post("/api/reviews?hand=right&contact=2.302&demo=1", headers=CONSENT)
            job = {"X-Job": r.json()["job"]}
            result = wait_ready(c, job, 150)
            self.assertEqual(result["status"], "ready", result)
            self.assertIn("审阅样片", result["report"]["label"])
            self.assertEqual(c.get("/api/review/movie", headers=job).content[4:8], b"ftyp")

    @unittest.skipUnless(
        os.getenv("RALLY_LIVE_CODEX") == "1", "explicitly enable a real Codex call"
    )
    def test_full_pipeline_codex(self):
        with TestClient(create_app(), base_url=ORIGIN) as c:
            r = c.post("/api/reviews?hand=right&contact=2.302&demo=1", headers=CONSENT)
            job = {"X-Job": r.json()["job"]}
            result = wait_ready(c, job, 300)
            self.assertEqual(result["status"], "ready", result)
            self.assertIn("Codex", result["report"]["label"])
            self.assertEqual(c.get("/api/review/movie", headers=job).content[4:8], b"ftyp")
