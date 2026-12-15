# Apex Phalanx V2 — double-lookahead pathing experiment

This V2 trial is preserved as a rejected experiment. It replaced the ground steering's single 1.15-tile passability sample with two required samples at 0.8 and 1.6 tiles.

## Direct duel results (Season 3.0.0)

| Pairing | Games | Wins | Losses | Draws | Candidate win rate |
|---|---:|---:|---:|---:|---:|
| V1 vs V5-fc.2 | 120 | 97 | 23 | 0 | 80.8% |
| V2 double-lookahead vs V5-fc.2 | 120 | 92 | 28 | 0 | 76.7% |
| V2 double-lookahead vs V1 | 120 | 54 | 54 | 12 | 45.0% |

Map-family win rates:
- V1 vs V5: Nature 90.0%, City 72.5%, Bridge 80.0%.
- V2 double-lookahead vs V5: Nature 87.5%, City 67.5%, Bridge 75.0%.
- V2 double-lookahead vs V1: Nature 42.5%, City 57.5%, Bridge 35.0%.

The V2 change reduced candidate blocked events from 156,255 to 142,097 (about 9.1%), but increased candidate unit losses from 58 to 64 and lowered the direct-duel win rate by 4.1 percentage points. All 360 games completed with zero tick errors, zero aborted games and 360/360 verified replays.

Decision: reject this pathing variant for promotion. Fewer blocked events alone did not improve combat outcomes.
