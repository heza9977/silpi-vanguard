import fs from "node:fs";

const BASE = "https://api.battle.training";
const KEY = process.env.BATTLE_TRAINING_KEY;
const PROD_BOT = "silpi-vanguard";
const TEST_BOT = "silpi-v5fc2-preflight";
const TEST_VERSION = "preflight-49521851995-a1";
const PRODUCTION_BASELINE = "v4";
const PRODUCTION_LABEL = "v5-fc.2";
const source = fs.readFileSync(new URL("./controller_fc2.js", import.meta.url), "utf8");

if (!KEY) throw new Error("BATTLE_TRAINING_KEY is not configured.");

async function request(path, options = {}) {
  const headers = {
    Authorization: "Bearer " + KEY,
    ...(options.body ? {"Content-Type":"application/json"} : {}),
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
  const names = ["nature","city","bridge"];
  const maps = smoke.maps && typeof smoke.maps === "object" ? smoke.maps : {};
  const mapChecks = Object.fromEntries(names.map(name => {
    const map = maps[name];
    return [name, !!map && map.survived === true &&
      map.failures === 0 && map.timeouts === 0 && map.exceptions === 0 &&
      Number.isFinite(map.budgetMaxPerTick) && map.budgetMaxPerTick < 30];
  }));
  const costs = {scout:2,mbt:4,artillery:4,drone:2,missile:4,engineer:3,apc:3};
  const draft = Array.isArray(smoke.draft) ? smoke.draft : [];
  const draftCost = draft.reduce((sum,kind) => sum + (costs[kind] ?? 999), 0);
  const draftLegal = draft.length >= 3 && draft.length <= 5 &&
    draft.every(kind => Object.hasOwn(costs,kind)) && draftCost <= 12;
  const checks = {
    s3_match: smoke.stage === "match" && smoke.season === "s3" && smoke.rules_version === "s3.0.1",
    failures_zero: smoke.failures === 0,
    timeouts_zero: smoke.timeouts === 0,
    exceptions_zero: smoke.exceptions === 0,
    last_error_null: smoke.lastError === null,
    all_maps_survived: names.every(name => mapChecks[name]),
    legal_draft: draftLegal,
  };
  console.log(JSON.stringify({stage:label,checks,mapChecks,draft,draftCost,smoke}));
  assert(Object.values(checks).every(Boolean), label + ": smoke gate failed");
}
function findFaults(value, path = "sandbox", out = []) {
  if (!value || typeof value !== "object") return out;
  for (const [key, child] of Object.entries(value)) {
    const next = path + "." + key;
    if (/timeout|exception|interrupt|tick.?error|failure/i.test(key) &&
        typeof child === "number" && child > 0) out.push({field:next,value:child});
    if (child && typeof child === "object") findFaults(child,next,out);
  }
  return out;
}

console.log("VERIFY — official isolated smoke-test version.");
const testProfile = await request("/api/bots/" + encodeURIComponent(TEST_BOT));
const testActive = (testProfile.versions || []).find(v => v.active === true);
assert(testActive && testActive.label === TEST_VERSION, "isolated test bot does not have the previously smoke-tested candidate active");
assert(testActive.smoke_ok === true, "isolated test version smoke_ok is not true");
checkSmoke(testActive.smoke, "isolated preflight");

console.log("VERIFY — all 8 completed QuickJS scrimmages from the prior passing run.");
const matches = [
  {id:"scr_b29a06cfa7d2",opponent:"brawler"},
  {id:"scr_36d329384721",opponent:"brawler"},
  {id:"scr_8f6787ff07c9",opponent:"holder"},
  {id:"scr_9deb1d9c2ad2",opponent:"holder"},
  {id:"scr_6d945632338b",opponent:"random"},
  {id:"scr_4226dec398ab",opponent:"random"},
  {id:"scr_19a444385faa",opponent:"hunter"},
  {id:"scr_4d5a4ad064ef",opponent:"hunter"},
];
const totals = Object.fromEntries(["brawler","holder","random","hunter"].map(name => [name,{
  wins:0,losses:0,draws:0,games:0,fires:0,hits:0,damageDealt:0,damageTaken:0,
  unitsLost:0,refused:0,blocked:0,ticks:0,sandboxMaxTick:0
}]));
let runtimeFaults = [];
for (const item of matches) {
  const match = await request("/api/matches/" + encodeURIComponent(item.id));
  assert(match.status === "done", item.id + " is not complete");
  assert(match.a?.bot === TEST_BOT && match.a?.version === TEST_VERSION, item.id + " was not played by the validated test version");
  assert(match.b?.house === true, item.id + " opponent is not a house bot");
  assert(Array.isArray(match.games) && match.games.length === 2, item.id + " is not a two-game swapped-side set");
  assert(Array.isArray(match.stats) && match.stats[0], item.id + " has no side-A stats");
  const row = totals[item.opponent];
  for (const game of match.games) {
    row.games++;
    if (game.winner === 0) row.wins++;
    else if (game.winner === 1) row.losses++;
    else row.draws++;
  }
  const stats = match.stats[0];
  for (const field of ["fires","hits","damageDealt","damageTaken","unitsLost","refused","blocked"]) {
    row[field] += Number(stats[field] || 0);
  }
  const sandbox = stats.sandbox || {};
  row.ticks += Number(sandbox.ticks || 0);
  row.sandboxMaxTick = Math.max(row.sandboxMaxTick,Number(sandbox.budgetUsed?.tickMax ?? Infinity));
  runtimeFaults.push(...findFaults(sandbox,"sandbox." + item.id));
  assert(Number(stats.refused) === 0, item.id + " has refused orders");
  assert(Number(sandbox.failures || 0) === 0 &&
    Number(sandbox.timeouts || 0) === 0 &&
    Number(sandbox.exceptions || 0) === 0 &&
    sandbox.dead !== true, item.id + " has a QuickJS runtime fault");
  assert(Number.isFinite(sandbox.budgetUsed?.tickMax) &&
    sandbox.budgetUsed.tickMax < sandbox.budgetUsed.tickLimit, item.id + " exceeded the QuickJS tick budget");
  console.log(JSON.stringify({stage:"verified_scrimmage",opponent:item.opponent,id:item.id,games:match.games,stats}));
}
let all = {wins:0,losses:0,draws:0,games:0,fires:0,hits:0,damageDealt:0,damageTaken:0,unitsLost:0,refused:0,blocked:0,ticks:0};
for (const [opponent,row] of Object.entries(totals)) {
  const scoreRate = (row.wins + 0.5 * row.draws) / row.games;
  const blockedShare = row.ticks ? row.blocked / row.ticks : Infinity;
  console.log(JSON.stringify({opponent,...row,scoreRate,blockedShare}));
  assert(row.games === 4, opponent + " does not have four verified games");
  assert(scoreRate >= 0.25, "score floor not met against " + opponent);
  assert(row.fires > 0 && row.hits > 0 && row.damageDealt > 0, "no confirmed combat engagement against " + opponent);
  assert(row.refused === 0, "refused orders against " + opponent);
  assert(blockedShare < 0.20, "blocked movement share exceeds 20% against " + opponent);
  Object.keys(all).forEach(key => all[key] += row[key]);
}
const overall = (all.wins + 0.5 * all.draws) / all.games;
console.log(JSON.stringify({stage:"verified_scrimmage_total",...all,scoreRate:overall,runtimeFaults}));
assert(all.games === 16 && overall >= 0.5, "overall scrimmage floor not met");
assert(all.fires > 0 && all.hits > 0 && all.damageDealt > 0, "combat engagement not verified");
assert(all.refused === 0 && runtimeFaults.length === 0, "runtime/refusal checks failed");

console.log("VERIFY — current production active version.");
const before = await request("/api/bots/" + encodeURIComponent(PROD_BOT));
const activeBefore = (before.versions || []).find(v => v.active === true);
assert(activeBefore, "production profile has no active version");
let uploadResult = null;
if (activeBefore.label === PRODUCTION_LABEL) {
  assert(activeBefore.smoke_ok === true, "V5-fc.2 is active but its production smoke status is not healthy");
  checkSmoke(activeBefore.smoke,"production-active-version");
  console.log(JSON.stringify({stage:"production_upload_already_active",bot:PROD_BOT,active:activeBefore.label}));
} else {
  assert(activeBefore.label === PRODUCTION_BASELINE,
    "production active version is neither the expected V4 baseline nor V5-fc.2; refusing deployment");
  assert(activeBefore.smoke_ok === true, "production baseline smoke status is not healthy");
  console.log(JSON.stringify({stage:"production_baseline_verified",bot:PROD_BOT,active:activeBefore.label}));
  console.log("DEPLOY — upload V5-fc.2 to production after re-verifying the exact previous gates.");
  uploadResult = await request("/api/bots/" + encodeURIComponent(PROD_BOT) + "/versions", {
    method:"POST",
    body:JSON.stringify({
      label:PRODUCTION_LABEL,
      source,
      notes:"V5-fc.2: 400 local games passed (S2 + S3 Nature/City/Bridge); official S3 smoke passed; 16 unrated QuickJS scrimmage games 14-2 (87.5%) vs brawler/holder/random/hunter, with 224 fires, 269 hits, 5520 damage, zero refused orders, zero QuickJS faults."
    })
  });
  assert(uploadResult.active === true, "production upload did not confirm active=true");
  checkSmoke(uploadResult.smoke,"production-upload");
  if (Array.isArray(uploadResult.ladders)) {
    assert(uploadResult.ladders.every(ladder => ladder.ok === true),
      "one or more enrolled ladder smoke tests failed: " + JSON.stringify(uploadResult.ladders));
  }
}
const after = await request("/api/bots/" + encodeURIComponent(PROD_BOT));
const activeAfter = (after.versions || []).find(v => v.active === true);
assert(activeAfter && activeAfter.label === PRODUCTION_LABEL,
  "production profile does not confirm V5-fc.2 as the active version");
assert(activeAfter.smoke_ok === true, "active V5-fc.2 does not have smoke_ok=true");
checkSmoke(activeAfter.smoke,"production-profile-active-version");
console.log(JSON.stringify({
  stage:"production_deployed_and_verified",
  bot:PROD_BOT,
  previous:PRODUCTION_BASELINE,
  active:activeAfter.label,
  version_id:activeAfter.id,
  upload_confirmed:!!uploadResult,
  smoke_ok:activeAfter.smoke_ok,
  armor_theater_version_field:after.theaters?.armor?.version ?? null,
  armor_rank:after.theaters?.armor?.rank ?? null,
  armor_rating:after.theaters?.armor?.rating ?? null,
}));
console.log("DEPLOYMENT PASSED — V5-fc.2 is confirmed active on production.");
