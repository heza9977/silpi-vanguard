# FX1 simulator run request

This commit intentionally triggers the default-branch FX1 Simulation Lab workflow for this isolated experiment branch.

- Candidate branch: `fx1/last-stand-architecture`
- Candidate controller: `fx1/controller.js` (inherited experimental candidate; no production controller changes)
- Ruleset: Season 3
- Seeds per house style: 20
- Opponents: brawler, holder, random, hunter
- Both starting sides are exercised by the official local-test harness.
- Expected total: 160 games, subject to simulator completion.
- Result artifacts must be inspected before any performance claim.
- No merge to `main`, ranked upload, or Vercel deployment is authorized by this run.
