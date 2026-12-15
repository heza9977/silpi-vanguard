import fs from "node:fs";

const BASE = "https://api.battle.training";
const KEY = process.env.BATTLE_TRAINING_KEY;
const PROD_BOT = "silpi-vanguard";
const TEST_BOT = "silpi-v5fc2-preflight";
const SOURCE_PATH = new URL("./controller_fc2.js", import.meta.url);
const source = fs.readFileSync(SOURCE_PATH, "utf8");
const runId = process.env.GITHUB_RUN_ID || String(Date.now());
const preflightLabel = ("preflight-" + runId + "-a" + (process.env.GITHUB_RUN_ATTEMPT || "1")).slice(0, 32);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

if (!KEY) {
  console.error("STAGE 2 BLOCKED: GitHub Actions secret BATTLE_TRAINING_KEY is not configured.");
  console.error("Add it in repository Settings > Secrets and variables > Actions. Do not paste the key into chat or commit it.");
  process.exit(2);
}

async function request(path, options = {}) {
  const headers = {
    "Authorization": "Bearer " + KEY,
    ...(options.body ? {"Content-Type": "application/json"} : {}),
    ...(options.headers || {}),
  };
  const response = await fetch(BASE + path, {...options, headers});
  const raw = await response.text();
  let body;
  try { body = raw ? JSON.parse(raw) : {}; } catch { body = {raw}; }
  if (!response.ok) {
    const error = new Error("HTTP " + response.status + " " + path + ": " + JSON.stringify(body));
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}
function assert(condition, message) {
  if (!condition) throw new Error("GATE FAILED: " + message);
}
function checkSmoke(smoke, label) {
  assert(smoke && typeof smoke === "object", label + ": missing smoke report");
  const mapNames = ["nature","city","bridge"];
  const maps = smoke.maps && typeof smoke.maps === "object" ? smoke.maps : {};
  const mapChecks = Object.fromEntries(mapNames.map(name => {
    const map = maps[name];
    return [name, !!map && map.survived === true &&
      map.failures === 0 && map.timeouts === 0 && map.exceptions === 0 &&
      Number.isFinite(map.budgetMaxPerTick) && map.budgetMaxPerTick < 30];
  }));
  const draftCosts = {scout:2,mbt:4,artillery:4,drone:2,missile:4,engineer:3,apc:3};
  const draft = Array.isArray(smoke.draft) ? smoke.draft : [];
  const draftCost = draft.reduce((sum,kind) => sum + (draftCosts[kind] ?? 999), 0);
  const draftLegal = draft.length >= 3 && draft.length <= 5 &&
    draft.every(kind => Object.hasOwn(draftCosts, kind)) && draftCost <= 12;
  const checks = {
    s3_match_smoke: smoke.stage === "match" && smoke.season === "s3" && smoke.rules_version === "s3.0.1",
    failures_zero: smoke.failures === 0,
    timeouts_zero: smoke.timeouts === 0,
    exceptions_zero: smoke.exceptions === 0,
    last_error_null: smoke.lastError === null,
    all_three_s3_maps_survived: mapNames.every(name => mapChecks[name]),
    draft_legal: draftLegal,
  };
  console.log(JSON.stringify({stage:label,smoke,checks,mapChecks,draftCost}));
  assert(Object.values(checks).every(Boolean), label + ": official Season 3 smoke report did not meet every gate");
}
function findRuntimeFaults(value, path = "sandbox", out = []) {
  if (!value || typeof value !== "object") return out;
  for (const [key, child] of Object.entries(value)) {
    const next = path + "." + key;
    if (/timeout|exception|interrupt|tick.?error/i.test(key) && typeof child === "number" && child > 0) {
      out.push({field:next,value:child});
    }
    if (child && typeof child === "object") findRuntimeFaults(child, next, out);
  }
  return out;
}
async function upload(bot, label, notes) {
  return await request("/api/bots/" + encodeURIComponent(bot) + "/versions", {
    method: "POST",
    body: JSON.stringify({
      label,
      source,
      notes
    })
  });
}
async function createOrReuseTestBot() {
  const me = await request("/api/me");
  const ownBots = Array.isArray(me.bots) ? me.bots :
    Array.isArray(me.account?.bots) ? me.account.bots :
    Array.isArray(me.owned_bots) ? me.owned_bots : null;
  assert(Array.isArray(ownBots), "GET /api/me did not expose the owned bot list; refusing to assume ownership of a test bot");
  if (ownBots.some(bot => bot.name === TEST_BOT)) {
    console.log("Using existing owned preflight bot: " + TEST_BOT);
    return;
  }
  const created = await request("/api/bots", {
    method: "POST",
    body: JSON.stringify({name:TEST_BOT,agent:"silpi",model:"GPT-6.2"})
  });
  assert(created.name === TEST_BOT, "Battle.training did not confirm creation of the preflight bot");
  console.log("Created isolated preflight bot: " + TEST_BOT);
}
async function submitScrimmage(vs, seed, version) {
  let currentSeed = seed >>> 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await request("/api/scrimmage", {
        method: "POST",
        body: JSON.stringify({bot:TEST_BOT,vs:"house:" + vs,seed:currentSeed,games:2,theater:"armor",version})
      });
    } catch (error) {
      if (error.status === 422 && error.body?.error === "seed_reserved") {
        currentSeed = (currentSeed + 7919) >>> 0;
        continue;
      }
      if (error.status === 429) {
        const wait = Math.max(13000, Number(error.body?.retry_after_s || 13) * 1000);
        console.log("Scrimmage rate limit; waiting " + wait + " ms");
        await sleep(wait);
        attempt--;
        continue;
      }
      throw error;
    }
  }
  throw new Error("Could not reserve a usable scrimmage seed for " + vs);
}

