"""Batch renderer. Only an operator can specify a locally reviewed script."""

import argparse
from pathlib import Path
import json
from .pipeline import process
from .vision import Rejected

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--contact", type=float, required=True, help="Contact time in seconds")
    parser.add_argument("--hand", choices=["right", "left"], default="right")
    parser.add_argument("--tap", type=float, nargs=2, metavar=("X", "Y"))
    parser.add_argument(
        "--reviewed-plan", type=Path, help="Skip inference and label result as a reviewed sample"
    )
    parser.add_argument(
        "--demo", action="store_true", help="Credit Jack Kennard when using the bundled demo"
    )
    args = parser.parse_args()
    if args.output.exists() or args.output.suffix.lower() != ".mp4":
        parser.error("Choose a new MP4 output path.")
    try:
        result = process(
            args.input,
            args.output,
            args.contact,
            args.hand,
            args.tap,
            demo=args.demo,
            progress=lambda title, value: print(value, title, flush=True),
            reviewed=json.loads(args.reviewed_plan.read_text(encoding="utf-8"))
            if args.reviewed_plan
            else None,
        )
        print(result["reason"])
    except Rejected as exc:
        parser.error(str(exc))
