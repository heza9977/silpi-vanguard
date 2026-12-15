# Apex Phalanx V2 direct duel

Isolated test-only branch. No production deployment or ranked upload.

## Candidate changes
- V1 preserved unchanged as `controller-v1.js`.
- V2 changes one tactical threshold only: capture-first radius from 17 to 24 tiles.
- V5-fc.2 preserved unchanged as reference.

## Matched duel matrix
- Apex V1 vs V5-fc.2
- Apex V2 vs V5-fc.2
- Apex V2 vs Apex V1
- 20 deterministic seeds per map family (Nature, City, Bridge), both sides.
- 120 games per pairing, 360 total.
- Replay verification on every game; candidate loss replays retained.