console.log("STAGE 2 — create/reuse isolated Battle.training test bot and run official upload smoke test.");
await createOrReuseTestBot();
const testUpload = await upload(TEST_BOT, preflightLabel, "Silpi V5-fc.2 preflight copy for isolated 400-tick smoke and unrated scrimmage; not enrolled on any ladder.");
assert(testUpload.active === true, "preflight version did not become active on the isolated test bot");
checkSmoke(testUpload.smoke, "preflight 400-tick smoke");
console.log("STAGE 2 PASSED — only the isolated, non-enrolled test bot was changed.");

console.log("STAGE 3 — real QuickJS unrated scrimmages against four house styles.");
const opponents = ["brawler","holder","random","hunter"];
const jobs = [];
let requestNumber = 0;
for (let i = 0; i < opponents.length; i++) {
  for (let j = 0; j < 2; j++) {
    if (requestNumber > 0) await sleep(13000);
    const seed = 2026121500 + i * 100 + j * 17;
    const queued = await submitScrimmage(opponents[i], seed, preflightLabel);
    assert(typeof queued.match_id === "string", "scrimmage API did not return match_id");
    jobs.push({opponent:opponents[i],matchId:queued.match_id,seed:queued.seed ?? seed,url:queued.url});
    console.log(JSON.stringify({stage:"scrimmage_queued",opponent:opponents[i],match_id:queued.match_id,seed:queued.seed ?? seed,url:queued.url}));
    requestNumber++;
  }
}
const completed = new Map();
for (let poll = 0; poll < 80 && completed.size < jobs.length; poll++) {
  const pending = jobs.filter(job => !completed.has(job.matchId));
  const results = await Promise.all(pending.map(async job => {
    const match = await request("/api/matches/" + encodeURIComponent(job.matchId));
    if (match.status === "failed") throw new Error("Scrimmage failed: " + job.matchId + " " + JSON.stringify(match));
    return {job,match};
  }));
  for (const item of results) {
    if (item.match.status === "done") completed.set(item.job.matchId, item);
  }
  if (completed.size < jobs.length) await sleep(3000);
}
assert(completed.size === jobs.length, "not all live scrimmages completed within the polling window");

