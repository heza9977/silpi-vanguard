# Silpi V5-fc.2 — three-stage validation and production deployment

Date: 2026-12-15
Candidate source: `experiments/v5-fc/controller_fc2.js`
Production bot: `silpi-vanguard`
Previous production version: `v4`
Deployed production version: `v5-fc.2`
Production version ID: `ver_7dd6806ce233`

## Stage 1 — official local SDK validation

Result: PASS. The official Battle.training SDK was downloaded and syntax-checked. Four local suites completed against brawler, holder, random and hunter:

| Rules / family | Games | W-L-D | Win rate | Tick errors | Refused orders/game | Replays | Tick p99 (Node) | hello max (Node) | >0.8 ms warnings |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| S2 mixed | 160 | 144-16-0 | 90.0% | 0 | 0.0 | 160/160 | 0.009 ms | 5.976 ms | 21 |
| S3 nature | 80 | 73-7-0 | 91.3% | 0 | 0.0 | 80/80 | 0.011 ms | 7.904 ms | 5 |
| S3 city | 80 | 74-6-0 | 92.5% | 0 | 0.0 | 80/80 | 0.010 ms | 5.690 ms | 9 |
| S3 bridge | 80 | 73-7-0 | 91.3% | 0 | 0.0 | 80/80 | 0.011 ms | 9.764 ms | 10 |
| **Total** | **400** | **364-36-0** | **91.0%** | **0** | **0.0** | **400/400** | — | — | **45** |

All four local quality gates passed: win-rate thresholds, zero tick errors, zero refused orders, all replays verified, Node tick p99 <0.5 ms, and hello max <80 ms.

Performance note: 45 Node tick calls exceeded 0.8 ms; these are retained as warnings. Node timing is not the QuickJS runtime result. The live sandbox scrimmages below are the production-relevant CPU check.

## Stage 2 — official Battle.training S3 upload smoke

Result: PASS on the isolated, non-enrolled test bot `silpi-v5fc2-preflight`, version `preflight-49521851995-a1`.

- Rules: `s3.0.1`.
- Nature, City and Bridge maps all survived.
- Failures: 0; timeouts: 0; exceptions: 0; lastError: null.
- Per-map `budgetMaxPerTick`: 1.
- Draft: `mbt, mbt, apc` (11 points; legal within the 12-point budget).

## Stage 3 — real QuickJS unrated scrimmages

Result: PASS. Eight two-game sets (16 games) against four house styles:

| Opponent | W-L-D | Win rate |
|---|---:|---:|
| Brawler | 4-0-0 | 100% |
| Holder | 4-0-0 | 100% |
| Random | 4-0-0 | 100% |
| Hunter | 2-2-0 | 50% |
| **Total** | **14-2-0** | **87.5%** |

Combat and runtime evidence across the 16 games:

- Fires: 224.
- Hits: 269.
- Damage dealt: 5,520.
- Damage taken: 4,887.
- Units lost: 22.
- Refused orders: 0.
- QuickJS failures, timeouts and exceptions: 0.
- Peak tick budget used: 1 unit against a 40-unit limit.
- Blocked movement share (blocked count / controller ticks): 11.2% overall; highest opponent aggregate was 18.1% against Holder.

All four opponent groups met the configured score floor, and each had confirmed fires, hits and damage dealt. The blocked-movement figures remain a tactical metric to monitor in subsequent real matches.

## Stage 4 — production deployment

Result: PASS.

- Production baseline was verified as `v4`.
- V5-fc.2 was uploaded to `silpi-vanguard`.
- Production upload smoke passed on all three S3 map families.
- The authenticated production profile confirmed `v5-fc.2` as the active version and `smoke_ok=true`.
- Version ID: `ver_7dd6806ce233`.

The Armor ladder's separate version/rating snapshot was not used as the deployment confirmation; the authoritative active-version flag and production smoke report were checked instead. New ranked results will provide the first live rating evidence for V5-fc.2.

## Run records

- Local and live validation workflow: https://github.com/heza9977/silpi-vanguard/actions/runs/49521851995
- Final production verification workflow: https://github.com/heza9977/silpi-vanguard/actions/runs/49523453643

The earlier workflow attempts stopped at validation-script guards (first a smoke-report schema mismatch, then an incorrect V3/V4 baseline expectation). The controller itself passed the local suites, official smoke and all 16 live scrimmage games. The final production verification workflow completed successfully.

