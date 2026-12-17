# FX1 V5.3.4 — map, unit and opponent doctrine study

Research only; no V5.3.4 controller code is approved or created here. Baseline is immutable FX1 V5.3.3 commit `2f02aa9ea47fedba7d477265c531d757d23c287d`.

Authoritative mechanics reference: https://battle.training/docs (Season 3 Combined Arms, rules s3.0.1). The paired local audit used the official S3 SDK pinned by SHA-256 and family-isolated s3.0.0 test runs; the docs identify s3.0.1 as patch 1 of s3.0.0 changing only map mix. Always read runtime `h.rules` rather than hard-code unit stats.

## 1. What the current V5.3.3 actually fields

All three map families currently use the same 12-point draft:
- APC (3) + MBT (4) + APC (3) + Scout (2).

This is an objective-first combined squad:
- Two APCs each score at 2× objective capture weight.
- MBT provides the armored 160-HP / 45-damage direct-fire anchor.
- Scout supplies fast movement and long 30-tile sensor range, but only 60 HP and 8 direct damage.
- There is no missile carrier, drone, artillery or engineer in the current draft.

This is materially different from the Hunter house draft (Missile + MBT + Drone + Scout) and Holder (APC + MBT + Engineer + Scout). It is also a different capability profile from V6's logged APC + MBT + Missile draft. Do not infer the best draft from unit stats alone; run controlled composition ablations.

## 2. Mechanics that matter to this baseline

From the official S3 docs:
- APC captures at 2× weight. Flank objectives score 1–2 per tick; City centre plaza and Giant Bridge mid-span have high strategic value (Bridge mid-span weight 3; City centre heavy objective weight 4).
- The Scout has 30-tile sensors, 6 tiles/s and 8 damage; APC has 110 HP, 4.5 tiles/s, 10 damage and 2× capture; MBT has 160 HP, 3.5 tiles/s, 45 damage, 30-tile range and 4-s reload.
- Missile has 70 damage, 6–40 tile range, 6 rounds, and requires a continuous 50-tick lock in current S3.1 docs. Drone has 36-tile sensor, flies over terrain, cannot capture and takes double damage.
- Direct fire is tile-exact and friendly fire is enabled in S3. Wreck smoke blocks ground and drone LOS and breaks missile locks. Main-weapon muzzle flashes reveal armored shooters. MBT ammo is finite (18 rounds).
- The Bridge is not simply a pair of bridgeheads: its mid-span objective is weight 3, bridgeheads weight 1; bridge sections can collapse from splash damage. City buildings and corner contacts are impassable to ground vehicles; plan 4-connected around them.
- The centre objective opens after 500 ticks; flanks score from tick 0. Objective ownership announcements are debounced, so use score and state carefully rather than assuming owner changes are instantaneous.
- House Hunter uses a drone spotter plus missile lock, remembers contacts for 20 seconds, leads shots and dodges artillery. Holder parks APC/MBT on the heaviest objective and smokes its approach. Brawler rushes nearest contact with 2 MBTs + 2 Scouts and forgets contacts after 4 seconds.

## 3. Code audit: tactical capabilities currently missing

The V5.3.3 `tick(o)` implementation:
- Chooses a visible threat, leads direct-fire aim, and fires only when a direct gun is aligned and reloaded.
- Does not use `o.incoming` to evade incoming artillery.
- Does not use `o.smokes` or `o.mines` for route/position awareness.
- Has no engineer ability use, no artillery fire path, and no missile target/lock path (consistent with the current draft, but important if a new draft adds those units).
- Does not explicitly avoid friendly-fire lanes before firing, despite S3 friendly fire.
- Does not have an explicit retreat/regroup/escort doctrine when units are low HP or one/two units remain; all surviving units continue their objective route while engaging visible contacts.
- Threat score weights missile/artillery contacts, but does not explicitly classify Hunter's drone spotter as a high-value sensor target. A target lock receives hysteresis. The comment says 35% switching margin, while the actual multiplier in the tested code is 1.15 (15%); keep code comments and tests synchronized.

These are code facts, not proof that each omission caused a particular loss. They define what should be instrumented and ablated.

## 4. Evidence-led priorities from the 768-game V5.3.3 audit

