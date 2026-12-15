# Silpi Vanguard — Apex Phalanx V1 test report

- Workflow run: https://github.com/heza9977/silpi-vanguard/actions/runs/49553380101
- Run ID: 49553380101
- Rules: Season 3.0.0
- Local test harness: 1.2
- Test matrix: 20 seeds × 4 opponents × 2 sides = 160 games per controller
- Command: `node local-test.mjs controller.js --seeds 20 --vs brawler,holder,random,hunter --rules s3`
- Result: completed successfully; all 160 replays verified.

## Apex Phalanx V1

| Opponent | Wins | Losses | Draws | Win rate |
|---|---:|---:|---:|---:|
| brawler | 36 | 4 | 0 | 90.0% |
| holder | 37 | 3 | 0 | 92.5% |
| random | 40 | 0 | 0 | 100.0% |
| hunter | 28 | 12 | 0 | 70.0% |
| **Total** | **141** | **19** | **0** | **88.1%** |

- Damage dealt/taken per game: 475 / 107.
- Tick errors: 0 in 0/160 games.
- Matches aborted: 0.
- Replays verified: 160/160.
- Refused orders: 2 total when counting individual match rows (the harness summary rounds this to 0.0 per game).
- Building/corner blockage: 2.7% of hull ticks (17,065 / 637,032).
- Average runtime: 213 ms/game.
- Slow-tick metric: not reported by local-test 1.2.

Loss breakdown: 4 vs brawler, 3 vs holder, 12 vs hunter, 0 vs random. Eight losses ended `hill_locked`; eleven ended `eliminated`.

Draft confirmation: `drone + drone + missile + missile`.

## V5-fc.2 reference — same seeds and opponents

| Opponent | Wins | Losses | Draws | Win rate |
|---|---:|---:|---:|---:|
| brawler | 36 | 4 | 0 | 90.0% |
| holder | 38 | 2 | 0 | 95.0% |
| random | 40 | 0 | 0 | 100.0% |
| hunter | 36 | 4 | 0 | 90.0% |
| **Total** | **150** | **10** | **0** | **93.8%** |

- Damage dealt/taken per game: 357 / 268.
- Tick errors: 0 in 0/160 games.
- Matches aborted: 0.
- Replays verified: 160/160.
- Refused orders: 0 total.
- Building/corner blockage: 0.6% of hull ticks (6,622 / 1,118,153).
- Average runtime: 182 ms/game.
- Draft confirmation: `mbt + mbt + apc`.

## Interpretation and decision

This is not a controlled one-variable A/B comparison: Apex Phalanx drafts four units (`drone, drone, missile, missile`), while V5-fc.2 drafts three ground units (`mbt, mbt, apc`). It is a same-seed benchmark against the same bot opponents, not proof that one codebase is intrinsically better.

Apex Phalanx V1 did not meet the 90% aggregate target (88.1%) and showed a pronounced weakness against hunter (70.0%, versus 90.0% for the V5-fc.2 reference). It also had higher building/corner blockage. Its higher damage output and lower damage taken did not prevent its losses, so the next investigation must examine objective control, survival, and the hunter matchups—not just damage or fire rate.

**Decision: HOLD / DO NOT DEPLOY.** Keep V5-fc.2 production unchanged. Keep Apex Phalanx V1 isolated. Do not modify the uploaded strategy yet; first inspect the hunter and `hill_locked` loss replays and verify the static-review concerns below.

## Static-review items to verify with replay evidence

1. The `SYNC_MAX_HOLD_TICKS` condition uses `(u.lockTicks - spec.gun.lockTicks) < SYNC_MAX_HOLD_TICKS`; this is not an elapsed-time counter. Confirm whether the simulator caps lockTicks and whether a carrier can wait indefinitely for a partner whose lock remains between 34 and the required threshold.
2. `aaBurstCount` is incremented but never read. The claimed multi-AA burst-zone leash therefore appears not to be implemented by that counter.
3. `enemyCombatantCount` counts retained tracks even when `live === false`; stale tracks remain until deleted after 500 ticks. Confirm the effect on `noKnownCombatants` and `killAdvantage`.
4. The source stores contact velocity estimates (`vx`, `vy`) but the fire path aims at the current contact coordinates; no velocity-based lead is applied in the visible firing logic.
5. The local-test summary does not expose a slow-tick count. Do not infer one from average runtime.

## Hashes recorded by the workflow

- Silpi-branded `controller.js`: `6fb9daeb8a0f19e542af0623878172d1a5207ea20c2a2beddd6e9e139ed802b6`
- Uploaded source copy `source-v27-original.js`: `d7954ce0b4f73cdf4287193fdb57df3d7ae79ba8b285b0ae895774a069e17023`
- V5-fc.2 reference: `b6b4a23a4c8ea806ea6b8328ae1183991badf901e56f28742795c68f980024c8`
- `arena-sim.mjs`: `e1bb4b8845628237f9a420ae9f248d3b99ba227094936a4769385b6d78c8184a`
- `local-test.mjs`: `007c84da28ec3c8c5c42f64fcb240feb64fd596ba8c5d65d8b86c7337217ed67`

## Environment warnings

No controller tick/runtime error was reported. The workflow emitted environment/dependency warnings:
- Node `DEP0040`: `punycode` module is deprecated.
- Node `DEP0169`: `url.parse()` behavior is not standardized.
- GitHub Actions warning: `actions/checkout@v4`, `actions/setup-node@v4`, and `actions/upload-artifact@v4` target Node.js 20, which is deprecated and forced to Node.js 24 on the runner.
These are workflow/runtime dependency warnings, not controller tick errors.
