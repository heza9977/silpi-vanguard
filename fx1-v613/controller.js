// FX1 V6.13 — Unified Command + Objective Capture Doctrine
// Fresh strategy implementation. V6.10 is retained separately as the immutable comparator.
// Doctrine: one strategic phase, one role plan per unit, one arbitration pass, one final order.
// Roster is invariant: 2 Drone + 2 Missile.

const FP = 65536, FULL = 4096, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angle = (a, b) => Math.round(Math.atan2(b.y - a.y, b.x - a.x) / TAU * FULL) & (FULL - 1);
const angleDelta = (a, b) => { let d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; };
const point = (x, y) => ({ x, y });
const unitPoint = u => point(u.x, u.y);

let ctx = null;
let memory = null;
let currentObjectives = [];

function reset(h) {
  const map = h.map, rules = h.rules, side = h.side;
  const w = map.width, hgt = map.height;
  const pass = new Uint8Array(w * hgt);
  for (let i = 0; i < pass.length; i++) pass[i] = (rules.terrainSpeed[map.terrain[i]] ?? 0) > 0 ? 1 : 0;
  const tile = (x, y) => ({ x: x * FP + FP / 2, y: y * FP + FP / 2 });
  const sp = map.spawns[side], ep = map.spawns[1 - side];
  const spawn = tile(sp[0], sp[1]), enemySpawn = tile(ep[0], ep[1]);
  const center = tile(w >> 1, hgt >> 1);
  const objectives = (h.objectives || []).map((o, i) => ({ ...o, index: i }));
  ctx = { rules, map, side, w, h: hgt, pass, spawn, enemySpawn, center, objectives, fields: new Map() };
  memory = {
    tracks: new Map(), hp: new Map(), hitAt: new Map(), hitStreak: new Map(),
    blocked: new Map(), focusId: 0, lastSpotter: -999, peakEnemies: 0
  };
  for (const ob of objectives) ctx.fields.set(ob.index, buildField(Math.floor(ob.x / FP), Math.floor(ob.y / FP)));
  ctx.fields.set(-1, buildField(sp[0], sp[1]));
  ctx.fields.set(-2, buildField(w >> 1, hgt >> 1));
}

