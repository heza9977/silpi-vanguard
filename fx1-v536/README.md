# FX1 V5.3.6 — adaptive Hunter/Holder counter doctrine

Status: isolated simulator candidate; not ranked validated and not deployed.
Parent: FX1 V5.3.5 at the branch point. Rollback reference: FX1 V5.3.3.
V6/root `controller.js` is not modified.

## Evidence driving changes

Two paired 768-game S3 audits of V5.3.5 against V6 show:
- V5.3.5: 668/768 and 685/768.
- V6: 625/768 and 591/768.
- The repeated losses cluster around Hunter elimination on City/Bridge and Holder hill-locks on City/Bridge.
- In the latest paired audit, City/Hunter candidate wins were 43/64 and Bridge/Hunter 45/64; City/Holder 56/64 and Bridge/Holder 57/64.

## V5.3.6 controlled changes

1. Increase objective pressure against a Holder only after its unit types have been observed in contacts; no hidden draft inspection.
2. Recognize likely Holder earlier from observed Engineer plus APC or MBT contacts.
3. Increase Hunter-specific threat priority for observed missile carriers and drones, while respecting weapon anti-air capability.
4. Trigger Engineer smoke only when a missile carrier is actually observed, nearby allies may benefit, and smoke is not already active. Artillery incoming warnings are handled by evasive movement, not smoke.
5. Fix movement-stall tracking so a newly allocated but coordinate-identical goal does not reset the unit's recovery history every tick.
6. Increase evasive displacement reach while respecting the SDK's 25-tick artillery-warning window.

Draft composition is deliberately unchanged from V5.3.5 in this experiment. This keeps the tactical changes isolated; draft alternatives require a separate paired experiment.

## Validation gate

A single independent workflow runs 768 matches each for V5.3.6, V5.3.5, and V6 on the same fresh seeds, maps, opponents and both starting sides. It audits replay verification, refused orders, tick errors, aborted matches, map digest, per-map/per-opponent wins and terminal loss reasons.

Promotion gate:
- V5.3.6 must beat both V5.3.5 and V6 on the same paired sample.
- It must reach at least 707/768 (92%) and have no severe map/opponent regression.
- 730/768 (95%) is the stretch target.
- A simulator pass is not proof of live/ranked superiority. Do not merge, upload, or deploy automatically.
