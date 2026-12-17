"""Audit the unmodified S3 SDK results. Each push tests one immutable candidate."""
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
N = 32
OUT = Path("results")
ENTRY = os.environ["ENTRY"]
assert ENTRY in ("candidate", "v535", "v6")
file = Path("controller.js" if ENTRY == "v6" else
             "fx1-v535/candidate.js" if ENTRY == "v535" else
             "fx1-v536/candidate.js")
src = file.read_bytes()
(OUT / "controller.js").write_bytes(src)
subprocess.run(["node", "--check", str(file)], check=True)
# The CLI starts at the same map every time. Change only the offset,
# keeping a 10,000-index block per run, identical for both entries.
run = int(os.environ["GITHUB_RUN_NUMBER"])
assert 0 < run < 100000
offset = 1000000 + 10000 * run
raw = Path("local-test.mjs").read_text()
expr = "(s * 2654435761)"
assert raw.count(expr) == 1
Path("test.mjs").write_text(raw.replace(expr, f"((s + {offset}) * 2654435761)"))
expected = {str(((offset + i) * 2654435761) % (2**32)) for i in range(1, N * 50)}
allseeds = set()
by_family = {}
losses = {}
sides = Counter()
for family in FAMILIES:
    log = OUT / f"{family}.log"
    args = ["node", "test.mjs", str(file), "--rules", "s3", "--family", family,
            "--seeds", str(N), "--vs", ",".join(OPP)]
    with log.open("w") as stream:
        subprocess.run(args, stdout=stream, check=True)
    txt = log.read_text()
    print(*txt.splitlines()[-10:], sep="\n", flush=True)
    assert "REFUSED:" not in txt and "tick errors 0 in 0/" in txt and "matches aborted 0" in txt
    assert f"replays verified {N*8}/{N*8}" in txt
    rows = re.findall(r"^(WIN|LOSS|DRAW)\s+vs\s+(\w+)\s+seed\s+(\d+)\s+side\s+(\d+)\s+(\S+)", txt, re.M)
    seeds = {s for r,o,s,t,x in rows}
    assert len(seeds) == N and len(rows) == N * 8
    assert allseeds.isdisjoint(seeds) and seeds <= expected
    allseeds.update(seeds)
    assert {(o,s,t) for r,o,s,t,x in rows} == set(product(OPP,seeds,["0","1"]))
    by_family[family] = [sum(o == p and r == "WIN" for r,o,s,t,x in rows) for p in OPP]
    losses[family] = dict(Counter(f"{o}/{r}/{x}" for r,o,s,t,x in rows if r != "WIN"))
    sides.update(t for r,o,s,t,x in rows if r == "WIN")
    print("MISSES", family, losses[family], flush=True)

counts = [sum(col) for col in zip(*by_family.values())]
wins = sum(counts)
assert wins == sum(sides.values())
digest = sha256(str(sorted(allseeds)).encode()).hexdigest()
report = dict(entry=ENTRY, commit=os.environ["GITHUB_SHA"], controller=sha256(src).hexdigest(),
              offset=offset, map_digest=digest, wins=wins, games=768, by_side=dict(sides),
              opponents=OPP, by_family=by_family, nonwins=losses, threshold_met=wins >= 707)
(OUT / "audit.json").write_text(json.dumps(report, indent=2))
print("SCORE", json.dumps([ENTRY,wins,counts,by_family,digest[:12]]))
print("AUDIT", json.dumps(report))
