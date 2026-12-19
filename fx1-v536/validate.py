"""Paired S3 and public-ladder S2 audit for V5.3.6, V5.3.5 and exact active V6 v27.js."""
from collections import Counter
from hashlib import sha256
from itertools import product
import json
import os
from pathlib import Path
import re
import subprocess

OPP = ["brawler", "holder", "random", "hunter"]
FAMILIES = ["nature", "city", "bridge"]
N_S3 = 32
N_S2 = 96
OUT = Path("results")
ENTRY = os.environ["ENTRY"]
assert ENTRY in ("candidate", "v535", "repo-controller", "v6-live")
if ENTRY == "repo-controller":
    file = Path("controller.js")
elif ENTRY == "v6-live":
    file = Path("fx1-v536/active-v6-v27.js")
elif ENTRY == "v535":
    file = Path("fx1-v535/candidate.js")
else:
    file = Path("fx1-v536/candidate.js")
src = file.read_bytes()
(OUT / "controller.js").write_bytes(src)
subprocess.run(["node", "--check", str(file)], check=True)

run = int(os.environ["GITHUB_RUN_NUMBER"])
assert 0 < run < 100000
offset = 1000000 + 10000 * run
raw = Path("local-test.mjs").read_text()
expr = "(s * 2654435761)"
assert raw.count(expr) == 1
Path("test.mjs").write_text(raw.replace(expr, f"((s + {offset}) * 2654435761)"))

def audit_rules(rule, families, n):
    allseeds = set()
    by_family = {}
    losses = {}
    by_opponent = {op: {"wins": 0, "nonwins": 0} for op in OPP}
    sides = Counter()
    expected = {
        str(((offset + i) * 2654435761) % (2**32))
        for i in range(1, n * 50)
    }
    for family in families:
        log = OUT / f"{rule}-{family}.log"
        args = ["node", "test.mjs", str(file), "--rules", rule,
                "--seeds", str(n), "--vs", ",".join(OPP)]
        if rule == "s3":
            args += ["--family", family]
        with log.open("w") as stream:
            subprocess.run(args, stdout=stream, check=True)
        txt = log.read_text()
        print(*txt.splitlines()[-10:], sep="\n", flush=True)
        assert "REFUSED:" not in txt
        assert "tick errors 0 in 0/" in txt
        assert "matches aborted 0" in txt
        assert f"replays verified {n*8}/{n*8}" in txt
        rows = re.findall(
            r"^(WIN|LOSS|DRAW)\s+vs\s+(\w+)\s+seed\s+(\d+)\s+side\s+(\d+)\s+(\S+)",
            txt, re.M
        )
        seeds = {seed for result, op, seed, side, reason in rows}
        assert len(seeds) == n and len(rows) == n * 8
        assert allseeds.isdisjoint(seeds) and seeds <= expected
        allseeds.update(seeds)
        assert {
            (op, seed, side) for result, op, seed, side, reason in rows
        } == set(product(OPP, seeds, ["0", "1"]))
        by_family[family] = [
            sum(op == p and result == "WIN"
                for result, op, seed, side, reason in rows)
            for p in OPP
        ]
        losses[family] = dict(Counter(
            f"{op}/{result}/{reason}"
            for result, op, seed, side, reason in rows
            if result != "WIN"
        ))
        for result, op, seed, side, reason in rows:
            if result == "WIN":
                by_opponent[op]["wins"] += 1
                sides[side] += 1
            else:
                by_opponent[op]["nonwins"] += 1
        print("MISSES", rule, family, losses[family], flush=True)

    wins = sum(sum(values) for values in by_family.values())
    games = n * len(families) * len(OPP) * 2
    digest = sha256(str(sorted(allseeds)).encode()).hexdigest()
    return {
        "wins": wins,
        "games": games,
        "win_rate": wins / games,
        "by_side": dict(sides),
        "by_family": by_family,
        "by_opponent": by_opponent,
        "nonwins": losses,
        "map_digest": digest,
        "threshold_met": wins >= 730 if games == 768 else wins >= int(games * 0.95 + 0.999999),
    }

s3 = audit_rules("s3", FAMILIES, N_S3)
s2 = audit_rules("s2", ["season2"], N_S2)
report = {
    "entry": ENTRY,
    "commit": os.environ["GITHUB_SHA"],
    "controller": sha256(src).hexdigest(),
    "offset": offset,
    "s3": s3,
    "s2": s2,
    "s3_threshold_met": s3["threshold_met"],
    "s2_threshold_met": s2["threshold_met"],
    "threshold_met": s3["threshold_met"] and s2["threshold_met"],
}
(OUT / "audit.json").write_text(json.dumps(report, indent=2))
print("SCORE", json.dumps({
    "entry": ENTRY,
    "s3": [s3["wins"], s3["games"], s3["by_family"]],
    "s2": [s2["wins"], s2["games"], s2["by_opponent"]],
    "s3_digest": s3["map_digest"][:12],
    "s2_digest": s2["map_digest"][:12],
}))
print("AUDIT", json.dumps(report))
