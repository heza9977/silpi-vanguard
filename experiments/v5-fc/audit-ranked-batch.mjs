import fs from "node:fs";
import crypto from "node:crypto";

const API = "https://api.battle.training";
const KEY = process.env.BATTLE_TRAINING_KEY;
const BOT = "silpi-vanguard";
const DEPLOYED_AT = "2026-12-15T10:54:06Z";
const IDS = ["m_ff9cd0f4f018","m_99d97e2e2a42","m_4fa064eba1e0","m_d468bbf873fd","m_90e5d9b5e1fd","m_bd11ec8f3519","m_280fa1165ee1","m_2bf35767cfa8","m_f25e760a6eb8","m_2b3224529d19","m_3dfc6330eadf","m_0f98d4126d0d","m_7a1c853ab56e","m_347389f602d4","m_35c7b29e86fd","m_28aadebc2b0b","m_ad68d3fb602d","m_39ff189fde52","m_51b227ca4848","m_c3392195e390"];
if (!KEY) throw new Error("BATTLE_TRAINING_KEY is not configured.");

async function get(url) {
  const response = await fetch(url, {headers:{Authorization:"Bearer "+KEY}});
  const text = await response.text();
  if (!response.ok) throw new Error("HTTP "+response.status+" "+url+" :: "+text.slice(0,500));
  return {text,contentType:response.headers.get("content-type")||""};
}
function safeParse(line) { try { return JSON.parse(line); } catch { return null; } }
function findHash(value, path="root", out=[]) {
  if (!value || typeof value!=="object") return out;
  for (const [k,v] of Object.entries(value)) {
    if (typeof v==="string" && /(?:replay|content|file)?_?(?:sha256|hash)$/i.test(k) && /^[a-f0-9]{64}$/i.test(v)) out.push({path:path+"."+k,value:v});
    else if (v && typeof v==="object") findHash(v,path+"."+k,out);
  }
  return out;
}
function getTick(e) {
  for (const k of ["tick","t","frame","step"]) if (Number.isFinite(e?.[k])) return e[k];
  return null;
}
const report = {
  created_at:new Date().toISOString(),
  scope:"read-only replay audit of 20 public completed sets; no queueing, no production writes",
  bot:BOT, deployed_at:DEPLOYED_AT,
  matches:[], errors:[]
};