function passable(x, y) {
  return x >= 0 && y >= 0 && x < ctx.w && y < ctx.h && ctx.pass[y * ctx.w + x] === 1;
}
function nearestPassable(x, y) {
  x = clamp(x, 0, ctx.w - 1); y = clamp(y, 0, ctx.h - 1);
  if (passable(x, y)) return [x, y];
  for (let r = 1; r <= 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
    if (passable(x + dx, y + dy)) return [x + dx, y + dy];
  }
  return null;
}
function buildField(gx, gy) {
  const out = new Uint16Array(ctx.w * ctx.h); out.fill(65535);
  const start = nearestPassable(gx, gy); if (!start) return out;
  const q = new Int32Array(out.length); let head = 0, tail = 0;
  const idx = start[1] * ctx.w + start[0]; out[idx] = 0; q[tail++] = idx;
  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  while (head < tail) {
    const n = q[head++], x = n % ctx.w, y = (n - x) / ctx.w, nd = out[n] + 1;
    for (const [dx,dy] of dirs) {
      const nx=x+dx, ny=y+dy; if (!passable(nx,ny)) continue;
      const ni=ny*ctx.w+nx; if (out[ni] <= nd) continue;
      out[ni]=nd; q[tail++]=ni;
    }
  }
  return out;
}
function fieldWaypoint(u, goal, field) {
  if (!field) return goal;
  const x=clamp(Math.floor(u.x/FP),0,ctx.w-1), y=clamp(Math.floor(u.y/FP),0,ctx.h-1);
  const here=field[y*ctx.w+x]; if (here===65535 || here<=1) return goal;
  let best=null, score=here*100;
  const dirs=[[1,0,100],[-1,0,100],[0,1,100],[0,-1,100],[1,1,141],[1,-1,141],[-1,1,141],[-1,-1,141]];
  for (const [dx,dy,cost] of dirs) {
    const nx=x+dx,ny=y+dy; if (!passable(nx,ny)) continue;
    if (dx && dy && (!passable(x+dx,y)||!passable(x,y+dy))) continue;
    const d=field[ny*ctx.w+nx]; if (d===65535) continue;
    const terrain=ctx.map.terrain[ny*ctx.w+nx];
    const coverBias=terrain===5?-12:terrain===1?12:terrain===3?8:0;
    const s=d*100+cost*0.2+coverBias;
    if (s<score) { score=s; best={x:nx*FP+FP/2,y:ny*FP+FP/2}; }
  }
  return best || goal;
}
function updateIntel(o) {
  const seen=new Set();
  for (const c of o.contacts || []) {
    seen.add(c.id);
    if (c.kind==="drone" || c.kind==="scout") memory.lastSpotter=o.tick;
    const prev=memory.tracks.get(c.id);
    const rad=(c.heading/FULL)*TAU, maxHp=ctx.rules.units[c.kind]?.maxHp ?? 100;
    const hp=Math.max(1,Math.round(c.hpFrac/FP*maxHp));
    const vx=Math.cos(rad)*c.speed, vy=Math.sin(rad)*c.speed;
    if (prev) {
      const dt=Math.max(1,o.tick-prev.tick);
      prev.vx=dt<=4?(c.x-prev.x)/dt:vx; prev.vy=dt<=4?(c.y-prev.y)/dt:vy;
      Object.assign(prev,{x:c.x,y:c.y,heading:c.heading,speed:c.speed,hp,hpFrac:c.hpFrac,tick:o.tick,live:true,kind:c.kind});
    } else memory.tracks.set(c.id,{id:c.id,kind:c.kind,x:c.x,y:c.y,vx,vy,heading:c.heading,speed:c.speed,hp,hpFrac:c.hpFrac,tick:o.tick,live:true});
  }
  for (const [id,t] of memory.tracks) {
    if (!seen.has(id)) { t.live=false; if (o.tick-t.tick>420) memory.tracks.delete(id); }
  }
  return o.contacts || [];
}
function objectiveRisk(ob, o) {
  for (const t of memory.tracks.values()) {
    const age=o.tick-t.tick;
    if (age<=130 && t.kind!=="drone" && Math.hypot(ob.x-t.x,ob.y-t.y)<FP*15) return 1;
  }
  return 0;
}
function chooseObjective(u, o, reserved) {
  let best=null, bestScore=-Infinity;
  for (const ob of currentObjectives) {
    if (reserved.has(ob.index)) continue;
    const centre=Math.hypot(ob.x-ctx.center.x,ob.y-ctx.center.y)<FP*4;
    if (centre && o.tick+40<(ctx.rules.objectives?.centreOpensAt??0)) continue;
    const risk=objectiveRisk(ob,o);
    const d=dist(u,ob)/FP;
    const ownership=ob.owner===ctx.side ? (ob.state==="held"?1.15:1.35) : ob.owner===1-ctx.side ? 1.8 : 1.6;
    const score=(ob.weight||1)*ownership*30/(4+d)-risk*1.0;
    if (score>bestScore) { bestScore=score; best=ob; }
  }
  if (best) reserved.add(best.index);
  return best;
}
function nearestTrack(u, filter=()=>true, maxAge=180) {
  let best=null, bestD=Infinity;
  for (const t of memory.tracks.values()) {
    if (!filter(t) || (!t.live && ctx.tick-t.tick>maxAge)) continue;
    const d=dist(u,t); if (d<bestD) {best=t;bestD=d;}
  }
  return best;
}
function inSmoke(p, smokes=[]) { return smokes.some(s=>Math.hypot(p.x-s.x,p.y-s.y)<=s.radius); }
function estimateThreat(u, o) {
  let best=null, bestD=Infinity;
  for (const t of memory.tracks.values()) {
    if (t.kind==="drone" || (!t.live && o.tick-t.tick>150)) continue;
    const d=dist(u,t);
    const spec=ctx.rules.units[t.kind];
    const aa=!!spec?.gun?.antiAir || t.kind==="missile";
    const radius=(t.kind==="missile"?30:t.kind==="scout"?21:t.kind==="apc"?17:16)*FP;
    const danger=aa?radius:FP*12;
    if (d<danger && d<bestD) {best=t;bestD=d;}
  }
  return best ? {track:best,distance:bestD} : null;
}
function predict(t, ticks=8) { return {x:t.x+(t.vx||0)*ticks,y:t.y+(t.vy||0)*ticks}; }

