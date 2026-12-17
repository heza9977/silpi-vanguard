# FX1 V5.3.3 Battle Intelligence Study — V5.3.4 design gate

Status: research-only. Baseline: FX1 V5.3.3 commit `2f02aa9ea47fedba7d477265c531d757d23c287d`. No candidate logic, V6 production controller, ranked upload, or deployment is changed by this study.

## Evidence reviewed

The paired S3 validation run is `49970858106`. Candidate and V6 used the same 768-game seed/map digest, official SDK hashes, and both starting sides. Candidate: 707/768 wins; V6: 630/768. Candidate replays verified 768/768, zero tick errors, zero refused orders, zero aborted matches.

The artifact contains `audit.json`, per-family `nature.log`, `city.log`, `bridge.log`, and the exact tested controller. These logs expose final result reason, opponent, side, damage dealt/taken, and building/corner blocked-tick percentage. They do **not** expose full per-tick positions, target choices, objective ownership timeline, unit-specific damage, or formation spacing. Therefore findings below distinguish observed facts from hypotheses; do not claim a visual/tick-by-tick replay dissection.

## Candidate results by map and opponent

| Map | Brawler | Holder | Random | Hunter | Total |
|---|---:|---:|---:|---:|---:|
| Nature | 62/64 | 61/64 | 60/64 | 56/64 | 239/256 (93.36%) |
| City | 62/64 | 57/64 | 63/64 | 56/64 | 238/256 (92.97%) |
| Bridge | 62/64 | 60/64 | 60/64 | 48/64 | 230/256 (89.84%) |
| Total | 186/192 | 178/192 | 183/192 | 160/192 | 707/768 (92.06%) |

Opponent win rates: Brawler 96.88%, Holder 92.71%, Random 95.31%, Hunter 83.33%.

Non-wins: 61 total. By terminal reason: 39 `eliminated`, 22 `hill_locked`. Hunter accounts for 32 non-wins (29 eliminated, 3 hill_locked). Holder accounts for 14 non-wins, all `hill_locked`. Bridge accounts for 26 non-wins, including 16 against Hunter (15 eliminated, 1 hill_locked).

## Concrete map and movement observations

| Signal | FX1 V5.3.3 | V6 |
|---|---:|---:|
| Nature building/corner blocked ticks | 0.0% | 0.0% |
| City building/corner blocked ticks | 0.5% | 3.1% |
| Bridge building/corner blocked ticks | 0.4% | 2.9% |
| Nature damage dealt/taken per game | 257/287 | 353/228 |
| City damage dealt/taken per game | 279/276 | 363/225 |
| Bridge damage dealt/taken per game | 342/336 | 391/219 |

Interpretation:
- FX1's building/corner blockage is materially lower than V6 on City and Bridge. This supports preserving its terrain-field navigation; do not rewrite navigation wholesale.
- FX1 wins substantially more often despite lower average damage dealt and/or higher damage taken. This is consistent with objective/score control contributing more than raw damage. Damage alone must not be the optimization target.
- Bridge is the weakest family and the Hunter matchup is the clearest concentration of failures.
- City/Holder is the clearest objective-lock concentration: 7 `hill_locked` losses out of 64. Holder has 14 `hill_locked` losses overall.
- The final reason `eliminated` does not identify which unit died first, whether units were isolated, or whether target priority was wrong. These require richer telemetry.

## Important draft difference to investigate, not assume

The V5.3.3 logs report the candidate draft as `apc + mbt + apc + scout`; V6 reports `apc + mbt + missile`. This is a material composition difference and may explain part of the matchup behavior, but current summary logs do not prove causality. Before changing draft, inspect official SDK unit stats, weapon ranges/lock rules, vision, speed, armor, objective capture eligibility, and the four-slot draft contract. Then run a controlled draft ablation with all other code held constant. Do not assume Scout is weak or Missile is superior without evidence.

## V5.3.4 research hypotheses and experiment order

1. **Bridge vs Hunter survival/spacing** — highest priority. Instrument per-unit alive state, health, position, target lock, incoming damage, distance to nearest ally, and objective distance at fixed intervals. Identify whether losses follow focus-fire concentration, overextension, poor cover/LOS, or objective abandonment. Only then test one countermeasure (e.g. support distance/retreat threshold/target priority) at a time.
2. **Holder objective denial** — instrument objective owner/contested state, allied/enemy presence, score delta, route ETA, and assignment changes. Test a minimal reallocation/defense hysteresis change to avoid leaving a contested point too early. Avoid blindly forcing every ownership flip if it causes oscillation.
3. **Draft composition ablation** — compare current APC/MBT/APC/Scout against a small number of valid compositions, using identical paired seeds, all three maps and four opponents. Report per-map and per-opponent outcomes; retain the composition only if broad performance improves without sacrificing Nature/City.
4. **Last-unit / two-unit doctrine** — log survivor counts and outcomes first. Test a conditional doctrine only when 1–2 survivors remain; compare objective scoring versus survival/withdrawal, with fixed rules and seeds.
5. **Robustness gate** — each proposed V5.3.4 change must be isolated, syntax-checked, and run through the full 768-game paired S3 validation. Require >=707/768, no technical integrity errors, and no severe regression in any map/opponent cell. Keep V5.3.3 unchanged as rollback baseline.

## Decision

Do not write V5.3.4 tactical code until unit metadata and per-tick replay/telemetry are available. Current evidence supports prioritizing Bridge-Hunter, then City-Holder, while preserving terrain navigation and objective-oriented scoring. This is a research plan, not a claim that every weakness is already causally identified.
