# Silpi V5-fc.2 — three-stage live gate

Date: 2026-12-15
Branch: test/v5-fc2-live-gate
Candidate: experiments/v5-fc/controller_fc2.js
Production bot: silpi-vanguard

## Stage 1 — local official SDK validation

GitHub Actions run: https://github.com/heza9977/silpi-vanguard/actions/runs/49520137252
Result: PASS. Official SDK download, controller syntax checks, four local suites and quality validator completed.

| Rules / family | Games | W-L-D | Win rate | Tick errors | Refused orders/game | Replays | Tick p99 (Node) | hello max (Node) | >0.8 ms warnings |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| S2 mixed | 160 | 144-16-0 | 90.0% | 0 | 0.0 | 160/160 | 0.009 ms | 5.976 ms | 21 |
| S3 nature | 80 | 73-7-0 | 91.3% | 0 | 0.0 | 80/80 | 0.011 ms | 7.904 ms | 5 |
| S3 city | 80 | 74-6-0 | 92.5% | 0 | 0.0 | 80/80 | 0.010 ms | 5.690 ms | 9 |
| S3 bridge | 80 | 73-7-0 | 91.3% | 0 | 0.0 | 80/80 | 0.011 ms | 9.764 ms | 10 |
| **Total** | **400** | **364-36-0** | **91.0%** | **0** | **0.0** | **400/400** | — | — | **45** |

All four local suites passed configured gates: minimum win rate, zero tick errors, zero refused orders, all replays verified, tick p99 <0.5 ms, and hello max <80 ms.

The 45 Node calls above 0.8 ms and S2 max tick of 12.794 ms are retained as performance warnings. Node timing is not a substitute for QuickJS runtime validation; the official upload smoke and server scrimmages remain required.

## Stage 2 — official 400-tick upload smoke

Status: BLOCKED, not run.
Reason: GitHub Actions secret `BATTLE_TRAINING_KEY` is not configured. The workflow stopped before creating or uploading to the isolated test bot.

## Stage 3 — real QuickJS unrated scrimmages

Status: BLOCKED, not run.
Reason: Stage 2 could not authenticate without `BATTLE_TRAINING_KEY`.

## Production deployment

Status: NOT DEPLOYED.
No production upload request was made. V4 remains active on the production bot.

To continue, add repository secret `BATTLE_TRAINING_KEY` under Settings → Secrets and variables → Actions, then re-run the failed job. Do not commit or paste the key into chat.