function selectPhase(o, units, contacts) {
  const missiles=units.filter(u=>u.kind==="missile"), drones=units.filter(u=>u.kind==="drone");
  const enemies=[...memory.tracks.values()].filter(t=>t.kind!=="drone" && (t.live || o.tick-t.tick<150));
  const enemySpotter=memory.lastSpotter>=0 && o.tick-memory.lastSpotter<550;
  const behind=o.score[1-ctx.side]>o.score[ctx.side]+45;
  const killAdv=memory.peakEnemies>=2 && enemies.length<memory.peakEnemies;
  const blindEnd=o.tick>2100 && !enemySpotter && enemies.length<=1 && missiles.length===2 && behind;
  if (missiles.length===0) return "DRONE_ENDGAME";
  if (drones.length===0) return "MISSILE_ENDGAME";
  if (blindEnd) return "BLIND_ENDGAME";
  if (o.tick<220) return "RECON_OPEN";
  if (enemies.length===0 && o.tick>600) return "OBJECTIVE_CONTROL";
  if (killAdv && o.tick>500) return "ADVANTAGE_CONTROL";
  return "CONTACT_CONTROL";
}
function rankTarget(m, contacts, assigned, o, droneAlive) {
  const spec=ctx.rules.units.missile?.gun;
  if (!spec || m.ammo<=0) return null;
  let best=null,bestScore=-Infinity;
  for (const c of contacts) {
    const d=dist(m,c); if (d<spec.minRange || d>spec.maxRange) continue;
    const tr=memory.tracks.get(c.id), hp=tr?.hp ?? 75;
    const reserved=assigned.get(c.id)||0;
    const shotDamage=spec.damage||30;
    // Share a target only when a coordinated two-carrier volley can finish it.
    if (reserved>=hp || (reserved>0 && reserved+shotDamage<hp)) continue;
    const smoke=inSmoke(c,o.smokes);
    let score=0;
    score += c.kind==="missile"?420:c.kind==="artillery"?360:c.kind==="scout"?340:c.kind==="drone"?320:c.kind==="apc"?240:180;
    if (ctx.rules.units[c.kind]?.gun?.antiAir && droneAlive) score+=210;
    if (m.lockTarget===c.id) score+=260+m.lockTicks*5;
    if (hp<=65) score+=100;
    if (smoke) score-=220;
    score-=reserved*3;
    score-=d/(FP*2);
    if (score>bestScore) {bestScore=score;best=c;}
  }
  return best;
}
function chooseTargets(missiles, contacts, o, droneAlive) {
  const assigned=new Map(), targets=new Map();
  const ordered=missiles.slice().sort((a,b)=>b.lockTicks-a.lockTicks);
  for (const m of ordered) {
    const t=rankTarget(m,contacts,assigned,o,droneAlive);
    if (t) {
      targets.set(m.id,t);
      const tr=memory.tracks.get(t.id);
      const hp=tr?.hp??75, dmg=ctx.rules.units.missile.gun.damage||30;
      assigned.set(t.id,(assigned.get(t.id)||0)+Math.max(1,dmg));
      if (hp<=dmg) assigned.set(t.id,Math.max(assigned.get(t.id),hp));
    }
  }
  return targets;
}
function aimOrder(m,t,o) {
  if (!t || m.ammo<=0) return {};
  const spec=ctx.rules.units.missile.gun, d=dist(m,t);
  const predicted=predict(memory.tracks.get(t.id)||t,8);
  // Simulator command schema requires integer fixed-point coordinates; never emit float aimAt.
  const order={target:t.id,aimAt:[Math.round(predicted.x),Math.round(predicted.y)]};
  const tr=memory.tracks.get(t.id), hp=tr?.hp??75;
  const damage=spec.damage||30;
  if (m.lockTarget===t.id && m.lockTicks>=spec.lockTicks && m.reload===0 &&
      d>=spec.minRange+FP*1.3 && d<=spec.maxRange-FP*1.3 &&
      !inSmoke(t,o.smokes) && hp>0) {
    order.fire=true;
  }
  return order;
}
let missilesForShot=[];
function moveOrder(u, goal, field, allowReverse=false, slow=1) {
  if (!goal || !ctx.rules) return {};
  const spec=ctx.rules.units[u.kind], air=!!spec.air;
  const wp=air?goal:fieldWaypoint(u,goal,field);
  let tx=wp.x,ty=wp.y, repX=0,repY=0;
  for (const other of currentUnits) {
    if (other.id===u.id || !!ctx.rules.units[other.kind]?.air!==air) continue;
    const d=dist(u,other), min=(air?FP*10:FP*3);
    if (d>1 && d<min) {
      const push=(min-d)/min*(air?FP*4:FP*2);
      repX+=(u.x-other.x)/d*push; repY+=(u.y-other.y)/d*push;
    }
  }
  tx+=repX; ty+=repY;
  const desired=angle(u,{x:tx,y:ty}), diff=angleDelta(u.heading,desired), turn=Math.max(1,spec.turnRate);
  if (allowReverse && Math.abs(diff)>1365) {
    const rev=angleDelta(u.heading,(desired+FULL/2)&(FULL-1));
    return {steer:clamp(Math.round(rev/turn*FP),-FP,FP),throttle:Math.abs(rev)>680?-Math.round(FP*.4):-FP};
  }
  let throttle=Math.abs(diff)>768?FP*.25:Math.abs(diff)>384?FP*.65:FP;
  return {steer:clamp(Math.round(diff/turn*FP),-FP,FP),throttle:Math.round(throttle*slow)};
}
let currentUnits=[];
function safeDroneGoal(u, idx, o, phase, missileCenter, reserved) {
  const danger=estimateThreat(u,o);
  const hitAge=o.tick-(memory.hitAt.get(u.id)??-999);
  const streak=memory.hitStreak.get(u.id)||0;
  const leash=(hitAge<100?4:0)+(hitAge<260&&streak>=2?3:0);
  if (danger) {
    const t=danger.track;
    const isMissile=t.kind==="missile";
    const orbit=(isMissile?29: t.kind==="apc"?18:22)+leash;
    const away=angle(t,u), side=idx===0?-420:420;
    const a=(away+side)&(FULL-1), rad=a/FULL*TAU;
    return {goal:{x:clamp(t.x+Math.cos(rad)*FP*orbit,FP*4,(ctx.w-4)*FP),y:clamp(t.y+Math.sin(rad)*FP*orbit,FP*4,(ctx.h-4)*FP)},field:null,slow:.8,reverse:false};
  }
  const obs=currentObjectives.slice().sort((a,b)=>{
    const sa=(b.weight||1)*1.5/(4+dist(u,b)/FP) + (b.owner===1-ctx.side?0.35:0);
    const sb=(a.weight||1)*1.5/(4+dist(u,a)/FP) + (a.owner===1-ctx.side?0.35:0);
    return sa-sb;
  });
  const candidates=obs.filter(x=>!reserved.has(x.index));
  const target=candidates[0]||obs[0];
  if (target) reserved.add(target.index);
  if (target) {
    // Capture, do not orbit: a unit must enter the objective radius to score.
    const captureRadius=Math.max(FP*0.35,(target.radius||FP*4)*0.28);
    const ang=angle(ctx.spawn,target)+(idx===0?-420:420),rad=ang/FULL*TAU;
    const offset=Math.min(captureRadius,(target.radius||FP*4)*0.28);
    const goal={x:clamp(target.x+Math.cos(rad)*offset,FP*3,(ctx.w-3)*FP),y:clamp(target.y+Math.sin(rad)*offset,FP*3,(ctx.h-3)*FP)};
    const inside=dist(u,target)<(target.radius||FP*4)*0.55;
    return {goal:inside?null:goal,field:ctx.fields.get(target.index),slow:inside?0:.82,reverse:false};
  }
  return {goal:missileCenter||ctx.center,field:ctx.fields.get(-2),slow:.7,reverse:false};
}
function missileGoal(u, idx, target, o, phase, reserved) {
  const spawn=ctx.spawn, spec=ctx.rules.units.missile, threat=estimateThreat(u,o);
  const needsRearm=u.ammo===0 && ctx.rules.maxTicks-o.tick>650;
  const atSpawn=dist(u,spawn)<=(ctx.rules.resupply?.radius??FP*3)+FP;
  if (needsRearm || (atSpawn && u.ammo<3)) return {goal:atSpawn?null:spawn,field:ctx.fields.get(-1),reverse:true,slow:.8};
  if (u.hpFrac<FP*.4 && threat) return {goal:spawn,field:ctx.fields.get(-1),reverse:true,slow:1};
  if (threat && !target) {
    const away=angle(threat.track,u),rad=away/FULL*TAU;
    return {goal:{x:clamp(u.x+Math.cos(rad)*FP*12,FP*3,(ctx.w-3)*FP),y:clamp(u.y+Math.sin(rad)*FP*12,FP*3,(ctx.h-3)*FP)},field:null,reverse:true,slow:.7};
  }
  if (target) {
    const d=dist(u,target);
    const partner=missilesForShot.find(x=>x.id!==u.id);
    const partnerGap=partner?dist(u,partner):Infinity;
    if (d<FP*17) {
      const away=angle(target,u), side=idx===0?-1024:1024, a=(away+side)&(FULL-1),rad=a/FULL*TAU;
      const radius=20;
      return {goal:{x:clamp(target.x+Math.cos(rad)*FP*radius,FP*4,(ctx.w-4)*FP),y:clamp(target.y+Math.sin(rad)*FP*radius,FP*4,(ctx.h-4)*FP)},field:null,reverse:true,slow:.65};
    }
    if (partnerGap<FP*9 && d>FP*20) {
      const a=(angle(target,u)+(idx===0?-1024:1024))&(FULL-1),rad=a/FULL*TAU;
      return {goal:{x:clamp(u.x+Math.cos(rad)*FP*9,FP*4,(ctx.w-4)*FP),y:clamp(u.y+Math.sin(rad)*FP*9,FP*4,(ctx.h-4)*FP)},field:null,reverse:false,slow:.65};
    }
  }
  const ob=chooseObjective(u,o,reserved);
  if (ob) {
    const a=(angle(ctx.spawn,ob)+(idx===0?-360:360))&(FULL-1),rad=a/FULL*TAU,r=Math.max(FP*.25,(ob.radius||FP*4)*.25);
    const goal={x:clamp(ob.x+Math.cos(rad)*r,FP*3,(ctx.w-3)*FP),y:clamp(ob.y+Math.sin(rad)*r,FP*3,(ctx.h-3)*FP)};
    const inside=dist(u,ob)<(ob.radius||FP*4)*.55;
    return {goal:inside?null:goal,field:ctx.fields.get(ob.index),reverse:false,slow:inside?0:.8};
  }
  return {goal:ctx.center,field:ctx.fields.get(-2),reverse:false,slow:.7};
}
function arbitrateUnit(u, plan, o) {
  // Exactly one winning movement intent. Priority is decided before an order object is built.
  const move=plan.move || null;
  const order={id:u.id};
  if (move && o.canMove && move.goal) Object.assign(order,moveOrder(u,move.goal,move.field,!!move.reverse,move.slow??1));
  // Fire/target is a separate weapon channel; no movement branch can overwrite it.
  if (u.kind==="missile" && plan.weapon) Object.assign(order,plan.weapon);
  return order;
}