- Bridge: 230/256 wins (89.84%), the weakest family.
- Bridge vs Hunter: 48/64 wins; 16 non-wins, including 15 `eliminated`.
- Hunter overall: 160/192 wins (83.33%); 32 non-wins, 29 `eliminated`.
- Holder overall: 178/192 wins (92.71%); 14 non-wins, all `hill_locked`.
- City vs Holder: 57/64 wins; seven `hill_locked` losses.
- Candidate terrain blockage by buildings/corners: Nature 0.0%, City 0.5%, Bridge 0.4%, materially below V6 City 3.1% and Bridge 2.9%. Preserve the existing terrain navigation until an ablation proves a replacement is better.
- Candidate wins despite lower damage dealt per game than V6 on all three families. Do not optimize raw damage at the expense of objective scoring.

## 5. Proposed V5.3.4 research sequence (not yet implemented)

### A. Replay telemetry first
Use the official simulator's `runMatch(..., { keepStates: true })` / `states[t]` facility to capture full world state per tick for a small, deliberately selected diagnostic set: Bridge vs Hunter, City vs Holder, and matched wins as controls. Record:
- per-unit HP/alive/position/heading/blocked;
- contacts, seenBy, lockTarget/lockTicks, reload/ammo;
- objective owner/state, score and contested duration;
- incoming shells, smoke, mines, wrecks, bridge integrity;
- distance to nearest ally/enemy, objective ETA and formation spread;
- fire events and friendly-fire damage if exposed by the simulator state.

Compare losing runs against wins on the same map family and opponent, both sides. Never use only the terminal reason to infer the cause.

### B. Bridge-Hunter doctrine
Test one factor at a time:
1. Detect Hunter signature when missile/drone contacts are seen.
2. Test sensor denial / target priority: compare missile carrier first vs drone spotter first vs threat-score baseline. Measure time to first enemy missile destroyed, lock uptime, friendly HP lost and objective score.
3. Test APC/MBT/Scout formation and escort spacing at the bridge choke. Do not send both APCs into a single firing lane or leave Scout unsupported.
4. Test a conditional disengage/regroup rule for low-HP Scout/APC; keep objective pressure with surviving APCs rather than suicidal pursuit.
5. Evaluate a legal map-specific draft only after controlled tests. The current APC-heavy draft may be excellent for objective scoring but lacks a long-range guided weapon and drone sensor.

### C. City-Holder doctrine
1. Read objective weights and route ETA; avoid sending a single low-damage Scout into a defended heavy point without a second scoring/contest unit.
2. Detect smoke/blocked LOS; route around smoke or hold an alternate high-value flank while preserving a path to contest.
3. Test whether one APC anchors the heavy objective while the second contests a flank, with MBT as a mobile threat—not both APCs needlessly stacked.
4. Trigger replanning on objective changes, but add hysteresis/cooldown based on actual score/contested duration to avoid oscillation from debounced owner signals.

### D. Combat safety and firing discipline
1. Before firing direct weapons, test friendly units along the predicted shot segment, since S3 enables friendly fire.
2. Respect finite MBT ammo and use reload/position discipline.
3. Use `incoming` warnings to move out of artillery impact areas when present.
4. Account for wreck smoke and LOS; do not interpret a temporarily lost contact as a destroyed enemy.

### E. Last-one/two survivor doctrine
Use the state trace to determine whether regrouping, holding a high-weight objective, or trading for an elimination yields the best outcome. Only test a conditional policy; don't hard-code a universal "retreat" or "rush" rule.

## 6. Acceptance gate

Keep V5.3.3 untouched as rollback baseline. Each V5.3.4 experiment changes one tactical variable or one tightly coupled doctrine, runs syntax/profile checks, then full paired 768-game S3 validation against V6 on the same map digest. Require at least 707/768 wins, zero technical integrity failures, and no severe per-family or per-opponent regression. Keep a separate held-out benchmark/scrimmage for later; simulator house-bot success is not proof against top ranked agents.

## Conclusion

The strongest evidence says: preserve terrain navigation and APC objective leverage; concentrate new analysis on Bridge-Hunter survival and City-Holder objective lock; add replay-state telemetry before writing new combat code. V5.3.4 is a research target, not yet a tested or winning release.


## 7. Additional official S3 mechanics and tactical implications

