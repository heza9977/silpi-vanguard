# Apex Phalanx V1 vs V5-fc.2 — direct duel baseline

This branch is isolated from production. It compares the user-supplied Apex Phalanx controller directly against the V5-fc.2 reference using the official Season 3 simulator.

- 20 deterministic seeds per map family: Nature, City, Bridge.
- Both starting sides for every seed.
- 120 total direct-duel games.
- Each replay is re-simulated and verified.
- Loss replays are retained for diagnosis.
- No test-bot upload, ranked match, deployment, or production mutation.

The V1 source is unchanged apart from its header label. V5-fc.2 is the preserved reference.