globalThis.controller = {
  draft(h) {
    const d=h.draft; if (!d) return undefined;
    const pick=["drone","drone","missile","missile"];
    const cost=pick.reduce((n,k)=>n+(d.costs[k]??999),0);
    return cost<=d.budget && pick.length>=d.min && pick.length<=d.max && pick.every(k=>d.roster.includes(k)) ? pick : undefined;
  },
  hello(h) { reset(h); },
  tick(o) {
    updateIntel(o);
    // Objective ownership/state is live in tick(o); hello() positions are static only.
    currentObjectives=ctx.objectives.map((base,i)=>({...base,...((o.objectives||[])[i]||{}),index:i}));
    currentUnits=(o.units||[]).filter(u=>u.alive);
    const drones=currentUnits.filter(u=>u.kind==="drone");
    const missiles=currentUnits.filter(u=>u.kind==="missile");
    const enemies=[...memory.tracks.values()].filter(t=>t.kind!=="drone"&&(t.live||o.tick-t.tick<150));
    memory.peakEnemies=Math.max(memory.peakEnemies,enemies.length);
    for (const u of currentUnits) {
      const old=memory.hp.get(u.id);
      if (old!==undefined && u.hpFrac<old && ctx.rules.units[u.kind]?.air) {
        const last=memory.hitAt.get(u.id)??-999, streak=memory.hitStreak.get(u.id)||0;
        memory.hitStreak.set(u.id,o.tick-last<=180?streak+1:1); memory.hitAt.set(u.id,o.tick);
      }
      memory.hp.set(u.id,u.hpFrac);
      memory.blocked.set(u.id,u.blocked?(memory.blocked.get(u.id)||0)+1:0);
    }
    const phase=selectPhase(o,currentUnits,o.contacts||[]);
    const mx=missiles.length?missiles.reduce((s,u)=>s+u.x,0)/missiles.length:ctx.center.x;
    const my=missiles.length?missiles.reduce((s,u)=>s+u.y,0)/missiles.length:ctx.center.y;
    const missileCenter={x:mx,y:my};
    const targets=chooseTargets(missiles,o.contacts||[],o,drones.length>0);
    missilesForShot=missiles.map(m=>({_targetId:targets.get(m.id)?.id??null,id:m.id,_willFire:false}));
    for (const m of missiles) {
      const t=targets.get(m.id);
      const slot=missilesForShot.find(x=>x.id===m.id);
      if (!t) continue;
      const g=ctx.rules.units.missile.gun,d=dist(m,t);
      slot._willFire=m.lockTarget===t.id && m.lockTicks>=g.lockTicks && m.reload===0 && m.ammo>0 && d>=g.minRange+FP*1.3 && d<=g.maxRange-FP*1.3 && !inSmoke(t,o.smokes);
    }
    const droneReserved=new Set(), missileReserved=new Set();
    const plans=new Map();
    // Doctrine roles are stable by unit order, not changed by whichever branch happens to run first.
    drones.forEach((u,i)=>{
      const m=safeDroneGoal(u,i,o,phase,missileCenter,droneReserved);
      plans.set(u.id,{move:m,weapon:null});
    });
    missiles.forEach((u,i)=>{
      const target=targets.get(u.id);
      const move=missileGoal(u,i,target,o,phase,missileReserved);
      const weapon=target?aimOrder(u,target,o):{};
      plans.set(u.id,{move,weapon});
    });
    // Safety override is centralized: incoming impact avoidance outranks every movement intent.
    for (const u of currentUnits) {
      if (ctx.rules.units[u.kind]?.air) continue;
      for (const inc of o.incoming||[]) {
        if (inc.ticks<=30 && Math.hypot(u.x-inc.x,u.y-inc.y)<FP*4.5) {
          const away=angle({x:inc.x,y:inc.y},u),rad=away/FULL*TAU;
          plans.get(u.id).move={goal:{x:clamp(u.x+Math.cos(rad)*FP*8,FP*2,(ctx.w-2)*FP),y:clamp(u.y+Math.sin(rad)*FP*8,FP*2,(ctx.h-2)*FP)},field:null,reverse:false,slow:1};
          break;
        }
      }
    }
    const orders=[];
    for (const u of currentUnits) {
      const p=plans.get(u.id)||{move:null,weapon:null};
      const order=arbitrateUnit(u,p,o);
      if (u.kind==="missile" && p.weapon?.fire) {
        // No duplicate fire command: one missile emits at most one fire boolean in its final order.
        order.fire=true;
      }
      orders.push(order);
    }
    return {units:orders};
  }
};

// V6.13 objective capture: drones and missiles route inside control-point radii.

// Trigger V6.13 objective-capture validation.
