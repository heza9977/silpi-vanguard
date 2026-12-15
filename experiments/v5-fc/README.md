# Silpi V5-fc — isolated test baseline

This directory stores the uploaded Silpi V5-fc controller as an unchanged baseline.
It is isolated on branch `test/v5-fc-baseline`; the production/default branch is not modified.

## Files

- `controller.js`: exact uploaded `controller_v5_fc.js` source, renamed only.
- `run_ab.py`: creates temporary test copies and changes exactly one CFG value per A/B case. It never edits the baseline `controller.js`.
- `../../.github/workflows/v5-fc-local-test.yml`: GitHub Actions workflow. It downloads the official SDK at run time and stores raw logs as an artifact.

The official SDK files are not checked into this repository. The workflow downloads:

- `https://api.battle.training/sdk/arena-sim.mjs`
- `https://api.battle.training/sdk/local-test.mjs`

## Test matrix

All cases use the same command arguments: `--seeds 20 --vs brawler,holder,random,hunter --rules s3`.

| Case | LEAD_TICKS | SETTLE_TICKS | HOLD_WHEN_FIRING |
|---|---:|---:|---|
| baseline | 6 | 8 | false |
| lead-0 | 0 | 8 | false |
| lead-12 | 12 | 8 | false |
| settle-0 | 6 | 0 | false |
| settle-15 | 6 | 15 | false |
| hold-true | 6 | 8 | true |

The baseline covers the comparison values LEAD_TICKS=6, SETTLE_TICKS=8, and HOLD_WHEN_FIRING=false. Each other case changes one variable only.

## Run manually

Open the Actions tab and run **Silpi V5-fc local simulator A-B**, or push a change to this branch under this directory.

## Result status

No simulator result is claimed by committing these files. Results are valid only after a GitHub Actions run successfully downloads both official SDK files and completes the test commands. The workflow preserves the full console output and SDK/controller fingerprints as a downloadable artifact.
