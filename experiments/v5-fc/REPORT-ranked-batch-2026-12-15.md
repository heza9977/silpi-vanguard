# Silpi DOT — Ranked Replay Learning Report
**Date:** 15 December 2026  
**Scope:** First DOT learning cycle after V5-fc.2 production activation  
**Production:** `silpi-vanguard` — `v5-fc.2` (`ver_7dd6806ce233`)  
**Source SHA-256:** `b6b4a23a4c8ea806ea6b8328ae1183991badf901e56f28742795c68f980024c8`

## 1. Production and rollback state

- V5-fc.2 is the verified active production version; official production smoke passed.
- V4 is the previous production baseline and first rollback reference. Its source was not overwritten.
- V3 remains the historical rollback artifact and was not changed.
- V5U / V3.28 experimental records remain separate from the V5-fc.2 line.
- No candidate was promoted and no additional production change was made.

## 2. Newly processed ranked sets

The old learning cursor was `m_bee6c599a102`. DOT found and processed all 20 later completed public sets. Match metadata identified 19 as V4 and one as V5-fc.2.

| Controller version | Sets | W-L-D | Games W-L | Damage dealt | Damage taken | Units lost | Kills | Blocked |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| V4 (historical) | 19 | 2-14-3 | 7-31 | 5,397 | 14,195 | 80 | 17 | 8,787 |
| V5-fc.2 | 1 | 1-0-0 | 2-0 | 677 | 715 | 4 | 4 | 91 |

All 20 sets had two game-specific replay files. **40/40 replay JSONL files were retrieved and parsed with zero invalid JSON lines.** SHA-256 fingerprints were recorded for all 40 files. The API did not expose expected server-side SHA-256 values, so these are content fingerprints rather than server-hash comparisons.

The public all-version dashboard snapshot reports **79 sets, 30W-38L-11D, rating 1405, outside the Top 500**. These are aggregate figures, not V5-fc.2-only statistics.

## 3. First V5-fc.2 ranked set

**Match:** `m_ff9cd0f4f018`  
**Opponent:** `kintsugi` / version `Eyasluna`  
**Result:** Win 2-0; both games ended `hill_locked`  
**Rating:** 1373 → 1405  
**Rules:** `s3.0.1`; rules hash `9b40fd0b`  
**Draft:** Silpi MBT + MBT + APC; opponent MBT + MBT + Scout + Scout

Observed counters: 17 fires, 33 hits, 677 damage dealt, 715 damage taken, four units lost, four kills, 91 blocked, zero refused orders, zero QuickJS failures/timeouts/exceptions. Maximum per-tick budget use was 1 against a limit of 40.

This is the first V5-fc.2 ranked sample only. It is encouraging, but one set is not enough to estimate a stable win rate or prove the controller is ready against stronger opponents. Do not calculate a hit rate from 33 hits versus 17 fire counters until the counter semantics are confirmed.

## 4. What the historical V4 replays suggest

### A. Air / missile target response is a priority hypothesis

Several V4 sets against drone/missile-heavy drafts show low or zero combat output:

- `m_39ff189fde52`: zero fires and zero damage against Drone + Drone + Missile + Missile; the set was a draw.
- `m_51b227ca4848`: 12 fire counters, zero hits, zero damage, six units lost against the same broad composition; lost 0-2.
- `m_28aadebc2b0b`: six fires, four hits, 164 damage, four units lost; lost 0-2.
- `m_3dfc6330eadf`: eight fires, four hits, 114 damage, six units lost; lost 0-2.
- `m_347389f602d4`: 19 fires, ten hits, 396 damage; drew.
- `m_ad68d3fb602d`: eight fires, eight hits, 296 damage; lost.

This supports investigating legal anti-air weapon categories, target acquisition, lock/range, and team survivability. It does **not** prove one root cause: the same broad enemy composition also produced draws and wins in other historical sets. Verify Season 3.0.1 weapon legality before proposing a counter.

### B. Blocked movement is not a sufficient explanation

- `m_2b3224529d19` drew with 3,149 blocked counts.
- `m_35c7b29e86fd` lost with 1,845 blocked counts.
- `m_99d97e2e2a42` lost by `hill_locked` with zero blocked counts.
- `m_51b227ca4848` lost with only 57 blocked counts.

Pathing may contribute in some matches, but the evidence does not justify a broad pathfinding rewrite. Inspect repeated coordinates and per-unit orders first.

### C. Objective control and combat effectiveness must be measured separately

- `m_bd11ec8f3519` won by `hill_locked` with zero damage dealt.
- `m_99d97e2e2a42` lost by `hill_locked` despite zero blocked counts.
- `m_2b3224529d19` drew despite very high blocked counts.

A checkpoint result is not proof that fire control is fixed; damage, kills, unit survival, capture timing, and objective occupancy must remain separate metrics.

## 5. Replay format and limits of this first pass

The sampled replay records contain per-tick compact order arrays (`o`) and a state hash (`h`). Orders include fields such as `steer`, `throttle`, `target`, `aimAt`, and `fire`. The sample inspector confirmed that these are useful action traces, but the sampled JSONL alone does not expose decoded world positions and complete observations. Therefore, do not infer exact line-of-sight, weapon legality, or a pathfinding defect from a few sampled ticks. Use the official SDK/replay decoder for a full tick-by-tick reconstruction before coding a counter.

## 6. Next learning cycle

1. Keep V5-fc.2 unchanged in production and collect the next four naturally completed V5-fc.2 ranked sets to reach the five-set checkpoint.
2. Refresh the Top-10 opponent snapshot; the previous snapshot is dated 15 December 2026 02:00 UTC and is stale.
3. Build isolated V5-fc.2-derived candidates for one factor at a time: anti-air legality/target acquisition, combat survivability, objective timing, and only then movement/pathing.
4. Use exact replay IDs and matched S3.0.1 tests. Record hypothesis, evidence, confidence, source hash, seeds, maps, opponents, and results.
5. Do not upload, activate, or promote a candidate without explicit owner approval. Preserve V4 and V3 rollback artifacts.

## 7. Audit evidence

- [20-set metadata and replay audit workflow](https://github.com/heza9977/silpi-vanguard/actions/runs/49527817451)
- [Replay sample inspector workflow](https://github.com/heza9977/silpi-vanguard/actions/runs/49527617424)
- [V5-fc.2 production verification](https://github.com/heza9977/silpi-vanguard/actions/runs/49523453643)

**Processing status:** 79/79 public sets are now represented in the learning cursor; no pending sets remain in this batch. The next version-specific checkpoint is five completed V5-fc.2 ranked sets.
