#!/usr/bin/env python3
"""Run unchanged V5-fc baseline and one-variable-at-a-time A/B variants.

The original controller.js is never edited. Each experiment receives a temporary
copy with exactly one CFG value changed from the baseline.
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "controller.js"
RUNS = ROOT / "runs"
SDK_SIM = ROOT / "arena-sim.mjs"
SDK_TEST = ROOT / "local-test.mjs"
SEEDS = "20"
OPPONENTS = "brawler,holder,random,hunter"
RULES = "s3"

CASES = [
    ("baseline", {}),
    ("lead-0", {"LEAD_TICKS": "0"}),
    ("lead-12", {"LEAD_TICKS": "12"}),
    ("settle-0", {"SETTLE_TICKS": "0"}),
    ("settle-15", {"SETTLE_TICKS": "15"}),
    ("hold-true", {"HOLD_WHEN_FIRING": "true"}),
]


def replace_cfg(source: str, key: str, value: str) -> str:
    pattern = rf"(^[ \t]*{re.escape(key)}:[ \t]*)(?:\d+|true|false)(?=[ \t]*[,])"
    updated, count = re.subn(pattern, lambda m: m.group(1) + value, source, count=1, flags=re.MULTILINE)
    if count != 1:
        raise RuntimeError(f"Expected exactly one CFG entry for {key}; found {count}")
    return updated


def main() -> int:
    if not SOURCE.is_file():
        print(f"MISSING_CONTROLLER: {SOURCE}", file=sys.stderr)
        return 2
    if not SDK_SIM.is_file() or not SDK_TEST.is_file():
        print("TIDAK BISA DIJALANKAN: official SDK files are missing.")
        print(f"arena-sim.mjs exists: {SDK_SIM.is_file()}")
        print(f"local-test.mjs exists: {SDK_TEST.is_file()}")
        return 2

    original_bytes = SOURCE.read_bytes()
    original = original_bytes.decode("utf-8")
    source_sha256 = hashlib.sha256(original_bytes).hexdigest()
    RUNS.mkdir(exist_ok=True)
    manifest = {
        "source": "controller.js",
        "source_sha256": source_sha256,
        "source_bytes": len(original_bytes),
        "seeds_argument": SEEDS,
        "opponents": OPPONENTS,
        "rules": RULES,
        "cases": [],
        "note": "Same CLI seed-count and opponent/rules arguments for every run. Raw stdout/stderr is preserved per case.",
    }

    failures = 0
    for name, changes in CASES:
        case_dir = RUNS / name
        case_dir.mkdir(parents=True, exist_ok=True)
        variant = original
        for key, value in changes.items():
            variant = replace_cfg(variant, key, value)

        variant_path = case_dir / "controller.js"
        variant_path.write_text(variant, encoding="utf-8", newline="")
        log_path = case_dir / "console.log"
        command = [
            "node", "local-test.mjs", str(variant_path),
            "--seeds", SEEDS, "--vs", OPPONENTS, "--rules", RULES,
        ]

        print(f"===== CASE {name} =====", flush=True)
        print("CFG changes:", json.dumps(changes, sort_keys=True), flush=True)
        print("Command:", " ".join(command), flush=True)
        with log_path.open("w", encoding="utf-8", newline="") as log:
            result = subprocess.run(
                command,
                cwd=ROOT,
                stdout=log,
                stderr=subprocess.STDOUT,
                text=True,
                check=False,
            )
        raw = log_path.read_text(encoding="utf-8", errors="replace")
        print(raw, end="" if raw.endswith("\n") or not raw else "\n", flush=True)
        print(f"===== EXIT {name}: {result.returncode} =====", flush=True)
        if result.returncode != 0:
            failures += 1

        manifest["cases"].append({
            "name": name,
            "cfg_changes": changes,
            "effective_cfg": {
                "LEAD_TICKS": int(changes.get("LEAD_TICKS", "6")),
                "SETTLE_TICKS": int(changes.get("SETTLE_TICKS", "8")),
                "HOLD_WHEN_FIRING": changes.get("HOLD_WHEN_FIRING", "false") == "true",
            },
            "command": command,
            "exit_code": result.returncode,
            "console_log": str(log_path.relative_to(ROOT)),
        })

    (RUNS / "manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Completed {len(CASES)} cases; failed cases: {failures}", flush=True)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
