# Silpi Vanguard FX1 baseline — V6.10

Status: IMMUTABLE BASELINE
Effective version: FX1-V6.10-HUNTER-SURVIVAL
Battle.Training version ID: ver_a330c6fd2da4
Deployment status at pin time: active; queued for ranked matches
Source branch at pin time: fx1/v610-adaptive-hunter-survival
Pinned source commit: 6123ca86d7149f062000eae79f26d5f173317821
Unit roster: exactly 2 Drone + 2 Missile
Ruleset: S3.0.1

## Baseline policy

- Treat this branch and `fx1/controller.js` as the immutable V6.10 comparison baseline.
- Develop future candidates on separate branches; never edit this baseline in place.
- Compare candidates against this exact controller on identical seeds, rules, maps, opponent styles, and starting positions.
- Preserve V6.10 as the rollback point until a later version passes paired validation and is explicitly approved for promotion.
- Do not infer ranked performance from local simulator results.

## V6.10 changes

- Adaptive Drone standoff/leash based on repeated anti-air pressure.
- Paired-Missile endgame doctrine when both Drones are lost.
- Preserves the V6.9 combined tactical-kiting, hill-control, and spacing foundation.

This is a source and process pin, not a claim that V6.10 has already beaten every opponent in ranked play.
