# FX1 V5.3.5 — opponent-counter doctrine experiment

Status: draft, simulator-only. Immutable rollback baseline: FX1 V5.3.3 (707/768, 92.06%). No root `controller.js` / V6, deployment, ranked upload or merge is part of this experiment.

## Evidence motivating the experiment

V5.3.4 audit (768 games):
- Brawler 183/192; 8 of 9 non-wins ended hill_locked.
- Holder 174/192; all 18 non-wins ended hill_locked.
- Random 187/192; all 5 non-wins ended eliminated.
- Hunter 163/192; 27 of 29 non-wins ended eliminated.
- Bridge/Hunter 47/64; Bridge/Holder 56/64.
- V5.3.4 did not improve total wins over V5.3.3. It improved Hunter/Random modestly but regressed Brawler/Holder and Bridge.

House style assumptions are documented by the official Battle.Training docs. In Season 3, the enemy draft is hidden during draft(); opponent recognition must be based only on contacts actually observed during the match. This candidate stores observed contact IDs and kinds; it does not inspect hidden enemy draft data.

## V5.3.5 changes

1. Nature keeps the proven V5.3.3 draft: APC / MBT / APC / Scout.
2. City and Bridge test APC / MBT / Engineer / Scout. This exchanges one APC for Engineer utility; it is an experiment, not a claim that the new draft is superior.
3. Observed opponent classifier recognizes likely Hunter (Missile + Drone), Holder (Engineer + APC + MBT), and Brawler (at least two MBTs plus Scout) after those types have actually been seen.
4. Against a recognized Holder, assignment cost receives a bias toward enemy-held weighted objectives. The allocator still accounts for route distance and unit distribution.
5. Engineer smoke is used only when a missile contact is observed and nearby allies are within smoke radius, unless a friendly smoke bank is already active nearby. Engineer mines are considered when a ground contact is close and there is no friendly mine immediately nearby.
6. Direct-fire orders are suppressed when a friendly ground hull intersects the predicted shot segment.

## What this experiment does not claim

- It does not know the hidden enemy roster during draft.
- It does not know the location of enemy mines; S3 observations expose only own mines.
- Smoke at the Engineer's position is not guaranteed to break a missile lock: line-of-sight and sensor coverage must be checked in state replay.
- A terminal `hill_locked` reason does not prove which allocation decision caused the loss.
- A successful 768-game run against house bots is not proof of beating top-ranked human/agent controllers.

## Validation

Independent paired S3 validation tests 768 games per controller, across Nature, City and Bridge, four house styles and both starting sides. Candidate and V6 must have identical map digest and SDK hashes; all 768 replays must verify; refused orders, tick errors and aborted games must be zero. Compare each map/opponent cell against V5.3.3, not only total wins.

Acceptance: at least 707/768 (92%) in one complete run and no severe per-cell regression. Stretch: 730/768 (95%). 100% (768/768) is aspirational, not a promise. If the experiment regresses, do not merge; inspect the exact loss seeds and change one factor at a time. Keep V5.3.3 untouched as rollback.
