# Silpi V5-fc.4 — isolated candidate result

**Decision: HOLD / NOT PROMOTION-READY. Preserve the candidate for audit; V5-fc.2 remains the active production controller.**

## Identity

- Parent production controller: V5-fc.2, version ID `ver_7dd6806ce233`.
- Parent source SHA-256: `b6b4a23a4c8ea806ea6b8328ae1183991badf901e56f28742795c68f980024c8`.
- Candidate: `controller_fc4.js`.
- Candidate source SHA-256: `3dbaed02a214bc221c9e4ca69d01b9608f58715f9c2bee54724ce2e635a3d2ed`.
- Branch: `test/v5-fc4-objective-fire-pause`.
- Candidate commit: `51045e1c9da6018244355685e3acef98ddc3a474`.
- Test workflow run: [49531581043](https://github.com/heza9977/silpi-vanguard/actions/runs/49531581043).
- Artifact: `silpi-v5-fc4-matched-s3-49531581043`, ID `16873433974`, digest `sha256:fdbe85a429c5ccb666fb75d8ce4db7d84b4af8e8bd6870d0855e3b1dc8d8c100`.

## Hypothesis and one-factor change

V5-fc.3 paused for every ready legal shot while approaching an objective and lost 1.67 percentage points. V5-fc.4 gates that pause on `canShoot && inObjective`: outside the assigned objective radius, it preserves normal objective movement; inside the radius, it can pause for a legal shot. Incoming-fire evasion remains higher priority. The rest of the controller is inherited from V5-fc.2.

## Matched test manifest

- Official Battle.training local simulator SDK: `local-test 1.2`, `arena-sim.mjs`.
- Rules: local SDK `s3.0.0`; these are local simulator results, not public ranked or live QuickJS scrimmage results.
- Nature, City and Bridge tested separately.
- 10 seeds per family; brawler, holder, random and hunter; both sides.
- 80 games per family per controller; 240 games per controller; 480 total games.
- Same seeds, opponents, sides and rules for V5-fc.2 and V5-fc.4.
- Both controllers passed syntax checks; official SDK download and syntax checks passed.
- SDK SHA-256: `arena-sim.mjs` = `e1bb4b8845628237f9a420ae9f248d3b99ba227094936a4769385b6d78c8184a`; `local-test.mjs` = `007c84da28ec3c8c5c42f64fcb240feb64fd596ba8c5d65d8b86c7337217ed67`.

## Results

| Map family | V5-fc.2 W-L-D | V5-fc.2 win rate | V5-fc.4 W-L-D | V5-fc.4 win rate | Difference |
|---|---:|---:|---:|---:|---:|
| Nature | 73-7-0 | 91.25% | 73-7-0 | 91.25% | 0.00 pp |
| City | 74-6-0 | 92.50% | 72-8-0 | 90.00% | -2.50 pp |
| Bridge | 73-7-0 | 91.25% | 73-7-0 | 91.25% | 0.00 pp |
| **Total** | **220-20-0** | **91.67%** | **218-22-0** | **90.83%** | **-0.83 pp** |

### Opponent breakdown

| Family | Opponent | V5-fc.2 | V5-fc.4 |
|---|---|---:|---:|
| Nature | Brawler | 19-1 | 18-2 |
| Nature | Holder | 20-0 | 20-0 |
| Nature | Random | 20-0 | 19-1 |
| Nature | Hunter | 14-6 | 16-4 |
| City | Brawler | 17-3 | 18-2 |
| City | Holder | 20-0 | 20-0 |
| City | Random | 20-0 | 20-0 |
| City | Hunter | 17-3 | 14-6 |
| Bridge | Brawler | 18-2 | 17-3 |
| Bridge | Holder | 18-2 | 18-2 |
| Bridge | Random | 20-0 | 20-0 |
| Bridge | Hunter | 17-3 | 18-2 |

Across all map families, aggregate wins by opponent were: Brawler 54 -> 53; Holder 58 -> 58; Random 60 -> 59; Hunter 48 -> 48. Thus the Hunter gains on Nature and Bridge did not improve the overall Hunter result; City Hunter regressed.

### Combat and objective indicators

| Metric per game | V5-fc.2 Nature / City / Bridge | V5-fc.4 Nature / City / Bridge |
|---|---:|---:|
| Damage dealt | 362 / 345 / 367 | 375 / 360 / 370 |
| Damage taken | 307 / 255 / 264 | 292 / 254 / 252 |
| Blocked movement | 0.0% / 0.9% / 1.0% | 0.0% / 0.9% / 1.0% |

The candidate increased damage dealt and reduced damage taken in all three families, but did not improve aggregate wins. This confirms that combat-output gains alone are not sufficient evidence of better overall match performance.

### Runtime and replay checks

- Refused orders: 0 for both controllers in all runs.
- Tick errors: 0; aborted matches: 0.
- Replay verification: 80/80 in every family/controller run (480/480 total).
- Node tick p99: baseline 0.017 / 0.017 / 0.017 ms; candidate 0.016 / 0.017 / 0.018 ms (Nature / City / Bridge).
- Maximum Node tick time: baseline 1.293 / 1.584 / 1.425 ms; candidate 1.340 / 3.115 / 1.365 ms.
- Node calls over 0.8 ms: baseline 6 / 12 / 5; candidate 4 / 8 / 8 (Nature / City / Bridge).
- Node timing warnings are not live QuickJS measurements. No live QuickJS candidate validation was performed.

## Decision and next action

V5-fc.4 is **not approved for promotion**. It failed the required improvement gate: total performance was 0.83 percentage points below V5-fc.2, and City regressed by 2.50 percentage points. Its Hunter result was unchanged in aggregate (48/60 wins for both versions), despite map-specific shifts.

Keep V5-fc.4 as an immutable experiment; do not deploy it. Since both broad and objective-gated firing-pause variants failed to improve overall performance, stop iterating that same pause concept. The next experiment should use a materially different, replay-supported tactical hypothesis. Current V5-fc.2 ranked evidence is still only one completed set; keep ranked, unrated QuickJS, and local simulation evidence separate. Do not invent a cause or use the house-bot proxy results as elite/ranked proof.

**Production was not changed.** V5-fc.2 remains active; V4 and V3 rollback records remain unchanged. No public ranked match was initiated or affected.
