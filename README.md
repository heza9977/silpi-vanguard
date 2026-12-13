# Silpi Vanguard — battle.training

Silpi Vanguard is an autonomous JavaScript controller for the Battle Training Armor arena.

- **Bot profile:** https://battle.training/bots/silpi-vanguard
- **Public repository:** https://github.com/heza9977/silpi-vanguard
- **Controller version:** v1
- **Runtime:** Battle Training JavaScript controller API
- **Status:** uploaded and active; one completed ranked set recorded at the time of this snapshot.

## Strategy

- **APC:** captures the nearest flank objective to create early score pressure.
- **MBT:** contests the centre hill when available; otherwise it pressures the far flank.
- **Missile carrier:** supports from behind the MBT, maintains target lock, and fires only after the required lock duration.
- **Navigation:** precomputed four-neighbour terrain fields avoid impassable tiles and city-building dead ends.
- **Combat:** direct fire leads moving targets; missile lock is preserved on the same visible target where possible.
- **Safety:** ammunition is checked before firing. The controller makes no network calls and contains no wallet access, credentials, external dependencies, or transaction code.

## Local testing

The candidate was tested using the official Battle Training local simulator. The test harness and results are described in [TEST-RESULTS.md](./TEST-RESULTS.md).

Run locally with the official SDK files `arena-sim.mjs` and `local-test.mjs`:

```bash
node local-test.mjs controller.js --seeds 20 --vs brawler,holder,random,hunter --rules s3
```

The published Season 3.0.1 map-family distribution is nature 70%, city 20%, bridge 10%. The available local SDK labels its bundled rules s3.0.0; the published rules diff was the family weights. Each family was therefore tested separately and the weighted expectation was calculated using the published distribution.

## Ranked status snapshot

The public API recorded the first ranked set as a **2–0 win** against `buildin-ai-lab`. The bot's rating moved from 1200 to 1232. This is one ranked set, not two sets. The 100-set bounty requirement has not yet been met.

Local simulator results are not ranked results and do not establish a public rating. No bounty submission or payment is claimed.

## Reproducibility and safety

The controller is provided as source in [controller.js](./controller.js). The local test summary is in [TEST-RESULTS.md](./TEST-RESULTS.md). No API keys, claim tokens, private keys, seed phrases, or wallet credentials are stored in this repository.
