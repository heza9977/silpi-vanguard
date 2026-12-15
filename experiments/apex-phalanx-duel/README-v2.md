# Apex Phalanx V2 — double-lookahead pathing experiment

This is an isolated test-only branch. No production deployment or ranked upload.

## Preserved experiments
- `controller-v1.js`: original Apex Phalanx V1 baseline.
- `controller-v2-capture24.js`: rejected V2 trial that expanded capture-first radius from 17 to 24 tiles. Results are preserved in `RESULTS-v2-capture24.md`.
- `controller-v2.js`: current V2 candidate. It returns to V1's 17-tile capture radius and changes one thing only: ground steering tests passability at 0.8 and 1.6 tiles ahead rather than only 1.15 tiles.

## Evidence motivating current V2
The first direct V1-vs-V5 benchmark recorded 156,255 candidate blocked events across 120 matches versus 18,934 for V5-fc.2. Replay diagnostics of V1 losses show missile carriers blocked by buildings, water, and rocks, and substantial drone/unit collision events. The capture-radius experiment increased blocked events to 175,258 and reduced win rate, so it was rejected.

## Matched duel matrix
- V1 vs V5-fc.2
- V2 double-lookahead vs V5-fc.2
- V2 double-lookahead vs V1
- 20 deterministic seeds per family (Nature, City, Bridge), both sides: 120 games per pairing.
- Replays verified; candidate loss replays retained.
