# FX1 opponent counter matrix — V5.3.4 evidence review

Baseline comparison: V5.3.3 = 707/768. V5.3.4 candidate artifact run 49975243976 = 707/768. V5.3.4 passes the 92% gate but does not improve total wins over V5.3.3.

## 1. Exact opponent and map matrix

Values are wins out of 64 games in each map/opponent cell.

| Map | Brawler | Holder | Random | Hunter |
|---|---:|---:|---:|---:|
| Nature | 61/64 | 60/64 | 63/64 | 58/64 |
| City | 59/64 | 58/64 | 63/64 | 58/64 |
| Bridge | 63/64 | 56/64 | 61/64 | 47/64 |
| Total | 183/192 | 174/192 | 187/192 | 163/192 |

Total non-wins by opponent:
- Brawler: 9 (8 hill_locked, 1 eliminated)
- Holder: 18 (18 hill_locked)
- Random: 5 (5 eliminated)
- Hunter: 29 (27 eliminated, 2 hill_locked)

Total non-wins by map:
- Nature: 14 (7 hill_locked, 7 eliminated)
- City: 18 (11 hill_locked, 7 eliminated)
- Bridge: 29 (10 hill_locked, 19 eliminated)

## 2. Documented house-bot style and the measured counter problem

The official Battle.Training docs describe these house styles (the house-bot draft table is explicitly documented for Season 2; verify the actual S3 draft from each replay header before assuming it is identical):
- Brawler: 2 MBT + 2 Scouts; rushes the nearest contact, shoots, forgets contacts after 4 s.
- Holder: APC + MBT + Engineer + Scout; parks APC/MBT on the heaviest objective and smokes the approach.
- Hunter: Missile + MBT + Drone + Scout; drone spots, missile locks, remembers contacts for 20 s, leads shots, dodges artillery.
- Random: random legal draft and wandering behavior.

Season 3 mechanics make these interactions especially important:
- friendly fire is enabled; direct shells can hit friendly hulls;
- drones cannot capture; MBT main gun cannot hit drones, while Scout/APC/missile/secondary MG can;
- wreck smoke and engineer smoke block LOS and break missile locks;
- mines can damage and immobilize tracks;
- missile needs continuous target lock (50 ticks in S3.0.1 docs); artillery incoming warnings arrive only in the final 25 ticks;
- objective owner/state is debounced, while scoring is driven by units inside objective radii and APCs count 2x.

## 3. Opponent-by-opponent tactical findings

### Brawler — 183/192 (95.31%); 9 losses
Eight of nine losses end hill_locked; only one ends eliminated. This is primarily an objective-tempo failure, not a pure kill-power problem. Brawler's nearest-contact rush can pull attention away from scoring. Counter hypothesis: preserve two APC scoring lanes, keep MBT as a screen/anchor, avoid chasing a fast Scout/MBT pack away from weighted objectives, and only focus fire when the enemy enters a useful engagement lane. Test whether the 8 hill_locked losses correlate with objective abandonment and side/spawn orientation.

### Holder — 174/192 (90.63%); 18 losses
All 18 losses end hill_locked (Nature 4, City 6, Bridge 8). This is the clearest systematic counter gap. Holder is built to sit on high-weight points with APC 2x capture and use engineer smoke/mines to deny approaches. Counter hypothesis: split capture pressure across independent high-value points rather than frontal pile-up; maintain a contest unit at a second point; use smoke-aware route/LOS checks; route around likely ford mines; distinguish a truly lost point from a debounced owner field by reading score deltas and contested presence. Avoid repeatedly reallocating on owner flips alone.

### Random — 187/192 (97.40%); 5 losses
All five losses end eliminated (Nature 1, City 1, Bridge 3). Random is not a broad strategic threat; its small failure set suggests robustness edge cases, not a need for a dedicated anti-random doctrine. Counter hypothesis: keep objective plan, add generic survival/friendly-fire/terrain checks, and inspect the five seeds to find whether an unusual draft contains a missile/artillery threat or whether units are isolated. Do not overfit a random style.

