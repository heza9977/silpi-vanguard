# Silpi V5-fc.2 — simulator validation

Status: EXPERIMENTAL / NOT PROMOTED TO PRODUCTION.
Baseline V5-fc and V4 production were not modified.
Rules: s3.0.0. Test opponents: brawler, holder, random, hunter.

## Candidate controller

- File: controller_fc2.js
- Local SHA-256: 0f0c7b2339c78e540a9fb0b730140a31f3dce58139fcaa03ae47b61c3cf4a3d6
- Roster: 2 MBT + 1 APC
- Changes from V5-fc.1: spaced MBT objective positions, shared target selection with range-aware fallback, incoming indirect-fire evasion, and fire timing that accounts for one tick of turret rotation.
- Source logic is experimental and remains separate from the production branch.

## Results — 20 seeds

Command:
`node local-test.mjs controller_fc2.js --seeds 20 --vs brawler,holder,random,hunter --rules s3 --quiet --profile`

- Games: 160
- W-L-D: 150-10-0
- Win rate: 93.8%
- Brawler: 36-4 (90.0%)
- Holder: 38-2 (95.0%)
- Random: 40-0 (100%)
- Hunter: 36-4 (90.0%)
- Tick errors: 0
- Refused orders/game: 0.0
- Replays verified: 160/160
- Slow tick calls over 0.8 ms in Node: 17
- Maximum Node tick time: 2.869 ms

## Results — 25 seeds

Command:
`node local-test.mjs controller_fc2.js --seeds 25 --vs brawler,holder,random,hunter --rules s3 --quiet --profile`

- Games: 200
- W-L-D: 183-17-0
- Win rate: 91.5%
- Brawler: 45-5 (90.0%)
- Holder: 48-2 (96.0%)
- Random: 50-0 (100%)
- Hunter: 40-10 (80.0%)
- Tick errors: 0
- Refused orders/game: 0.0
- Replays verified: 200/200
- Building/corner blocked ticks: 0.5% (7,360 / 1,358,678)
- Slow tick calls over 0.8 ms in Node: 20
- Maximum Node tick time: 4.352 ms

## Comparison candidate

`controller_fc2-safe.js` is the lower-risk variant without incoming-shell evasion and turret-turn lead.

On 25 seeds it recorded 180/200 wins (90.0%), 0 tick errors, 0 refused orders/game, 200/200 verified replays, 12 slow tick calls over 0.8 ms, and maximum Node tick time 1.413 ms.

## Decision

The 95% target has NOT been reached. The best observed result is 93.8% on 20 seeds; the larger 25-seed run is 91.5%. Results are local simulator evidence only and do not establish live ranked performance.

The faster/safe candidate has lower observed win rate but fewer slow tick warnings. The experimental controller has 20 slow-tick warnings on the 25-seed run; the SDK warns that slow calls may be interrupted in QuickJS. Neither candidate is approved for production until QuickJS runtime validation and a larger independent seed set pass.

## GitHub Actions independent verification — Run #1

Run: https://github.com/heza9977/silpi-vanguard/actions/runs/49513768520
Workflow conclusion: success. The official SDK download, syntax checks, both 25-seed simulations, and artifact upload completed.

The GitHub-hosted candidate file produced:
- Games: 200
- W-L-D: 183-17-0 (91.5%)
- Brawler: 45-5 (90.0%)
- Holder: 48-2 (96.0%)
- Random: 50-0 (100%)
- Hunter: 40-10 (80.0%)
- Tick errors: 0
- Refused orders/game: 0.0
- Replays verified: 200/200
- Slow tick calls over 0.8 ms: 33
- Maximum Node tick time: 10.966 ms

The GitHub-hosted safe candidate produced 180-20-0 (90.0%), 0 tick errors, 0 refused orders/game, 200/200 verified replays, 32 slow tick calls over 0.8 ms, and maximum Node tick time 13.366 ms.

GitHub Actions source and SDK fingerprints:
- GitHub-stored controller_fc2.js SHA-256: b6b4a23a4c8ea806ea6b8328ae1183991badf901e56f28742795c68f980024c8
- GitHub-stored controller_fc2-safe.js SHA-256: fd0cfd6fe392ccb029c7944706c00aa199e74abcbecb91695eacf0249ec083ae
- arena-sim.mjs SHA-256: e1bb4b8845628237f9a420ae9f248d3b99ba227094936a4769385b6d78c8184a
- local-test.mjs SHA-256: 007c84da28ec3c8c5c42f64fcb240feb64fd596ba8c5d65d8b86c7337217ed67
- Artifact digest: sha256:61ebfec26a08790ca74630cdef77aa27797dcd0f2722003a9d47f1c644525114

The GitHub Actions run confirms the 91.5% result, but the higher slow-tick count (33) is a serious QuickJS compatibility risk. The 95% goal remains unmet, and neither controller is approved for production.
