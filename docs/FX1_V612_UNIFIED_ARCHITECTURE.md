# FX1 V6.12 — Unified Command Architecture

## Intent
V6.12 is a fresh controller implementation, not a chain of incremental V6.x conditionals. V6.10 remains immutable and is used only as the paired benchmark/rollback baseline.

## Invariants
- Draft exactly 2 Drone + 2 Missile.
- A single Strategy Director selects one match phase per tick.
- Each unit receives one role plan.
- One Command Arbiter emits exactly one final order object per living unit per tick.
- Movement intent is selected once; safety overrides are applied centrally before final emission.
- Weapon target/fire commands are handled in a separate channel and cannot overwrite movement.
- Shared missile target assignment is permitted only when the paired volley is predicted to be lethal; otherwise carriers split targets.
- No conflicting movement branches, duplicate order emission, or hidden-information assumptions.

## Strategic doctrine
1. **Recon opening:** Drones take distinct, offset scouting lanes and remain behind/alongside the missile support envelope rather than rushing first contact.
2. **Contact control:** Drones maintain a threat-dependent standoff and split orbit lanes; Missile carriers prioritize high-value threats and anti-air units while preserving spacing and lock continuity.
3. **Objective control:** Unclaimed objectives are assigned once, with risk and ownership included in scoring.
4. **Survival:** Critical incoming impacts and critical health take precedence over ordinary objective movement.
5. **Missile endgame:** With no Drones, carriers retain separate firing lanes, use controlled kiting, and continue objective pressure rather than blindly chasing.
6. **Blind endgame:** Approach is allowed only under observed late-game conditions; no hidden enemy state is assumed.

## Paired validation
- Syntax and architecture invariants.
- Exact roster assertion.
- V6.10 vs V6.12 on the same 128 seeds against Brawler, Holder, Random, and Hunter.
- V6.10 vs V6.12 on the same 512 Hunter stress seeds.
- Retain per-game results and replays as workflow artifacts.
- Do not promote on aggregate score alone; inspect per-opponent and per-map regressions.
- Local simulation is not ranked deployment evidence.

## Promotion policy
V6.10 remains the active rollback baseline. V6.12 must demonstrate reproducible improvement without material opponent-specific regression and receive explicit owner approval before any ranked promotion.
