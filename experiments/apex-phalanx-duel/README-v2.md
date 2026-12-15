# Apex Phalanx V2 — MBT standoff experiment

This is an isolated test-only branch. No production deployment or ranked upload.

## Preserved experiments
- `controller-v1.js`: original Apex Phalanx V1 baseline.
- `controller-v2-capture24.js`: rejected capture-first radius 24 trial; see `RESULTS-v2-capture24.md`.
- `controller-v2-doublelookahead.js`: rejected two-point ground steering trial; see `RESULTS-v2-doublelookahead.md`.
- `controller-v2.js`: current V2 candidate. It returns to V1 logic and changes one threshold only: missile carriers retreat when an MBT is within 32 tiles instead of 24. The S3 MBT gun maximum range is 30 tiles, so this tests a 2-tile standoff buffer.

## Replay evidence
Across V1-vs-V5 loss replays, 25 missile-carrier losses were attributed to MBTs and 14 drone losses to APCs. In one City replay, the APC killed both drones; the MBT repeatedly damaged missile carriers at close range. The new V2 tests only the MBT standoff change first; APC drone safety remains a separate hypothesis.

## Matched duel matrix
- V1 vs V5-fc.2
- V2 MBT-standoff vs V5-fc.2
- V2 MBT-standoff vs V1
- 20 deterministic seeds per family (Nature, City, Bridge), both sides: 120 games per pairing.
- All replays verified; candidate loss replays retained.
