# FX1 Adaptive Squad & Last-Stand Architecture

**Branch:** `fx1/last-stand-architecture`  
**Base:** `fx1/experiment-baseline`  
**Status:** architecture specification; controller changes remain gated on official simulator validation.  
**Production:** no merge to `main`, ranked upload, or Vercel deployment.

## Mission

Build an adaptive team controller that wins through coordinated objective control and combat efficiency, and that retains a rational win path when only one or two friendly units remain. A 95% win rate over 768 independent matches is the acceptance target, not a presumed outcome.

## Design principles

1. **Win condition first:** choose actions from the current score, objective state, remaining time, and legal victory conditions. Do not chase kills when objective play wins the match.
2. **Team roles, shared intent:** every living unit receives a role and a common squad intent; role assignments must not conflict or cause all units to chase the same target.
3. **Observed state only:** decisions may use only state exposed by the official controller API. No hidden enemy state, external network access, exploit, or undocumented API.
4. **Survival has value:** preserve a unit when its expected contribution to winning exceeds the value of a low-probability attack.
5. **Deterministic and bounded:** stable tie-breaking, bounded computation, no unbounded search, and safe fallback orders.
6. **Evidence over confidence:** every tactical change must beat the baseline on paired seeds and both sides before acceptance.

## Runtime architecture

### 1. Observation and state estimator

Normalize each tick into:
- own alive units, health/ammo/reload/blocked status and positions;
- currently visible contacts and legal contact attributes;
- objective ownership/progress/position where exposed;
- score, timer and match phase where exposed;
- movement constraints and ruleset constants.

Maintain only compact, legal memory: previous role/goal, target lock continuity, last safe waypoint, and a small number of hysteresis counters. Reset or invalidate memory when unit IDs disappear, observations contradict it, or a new match begins.

### 2. Match-state classifier

Classify the current situation into one of:
- **OPENING:** establish safe objective coverage and useful firing lanes.
- **CONTEST:** fight for a strategically valuable objective.
- **ADVANTAGE:** protect score lead, avoid unnecessary trades, and deny easy captures.
- **DISADVANTAGE:** seek high-value objective flips and favorable engagements.
- **CRITICAL:** time/score requires a decisive action; accept measured risk.
- **LAST_STAND_2 / LAST_STAND_1:** switch to survivor-specific policy.
- **RECOVERY:** regroup after disruption or blocked movement.

Transitions must use thresholds with hysteresis so the controller does not oscillate every tick. If score/time fields are not present in the API, infer only what can be supported by observable objective and unit state; do not fabricate them.

### 3. Squad task allocator

Allocate distinct jobs, not just fixed destinations:
- **CAPTURE:** capture or neutralize a high-value objective.
- **ANCHOR:** hold a defensible objective and protect capture progress.
- **SCREEN:** intercept or deter threats approaching a vulnerable teammate/objective.
- **FIRE_SUPPORT:** maintain useful range and line-of-fire without crowding frontline units.
- **FLANK:** approach an objective or threat from a different lane when terrain permits.
- **ESCORT:** protect the unit whose survival is critical to the current win path.
- **DISENGAGE / REGROUP:** leave a losing engagement and move toward a safer, useful position.

The allocator scores candidate assignments using objective value, distance/path cost, threat exposure, friendly support, unit capability, and current match state. Add reassignment hysteresis and minimum commitment time to prevent role thrashing. Avoid assigning two units to the same objective unless the objective is contested or reinforcement is justified.

### 4. Threat and engagement evaluator

Rank visible contacts by a bounded threat score using:
- threat capability against the evaluating unit;
- distance and weapon range compatibility;
- current lock/aim continuity;
- threat to a friendly unit or strategically important objective;
- opportunity for a safe, high-confidence shot;
- overkill penalty when another friendly unit already has a viable engagement.

Do not let nearest-target selection override a more urgent threat to a vulnerable teammate. Avoid firing when ammunition is unavailable, the target is outside valid range, aim constraints fail, or friendly-fire/splash risk is unacceptable. Preserve missile lock only while the target remains a rational choice.

### 5. Navigation and spacing

Use terrain-aware path costs from documented movement rules, not equal tile costs where terrain materially changes movement. Include:
- passability and unit-specific movement cost;
- blocked recovery with a bounded alternate waypoint;
- spacing penalties for friendly congestion;
- separation of support and frontline lanes;
- safe approach points around objectives;
- path re-evaluation only when the goal/terrain/blocked state materially changes.

