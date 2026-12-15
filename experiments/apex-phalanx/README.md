# Silpi Vanguard — Apex Phalanx V1

Isolated simulator experiment. This branch is not production and has no deployment step.

## Source handling
- `source-v27-original.js` is the user-uploaded C4ISR Tactical Controller v27 source.
- `controller.js` is the Silpi-branded copy. Only the leading comment/header block was replaced; the executable body is byte-for-byte identical to the uploaded source.
- `v5-fc2-reference.js` is the V5-fc.2 controller fetched from the existing `test/v5-fc2-live-gate` branch for context/reference.

## Important comparison caveat
The uploaded controller drafts `drone, drone, missile, missile`. The V5-fc.2 reference declares a `2 MBT + 1 APC` roster. They are different force compositions, so same-seed results are a practical benchmark against the same bots, not a controlled one-variable A/B test of controller logic.

## Static review findings — not yet proven by full simulator replay
1. `SYNC_MAX_HOLD_TICKS` is checked using `(u.lockTicks - spec.gun.lockTicks) < SYNC_MAX_HOLD_TICKS`. This is a lock-progress difference, not an elapsed-hold timer. If lock progress saturates at the required threshold while the partner remains in the 34-to-required range, a carrier may defer firing longer than the stated 16 ticks. Validate with the official simulator/replays.
2. `aaBurstCount` is incremented but not subsequently read.
3. `enemyCombatantCount` counts all retained tracks, including tracks marked not-live until they expire after 500 ticks. This can delay `noKnownCombatants` and affect the aggressive-objective logic.
4. `draft()` returns undefined unless the four-unit drone/missile composition satisfies the runtime roster and budget. The official SDK run must confirm which draft is actually selected.
5. The controller compiles under Node 22 and passes a small synthetic hello/tick smoke test. That is not a substitute for the official battle.training simulator.

## Test
The workflow downloads the official `arena-sim.mjs` and `local-test.mjs` from `https://api.battle.training/sdk/`, records SHA-256 hashes, syntax-checks both controllers, then runs both on Season 3 with the same 20 seeds against brawler, holder, random, and hunter. No production files, deployment pointers, ranked matches, or other projects are changed.
