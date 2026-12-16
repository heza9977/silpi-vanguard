# FX1 Optimization v1

Isolated optimization candidate derived from `fx1/experiment-baseline`.

## Changes in this candidate
1. Replaces per-node heap tuple allocation in weighted Dijkstra with parallel heap arrays.
2. Computes objective assignments and terrain navigation fields once in `hello()`; map terrain and objective coordinates are static during a match, so the 40-tick full rebuild was removed.
3. Restores the baseline's centre-objective qualification (within 5 map units of geometric centre) before treating an objective as the centre hill.
4. Keeps combat targeting, firing, movement control, and the FX1 strategy otherwise unchanged to isolate performance/navigation changes.

## Validation status
Not yet simulator-validated. This candidate must be compared with both the original FX1 and root baseline using identical rules, seeds, opponents, and both sides. Do not promote based on partial results.

## Safety
This file is isolated. It does not change root `controller.js`, FX1 baseline, V6, ranked deployment, or Vercel.
