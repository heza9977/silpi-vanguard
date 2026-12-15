import fs from "node:fs";

const files = process.argv.slice(2);
if (files.length !== 4) {
  console.error("Usage: node validate-local.mjs <s2-log> <s3-nature-log> <s3-city-log> <s3-bridge-log>");
  process.exit(2);
}
const thresholds = [75, 70, 70, 70];
let failed = false;
for (let i = 0; i < files.length; i++) {
  const path = files[i];
  const text = fs.readFileSync(path, "utf8");
  const summary = text.match(/games\s+(\d+)\s+W-L-D\s+(\d+)-(\d+)-(\d+)\s+win rate\s+([\d.]+)%/);
  const health = text.match(/refused orders per game\s+([\d.]+).*tick errors\s+(\d+)\s+in\s+(\d+)\/(\d+)\s+games/);
  const replay = text.match(/replays verified\s+(\d+)\/(\d+)/);
  const profile = text.match(/tick\(\)\s+\d+ calls\s+p50\s+[\d.]+\s+ms\s+p99\s+([\d.]+)\s+ms\s+max\s+([\d.]+)\s+ms/);
  const hello = text.match(/hello\(\)\s+\d+ calls\s+p50\s+[\d.]+\s+ms\s+max\s+([\d.]+)\s+ms/);
  const warnings = text.match(/WARNING:\s+(\d+) tick\(\) call/);
  const label = ["s2-mixed", "s3-nature", "s3-city", "s3-bridge"][i];
  if (!summary || !health || !replay || !profile || !hello) {
    console.error(label + ": FAIL — required simulator summary/profile fields missing");
    failed = true;
    continue;
  }
  const games = Number(summary[1]);
  const wins = Number(summary[2]);
  const losses = Number(summary[3]);
  const draws = Number(summary[4]);
  const winRate = Number(summary[5]);
  const refused = Number(health[1]);
  const tickErrors = Number(health[2]);
  const replayed = Number(replay[1]);
  const replayTotal = Number(replay[2]);
  const p99 = Number(profile[1]);
  const helloMax = Number(hello[1]);
  const slow = warnings ? Number(warnings[1]) : 0;
  const checks = {
    win_rate: winRate >= thresholds[i],
    tick_errors: tickErrors === 0,
    refused_orders: refused === 0,
    replays: replayed === games && replayTotal === games,
    tick_p99: p99 < 0.5,
    hello_max: helloMax < 80,
  };
  const ok = Object.values(checks).every(Boolean);
  console.log(JSON.stringify({label,ok,games,wins,losses,draws,winRate,refused,tickErrors,replays:`${replayed}/${replayTotal}`,tickP99Ms:p99,helloMaxMs:helloMax,slowTickWarnings:slow,checks}));
  if (!ok) failed = true;
}
if (failed) {
  console.error("LOCAL GATE FAILED — no Battle.training upload or deployment is permitted.");
  process.exit(1);
}
console.log("LOCAL GATE PASSED — all four local suites passed.");
