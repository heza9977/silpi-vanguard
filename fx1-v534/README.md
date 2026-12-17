# FX1 V5.3.4 — adaptive combined-arms doctrine

Status: experimental simulator candidate; not ranked validated. Immutable baseline: V5.3.3, 707/768 (92.06%) on paired S3 validation. Candidate branch: `fx1/v534-intelligence-study`.

## Tactical changes
1. **Threat selection:** prioritizes missile carriers, drones and artillery; skips drone contacts for weapons whose runtime rules say `antiAir === false`. Existing lock hysteresis is retained.
2. **Friendly-fire discipline:** direct-fire shot is withheld when an allied ground unit intersects the predicted shot segment, using runtime hull radius.
3. **Artillery warning response:** when `obs.incoming` predicts an impact within 25 ticks and the unit is inside the estimated danger radius, movement is redirected away from impact. Objective field-following is bypassed during escape.
4. **Last-one/two objective doctrine:** objective allocation cost receives a map-specific bias for higher-weight objectives when only one or two allied units remain. Existing draft and navigation remain unchanged to avoid confounding this first combined experiment.

## Deliberate non-changes
- V5.3.3 source remains untouched.
- Root `controller.js` / V6 remains untouched.
- Draft remains APC + MBT + APC + Scout on all three families.
- No merge, production deployment, or ranked upload.

## Validation gate
Independent paired S3 workflow runs 768 games per candidate and V6 on the same seeds/map digest, all three families and four house styles, both sides. Require syntax success, SDK SHA pins, 768/768 replay verification, zero refused orders, zero tick errors, zero aborted matches, identical map digest, at least 707/768 wins, and no severe map/opponent cell regression. 730/768 is the 95% stretch goal. A completed workflow is not a pass unless the audit says threshold_met=true.

## Next research
Use official `runMatch(..., {keepStates:true})` telemetry on representative Bridge/Hunter, City/Holder and matched wins before changing draft or map routing. The present audit's per-match summaries do not prove tick-by-tick causality.