### Hunter — 163/192 (84.90%); 29 losses
27 losses end eliminated and two hill_locked. Bridge alone accounts for 17 losses (16 eliminated, 1 hill_locked); City has six eliminated; Nature has five eliminated and one hill_locked. This is the most urgent combat-survival weakness. The documented Hunter concept is a drone spotter feeding a guided missile while MBT/Scout support the engagement. Counter hypothesis: (1) identify missile carrier and drone by observed composition, (2) prevent the missile carrier's continuous lock by breaking its spotter LOS or using wreck/smoke cover, (3) prioritize the spotter only for units whose weapon can hit air, (4) avoid exposing MBT/APCs in a predictable bridge lane, (5) use hard cover and spread to reduce repeated guided hits. Current candidate's incoming artillery evasion does not itself break guided missile lock; these are different threats and need separate telemetry/policies.

## 4. V5.3.4 versus V5.3.3

| Opponent | V5.3.3 wins | V5.3.4 wins | Delta |
|---|---:|---:|---:|
| Brawler | 186/192 | 183/192 | -3 |
| Holder | 178/192 | 174/192 | -4 |
| Random | 183/192 | 187/192 | +4 |
| Hunter | 160/192 | 163/192 | +3 |

| Map | V5.3.3 wins | V5.3.4 wins | Delta |
|---|---:|---:|---:|
| Nature | 239/256 | 242/256 | +3 |
| City | 238/256 | 238/256 | 0 |
| Bridge | 230/256 | 227/256 | -3 |

V5.3.4's changes are a trade-off: modest improvement vs Hunter/Random and Nature, but regression vs Brawler/Holder and Bridge. Since total wins remain 707, do not promote V5.3.4 as a performance improvement.

## 5. Recommended V5.3.5 experiment plan

Branch from immutable V5.3.3, not by stacking unproven V5.3.4 changes. One factor at a time:
1. Add objective score-rate telemetry and a Holder counter allocator: contest a second high-value point while retaining APC 2x scoring. Validate against Holder on all maps first, then full 768.
2. Add Hunter-specific lock-denial: track observed missile target/lock state and smoke/wreck LOS; test anti-air Scout/APC engagement against drone only when feasible. Do not ask MBT main gun to shoot a drone.
3. Add Bridge-specific safe approach and formation spacing: prevent both APCs/MBT from entering one exposed lane; evaluate flank ford versus mid-span objective trade-off.
4. Keep Brawler/Random baseline policy unless controlled replay evidence shows a general regression.
5. Use exact replay state traces to measure first unit lost, missile lock uptime, drone survival, friendly-fire events, objective occupancy/score rates, smoke and mine encounters, and distance-to-nearest-ally. Terminal audit logs alone do not prove causality.

Acceptance: paired S3 test with same fresh seed/map digest against V6, 768 games; >=707/768 and no severe regression in any map/opponent cell. Stretch 730/768. Preserve V5.3.3 unchanged. No merge/deploy/ranked upload without separate approval.

## 6. Replay telemetry limitation and next action

The current validation artifacts provide per-game result, terminal reason, tick, aggregate damage dealt/taken, side, opponent, refusal count, and map-family aggregate blockage. They do not include full per-tick positions, HP timeline, missile lock uptime, objective occupancy timeline, smoke/mine proximity, or exact unit-loss order. The simulator API supports `runMatch(..., { keepStates: true })` and `states[t]` full world snapshots; use this on the exact loss seeds and matched wins as controls before making causal claims.

Recommended diagnostic seeds:
- Hunter: Nature 982743449, 1757297283, 3933032260, 2588353775, 2975630692; City 2623274984, 116765748, 1665873416, 4228885310, 3602258001, 469121456; Bridge 1222093841, 3010551901, 2531851117, 25341881, 3693681868, 2440427250, 1095748765, 2109652991, 617047981, 764974506, 1060827556, 1835381390, 730053297, 3771765975, 2131234440.
- Holder: all 18 loss seeds in the raw `audit.json` / `*.log` artifacts; prioritize Bridge's eight.
- Brawler and Random: inspect all nine and five losses respectively, but lower priority.

No per-tick replay dissection is claimed complete yet.
