# FX1 experimental controller

This directory contains the isolated SILPI VANGUARD FX1 candidate.

- Entry point: `controller.js`
- Baseline: repository-root `controller.js`
- Status: experimental; not yet simulator-validated or ranked.
- Rules target: Armor Season 2 public ladder by default; Season 3 can be selected for cup testing.

## Current experimental changes

1. Threat scoring ranks currently observed contacts using distance, target type, and existing lock continuity.
2. Objective assignment is periodically refreshed from visible friendly unit positions and known objective coordinates.
3. Terrain-weighted Dijkstra fields replace equal-cost four-neighbour BFS for navigation.
4. Existing movement, direct-fire lead, missile lock, and artillery safety logic are retained where compatible with the baseline interface.

These are hypotheses to test, not proven improvements. FX1 intentionally uses only observation fields already used by the baseline controller. It does not call external services, access the network, use credentials, or inspect hidden enemy state.

## Test

Use the official simulator from https://battle.training/docs/simulator:

```sh
node local-test.mjs fx1/controller.js --seeds 20 --vs brawler,holder,random,hunter
node local-test.mjs fx1/controller.js --rules s3 --seeds 20 --vs brawler,holder,random,hunter
node local-test.mjs fx1/controller.js --profile --seeds 5 --vs brawler,hunter
```

The GitHub Actions workflow is `.github/workflows/fx1-simulation.yml`. Run it manually from the Actions tab. The default ruleset is Season 2 because that is the public ladder ruleset; choose Season 3 for the Season 3 cup environment.

## Acceptance criteria

Do not promote FX1 until it:
- passes official local simulator tests and replay verification;
- improves paired-seed results against the baseline across both sides;
- has no new refused orders, exceptions, aborted matches, or timeout regressions;
- stays safely within the QuickJS tick budget;
- has been tested in unrated scrimmages before any ranked upload.

No ranked upload, production deployment, merge to `main`, or destructive change is performed by this experiment branch.
