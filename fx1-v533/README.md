# FX1 V5.3.3 — objective ownership reactivity

Branch: `fx1/v533-objective-reactivity`. This is an isolated simulator candidate based on V5.3.2, with one change only.

## Hypothesis

The V5.3.2 allocator can retain assignments for up to 100 ticks. If an objective changes ownership during that interval, the squad can continue following stale assignments, which may contribute to hill-locked losses.

V5.3.3 records the observed objective-owner signature and forces a fresh allocation immediately whenever ownership changes. It preserves the existing allocation cost function, target selection, navigation, unit composition, and combat logic.

## Validation

The official paired S3 harness tests 768 games per controller across Nature, City, and Bridge; four house styles; and both starting sides. Candidate and V6 use the same fresh seed set and map digest. SDK hashes, syntax, all replays, refused orders, tick errors, aborted matches, and per-map/per-opponent losses are audited.

Acceptance: >=707/768 wins (92%) in one complete run; 730/768 (95%) is stretch. A successful CI run only means the audit completed, not that the candidate passed. This is simulator evidence, not ranked/Top-5 proof. No merge, production change, ranked upload, or Vercel deployment.
