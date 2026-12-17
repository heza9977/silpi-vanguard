# FX1 V5.3.1 — bounded target-lock hysteresis

This candidate is based on the V5.3 line and lives on `fx1/v531-lock-navigation`. It does not inherit the multi-change V5.4 candidate. The root `controller.js` / V6 production baseline is unchanged.

## Single hypothesis

V5.3 calculated a threat score for every visible contact, but then unconditionally returned the previously locked target whenever it remained visible. This made the threat score ineffective whenever a lock existed: a low-priority contact could retain attention despite a materially more urgent visible threat.

V5.3.1 preserves lock continuity but switches only when another visible contact scores at least 35% higher. This is bounded hysteresis intended to avoid stale locks without causing rapid target oscillation.

No weapon model, movement planner, draft, objective allocator, map logic, or production controller was changed in this iteration.

## Validation

The official S3 paired validation uses the same new map set for candidate and V6:
- 32 seeds per family (Nature, City, Bridge)
- four official house styles (Brawler, Holder, Random, Hunter)
- both starting sides
- 768 games per controller
- SDK SHA-256 verification, syntax check, replay verification, refused-order/tick-error/abort checks, map digest and per-family/per-opponent loss audit.

Acceptance gate: at least 707 wins (92%) out of 768. A green workflow only means the test and audit completed; it does not imply the candidate passed the win-rate gate. 95% (730/768) remains the stretch goal.

This is local simulator evidence only, not ranked or Top-5 validation. No merge, Vercel deployment, ranked upload, or production change is authorized.
