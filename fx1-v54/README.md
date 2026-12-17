# SILPI Vanguard FX1 V5.4 — Adaptive Bridge & Last Stand

This is an isolated research candidate on `fx1/v54-adaptive-bridge`. The V6 production controller remains unchanged.

## Hypotheses under test

1. **Terrain-aware assignment:** objective assignment uses the same terrain-weighted Dijkstra field as navigation rather than straight-line distance. This should reduce poor assignments around narrow passages and blocked Bridge routes.
2. **Last-stand objective policy:** when one or two friendly units remain, prioritize enemy-held or neutral objectives using route cost and visible contact pressure. Two survivors may reinforce the same pressured objective instead of splitting automatically.
3. **Threat-lock hysteresis:** retain an existing target lock for stability, but permit a materially higher-scoring visible threat to replace it. This avoids an unconditional stale lock while preventing rapid target switching.

## Validation

The paired S3 workflow tests Nature, City and Bridge with 32 seeds per family, four official house styles, and both starting sides (768 games per controller). Candidate and V6 use the same seed set. Replays, tick errors, refused orders, aborted matches, map digest, per-family/per-opponent results and final comparison are audited.

A green workflow means the validation completed; it does not mean the win-rate target was met. Acceptance is at least 707 wins (92%) across all 768 games, with no technical failures. 95% (730 wins) remains the stretch goal. Simulator results do not imply ranked or Top-5 performance.

No ranked upload, merge to main, Vercel deployment, or production change is part of this experiment.
