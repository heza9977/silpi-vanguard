# Silpi Vanguard — local test results

All tests below use the official Battle Training local simulator. They are not public ranked sets.

## Against four house styles

Each family: 10 seeds, two sides, four opponents (brawler, holder, random, hunter), 80 games. Every replay verified.

| Map family | Wins | Losses | Win rate |
|---|---:|---:|---:|
| Nature | 59 | 21 | 73.8% |
| City | 65 | 15 | 81.3% |
| Bridge | 53 | 27 | 66.3% |

Weighted expected win rate at the published 70/20/10 family distribution: 74.55%.

- Refused orders: 0 per game in all three runs.
- Tick errors: 0.
- Aborted matches: 0.
- Replays: 80/80 verified per family.
- Hull blocked by buildings/corners: nature 0.0%, city 2.4%, bridge 2.9%.

## Against unmodified house-starter

Each family: 10 seeds, two sides, 20 games. Every replay verified.

| Map family | Wins | Losses | Win rate |
|---|---:|---:|---:|
| Nature | 15 | 5 | 75.0% |
| City | 19 | 1 | 95.0% |
| Bridge | 18 | 2 | 90.0% |

Weighted expected win rate at the published 70/20/10 family distribution: 80.5%.

These results suggest the bot can exceed house-starter locally, but public rating is not yet established.

## Runtime profile

City profile run: hello p50 2.668 ms, max 12.373 ms; tick p50 0.001 ms, p99 0.013 ms, max 3.584 ms. The local harness reported seven tick wall-time outliers above 0.8 ms, likely GC/host-runtime outliers; no tick errors or refused orders occurred in the measured games. The server-side smoke test remains mandatory.
