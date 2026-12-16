# FX1 Experiment Run — Initial Audit

**Branch:** `fx1/experiment-baseline`  
**Status:** BLOCKED — simulator/replay inputs not yet available in this execution  
**Baseline commit:** `e4b9f85473fcdebab561e72bdd73c6dd592f072b`  
**Candidate code:** not modified  
**Ranked deployment:** not performed

## What was inspected

Repository files read:
- `controller.js`
- `README.md`
- `TEST-RESULTS.md`

Official Battle.Training documentation reviewed:
- Controller API and Season 3 rules.
- Local simulator and local-test harness instructions.
- Scrimmage API and replay inspection instructions.

## Initial controller findings

1. `draft()` currently selects APC, MBT and missile. The source contains an artillery branch in `tick()`, but artillery is not selected by the current draft.
2. Target selection is primarily nearest-contact selection, with a simple type weighting and lock-target persistence. A richer threat score is a candidate experiment, not yet validated.
3. Objective goals and navigation fields are largely computed once in `hello()`; dynamic objective reassignment is a candidate experiment, not yet validated.
4. Path fields use four-neighbour BFS with equal step cost. Terrain speed and slope should be evaluated for weighted path cost, while preserving passability and CPU limits.
5. Current test results report local house-style tests only. They do not demonstrate performance against the current top-ranked player bots.

## Why no FX1 code or win claim is made yet

The official simulator module `arena-sim.mjs`, harness `local-test.mjs`, and the three requested replay JSONL payloads were not retrievable in this execution environment. The official documentation page was accessible, but the SDK and replay endpoints did not return usable file content through the available tools.

Without those inputs, a code change cannot be safely tested against the actual engine/rules, and it would be misleading to claim that FX1 beats Top 1, Top 2 or Top 3. No code was changed and no simulation was run in this initial audit.

## Required experiment inputs

Place these official files in a local working folder (or attach them here):
- `arena-sim.mjs`
- `local-test.mjs`

Export these replay payloads from the official replay API:
- `m_b0e445ef97ac` (hiii)
- `m_b2bde01b2743` (jarvis-vanguard)
- `m_4c0a0ac9e2ba` (musetank)

For each ranked set, obtain both games when available, because the sides swap. Verify each replay with the official SDK before interpreting it.

## Planned controlled experiment

### Candidate changes (one at a time)
- FX1-A: threat scoring using only currently observed contacts and legal unit state.
- FX1-B: dynamic objective assignment with hysteresis to prevent oscillation.
- FX1-C: terrain-weighted path costs using rules-provided movement costs, retaining impassable-tile checks.
- FX1-D: squad spacing / blockage recovery and role coordination.
- FX1-E: integrated candidate after A–D pass independently.

### Test matrix
- Rules: exact target competition rules (Season 3 `s3.0.1` where applicable).
- Maps: nature, city, bridge, with official family distribution and per-family results.
- Seeds: same fixed seed list for baseline and each candidate.
- Sides: both sides.
- Opponents: official house styles plus hiii, jarvis-vanguard and musetank when the platform permits unrated scrimmages against those bots.
- Metrics: set/game W-L-D, score, objective points, damage, survival, refused orders, tick errors, aborts, replay verification, runtime p50/p95/p99/max.
- Report sample counts and confidence intervals; do not infer rank from a small local sample.

### Acceptance gates
1. Candidate must pass local simulator and replay verification.
2. No new refused orders, tick errors, aborts or timeout regressions.
3. Candidate must improve the target metric over baseline across repeated paired seeds and both sides.
4. Run unrated scrimmages before any ranked upload.
5. Owner approval is required before ranked upload, merge to main, or Vercel deployment.

## Current conclusion

FX1 is named and its experiment branch is prepared, but **FX1 is not yet implemented or tested**. Ability to defeat the three leading bots is currently unknown. The next valid step is to obtain the official SDK and replay JSONL files, then implement and run the controlled experiments above.
