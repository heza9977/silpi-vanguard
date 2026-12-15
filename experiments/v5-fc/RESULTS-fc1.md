# Silpi V5-fc.1 — local simulator validation (2026-12-15)

Candidate only; no production promotion. Original V5-fc baseline retained.
SHA-256: 869ba55b49c7a3175fbb24e2b55f001baebb137cb380ef499325996a28baaea1

Test command: node local-test.mjs controller_fc1.js --seeds 20 --vs brawler,holder,random,hunter --rules s3 --profile

Official SDK from GitHub Actions artifact 49495258425, rules s3.0.0, local-test 1.2.
160 games, 135 wins, 25 losses, 0 draws (84.4%).
Brawler 35/40, holder 31/40, random 38/40, hunter 31/40.
Damage dealt/taken per game 323/245; refused orders per game 0.0; tick errors 0; matches aborted 0; replays verified 160/160.
Building/corner blocked ticks 2919/1308411 (0.2%).
Node profile: tick p99 0.007 ms, max 1.503 ms; 3 calls exceeded 0.8 ms. QuickJS ladder budget requires further validation.
Baseline: 34/160 wins (21.3%), refused orders/game 766.1, blocked 66.6%. Not independent holdout or live ladder proof.
