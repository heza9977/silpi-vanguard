# FX1 V5.3.2 — responsive threat-priority switching

Isolated experiment branch: `fx1/v532-priority-switch`.

## Baseline and single change

V5.3.2 is derived directly from the validated V5.3.1 candidate. It changes only the target-lock hysteresis threshold in `chooseThreat` from 1.35 to 1.15.

A currently locked contact is retained for continuity, but a newly observed contact may replace it once its threat score is at least 15% higher (instead of 35%). The hypothesis is that V5.3.1 can retain a stale target too long, particularly under Hunter pressure, delaying response to a closer or higher-priority visible threat.

No unit composition, weapon model, route planner, objective allocation, movement logic, or production controller is changed.

## Validation

Use the official Battle.Training S3 paired validation harness:
- 768 games per controller (Nature, City, Bridge; 32 seeds per family; four house styles; both starting sides).
- Candidate and V6 use identical seed/map digest.
- SDK SHA-256 verification, syntax check, all replay checks, refused orders, tick errors, aborted matches and per-family/per-opponent loss audit.
- Acceptance threshold: 707/768 wins (92%) in one complete run. Stretch goal: 730/768 (95%).

A successful workflow is not the same as passing the win-rate gate. Simulator house-style results are not ranked/Top-5 proof. No merge, deployment, ranked upload or production change is included.
