from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from demoparser2 import DemoParser
from tools.parse_cs2_demo import parse_demo


def main() -> int:
    parser = argparse.ArgumentParser(description="Parse one local CS2 replay and emit only normalized match statistics.")
    parser.add_argument("demo", type=Path)
    parser.add_argument("--steamid", required=True)
    parser.add_argument("--queue", choices=["premier", "competitive", "wingman", "unknown"], default="unknown")
    parser.add_argument("--played-at", default=None)
    args = parser.parse_args()
    if not args.demo.is_file() or args.demo.suffix.lower() != ".dem":
        raise ValueError("Replay must be an existing .dem file.")
    if args.demo.stat().st_size > 2_000_000_000:
        raise ValueError("Replay is larger than 2 GB.")
    header = DemoParser(str(args.demo)).parse_header()
    map_name = str(header.get("map_name") or header.get("map") or "Unknown").strip()
    if map_name.startswith("de_"):
        map_name = map_name[3:]
    map_name = map_name.replace("dust2", "Dust II").title() if map_name.lower() == "dust2" else map_name.title()
    played_at = args.played_at or datetime.fromtimestamp(args.demo.stat().st_mtime, timezone.utc).isoformat()
    payload = parse_demo(args.demo, args.steamid, args.queue, map_name, played_at)
    print(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