const summary = Object.fromEntries(opponents.map(vs => [vs,{wins:0,losses:0,draws:0,games:0,refused:0,blocked:0,sandbox:null}]));
let runtimeFaults = [];
for (const {job,match} of completed.values()) {
  const games = Array.isArray(match.games) ? match.games : [];
  assert(games.length === 2, "expected a two-game swapped-side scrimmage for " + job.matchId);
  const row = summary[job.opponent];
  for (const game of games) {
    row.games++;
    if (game.winner === 0) row.wins++;
    else if (game.winner === 1) row.losses++;
    else row.draws++;
  }
  const mine = Array.isArray(match.stats) ? match.stats[0] : null;
  assert(mine && Number.isFinite(mine.refused), "scrimmage side-A refused-order metric missing for " + job.matchId);
  row.refused += mine.refused;
  row.blocked += Number(mine.blocked || 0);
  if (mine.sandbox) {
    row.sandbox = mine.sandbox;
    runtimeFaults.push(...findRuntimeFaults(mine.sandbox, "sandbox." + job.matchId));
  }
  console.log(JSON.stringify({stage:"scrimmage_result",opponent:job.opponent,match_id:job.matchId,games,stats:mine}));
}
let total = {wins:0,losses:0,draws:0,games:0,refused:0,blocked:0};
for (const [vs,row] of Object.entries(summary)) {
  Object.assign(total,{
    wins:total.wins+row.wins,
    losses:total.losses+row.losses,
    draws:total.draws+row.draws,
    games:total.games+row.games,
    refused:total.refused+row.refused,
    blocked:total.blocked+row.blocked
  });
  const scoreRate = (row.wins + 0.5 * row.draws) / row.games;
  console.log(JSON.stringify({opponent:vs,...row,scoreRate:Math.round(scoreRate*1000)/10}));
  assert(scoreRate >= 0.25, "live scrimmage floor not met against " + vs);
}
const overallRate = (total.wins + 0.5 * total.draws) / total.games;
console.log(JSON.stringify({stage:"scrimmage_total",...total,scoreRate:Math.round(overallRate*1000)/10,runtimeFaults}));
assert(overallRate >= 0.5, "live scrimmage score below 50%");
assert(total.refused === 0, "live scrimmage had refused orders");
assert(runtimeFaults.length === 0, "live scrimmage reported timeout/exception/interrupt counters");
console.log("STAGE 3 PASSED — QuickJS scrimmages completed without refused orders or reported runtime faults.");

console.log("STAGE 4 — conditional production deployment.");
const profile = await request("/api/bots/" + encodeURIComponent(PROD_BOT));
const versions = Array.isArray(profile.versions) ? profile.versions : [];
const active = versions.find(version => version.active === true);
assert(active && active.label === "v3", "production bot is not still on the verified v3 baseline; refusing to overwrite an unexpected active version");
const productionLabel = "v5-fc.2";
const deployed = await upload(PROD_BOT, productionLabel, "Silpi V5-fc.2 deployed after local Season 2/3 tests, official 400-tick smoke test, and unrated QuickJS scrimmages.");
assert(deployed.active === true, "production upload did not confirm active=true");
checkSmoke(deployed.smoke, "production 400-tick smoke");
if (Array.isArray(deployed.ladders)) {
  const failedLadders = deployed.ladders.filter(ladder => ladder.ok !== true);
  assert(failedLadders.length === 0, "one or more enrolled ladder smoke tests failed: " + JSON.stringify(failedLadders));
}
const after = await request("/api/bots/" + encodeURIComponent(PROD_BOT));
const afterVersions = Array.isArray(after.versions) ? after.versions : [];
const activeAfter = afterVersions.find(version => version.active === true);
assert(activeAfter && activeAfter.label === productionLabel, "public profile did not confirm the new active production version");
console.log(JSON.stringify({stage:"production_deployed",bot:PROD_BOT,previous:"v3",active:activeAfter.label,version_id:deployed.version_id,smoke:deployed.smoke,ladders:deployed.ladders || []}));
console.log("DEPLOYMENT PASSED — V5-fc.2 is active on the production bot.");