Every path planner must have a strict node/iteration budget and a deterministic fallback.

## Last-stand doctrine

### Two surviving units

1. Identify the two units' complementary strengths; do not give both identical orders.
2. Select a **pair objective**: the objective with the best contribution to winning, not automatically the nearest.
3. Assign one unit as **anchor/pressure** and the other as **screen/support/flank**, based on their actual capabilities.
4. Keep mutual support distance: close enough to punish an attacker who commits, but not so close that one area attack disables both.
5. Avoid split engagements unless splitting creates a decisive objective advantage.
6. Focus fire only when a likely elimination materially changes the fight; otherwise prioritize the highest strategic threat.
7. If behind, seek a contestable objective and a favorable engagement. If ahead, preserve the pair, deny captures, and force the opponent to spend time.
8. If one unit is a fragile support platform, use the stronger survivor to screen it while retaining a retreat lane.

### One surviving unit

1. Reclassify immediately; discard normal multi-unit role assumptions.
2. Evaluate whether the unit can still win through objective control, score/time, or a legal draw/win condition.
3. Prefer cover, range, mobility, and objective timing that fit the unit's capabilities.
4. Do not chase multiple enemies into a crossfire. Break line-of-sight or disengage when the engagement is unfavorable and movement rules allow it.
5. Take a high-risk fight only when the current match state makes passive survival insufficient to win.
6. Preserve ammunition for targets that can change the match outcome.
7. Use objective feints only if the API and game rules make the movement meaningful; never rely on hidden information or unverified mechanics.

### Comeback decision rule

At each decision point, compare candidate actions by expected contribution to the actual win condition:

`utility = objective_value + survival_value + engagement_value - exposure_cost - travel_cost - resource_cost`

The terms must be calibrated from simulator data. This is a ranking heuristic, not a claim of mathematically optimal play. In a trailing state, increase the weight of decisive objective flips and high-value engagements. In a leading state, increase the weight of survival, denial, and low-variance actions.

## Experiment sequence

Implement and validate one subsystem at a time:

| Stage | Change | Required evidence |
|---|---|---|
| A | Match-state classifier and win-condition policy | Correct state transitions; no oscillation |
| B | Shared task allocator and role hysteresis | Better objective coverage; less congestion |
| C | Threat scoring and focus-fire discipline | Better damage efficiency and teammate protection |
| D | Terrain pathing, spacing, blocked recovery | Lower stuck time; bounded runtime |
| E | Two-unit and one-unit last-stand policy | Better win rate in survivor-state subsets |
| F | Integrated candidate | Paired-seed win-rate improvement without regressions |

Do not integrate a subsystem merely because it looks tactically plausible.

## Required 768-match validation

- Use the exact target ruleset and official simulator version.
- 768 unique deterministic match seeds, split across all official map families and both starting sides as evenly as possible.
- Run baseline and candidate on the same seed/side/opponent assignments.
- Include the official house styles and legal opponent benchmarks; report each opponent separately.
- Keep a separate survivor-state cohort: matches where the controller reaches a two-unit or one-unit state. Report outcomes conditioned on reaching those states, without excluding losses from the overall denominator.
- Record wins, losses, draws, per-map results, side results, opponent results, score/objective metrics, damage, survival, ammunition, refused orders, tick errors, aborts, replay verification, and runtime p50/p95/p99/max.
- Report a confidence interval and the exact denominator. Do not report 95% as achieved unless the full pre-registered 768-match test meets the threshold.
- Re-run failed or suspicious replays; do not silently discard unfavorable outcomes.

## Release gates

1. Official simulator smoke test passes.
2. No new refused orders, tick errors, aborts, or time-budget violations.
3. Paired-seed results improve against baseline and no map family suffers an unacceptable regression.
4. Survivor-state cohort shows measurable improvement, not merely anecdotal comebacks.
5. Replays and artifacts are available for independent review.
6. Owner approves any merge to `main`, ranked upload, or production deployment.

## Current known baseline gaps to investigate

- Existing role goals are mostly fixed at initialization or refreshed periodically; verify whether dynamic match-state reassignment is actually effective.
- The current candidate draft selects APC, MBT, and missile. Its artillery branch is therefore unreachable unless the official draft rules or selected lineup changes.
- Current target selection emphasizes nearest visible contacts and lock continuity; test whether threat-to-objective and threat-to-friendly scoring improves outcomes.
- Existing tests document 74.55% weighted local win rate against house styles, not the target 95% and not ranked performance.

These are investigation points, not proof that any proposed change will improve the result.