for (const id of IDS) {
  try {
    const detailResp = await get(API+"/api/matches/"+encodeURIComponent(id));
    const match = safeParse(detailResp.text);
    if (!match || typeof match!=="object") throw new Error("match detail is not JSON");
    const sideIndex = match.a?.bot===BOT ? 0 : match.b?.bot===BOT ? 1 : -1;
    const own = sideIndex===0 ? match.a : sideIndex===1 ? match.b : null;
    const enemy = sideIndex===0 ? match.b : sideIndex===1 ? match.a : null;
    const matchTime = match.created_at ? new Date(match.created_at).toISOString() : null;
    const beforeDeployment = !!matchTime && Date.parse(matchTime) < Date.parse(DEPLOYED_AT);
    const games=[];
    for (const game of (Array.isArray(match.games)?match.games:[])) {
      const replayUrl = game.replay_url || (API+"/api/replays/"+encodeURIComponent(id)+".jsonl?game="+encodeURIComponent(game.g ?? game.game ?? 1));
      const replayResp = await get(replayUrl);
      const raw = replayResp.text;
      const lines = raw.split(/\r?\n/).filter(x=>x.trim().length>0);
      const events = lines.map(safeParse);
      const invalid = events.filter(x=>x===null).length;
      const valid = events.filter(x=>x!==null);
      const ticks = valid.map(getTick).filter(Number.isFinite);
      const typeCounts={};
      const keyCounts={};
      for (const e of valid) {
        const type = String(e.type ?? e.event ?? e.kind ?? e.action ?? e.op ?? "unknown");
        typeCounts[type]=(typeCounts[type]||0)+1;
        for (const k of Object.keys(e)) keyCounts[k]=(keyCounts[k]||0)+1;
      }
      const header = valid.find(x => x.type === "header") || null;
      const ownReplaySide = Array.isArray(header?.bots) ? header.bots.findIndex(bot => bot?.name === BOT) : -1;
      const actionSummary = {
        replay_side: ownReplaySide < 0 ? "UNKNOWN" : ownReplaySide === 0 ? "A" : "B",
        ticks_with_orders:0, order_count:0, fire_orders:0, target_orders:0, aim_at_orders:0,
        moving_orders:0, stationary_orders:0, steering_orders:0,
        stationary_without_fire_or_target:0, first_fire_tick:null, last_fire_tick:null,
        per_unit:{}
      };
      for (const event of valid) {
        if (event.type !== "tick" || ownReplaySide < 0 || !Array.isArray(event.o)) continue;
        const ownOrders = Array.isArray(event.o[ownReplaySide]) ? event.o[ownReplaySide] : [];
        if (ownOrders.length) actionSummary.ticks_with_orders++;
        for (const order of ownOrders) {
          const unit = String(order.id ?? "unknown");
          const unitStats = actionSummary.per_unit[unit] ??= {orders:0,fire:0,target:0,aimAt:0,moving:0,stationary:0,steering:0};
          actionSummary.order_count++; unitStats.orders++;
          const hasFire = Object.hasOwn(order,"fire");
          const hasTarget = Object.hasOwn(order,"target");
          const hasAim = Object.hasOwn(order,"aimAt");
          if (hasFire) {
            actionSummary.fire_orders++; unitStats.fire++;
            if (actionSummary.first_fire_tick===null) actionSummary.first_fire_tick=event.t;
            actionSummary.last_fire_tick=event.t;
          }
          if (hasTarget) { actionSummary.target_orders++; unitStats.target++; }
          if (hasAim) { actionSummary.aim_at_orders++; unitStats.aimAt++; }
          if (Number(order.throttle||0)!==0) { actionSummary.moving_orders++; unitStats.moving++; }
          else if (Object.hasOwn(order,"throttle")) { actionSummary.stationary_orders++; unitStats.stationary++; }
          if (Number(order.steer||0)!==0) { actionSummary.steering_orders++; unitStats.steering++; }
          if (Object.hasOwn(order,"throttle") && Number(order.throttle||0)===0 && !hasFire && !hasTarget) actionSummary.stationary_without_fire_or_target++;
        }
      }
      const expectedHashes = findHash({match,game});
      const actualHash = crypto.createHash("sha256").update(raw).digest("hex");
      games.push({
        game:game.g ?? game.game ?? games.length+1,
        swap:game.swap ?? game.side_swap ?? null,
        winner:game.winner ?? null,
        reason:game.reason ?? null,
        ticks:game.ticks ?? null,
        score:game.score ?? null,
        replay_url:replayUrl,
        replay_sha256:actualHash,
        expected_hashes:expectedHashes,
        replay_lines:lines.length,
        valid_json_lines:valid.length,
        invalid_json_lines:invalid,
        tick_min:ticks.length?ticks.reduce((a,b)=>Math.min(a,b),Infinity):null,
        tick_max:ticks.length?ticks.reduce((a,b)=>Math.max(a,b),-Infinity):null,
        rules_version:header?.rulesVersion ?? null,
        rules_hash:header?.rulesHash ?? null,
        seed:header?.seed ?? null,
        map_hash:header?.mapHash ?? null,
        drafts:header?.drafts ?? null,
        bots:header?.bots ?? null,
        action_summary:actionSummary,
        event_types:Object.entries(typeCounts).sort((a,b)=>b[1]-a[1]).slice(0,30),
        common_event_keys:Object.entries(keyCounts).sort((a,b)=>b[1]-a[1]).slice(0,40),
        structurally_valid:lines.length>0 && invalid===0
      });
    }
    const stats = Array.isArray(match.stats) ? (match.stats[sideIndex] ?? null) : (match.stats ?? null);
    const result={
      id,status:match.status,created_at:matchTime,finished_at:match.finished_at?new Date(match.finished_at).toISOString():null,
      controller_side:sideIndex===0?"A":sideIndex===1?"B":"UNKNOWN",
      controller_version:own?.version ?? own?.label ?? null,
      opponent:enemy?.handle ?? enemy?.bot ?? null,
      opponent_bot:enemy?.bot ?? null,
      opponent_version:enemy?.version ?? enemy?.label ?? null,
      silpi_draft:own?.draft ?? own?.roster ?? null,
      opponent_draft:enemy?.draft ?? enemy?.roster ?? null,
      rules_version:match.rules_version ?? match.rules?.version ?? null,
      map:match.map ?? match.map_name ?? null,
      set_winner:match.winner ?? null, set_reason:match.reason ?? null,
      games,side_stats:stats,
      pre_v5_fc2_deployment:beforeDeployment,
      attribution_note:beforeDeployment?"Timestamp precedes V5-fc.2 activation; verify exact per-match controller version before assigning to V4.":"Timestamp is at/after V5-fc.2 activation; confirm exact version field before assigning to V5-fc.2.",
      replay_structural_integrity:games.length>0 && games.every(g=>g.structurally_valid)
    };
    report.matches.push(result);
    console.log("MATCH_AUDIT "+JSON.stringify(result));
  } catch (error) {
    const failure={id,error:String(error)};
    report.errors.push(failure);
    console.log("MATCH_AUDIT_ERROR "+JSON.stringify(failure));
  }
}
report.summary={
  requested:IDS.length, fetched:report.matches.length, errors:report.errors.length,
  pre_deployment:report.matches.filter(m=>m.pre_v5_fc2_deployment).length,
  post_deployment:report.matches.filter(m=>!m.pre_v5_fc2_deployment).length,
  all_replays_structurally_valid:report.matches.every(m=>m.replay_structural_integrity),
  expected_hashes_found:report.matches.reduce((n,m)=>n+m.games.filter(g=>g.expected_hashes.length>0).length,0)
};
fs.writeFileSync("ranked-batch-audit.json",JSON.stringify(report,null,2));
console.log("AUDIT_SUMMARY "+JSON.stringify(report.summary));
if (report.errors.length || !report.summary.all_replays_structurally_valid) process.exitCode=1;
