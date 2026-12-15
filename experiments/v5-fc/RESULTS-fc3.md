# Silpi V5-fc.3 — isolated candidate result

**Decision: REJECT as a replacement candidate. Preserve the source and test artifacts for audit.**

## Identity and scope

- Parent production controller: V5-fc.2, version ID `ver_7dd6806ce233`.
- Parent source SHA-256: `b6b4a23a4c8ea806ea6b8328ae1183991badf901e56f28742795c68f980024c8`.
- Candidate: `controller_fc3.js`.
- Candidate source SHA-256: `b5ace49378b20b378c0293843b7dcc5c9c798e45eddc064d726a99ccc313369b`.
- Branch: `test/v5-fc3-fire-pause`.
- Candidate commit: `f813d4d3bd968cd4b42df4183eb42abf8fcb971c`.
- Test workflow: `v5-fc3-candidate-test.yml`.
- Workflow run: [49530746390](https://github.com/heza9977/silpi-vanguard/actions/runs/49530746390).
- Artifact: `silpi-v5-fc3-matched-s3-49530746390`, ID `16873109038`, digest `sha256:00e00678acf7b1a72efd1b88ee36804178f382407292e07ca60bf4962d3e392d`.

## Hypothesis and single change

When a legal, in-range, ready-to-fire target is available while a unit is moving toward its objective, stop issuing movement for the settling tick. The existing settled check still gates firing. Incoming-fire evasion remains higher priority. No other strategy, target selection, formation, roster, objective or weapon logic changed.

## Matched test manifest

- Official Battle.training local simulator SDK: `local-test 1.2`, `arena-sim.mjs`.
- Rules: local SDK `s3.0.0`; not public ranked and not QuickJS live scrimmage evidence.
- Nature, City and Bridge tested separately.
- 10 seeds per family; brawler, holder, random and hunter; both sides.
- 80 games per family per controller; 240 games per controller; 480 total games across baseline and candidate.
- Same seeds, opponent set, sides and rules for V5-fc.2 and V5-fc.3.
- SDK SHA-256: `arena-sim.mjs` = `e1bb4b8845628237f9a420ae9f248d3b99ba227094936a4769385b6d78c8184a`; `local-test.mjs` = `007c84da28ec3c8c5c42f64fcb240feb64fd596ba8c5d65d8b86c7337217ed67`.
- Both controller syntax checks passed; official SDK download and syntax checks passed.

## Results

| Map family | V5-fc.2 W-L-D | V5-fc.2 win rate | V5-fc.3 W-L-D | V5-fc.3 win rate | Difference |
|---|---:|---:|---:|---:|---:|
| Nature | 73-7-0 | 91.25% | 72-8-0 | 90.00% | -1.25 pp |
| City | 74-6-0 | 92.50% | 72-8-0 | 90.00% | -2.50 pp |
| Bridge | 73-7-0 | 91.25% | 72-8-0 | 90.00% | -1.25 pp |
| **Total** | **220-20-0** | **91.67%** | **216-24-0** | **90.00%** | **-1.67 pp** |

### Opponent breakdown

| Family | Opponent | V5-fc.2 | V5-fc.3 |
|---|---|---:|---:|
| Nature | Brawler | 19-1 | 19-1 |
| Nature | Holder | 20-0 | 20-0 |
| Nature | Random | 20-0 | 19-1 |
| Nature | Hunter | 14-6 | 14-6 |
| City | Brawler | 17-3 | 16-4 |
| City | Holder | 20-0 | 18-2 |
| City | Random | 20-0 | 20-0 |
| City | Hunter | 17-3 | 18-2 |
| Bridge | Brawler | 18-2 | 17-3 |
| Bridge | Holder | 18-2 | 18-2 |
| Bridge | Random | 20-0 | 20-0 |
| Bridge | Hunter | 17-3 | 17-3 |

### Combat and objective indicators

| Metric per game | V5-fc.2 | V5-fc.3 |
|---|---:|---:|
| Nature damage dealt / taken | 362 / 307 | 379 / 297 |
| City damage dealt / taken | 345 / 255 | 378 / 239 |
| Bridge damage dealt / taken | 367 / 264 | 389 / 261 |
| Blocked movement, Nature | 0.0% | 0.0% |
| Blocked movement, City | 0.9% | 0.9% |
| Blocked movement, Bridge | 1.0% | 1.2% |

The candidate dealt more damage and took less damage in each family, but its total win rate declined. End-reason counts also shifted away from `hill_locked` wins toward `eliminated` wins in all three families; City `hill_locked` wins fell from 50 to 42 while City `hill_locked` losses rose from 2 to 6. This is consistent with a possible objective-tempo trade-off, but does not by itself prove causation.

### Runtime and replay safety

- Refused orders: 0 for both controllers in all tests.
- Tick errors: 0; aborted matches: 0.
- Replay verification: 80/80 in every family/controller run (480/480 total).
- Node tick p99: V5-fc.2 0.016–0.018 ms; V5-fc.3 0.015–0.017 ms.
- Slow Node tick calls over 0.8 ms: V5-fc.2 19 / 26 / 24; V5-fc.3 18 / 19 / 20 (Nature / City / Bridge).
- Maximum Node tick time: V5-fc.2 3.282 / 1.392 / 1.819 ms; V5-fc.3 5.430 / 3.152 / 7.175 ms.
- The SDK warns that Node timing outliers can be 15–20x slower in QuickJS and may be interrupted; this local test does not replace a live QuickJS candidate test.

## Decision and next hypothesis

V5-fc.3 is **REJECTED for promotion** because it regressed by 1.67 percentage points overall and declined in every map family, with the largest decline in City. It must not be deployed or treated as a better version.

Evidence suggests the broad firing pause may interrupt objective approach. The next one-factor experiment should gate the firing pause on being inside the objective radius: preserve normal movement while approaching, and only pause to fire after reaching the objective area. Keep V5-fc.2 as the parent/control and compare matched seeds again. This remains a hypothesis until tested.

**Production was not changed.** V5-fc.2 remains active; V4 and V3 rollback records remain untouched. No ranked matches were initiated or affected.