The current official docs describe Season 3 as `s3.0.1`, a patch over `s3.0.0` that changes only the map mix. The validation logs show the family-isolated local SDK reporting `s3.0.0`; the official workflow pins the SDK files by SHA-256. Verify the actual `rulesHash` in every future audit and keep the same SDK hash for candidate and V6.

### Map-family doctrine
- **Nature:** forest halves ground movement speed and attenuates sensors along sight lines. A route that is shortest in tile count may be slower or provide poor vision. Evaluate sensor exposure and firing lanes as well as terrain travel cost. The candidate's terrain-speed Dijkstra is worth preserving, but it does not optimize firing height/cover.
- **City:** buildings are impassable; diagonal corner cutting is invalid. Wreck smoke and engineer smoke block LOS. V5.3.3's measured building/corner blockage is low (0.5%), so focus on contested-point tactics, smoke-aware routing, and safe direct-fire lanes rather than replacing its pathfinder.
- **Giant Bridge:** the mid-span is the weight-3 objective; bridgeheads are weight 1. Bridge splash can destroy bridge sections. The team must contest the mid-span without stacking all ground hulls in one choke or exposing APCs to concentrated fire. V5.3.3's Bridge/Hunter result (48/64) and 15 eliminated losses are the strongest evidence for this focus.

### Unit and matchup implications
- **Hunter:** Missile + MBT + Drone + Scout. Drone has 36-tile sensors and can feed the missile carrier's lock; missile has 70 damage, 6–40 tile range and a 50-tick lock in current S3 docs. A Hunter counter must measure lock uptime and identify whether the missile carrier or its spotter is the better first target. Current V5.3.3 scores missile contacts as high priority but gives no explicit spotter-denial rule and does not use a drone of its own.
- **Holder:** APC + MBT + Engineer + Scout. The engineer can smoke the approach and mine a ford; smoke blocks ground and drone LOS, and mines can immobilize tracks. Current V5.3.3 has no engineer, no smoke deployment, and does not read `o.smokes` or `o.mines`. The 14 Holder `hill_locked` losses justify studying smoke/approach and point contest duration, not blindly charging the heaviest objective.
- **Brawler:** two MBTs plus two Scouts rush nearest contacts. Current V5.3.3 beats this style 186/192 overall, so avoid spending the first V5.3.4 experiment on Brawler-specific logic unless held-out tests reveal regression.
- **Random:** 183/192 wins. It is not the priority weakness.

### Direct-fire and survival details
- S3 has friendly fire for direct ballistic shells. V5.3.3's firing code checks aim/range/reload but does not test friendly hulls along the predicted shell segment. Add a firing-lane check before altering target priorities.
- MBT ammunition is finite (18 rounds) in S3; candidate code should use the observed `ammo` and avoid wasteful long-range shots when line-of-fire is obstructed.
- Scout gun is fixed to the hull; steering changes its gun direction. The current controller moves toward objectives while aiming, so measure Scout hit rate while turning versus steady firing. APC and MBT have independent turrets.
- Direct shells are blocked by exact terrain/height/ruins; candidate route fields use terrain movement speed, not a tactical firing-position or LOS heatmap. A future map planner should score cover, elevation advantage, enemy LOS, friendly firing lanes, and safe approaches separately from objective travel.
- Objective ownership is debounced and a `hill_locked` result means the score lead is mathematically uncatchable under the engine's comeback test. The telemetry should track score-rate and remaining available objective value, not merely the delayed `owner` field.

### Draft hypotheses, not conclusions
The current APC + MBT + APC + Scout draft spends the full 12-point budget and doubles objective capture on two units. This likely explains why FX1 can win despite lower damage than V6. Its trade-off is weaker long-range reach and no dedicated spotter/missile pair. Test a controlled matrix, for example:
- current APC/MBT/APC/Scout objective baseline;
- APC/MBT/Missile (11 points) for guided long-range pressure;
- Scout/MBT/Drone/Missile (12 points) for sensor-linked anti-armor pressure;
- APC/MBT/Drone/Scout (11 points) to retain APC capture leverage while adding aerial vision;
- APC/MBT/Engineer/Scout for smoke/mine utility.
Only compare legal drafts (3–5 units, budget ≤12), same seeds, both sides, all families and all house opponents. The example variants are hypotheses, not recommended releases.
