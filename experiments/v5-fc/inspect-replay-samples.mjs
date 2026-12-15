import fs from "node:fs";
import crypto from "node:crypto";
const API="https://api.battle.training",KEY=process.env.BATTLE_TRAINING_KEY,BOT="silpi-vanguard";
const IDS=["m_ff9cd0f4f018","m_35c7b29e86fd","m_2b3224529d19","m_51b227ca4848","m_99d97e2e2a42"];
if(!KEY)throw new Error("BATTLE_TRAINING_KEY is not configured.");
async function get(url){const r=await fetch(url,{headers:{Authorization:"Bearer "+KEY}});const text=await r.text();if(!r.ok)throw new Error("HTTP "+r.status+" "+url+" "+text.slice(0,300));return text;}
function parse(s){try{return JSON.parse(s)}catch{return null}}
function clip(v,max=1400){const s=JSON.stringify(v);return s.length>max?s.slice(0,max)+"...[truncated]":v;}
const out={created_at:new Date().toISOString(),purpose:"Read-only sample of encoded replay tick fields; no production writes.",matches:[]};
for(const id of IDS){
 const m=parse(await get(API+"/api/matches/"+id));
 if(!m)throw new Error("Invalid match JSON "+id);
 const side=m.a?.bot===BOT?0:m.b?.bot===BOT?1:-1;
 const own=side===0?m.a:side===1?m.b:null,enemy=side===0?m.b:side===1?m.a:null;
 const item={id,controller_version:own?.version??null,opponent:enemy?.handle??enemy?.bot??null,opponent_version:enemy?.version??null,side:side===0?"A":side===1?"B":"UNKNOWN",games:[]};
 for(const g of m.games||[]){
  const url=g.replay_url||API+"/api/replays/"+id+".jsonl?game="+(g.g??1);
  const raw=await get(url),lines=raw.split(/\r?\n/).filter(x=>x.trim());
  const ev=lines.map(parse).filter(Boolean),header=ev.find(x=>x.type==="header")||null,ticks=ev.filter(x=>x.type==="tick");
  const samples=[];
  const indices=[0,1,2,Math.floor(ticks.length/4),Math.floor(ticks.length/2),Math.floor(ticks.length*3/4),ticks.length-3,ticks.length-2,ticks.length-1].filter((n,i,a)=>n>=0&&n<ticks.length&&a.indexOf(n)===i);
  for(const idx of indices){const t=ticks[idx];samples.push({index:idx,tick:t.t,keys:Object.keys(t),o_type:Array.isArray(t.o)?"array":typeof t.o,h_type:Array.isArray(t.h)?"array":typeof t.h,o_keys:t.o&&typeof t.o==="object"&&!Array.isArray(t.o)?Object.keys(t.o):null,h_keys:t.h&&typeof t.h==="object"&&!Array.isArray(t.h)?Object.keys(t.h):null,o:clip(t.o),h:clip(t.h)});}
  item.games.push({game:g.g??g.game??item.games.length+1,winner:g.winner,reason:g.reason,ticks:g.ticks,score:g.score,sha256:crypto.createHash("sha256").update(raw).digest("hex"),header:clip(header,3000),tick_count:ticks.length,samples});
 }
 item.stats=Array.isArray(m.stats)?m.stats[side]??null:m.stats??null;
 out.matches.push(item);
 console.log("REPLAY_SAMPLE "+JSON.stringify(item));
}
fs.writeFileSync("replay-samples.json",JSON.stringify(out,null,2));
console.log("REPLAY_SAMPLE_SUMMARY "+JSON.stringify({matches:out.matches.length,games:out.matches.reduce((n,m)=>n+m.games.length,0),versions:Object.fromEntries([...new Set(out.matches.map(m=>m.controller_version))].map(v=>[v,out.matches.filter(m=>m.controller_version===v).length]))}));

// Audit-only revision to ensure the newly added workflow is triggered after creation.
